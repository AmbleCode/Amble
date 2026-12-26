import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import type { ServerResponse } from "node:http";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pino from "pino";
import { createAgUiHost } from "./host.js";
import { sse, startFakeAgUi, startSseHeaders, type FakeAgUi } from "./test-support.js";
import { createTempDirSync, removeTempDirSync } from "../../test-utils/temp-dir.js";

const KEY = "sk-live-SECRET-key-9f8e7d";
let home: string;
let fake: FakeAgUi | undefined;
let logs: string[];
const onChange = vi.fn();

beforeEach(() => {
  home = createTempDirSync("agui-host-", { cleanup: "manual" });
  logs = [];
  onChange.mockClear();
});
afterEach(async () => {
  await fake?.close();
  fake = undefined;
  removeTempDirSync(home);
});

const logger = () =>
  pino({ level: "trace" }, {
    write: (line: string) => void logs.push(line),
  } as unknown as NodeJS.WritableStream);
const host = (extra: Partial<Parameters<typeof createAgUiHost>[0]> = {}) =>
  createAgUiHost({ paseoHome: home, logger: logger(), onChange, probeTimeoutMs: 400, ...extra });
const code = (promise: Promise<unknown>) =>
  promise.then(
    () => "ok",
    (error: { code?: string; message?: string }) => error.code ?? error.message,
  );
function everyFile(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? everyFile(path.join(dir, entry.name)) : [path.join(dir, entry.name)],
  );
}
const okStream = (_req: unknown, res: ServerResponse) => {
  startSseHeaders(res);
  res.write(sse({ type: "RUN_STARTED", threadId: "probe", runId: "probe" }));
  setTimeout(() => res.end(), 100);
};

describe("AG-UI host management is Owner only", () => {
  const requests = [
    { action: "list" },
    { action: "save", id: "ag-ui-a", label: "A", url: "https://agents.example.com/run" },
    { action: "set_key", id: "ag-ui-a", key: KEY },
    { action: "clear_key", id: "ag-ui-a" },
    { action: "remove", id: "ag-ui-a" },
    { action: "test", id: "ag-ui-a" },
  ] as const;

  it.each(["viewer", "agent"] as const)(
    "denies a %s every action before any file is read or written",
    async (actor) => {
      const subject = host();
      for (const request of requests) {
        expect(await code(subject.execute(actor, request)), request.action).toBe(
          "AGUI_CONFIG_DENIED",
        );
      }
      expect(everyFile(home)).toEqual([]);
      expect(onChange).not.toHaveBeenCalled();
    },
  );

  it("denies a Viewer after the Owner configured an endpoint, and changes nothing", async () => {
    const subject = host();
    await subject.execute("owner", requests[1]);
    await subject.execute("owner", requests[2]);
    const snapshot = () => everyFile(home).map((file) => [file, readFileSync(file, "utf8")]);
    const before = snapshot();
    for (const request of requests) {
      expect(await code(subject.execute("viewer", request))).toBe("AGUI_CONFIG_DENIED");
    }
    expect(snapshot()).toEqual(before);
  });
});

