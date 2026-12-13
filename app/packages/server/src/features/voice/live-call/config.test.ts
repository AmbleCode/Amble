// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, test } from "vitest";

import {
  buildLiveCallInstructions,
  readLiveVoiceSnapshot,
  resolveLiveCall,
} from "./config.js";

const request = { provider: "gemini" as const };

describe("live voice configuration", () => {
  test("off unless it is turned on, even with a key present", () => {
    expect(
      resolveLiveCall({ config: undefined, env: { GEMINI_API_KEY: "k" }, request }),
    ).toMatchObject({ ok: false, code: "off" });

    const snapshot = readLiveVoiceSnapshot({
      config: { providers: { gemini: { apiKey: "k" } } },
      env: {},
    });
    expect(snapshot.enabled).toBe(false);
    expect(snapshot.providers.find((item) => item.provider === "gemini")?.hasKey).toBe(true);
    expect(snapshot.providers.find((item) => item.provider === "qwen")?.hasKey).toBe(false);
  });

  test("a provider without a key is refused and named", () => {
    expect(
      resolveLiveCall({ config: { enabled: true }, env: {}, request: { provider: "qwen" } }),
    ).toMatchObject({ ok: false, code: "missing_key" });
  });

  test("the key comes from the config before the environment, and never leaves the computer", () => {
    const resolved = resolveLiveCall({
      config: { enabled: true, providers: { gemini: { apiKey: "from-config" } } },
      env: { GEMINI_API_KEY: "from-env" },
      request,
    });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.config.apiKey).toBe("from-config");
    expect(resolved.config.keySource).toBe("config");
    expect(resolved.config.model).toBe("models/gemini-live-2.5");
  });

  test("the environment can supply a key and an endpoint override", () => {
    const resolved = resolveLiveCall({
      config: { enabled: true },
      env: {
        DASHSCOPE_API_KEY: "env-key",
        AMBLE_LIVE_QWEN_URL: "wss://speech.example.test/realtime",
      },
      request: { provider: "qwen" },
    });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.config.apiKey).toBe("env-key");
    expect(resolved.config.keySource).toBe("env");
    expect(resolved.endpoint).toBe("wss://speech.example.test/realtime");
  });

  test("a call's own model and voice win over the computer's defaults", () => {
    const resolved = resolveLiveCall({
      config: {
        enabled: true,
        providers: { grok: { apiKey: "k", model: "host-model", voice: "host-voice" } },
      },
      env: {},
      request: { provider: "grok", model: "call-model", voice: "call-voice" },
    });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.config.model).toBe("call-model");
    expect(resolved.config.voice).toBe("call-voice");
  });
});

describe("live call instructions", () => {
  test("say the call has no tools rather than pretending it acted", () => {
    const instructions = buildLiveCallInstructions({ botName: "Ada", language: "French" });
    expect(instructions).toContain("Ada");
    expect(instructions).toContain("no tools");
    expect(instructions).toContain("Never claim you did");
    expect(instructions).toContain("Speak French");
  });

  test("without a name or language they still read as one brief", () => {
    const instructions = buildLiveCallInstructions({});
    expect(instructions).toContain("Amble");
    expect(instructions).not.toContain("Speak");
  });
});
