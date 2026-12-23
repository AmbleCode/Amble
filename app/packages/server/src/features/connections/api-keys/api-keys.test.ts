import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import type {
  AgentPermissionRequest,
  AgentPermissionResponse,
} from "@getpaseo/protocol/agent-types";
import { ApiKeyApprovals } from "./approvals.js";
import { createSecretsManager } from "./bws.js";
import { buildApiCall, redact } from "./request.js";
import { ApiKeys } from "./service.js";
import { createApiKeyStore } from "./store.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const TOKEN = "0.bws-access-token-value";
const SECRET = "sk-live-super-secret-value";
const ID = "3f0c9d4a-7a52-4f0e-9c2b-5d1f6a8e9b10";
const DEFINITION = {
  name: "openai",
  secretId: ID,
  origin: "https://api.example.com",
  auth: { type: "bearer" as const },
  readable: true,
};
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) removeTempDirSync(dir);
});

function setup(answer: "approved" | "declined" = "approved") {
  const home = createTempDirSync("amble-api-keys-", { cleanup: "manual" });
  dirs.push(home);
  const execs: string[][] = [];
  const sent: Array<{ url: string; init: RequestInit }> = [];
  const asked: unknown[] = [];
  const secrets = createSecretsManager(async (file, args, options) => {
    execs.push([file, ...args]);
    expect(options.env?.BWS_ACCESS_TOKEN).toBe(TOKEN);
    const secret = { id: ID, key: "OPENAI", value: SECRET };
    return { stdout: JSON.stringify(args[1] === "list" ? [secret] : secret), exitCode: 0 };
  });
  const hooks = { onAsk: async () => {} };
  const keys = new ApiKeys({
    store: createApiKeyStore(home),
    secrets,
    approve: async (request) => {
      asked.push(request);
      await hooks.onAsk();
      return answer;
    },
    fetch: (async (url: string, init: RequestInit) => {
      sent.push({ url, init });
      const encoded = Buffer.from(SECRET).toString("base64");
      return new Response(`you sent ${SECRET} (${encoded})`, { status: 201 });
    }) as typeof fetch,
  });
  const call = (extra: Partial<Parameters<ApiKeys["call"]>[0]> = {}) =>
    keys.call({ agentId: "a1", key: "openai", method: "POST", path: "/v1/x", ...extra });
  return { home, keys, call, execs, sent, asked, hooks };
}

async function connected(answer?: "approved" | "declined") {
  const h = setup(answer);
  await h.keys.connect(TOKEN);
  await h.keys.save(DEFINITION);
  return h;
}

describe("API keys", () => {
  test("neither the token nor the key reaches status, the secret list or the disk", async () => {
    const h = await connected();
    expect(await h.keys.listSecrets()).toEqual([{ id: ID, name: "OPENAI" }]);
    expect(JSON.stringify([await h.keys.status(), await h.keys.available()])).not.toContain(TOKEN);
    const disk = readFileSync(path.join(h.home, "api-keys", "state.enc"));
    expect(disk.includes(TOKEN)).toBe(false);
    expect(JSON.stringify(h.execs)).not.toContain(TOKEN);
  });

  test("sends an approved call with the key and strips it from the reply", async () => {
    const h = await connected();
    const result = await h.call({ body: { q: 1 } });
    expect(result).toEqual({
      status: "sent",
      httpStatus: 201,
      reply: "you sent [key removed] ([key removed])",
    });
    expect(h.sent[0]).toMatchObject({
      url: "https://api.example.com/v1/x",
      init: { method: "POST", redirect: "error", body: '{"q":1}' },
    });
    expect(h.asked[0]).toMatchObject({ key: "openai", call: { body: '{"q":1}' } });
  });

  test("shares only the status for a key that is not readable", async () => {
    const h = await connected();
    await h.keys.save({ ...DEFINITION, readable: false });
    expect(await h.call()).toEqual({ status: "sent", httpStatus: 201 });
  });

  test("sends and reads nothing when declined or when the key changes while asking", async () => {
    const declined = await connected("declined");
    expect(await declined.call()).toEqual({ status: "declined" });
    expect(declined.sent).toEqual([]);
    expect(declined.execs.filter((args) => args[2] === "get")).toEqual([]);

    const changed = await connected();
    changed.hooks.onAsk = () =>
      changed.keys.save({ ...DEFINITION, origin: "https://other.example.com" });
    expect(await changed.call()).toMatchObject({ status: "failed" });
    expect(changed.sent).toEqual([]);
  });

  test("keeps every call on the owner's origin", () => {
    const origin = DEFINITION.origin;
    for (const bad of ["//evil.test/x", "https://evil.test/x", "/\\evil.test", "x"]) {
      expect(buildApiCall(origin, { method: "GET", path: bad })).toHaveProperty("error");
    }
    expect(buildApiCall(origin, { method: "GET", path: "/a?b=1#c" })).toEqual({
      method: "GET",
      url: "https://api.example.com/a?b=1",
    });
    expect(redact(encodeURIComponent("a b+c"), "a b+c")).toBe("[key removed]");
  });

  test("refuses a definition that is not a bare https origin or an API key header", async () => {
    const h = await connected();
    for (const bad of [
      { ...DEFINITION, origin: "http://api.example.com" },
      { ...DEFINITION, origin: "https://api.example.com/v1" },
      { ...DEFINITION, auth: { type: "header", header: "host" } },
    ]) {
      await expect(h.keys.save(bad)).rejects.toThrow("Check the name");
    }
  });
});

describe("API key approval card", () => {
  const allow: AgentPermissionResponse = { behavior: "allow", selectedActionId: "approve" };

  function card() {
    const published: AgentPermissionRequest[] = [];
    const approvals = new ApiKeyApprovals({
      getAgent: () => ({ provider: "claude" as never }),
      publishSitePrompt: async (_agent, request) => void published.push(request),
      resolveSitePrompt: async () => {},
    });
    const answer = approvals.ask({
      agentId: "a1",
      key: "openai",
      call: { method: "POST", url: "https://api.example.com/v1/x", body: '{"q":1}' },
    });
    return { approvals, answer, id: () => published[0]!.id, published };
  }

  test("shows the call, and only the owner can allow it", async () => {
    const h = card();
    expect(h.published[0]!.description).toBe('POST https://api.example.com/v1/x\n{"q":1}');
    expect(h.approvals.respond("other", h.id(), allow, { owner: true })).toBeNull();
    expect(h.approvals.respond("a1", h.id(), allow, {})).toMatchObject({ behavior: "deny" });
    expect(h.approvals.respond("a1", h.id(), allow, { owner: true })).toEqual(allow);
    await expect(h.answer).resolves.toBe("approved");
  });

  test("anyone may decline", async () => {
    const h = card();
    h.approvals.respond("a1", h.id(), { behavior: "deny" }, {});
    await expect(h.answer).resolves.toBe("declined");
  });
});