describe("AG-UI host management", () => {
  it("adds, edits and removes an endpoint, rebuilds the provider set and tells the host each time", async () => {
    const subject = host();
    expect(subject.registrations()).toEqual([]);
    const saved = await subject.execute("owner", {
      action: "save",
      id: "ag-ui-a",
      label: "A",
      url: "https://agents.example.com/run",
      confirmDisclosure: true,
    });
    expect(saved.providers).toEqual([
      {
        id: "ag-ui-a",
        label: "A",
        host: "agents.example.com:443",
        hasCredential: false,
        disclosureConfirmed: true,
        privateNetworkConfirmed: false,
        availability: "untested",
        code: null,
      },
    ]);
    expect(subject.registrations().map((entry) => entry.id)).toEqual(["ag-ui-a"]);
    const edited = await subject.execute("owner", { action: "save", id: "ag-ui-a", label: "New" });
    expect(edited.providers[0]).toMatchObject({ label: "New", disclosureConfirmed: true });
    const removed = await subject.execute("owner", { action: "remove", id: "ag-ui-a" });
    expect(removed.providers).toEqual([]);
    expect(subject.registrations()).toEqual([]);
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it("is available only after a connection test reached an AG-UI stream, and the probe offers no Amble tools", async () => {
    fake = await startFakeAgUi(okStream);
    const subject = host();
    await subject.execute("owner", {
      action: "save",
      id: "ag-ui-a",
      label: "A",
      url: fake.url,
      confirmDisclosure: true,
    });
    expect((await subject.execute("owner", { action: "list" })).providers[0]?.availability).toBe(
      "untested",
    );
    const keyed = await subject.execute("owner", { action: "set_key", id: "ag-ui-a", key: KEY });
    expect(keyed.providers[0]).toMatchObject({ hasCredential: true, availability: "untested" });
    const result = await subject.execute("owner", { action: "test", id: "ag-ui-a" });
    expect(result.tested).toEqual({ id: "ag-ui-a", outcome: "ok" });
    expect(result.providers[0]).toMatchObject({ availability: "available", code: null });
    expect(fake.requests).toHaveLength(1);
    expect(fake.requests[0]?.body.tools).toEqual([]);
    expect(fake.requests[0]?.headers.authorization).toBe(`Bearer ${KEY}`);
  });

  it("reports an unauthorized endpoint as a code, not as available", async () => {
    fake = await startFakeAgUi((_req, res) => {
      res.writeHead(401);
      res.end("nope");
    });
    const subject = host();
    await subject.execute("owner", {
      action: "save",
      id: "ag-ui-a",
      label: "A",
      url: fake.url,
      confirmDisclosure: true,
    });
    const result = await subject.execute("owner", { action: "test", id: "ag-ui-a" });
    expect(result.tested?.outcome).toBe("AGUI_UNAUTHORIZED");
    expect(result.providers[0]).toMatchObject({
      availability: "unavailable",
      code: "AGUI_UNAUTHORIZED",
    });
  });

  it("never contacts an endpoint whose disclosure was not confirmed", async () => {
    fake = await startFakeAgUi(okStream);
    const subject = host();
    await subject.execute("owner", { action: "save", id: "ag-ui-a", label: "A", url: fake.url });
    const result = await subject.execute("owner", { action: "test", id: "ag-ui-a" });
    expect(result.tested?.outcome).toBe("AGUI_DISCLOSURE_UNCONFIRMED");
    expect(fake.requests).toEqual([]);
  });

  it("refuses a redirect", async () => {
    fake = await startFakeAgUi((_req, res) => {
      res.writeHead(302, { location: "http://127.0.0.1:9/elsewhere" });
      res.end();
    });
    const subject = host();
    await subject.execute("owner", {
      action: "save",
      id: "ag-ui-a",
      label: "A",
      url: fake.url,
      confirmDisclosure: true,
    });
    await subject.execute("owner", { action: "set_key", id: "ag-ui-a", key: KEY });
    const result = await subject.execute("owner", { action: "test", id: "ag-ui-a" });
    expect(result.tested?.outcome).toBe("AGUI_REDIRECT_REFUSED");
    expect(fake.requests).toHaveLength(1);
  });
});

describe("AG-UI private-network endpoints", () => {
  const lan = {
    action: "save",
    id: "ag-ui-lan",
    label: "LAN",
    url: "https://agent.lan.example:8443/run",
    confirmDisclosure: true,
  } as const;
  const test = (subject: ReturnType<typeof host>) =>
    subject.execute("owner", { action: "test", id: "ag-ui-lan" }).then((r) => r.tested?.outcome);

  it("refuses a private-network address by default", async () => {
    const subject = host();
    expect(
      await code(subject.execute("owner", { ...lan, url: "https://192.168.1.20:8443/run" })),
    ).toBe("AGUI_ENDPOINT_BLOCKED");
    expect(everyFile(home)).toEqual([]);
  });

  it("blocks a name that resolves privately until the Owner confirms, then re-checks on every connect", async () => {
    let answer = "10.0.0.5";
    const subject = host({ resolver: async () => [answer] });
    await subject.execute("owner", lan);
    expect(await test(subject)).toBe("AGUI_ENDPOINT_BLOCKED");
    const confirmed = await subject.execute("owner", { ...lan, confirmPrivateNetwork: true });
    expect(confirmed.providers[0]).toMatchObject({
      privateNetworkConfirmed: true,
      host: "agent.lan.example:8443",
    });
    // Confirmed: the policy lets the private address through (it then fails to connect, which is not a block).
    expect(await test(subject)).not.toBe("AGUI_ENDPOINT_BLOCKED");
    // A DNS rebind to this computer or to link-local is refused even though it is confirmed.
    for (const rebound of ["127.0.0.1", "169.254.169.254"]) {
      answer = rebound;
      expect(await test(subject), rebound).toBe("AGUI_ENDPOINT_BLOCKED");
    }
    // Taking the confirmation back stops the very next connect.
    answer = "10.0.0.5";
    await subject.execute("owner", { ...lan, confirmPrivateNetwork: false });
    expect(await test(subject)).toBe("AGUI_ENDPOINT_BLOCKED");
  });

  it("keeps plain http to a private address refused even when confirmed", async () => {
    const subject = host();
    expect(
      await code(
        subject.execute("owner", {
          ...lan,
          url: "http://192.168.1.20:8080/run",
          confirmPrivateNetwork: true,
        }),
      ),
    ).toBe("AGUI_ENDPOINT_BLOCKED");
  });
});

describe("AG-UI key custody", () => {
  it("writes the key only to the owner-only credential file and returns it nowhere", async () => {
    fake = await startFakeAgUi(okStream);
    const subject = host();
    const seen: string[] = [];
    const run = async (request: Parameters<typeof subject.execute>[1]) =>
      seen.push(JSON.stringify(await subject.execute("owner", request)));
    await run({
      action: "save",
      id: "ag-ui-a",
      label: "A",
      url: fake.url,
      confirmDisclosure: true,
      header: "X-Api-Key",
    });
    await run({ action: "set_key", id: "ag-ui-a", key: KEY });
    await run({ action: "test", id: "ag-ui-a" });
    await run({ action: "list" });
    expect(fake.requests[0]?.headers["x-api-key"]).toBe(KEY);
    for (const line of seen) expect(line).not.toContain(KEY);
    expect(logs.join("\n")).not.toContain(KEY);
    const holders = everyFile(home).filter((file) => readFileSync(file, "utf8").includes(KEY));
    expect(holders.map((file) => path.relative(home, file).replaceAll("\\", "/"))).toEqual([
      "ag-ui/credentials/ag-ui-a.token",
    ]);
    if (process.platform !== "win32") expect(statSync(holders[0]!).mode & 0o077).toBe(0);
    for (const registration of subject.registrations()) {
      const { status: _status, connect: _connect, ...visible } = registration;
      expect(JSON.stringify(visible)).not.toContain(KEY);
    }
  });

  it("rejects an unusable key with a code that does not echo it, and stores nothing", async () => {
    const subject = host();
    await subject.execute("owner", {
      action: "save",
      id: "ag-ui-a",
      label: "A",
      url: "https://agents.example.com/run",
    });
    const failure = await subject
      .execute("owner", { action: "set_key", id: "ag-ui-a", key: `${KEY} with spaces` })
      .catch((error: Error) => error);
    expect(failure).toBeInstanceOf(Error);
    expect(`${(failure as Error).message}${JSON.stringify(failure)}`).not.toContain(KEY);
    expect((failure as { code?: string }).code).toBe("AGUI_CONFIG_INVALID");
    expect(everyFile(home).some((file) => file.endsWith(".token"))).toBe(false);
    expect(logs.join("\n")).not.toContain(KEY);
  });

  it("does not put the key in an error for an unknown endpoint, and removing it deletes the key", async () => {
    const subject = host();
    const failure = await subject
      .execute("owner", { action: "set_key", id: "ag-ui-missing", key: KEY })
      .catch((error: Error) => error);
    expect((failure as Error).message).not.toContain(KEY);
    await subject.execute("owner", {
      action: "save",
      id: "ag-ui-a",
      label: "A",
      url: "https://agents.example.com/run",
    });
    await subject.execute("owner", { action: "set_key", id: "ag-ui-a", key: KEY });
    await subject.execute("owner", { action: "clear_key", id: "ag-ui-a" });
    expect(everyFile(home).some((file) => file.endsWith(".token"))).toBe(false);
    await subject.execute("owner", { action: "set_key", id: "ag-ui-a", key: KEY });
    await subject.execute("owner", { action: "remove", id: "ag-ui-a" });
    expect(everyFile(home).filter((file) => readFileSync(file, "utf8").includes(KEY))).toEqual([]);
  });
});
