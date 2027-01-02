// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { measureMainThreadWork } from "../test-utils/main-thread-work.js";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, test } from "vitest";

import {
  loadConfig,
  resolveBundledWebUiDistDir,
  resolveConfigFromPersisted,
  resolveReloadableConfig,
} from "./config.js";
import { loadPersistedConfig } from "./persisted-config.js";
import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";

const roots: string[] = [];

describe("server config", () => {
  afterEach(async () => {
    await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
  });

  test("resolves reloadable settings without resolving the startup password", async () => {
    const paseoHome = await createTempDir("paseo-config-auth-reload-", { cleanup: "manual" });
    roots.push(paseoHome);
    const env = { PASEO_PASSWORD: "synthetic-audit-password" };
    const persisted = loadPersistedConfig(paseoHome);
    const startup = resolveConfigFromPersisted(paseoHome, persisted, { env });
    const { result: reloaded, blockingMs } = await measureMainThreadWork(
      "config resolve main-thread work",
      () =>
        resolveReloadableConfig(
          { ...persisted, daemon: { ...persisted.daemon, browserTools: { enabled: true } } },
          { env },
        ),
    );
    expect(reloaded).not.toHaveProperty("auth");
    expect(reloaded.browserToolsEnabled).toBe(true);
    expect(startup.auth?.password).toBeTypeOf("string");
    expect(blockingMs).toBeLessThan(50);
  });

  test("a reload resolves the saved relay addresses", () => {
    const reloaded = resolveReloadableConfig(
      {
        version: 1,
        daemon: {
          relay: { endpoint: "relay.example.com:8443", publicEndpoint: "public.example.com:443" },
        },
      },
      { env: {} },
    );
    expect(reloaded).toMatchObject({
      relayEndpoint: "relay.example.com:8443",
      relayPublicEndpoint: "public.example.com:443",
      relayUseTls: false,
      relayPublicUseTls: false,
    });
  });

  test.each([undefined, false, true])(
    "restart recovery stays on unless turned off (%s)",
    async (enabled) => {
      const paseoHome = await createTempDir("paseo-config-recovery-", { cleanup: "manual" });
      roots.push(paseoHome);
      await writeFile(
        path.join(paseoHome, "config.json"),
        JSON.stringify({
          version: 1,
          agents: { resumeOnStartup: enabled, resumePrompt: "Continue exactly.\n" },
        }),
      );
      const config = loadConfig(paseoHome, { env: {} });
      expect(config.resumeOnStartup).toBe(enabled !== false);
      expect(config.resumePrompt).toBe("Continue exactly.\n");
    },
  );

  test("records when the daemon is managed by Paseo Desktop", async () => {
    const paseoHome = await createTempDir("paseo-config-desktop-managed-", { cleanup: "manual" });
    roots.push(paseoHome);

    const desktopConfig = loadConfig(paseoHome, {
      env: { PASEO_DESKTOP_MANAGED: "1" },
    });
    const standaloneConfig = loadConfig(paseoHome, { env: {} });

    expect(desktopConfig.desktopManaged).toBe(true);
    expect(standaloneConfig.desktopManaged).toBe(false);
  });

  test("terminal survival defaults on and supports config and environment off switches", async () => {
    const paseoHome = await createTempDir("paseo-config-terminal-survival-", { cleanup: "manual" });
    roots.push(paseoHome);
    expect(loadConfig(paseoHome, { env: {} }).terminalSurvival).toBe(true);
    expect(loadConfig(paseoHome, { env: { AMBLE_TERMINAL_SURVIVAL: "0" } }).terminalSurvival).toBe(
      false,
    );
    expect(
      loadConfig(paseoHome, { env: { PASEO_TERMINAL_SURVIVAL: "false" } }).terminalSurvival,
    ).toBe(false);
    await writeFile(
      path.join(paseoHome, "config.json"),
      JSON.stringify({ daemon: { terminalSurvival: false } }),
    );
    expect(loadConfig(paseoHome, { env: {} }).terminalSurvival).toBe(false);
    expect(loadConfig(paseoHome, { env: { PASEO_TERMINAL_SURVIVAL: "1" } }).terminalSurvival).toBe(
      true,
    );
  });

  test("idle runtime cleanup defaults on and supports a host-wide opt-out", async () => {
    const paseoHome = await createTempDir("paseo-config-idle-cleanup-", { cleanup: "manual" });
    roots.push(paseoHome);
    expect(loadConfig(paseoHome, { env: {} }).idleRuntimeCleanup).toBe(true);
    await writeFile(
      path.join(paseoHome, "config.json"),
      JSON.stringify({ agents: { idleRuntimeCleanup: false } }),
    );
    expect(loadConfig(paseoHome, { env: {} }).idleRuntimeCleanup).toBe(false);
  });

  test("loads the provider catalog refresh timeout", async () => {
    const paseoHome = await createTempDir("paseo-config-provider-timeout-", { cleanup: "manual" });
    roots.push(paseoHome);
    await writeFile(
      path.join(paseoHome, "config.json"),
      JSON.stringify({ agents: { catalogRefreshTimeoutMs: 180_000 } }),
    );

    const config = loadConfig(paseoHome, { env: {} });

    expect(config.providerCatalogRefreshTimeoutMs).toBe(180_000);
  });

  test("resolves reload state from the supplied validated snapshot", async () => {
    const paseoHome = await createTempDir("paseo-config-snapshot-", { cleanup: "manual" });
    roots.push(paseoHome);
    const snapshot = loadPersistedConfig(paseoHome);
    await writeFile(
      path.join(paseoHome, "config.json"),
      JSON.stringify({
        ...snapshot,
        daemon: { ...snapshot.daemon, browserTools: { enabled: true } },
      }),
    );

    expect(resolveConfigFromPersisted(paseoHome, snapshot, { env: {} }).browserToolsEnabled).toBe(
      false,
    );
    expect(loadConfig(paseoHome, { env: {} }).browserToolsEnabled).toBe(true);
  });

  test("records mutable and startup launch overrides by persisted leaf", async () => {
    const paseoHome = await createTempDir("paseo-config-overrides-", { cleanup: "manual" });
    roots.push(paseoHome);
    const config = loadConfig(paseoHome, {
      env: {
        PASEO_LISTEN: "127.0.0.1:7000",
        PASEO_PASSWORD: "secret",
        PASEO_RELAY_ENDPOINT: "relay.example.test:443",
        PASEO_TRUSTED_PROXIES: "true",
        PASEO_WEB_UI_ENABLED: "true",
        PASEO_LOG_FILE_PATH: "custom.log",
        PASEO_VOICE_LLM_PROVIDER: "codex",
      },
      cli: { relayUseTls: false },
    });

    expect(config.configReload?.overrideControlledPaths).toEqual([
      "daemon.auth.password",
      "daemon.listen",
      "daemon.relay.endpoint",
      "daemon.relay.useTls",
      "daemon.trustedProxies",
      "features.voiceMode.llm.provider",
      "features.webUi.enabled",
      "log.file.path",
    ]);
    expect(config.listen).toBe("127.0.0.1:7000");
    expect(config.trustedProxies).toBe(true);
    expect(config.log?.file?.path).toBe("custom.log");
    expect(config.voiceLlmProvider).toBe("codex");
  });

  test.each([
    {
      name: "local speech providers",
      providers: { dictation: "local", voiceStt: "local", voiceTts: "local" },
      expected: [
        "features.dictation.stt.model",
        "features.voiceMode.stt.model",
        "features.voiceMode.tts.model",
      ],
    },
    {
      name: "OpenAI speech providers",
      providers: { dictation: "openai", voiceStt: "openai", voiceTts: "openai" },
      expected: [
        "features.dictation.stt.apiKey",
        "features.dictation.stt.confidenceThreshold",
        "features.dictation.stt.model",
        "features.voiceMode.stt.apiKey",
        "features.voiceMode.stt.confidenceThreshold",
        "features.voiceMode.stt.model",
        // No tts.apiKey: the shared OPENAI_API_KEY is not sent to the custom TTS address.
        "features.voiceMode.tts.model",
        "features.voiceMode.tts.voice",
      ],
    },
    {
      name: "mixed local and OpenAI speech providers",
      providers: { dictation: "local", voiceStt: "openai", voiceTts: "local" },
      expected: [
        "features.dictation.stt.model",
        "features.voiceMode.stt.apiKey",
        "features.voiceMode.stt.confidenceThreshold",
        "features.voiceMode.stt.model",
        "features.voiceMode.tts.model",
      ],
    },
  ])("classifies speech overrides for $name", ({ providers, expected }) => {
    const config = resolveConfigFromPersisted(
      "/tmp/paseo-speech-override-classification",
      {
        version: 1,
        features: {
          dictation: { enabled: true, stt: { provider: providers.dictation } },
          voiceMode: {
            enabled: true,
            stt: { provider: providers.voiceStt },
            tts: {
              provider: providers.voiceTts,
              ...(providers.voiceTts === "openai" ? { baseUrl: "http://speech/v1" } : {}),
            },
          },
        },
      },
      {
        env: {
          OPENAI_API_KEY: "test-api-key",
          PASEO_DICTATION_LOCAL_STT_MODEL: "parakeet-tdt-0.6b-v2-int8",
          PASEO_VOICE_LOCAL_STT_MODEL: "parakeet-tdt-0.6b-v2-int8",
          PASEO_VOICE_LOCAL_TTS_MODEL: "kokoro-en-v0_19",
          STT_CONFIDENCE_THRESHOLD: "0.5",
          STT_MODEL: "whisper-1",
          TTS_MODEL: "tts-1",
          TTS_VOICE: "alloy",
        },
      },
    );

    expect(config.configReload?.overrideControlledPaths).toEqual(expected);
  });

  test("resolves bundled web UI path from source-tree modules", () => {
    const root = path.parse(process.cwd()).root;
    expect(
      resolveBundledWebUiDistDir({
        moduleUrl: pathToFileURL(
          path.join(root, "repo", "packages", "server", "src", "server", "config.ts"),
        ),
      }),
    ).toBe(path.join(root, "repo", "packages", "server", "dist", "server", "web-ui"));
  });

  test("resolves bundled web UI path from globally installed compiled modules", async () => {
    const packageRoot = await createTempDir("paseo-config-compiled-", { cleanup: "manual" });
    roots.push(packageRoot);
    await mkdir(path.join(packageRoot, "dist", "server", "web-ui"), { recursive: true });

    expect(
      resolveBundledWebUiDistDir({
        moduleUrl: pathToFileURL(path.join(packageRoot, "dist", "server", "server", "config.js")),
      }),
    ).toBe(path.join(packageRoot, "dist", "server", "web-ui"));
  });

  test("resolves packaged desktop web UI path from resources app-dist", async () => {
    const packageRoot = await createTempDir("paseo-config-packaged-", { cleanup: "manual" });
    roots.push(packageRoot);
    await mkdir(path.join(packageRoot, "app-dist"), { recursive: true });

    expect(
      resolveBundledWebUiDistDir({
        moduleUrl: pathToFileURL(
          path.join(
            packageRoot,
            "app.asar",
            "node_modules",
            "@getpaseo",
            "server",
            "dist",
            "server",
            "server",
            "config.js",
          ),
        ),
        resourcesPath: packageRoot,
      }),
    ).toBe(path.join(packageRoot, "app-dist"));
  });
});

