import pino from "pino";
import { describe, expect, it } from "vitest";
import { ComputerUseError } from "./errors.js";
import type { OcuTransport } from "./ocu-transport.js";
import { ComputerUseService } from "./service.js";
import type { ComputerUseSettings } from "./settings.js";

const logger = pino({ level: "silent" });

interface FakeTransport extends OcuTransport {
  readonly id: number;
  readonly calls: Array<{ name: string; args: Record<string, unknown> }>;
  closed: boolean;
}

function createHarness(initial: ComputerUseSettings) {
  let settings = initial;
  let created = 0;
  const transports: FakeTransport[] = [];
  const service = new ComputerUseService({
    readSettings: () => settings,
    logger,
    resolveSupport: () => ({ supported: true }),
    resolveLaunch: () => ({ command: "ocu", args: ["mcp"] }),
    createTransport: async () => {
      created += 1;
      const transport: FakeTransport = {
        id: created,
        calls: [],
        closed: false,
        async listToolNames() {
          return ["list_apps"];
        },
        async callTool(name, args) {
          transport.calls.push({ name, args });
          if (name === "list_apps") {
            return { content: [{ type: "text", text: "Finder" }] };
          }
          return { content: [{ type: "text", text: `${name} ok` }] };
        },
        async close() {
          transport.closed = true;
        },
      };
      transports.push(transport);
      return transport;
    },
  });
  return {
    service,
    transports,
    get created() {
      return created;
    },
    setSettings(next: ComputerUseSettings) {
      settings = next;
    },
  };
}

async function codeOf(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
  } catch (error) {
    if (error instanceof ComputerUseError) return error.code;
    throw error;
  }
  throw new Error("expected a refusal");
}

describe("ComputerUseService", () => {
  it("refuses a disabled call without creating a helper session", async () => {
    const harness = createHarness({ enabled: false, appAllowlist: ["TextEdit"] });
    expect(
      await codeOf(() => harness.service.call("agent-1", "desktop_click", { app: "TextEdit" })),
    ).toBe("COMPUTER_USE_DISABLED");
    expect(harness.created).toBe(0);
  });

  it("refuses an unlisted app without contacting the helper", async () => {
    const harness = createHarness({ enabled: true, appAllowlist: ["TextEdit"] });
    expect(
      await codeOf(() => harness.service.call("agent-1", "desktop_click", { app: "Terminal" })),
    ).toBe("COMPUTER_USE_APP_NOT_ALLOWED");
    expect(harness.created).toBe(0);
  });

  it("reuses one session for repeated calls by the same agent", async () => {
    const harness = createHarness({ enabled: true, appAllowlist: ["TextEdit"] });
    await harness.service.call("agent-1", "desktop_get_app_state", { app: "TextEdit" });
    await harness.service.call("agent-1", "desktop_press_key", { app: "TextEdit", key: "Return" });
    expect(harness.created).toBe(1);
    expect(harness.transports[0]?.calls.map((call) => call.name)).toEqual([
      "get_app_state",
      "press_key",
    ]);
  });

  it("keeps separate sessions per agent so element indices cannot interleave", async () => {
    const harness = createHarness({ enabled: true, appAllowlist: ["TextEdit"] });
    await harness.service.call("agent-1", "desktop_get_app_state", { app: "TextEdit" });
    await harness.service.call("agent-2", "desktop_get_app_state", { app: "TextEdit" });
    expect(harness.created).toBe(2);
    expect(harness.transports[0]?.id).not.toBe(harness.transports[1]?.id);
  });

  it("appends the allowlist when listing apps", async () => {
    const harness = createHarness({ enabled: true, appAllowlist: ["TextEdit", "Finder"] });
    const result = await harness.service.call("agent-1", "desktop_list_apps", {});
    const text = result.content.map((block) => block.text ?? "").join("\n");
    expect(text).toContain("Finder");
    expect(text).toContain("Allowlisted applications: TextEdit, Finder");
  });

  it("explains an empty allowlist instead of implying every app is usable", async () => {
    const harness = createHarness({ enabled: true, appAllowlist: [] });
    const result = await harness.service.call("agent-1", "desktop_list_apps", {});
    const text = result.content.map((block) => block.text ?? "").join("\n");
    expect(text).toContain("No applications are allowlisted");
  });

  it("refuses the next call when the owner turns the switch off mid-session", async () => {
    const harness = createHarness({ enabled: true, appAllowlist: ["TextEdit"] });
    await harness.service.call("agent-1", "desktop_get_app_state", { app: "TextEdit" });
    harness.setSettings({ enabled: false, appAllowlist: ["TextEdit"] });
    expect(
      await codeOf(() => harness.service.call("agent-1", "desktop_click", { app: "TextEdit" })),
    ).toBe("COMPUTER_USE_DISABLED");
  });

  it("closes a session on closeSession and on dispose", async () => {
    const harness = createHarness({ enabled: true, appAllowlist: ["TextEdit"] });
    await harness.service.call("agent-1", "desktop_get_app_state", { app: "TextEdit" });
    await harness.service.call("agent-2", "desktop_get_app_state", { app: "TextEdit" });
    await harness.service.closeSession("agent-1");
    expect(harness.transports[0]?.closed).toBe(true);
    expect(harness.transports[1]?.closed).toBe(false);
    await harness.service.dispose();
    expect(harness.transports[1]?.closed).toBe(true);
    expect(await codeOf(() => harness.service.call("agent-2", "desktop_list_apps", {}))).toBe(
      "COMPUTER_USE_HELPER_UNAVAILABLE",
    );
  });

  it("reports helper availability and the current allowlist without spawning", () => {
    const harness = createHarness({ enabled: true, appAllowlist: ["TextEdit"] });
    expect(harness.service.status()).toEqual({
      enabled: true,
      appAllowlist: ["TextEdit"],
      helperInstalled: true,
      supported: true,
    });
    expect(harness.created).toBe(0);
  });

  it("refuses an unsupported OS before creating a helper session", async () => {
    const settings: ComputerUseSettings = { enabled: true, appAllowlist: ["TextEdit"] };
    const service = new ComputerUseService({
      readSettings: () => settings,
      logger,
      resolveSupport: () => ({ supported: false, minimumMacosVersion: "14.0" }),
      resolveLaunch: () => ({ command: "ocu", args: ["mcp"] }),
      createTransport: async () => {
        throw new Error("transport must not be created on an unsupported OS");
      },
    });
    expect(await codeOf(() => service.call("agent-1", "desktop_click", { app: "TextEdit" }))).toBe(
      "COMPUTER_USE_UNSUPPORTED_OS",
    );
    expect(service.status()).toMatchObject({
      supported: false,
      minimumMacosVersion: "14.0",
    });
  });
});
