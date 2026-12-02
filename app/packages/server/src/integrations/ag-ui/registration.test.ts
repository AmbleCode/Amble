import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import pino from "pino";
import { createAgUiConfigService, createAgUiConfigStore } from "./config.js";
import { createAgUiCredentialStore } from "./credential-store.js";
import { createAgUiRegistrations } from "./registration.js";
import { sse, startFakeAgUi, startSseHeaders, type FakeAgUi } from "./test-support.js";

const logger = pino({ level: "silent" });
let home: string;
let fake: FakeAgUi | undefined;
beforeEach(() => {
  home = mkdtempSync(path.join(tmpdir(), "agui-reg-"));
});
afterEach(async () => {
  await fake?.close();
  fake = undefined;
  rmSync(home, { recursive: true, force: true });
});

const service = () =>
  createAgUiConfigService({
    store: createAgUiConfigStore(home),
    credentials: createAgUiCredentialStore(home),
  });

describe("AG-UI registrations", () => {
  it("registers nothing when nothing is configured", () => {
    expect(createAgUiRegistrations({ paseoHome: home, logger })).toEqual([]);
  });

  it("lists an unconfirmed provider as unavailable with its code and never contacts it", async () => {
    fake = await startFakeAgUi((_req, res) => res.end());
    service().save("owner", { id: "ag-ui-a", label: "A", url: fake.url });
    const [registration] = createAgUiRegistrations({ paseoHome: home, logger });
    expect(registration?.id).toBe("ag-ui-a");
    expect(await registration!.status!({})).toEqual({
      available: false,
      diagnostic: "AGUI_DISCLOSURE_UNCONFIRMED",
    });
    await expect(registration!.connect({ versions: [1], capabilities: [] })).rejects.toThrow(
      /AGUI_DISCLOSURE_UNCONFIRMED/,
    );
    expect(fake.requests).toEqual([]);
  });

  it("is available only after a probe reaches an AG-UI stream, and says it is remote", async () => {
    fake = await startFakeAgUi((_req, res) => {
      startSseHeaders(res);
      res.write(sse({ type: "RUN_STARTED", threadId: "probe", runId: "probe" }));
      setTimeout(() => res.end(), 200);
    });
    service().save("owner", { id: "ag-ui-a", label: "A", url: fake.url, confirmUrl: fake.url });
    service().setCredential("owner", "ag-ui-a", "tok-123");
    const [reg] = createAgUiRegistrations({ paseoHome: home, logger });
    const status = await reg!.status!({});
    expect(status.available).toBe(true);
    expect(reg!.description).toMatch(/Amble cannot see or limit what the agent does on its own/);
    expect(reg!.description).toContain("127.0.0.1:");
    expect(fake.requests[0]!.headers.authorization).toBe("Bearer tok-123");
    // Probe sends a fixed line, not a conversation.
    expect(JSON.stringify(fake.requests[0]!.body.messages)).toContain("ping");
  });

  it("reports a non-AG-UI endpoint as not available, not ready", async () => {
    fake = await startFakeAgUi((_req, res) => {
      res.writeHead(200, { "content-type": "text/html" });
      res.end("<html>");
    });
    service().save("owner", { id: "ag-ui-a", label: "A", url: fake.url, confirmUrl: fake.url });
    const [reg] = createAgUiRegistrations({ paseoHome: home, logger });
    expect(await reg!.status!({})).toEqual({ available: false, diagnostic: "AGUI_PROTOCOL_ERROR" });
  });

  it("keeps one broken provider from affecting another", async () => {
    fake = await startFakeAgUi((_req, res) => {
      startSseHeaders(res);
      res.write(sse({ type: "RUN_STARTED", threadId: "probe", runId: "probe" }));
      setTimeout(() => res.end(), 200);
    });
    service().save("owner", { id: "ag-ui-bad", label: "Bad", url: "https://agents.example.com/x" });
    service().save("owner", {
      id: "ag-ui-good",
      label: "Good",
      url: fake.url,
      confirmUrl: fake.url,
    });
    const regs = createAgUiRegistrations({ paseoHome: home, logger });
    const byId = Object.fromEntries(regs.map((r) => [r.id, r]));
    expect((await byId["ag-ui-bad"]!.status!({})).available).toBe(false);
    expect((await byId["ag-ui-good"]!.status!({})).available).toBe(true);
  });
});
