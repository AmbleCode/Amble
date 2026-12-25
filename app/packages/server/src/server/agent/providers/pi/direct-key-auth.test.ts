import { link, mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { preparePiDirectKeyAuth } from "./direct-key-auth.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const created: string[] = [];
afterEach(async () => {
  for (const path of created.splice(0)) await removeTempDir(path);
});

test("named Pi key takes priority through isolated auth without changing global Pi auth or resources", async () => {
  const base = await createTempDir("amble-pi-base-", { cleanup: "manual" });
  created.push(base);
  await mkdir(join(base, "extensions"));
  await writeFile(join(base, "settings.json"), '{"theme":"dark"}');
  await writeFile(join(base, "auth.json"), '{"groq":{"type":"api_key","key":"other-secret"}}');
  const result = await preparePiDirectKeyAuth({
    PI_CODING_AGENT_DIR: base,
    AMBLE_DIRECT_PI_PROVIDER: "groq",
    AMBLE_DIRECT_PI_KEY_ENV: "GROQ_API_KEY",
    GROQ_API_KEY: "amble-secret",
  });
  const isolated = result.env.PI_CODING_AGENT_DIR;
  expect(isolated).not.toBe(base);
  expect(result.env.PI_CODING_AGENT_SESSION_DIR).toBe(join(base, "sessions"));
  expect(JSON.parse(await readFile(join(isolated, "auth.json"), "utf8"))).toEqual({
    groq: { type: "api_key", key: "GROQ_API_KEY" },
  });
  expect(await readFile(join(isolated, "settings.json"), "utf8")).toBe('{"theme":"dark"}');
  expect(await readFile(join(base, "auth.json"), "utf8")).toContain("other-secret");
  expect(await readFile(join(isolated, "auth.json"), "utf8")).not.toContain("amble-secret");
  await result.cleanup();
  await expect(readFile(join(isolated, "auth.json"))).rejects.toThrow();
});

test("OpenRouter routing isolates Pi models.json while keeping existing providers and settings", async () => {
  const base = await createTempDir("amble-pi-base-", { cleanup: "manual" });
  created.push(base);
  await writeFile(join(base, "settings.json"), '{"theme":"dark"}');
  await writeFile(
    join(base, "models.json"),
    JSON.stringify({
      providers: {
        ollama: { baseUrl: "http://localhost:11434/v1", models: [{ id: "llama" }] },
        openrouter: { headers: { "x-keep": "yes" } },
      },
    }),
  );
  const result = await preparePiDirectKeyAuth({
    PI_CODING_AGENT_DIR: base,
    AMBLE_DIRECT_PI_PROVIDER: "openrouter",
    AMBLE_DIRECT_PI_KEY_ENV: "OPENROUTER_API_KEY",
    OPENROUTER_API_KEY: "secret",
    AMBLE_OPENROUTER_ROUTING: JSON.stringify({
      sort: "price",
      data_collection: "deny",
      models: { "openrouter/anthropic/claude-sonnet-4.5": { only: ["amazon-bedrock"] } },
    }),
  });
  const isolated = result.env.PI_CODING_AGENT_DIR;
  expect(isolated).not.toBe(base);
  expect(JSON.parse(await readFile(join(isolated, "models.json"), "utf8"))).toEqual({
    providers: {
      ollama: { baseUrl: "http://localhost:11434/v1", models: [{ id: "llama" }] },
      openrouter: {
        headers: { "x-keep": "yes" },
        compat: {
          openRouterRouting: { sort: "price", data_collection: "deny" },
        },
        modelOverrides: {
          "anthropic/claude-sonnet-4.5": {
            compat: {
              openRouterRouting: {
                sort: "price",
                data_collection: "deny",
                only: ["amazon-bedrock"],
              },
            },
          },
        },
      },
    },
  });
  await result.cleanup();

  const routingOnly = await preparePiDirectKeyAuth({
    PI_CODING_AGENT_DIR: base,
    AMBLE_OPENROUTER_ROUTING: JSON.stringify({ data_collection: "deny" }),
  });
  expect(routingOnly.env.PI_CODING_AGENT_DIR).not.toBe(base);
  await expect(readFile(join(routingOnly.env.PI_CODING_AGENT_DIR, "auth.json"))).rejects.toThrow();
  expect(
    JSON.parse(await readFile(join(routingOnly.env.PI_CODING_AGENT_DIR, "models.json"), "utf8"))
      .providers.openrouter.compat.openRouterRouting,
  ).toEqual({ data_collection: "deny" });
  await routingOnly.cleanup();
});

test("Windows-style file symlink denial uses a hard link and failed linking cleans up", async () => {
  const base = await createTempDir("amble-pi-base-", { cleanup: "manual" });
  created.push(base);
  await writeFile(join(base, "settings.json"), '{"theme":"dark"}');
  const env = {
    PI_CODING_AGENT_DIR: base,
    AMBLE_DIRECT_PI_PROVIDER: "groq",
    AMBLE_DIRECT_PI_KEY_ENV: "GROQ_API_KEY",
    GROQ_API_KEY: "private",
  };
  const symlinkDenied = vi.fn(async (from: string, to: string, type?: string) => {
    if (type === "file") throw new Error("symlink denied");
    return symlink(from, to, type as "dir");
  });
  const hardlink = vi.fn(link);
  const isolated = await preparePiDirectKeyAuth(env, {
    symlink: symlinkDenied as typeof symlink,
    link: hardlink,
  });
  expect(hardlink).toHaveBeenCalledOnce();
  expect(await readFile(join(isolated.env.PI_CODING_AGENT_DIR, "settings.json"), "utf8")).toBe(
    '{"theme":"dark"}',
  );
  await isolated.cleanup();

  let failedDir = "";
  await expect(
    preparePiDirectKeyAuth(env, {
      symlink: symlinkDenied as typeof symlink,
      link: async (_from, to) => {
        failedDir = dirname(to);
        throw new Error("link denied");
      },
    }),
  ).rejects.toThrow("link denied");
  expect(failedDir).not.toBe("");
  await expect(readFile(join(failedDir, "auth.json"))).rejects.toThrow();
  await expect(
    preparePiDirectKeyAuth({
      ...env,
      GROQ_API_KEY: "",
    }),
  ).rejects.toThrow("Named Pi provider key is unavailable.");
});