test("loads private plugin registry settings through the configuration boundary", async () => {
  const home = await createTempDir("paseo-registry-config-", { cleanup: "manual" });
  try {
    const pluginRegistries = { "plugins.example.test": { authorization: "Bearer fixture" } };
    await writeFile(path.join(home, "config.json"), JSON.stringify({ pluginRegistries }));
    const config = loadConfig(home, {
      env: { PASEO_PLUGIN_REGISTRY: "https://plugins.example.test/internal" },
    });
    expect(config.pluginRegistryUrl).toBe("https://plugins.example.test/internal");
    expect(config.pluginRegistries).toEqual(pluginRegistries);
  } finally {
    await removeTempDir(home);
  }
});

describe("Amble Cloud computer speech default", () => {
  test("the resolved daemon config leaves local dictation off, so no model is downloaded at boot", async () => {
    const home = await createTempDir("paseo-config-cloud-speech-", { cleanup: "manual" });
    try {
      const persisted = loadPersistedConfig(home);
      const cloud = resolveConfigFromPersisted(home, persisted, {
        env: { LYRE_CLOUD_COMPUTER_ID: "computer-1" },
      });
      expect(cloud.speech?.providers.dictationStt.enabled).toBe(false);
      const ordinary = resolveConfigFromPersisted(home, persisted, { env: {} });
      expect(ordinary.speech?.providers.dictationStt.enabled).toBe(true);
    } finally {
      await removeTempDir(home);
    }
  });
});
