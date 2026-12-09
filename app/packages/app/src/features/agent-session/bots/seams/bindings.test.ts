// What shared Bots sources may import from the seams: the binding layer and the read-only helpers
// (`upstream/base/layout.test.ts` holds that by path). This test holds it by value: none of those
// modules hands out the bound host, its daemon client, the person's presses or yeses, the device
// store, or a raw seam call that answers or deletes without what only the person gives.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/data/query-client", () => ({ queryClient: { invalidateQueries: vi.fn() } }));
vi.mock("@/storage/legacy-key-storage", () => ({
  default: { getItem: async () => null, setItem: async () => undefined },
}));

import * as rawApprovals from "./api/approvals";
import * as rawBots from "./api/bots";
import * as shared from "./api/shared";
import * as approvalBindings from "./bindings/approvals";
import * as botBindings from "./bindings/bots";
import * as auth from "./auth";
import * as barrel from "./barrel";
import * as errors from "./errors";
import * as host from "./host";
import { bindSeamHost, currentSeamHost, SEAM_CLIENT_METHODS, type SeamClient } from "./host";
import * as live from "./live";
import * as notifications from "./notifications";
import * as person from "./person";
import * as principal from "./principal";
import * as queries from "./queries";
import * as standIns from "./stand-ins";
import * as storage from "./storage";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STUBS = path.resolve(HERE, "../upstream/base/mobile/src/api/generated");
/** The read-only helpers shared sources may import, as `upstream/base/layout.test.ts` lists them. */
const FOR_SHARED: Record<string, Record<string, unknown>> = {
  auth,
  barrel,
  errors,
  live,
  notifications,
  principal,
  queries,
  "stand-ins": standIns,
};

const names = (folder: string) =>
  readdirSync(path.join(HERE, folder))
    .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
    .map((file) => file.slice(0, -".ts".length))
    .sort();

/** The raw seam calls that take a press or a yes, found by their parameter types. */
function callsNeedingThePerson(): string[] {
  return names("api").flatMap((area) => {
    const source = readFileSync(path.join(HERE, "api", `${area}.ts`), "utf8");
    return [...source.matchAll(/export async function (\w+)\(([^)]*)\)/g)]
      .filter((match) => /\b(?:PersonPress|BotDeleteConfirmation)\b/.test(match[2]!))
      .map((match) => `${area}.${match[1]}`);
  });
}

/** Every value only the host side may hold, by identity, with its name. */
function hostSideValues(): Map<unknown, string> {
  const values = new Map<unknown, string>();
  const add = (label: string, exports: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(exports)) {
      if (typeof value === "function") values.set(value, `${label}.${name}`);
    }
  };
  add("host", host);
  add("person", person);
  add("storage", storage);
  add("api/shared", shared);
  for (const call of callsNeedingThePerson()) {
    const [area, name] = call.split(".") as [string, string];
    const raw = { approvals: rawApprovals, bots: rawBots }[area] as Record<string, unknown>;
    values.set(raw[name], `api/${call}`);
  }
  return values;
}

/** What a module shared sources import hands out that only the host side may hold. */
function leaks(label: string, exports: Record<string, unknown>, hostSide: Map<unknown, string>) {
  return Object.entries(exports).flatMap(([name, value]) => {
    if (hostSide.has(value)) return [`${label}.${name} is ${hostSide.get(value)}`];
    if (typeof value === "object" && value !== null && "client" in value) {
      return [`${label}.${name} holds a client`];
    }
    return [];
  });
}

afterEach(() => bindSeamHost(null));

describe("what shared sources may import from the seams", () => {
  it("need the person for exactly the answers and Delete", () => {
    expect(callsNeedingThePerson().sort()).toEqual([
      "approvals.decideApproval",
      "approvals.dismissQuestion",
      "approvals.respondToQuestion",
      "bots.deleteBot",
    ]);
  });

  it("hand out nothing that reaches the host or skips the person", async () => {
    const hostSide = hostSideValues();
    const found: string[] = [];
    for (const area of names("bindings")) {
      const exports = (await import(`./bindings/${area}.ts`)) as Record<string, unknown>;
      found.push(...leaks(`bindings/${area}`, exports, hostSide));
    }
    for (const [helper, exports] of Object.entries(FOR_SHARED)) {
      found.push(...leaks(helper, exports, hostSide));
    }
    expect(found).toEqual([]);
    // The answers and Delete shared screens get are the binding layer's own.
    expect(approvalBindings.decideApproval).not.toBe(rawApprovals.decideApproval);
    expect(approvalBindings.respondToQuestion).not.toBe(rawApprovals.respondToQuestion);
    expect(approvalBindings.dismissQuestion).not.toBe(rawApprovals.dismissQuestion);
    expect(botBindings.deleteBot).not.toBe(rawBots.deleteBot);
  });

  it("would report a binding that handed out the host, a raw answer or the client", () => {
    const bad = {
      requireHost: host.requireHost,
      decideApproval: rawApprovals.decideApproval,
      deleteBot: rawBots.deleteBot,
      notePersonPress: person.notePersonPress,
      writeRoster: storage.writeRoster,
      host: { serverId: "h", client: {} },
      listBots: rawBots.listBots,
    };
    expect(leaks("bindings/bad", bad, hostSideValues()).sort()).toEqual([
      "bindings/bad.decideApproval is api/approvals.decideApproval",
      "bindings/bad.deleteBot is api/bots.deleteBot",
      "bindings/bad.host holds a client",
      "bindings/bad.notePersonPress is person.notePersonPress",
      "bindings/bad.requireHost is host.requireHost",
      "bindings/bad.writeRoster is storage.writeRoster",
    ]);
  });

  it("give every area a binding, and point every stand-in client at its binding", () => {
    const areas = names("api").filter((area) => area !== "shared" && area !== "attention");
    expect(names("bindings")).toEqual(areas);
    const stubs = readdirSync(STUBS).filter((entry) => entry !== "model");
    expect(stubs.sort()).toEqual(areas);
    for (const area of stubs) {
      const stub = readFileSync(path.join(STUBS, area, `${area}.ts`), "utf8");
      expect(stub, area).toContain(
        `export * from "@/features/agent-session/bots/seams/bindings/${area}";`,
      );
    }
  });
});

describe("the bound host", () => {
  it("is a frozen copy holding only the seams' client calls, never the live client", () => {
    const daemonClient: Record<string, unknown> = {
      fetchAgents: vi.fn(),
      sendSessionMessage: vi.fn(),
      getAccessToken: vi.fn(),
    };
    for (const name of SEAM_CLIENT_METHODS) daemonClient[name] = vi.fn(async () => undefined);
    const removeBot = { confirm: vi.fn(async () => true), remove: vi.fn(async () => undefined) };
    bindSeamHost({ serverId: "h", client: daemonClient as unknown as SeamClient, removeBot });
    const bound = currentSeamHost()!;
    expect(bound.client).not.toBe(daemonClient);
    expect(Object.isFrozen(bound)).toBe(true);
    expect(Object.isFrozen(bound.client)).toBe(true);
    expect(Object.isFrozen(bound.removeBot)).toBe(true);
    expect(Object.keys(bound.client).sort()).toEqual([...SEAM_CLIENT_METHODS].sort());
    for (const name of ["fetchAgents", "sendSessionMessage", "getAccessToken"]) {
      expect(name in bound.client, name).toBe(false);
    }
    void bound.client.cancelAgent("agent");
    expect(daemonClient.cancelAgent).toHaveBeenCalledWith("agent");
  });
});
