import { expect, test } from "vitest";
import { createExternalProcessEnv } from "../../../server/amble-env.js";
import {
  inspectWebRelease,
  installWebTool,
  runWebRelease,
  saveWebToken,
  inspectWebCliAuth,
  type WebReleaseEnvironment,
} from "./web-release.js";

interface EnvironmentOptions {
  installed?: string[];
  runResult?: { ok: boolean; stdout: string; stderr: string };
  native?: boolean;
  auth?: boolean;
}

function environment(files: Record<string, string>, options: EnvironmentOptions = {}) {
  const calls: {
    command: string;
    args: string[];
    cwd?: string;
    envOverlay?: Record<string, string | undefined>;
  }[] = [];
  const written: Record<string, string> = {};
  const env: WebReleaseEnvironment = {
    readTextFile: (path) => files[path] ?? written[path] ?? null,
    exists: (path) => path in files || path in written,
    join: (...parts) => parts.join("/"),
    async run(command, args, cwd, envOverlay) {
      calls.push({ command, args, cwd, ...(envOverlay ? { envOverlay } : {}) });
      if (args.includes("--version")) {
        const installed = options.installed ?? [];
        return installed.includes(command)
          ? { ok: true, stdout: "1.0.0", stderr: "" }
          : { ok: false, stdout: "", stderr: `${command} not found` };
      }
      if (cwd === "/host-home")
        return options.auth === false
          ? { ok: false, stdout: "", stderr: "sign in required" }
          : {
              ok: true,
              stdout:
                command === "vercel" ? "owner" : '{"id":"owner","email":"owner@example.test"}',
              stderr: "",
            };
      if (command === "railway" && args[0] === "status")
        return {
          ok: true,
          stdout: '{"id":"railway-project","name":"Website"}',
          stderr: "",
        };
      return options.runResult ?? { ok: true, stdout: "ok", stderr: "" };
    },
    ensureDir: () => {},
    writeTextFile: (path, content) => {
      written[path] = content;
    },
    writeStoreCredential: (cwd, fileName, content) => {
      written[`${cwd}/.amble/store/${fileName}`] = content;
    },
    ...(options.native ? { homeDir: "/host-home" } : {}),
  };
  return { env, calls, written };
}

test("reports config, CLI, link and token state per provider", async () => {
  const { env } = environment(
    {
      "/proj/vercel.json": "{}",
      "/proj/.vercel/project.json": "{}",
      "/proj/.amble/store/web-vercel-token": "token-123\n",
    },
    { installed: ["vercel"] },
  );
  const providers = await inspectWebRelease(env, "/proj");
  const vercel = providers.find((provider) => provider.id === "vercel");
  expect(vercel).toMatchObject({
    configured: true,
    cliInstalled: true,
    linked: true,
    tokenSaved: true,
    canDeploy: true,
    nextStep: null,
  });
  const replit = providers.find((provider) => provider.id === "replit");
  expect(replit).toMatchObject({ canDeploy: false, installRecipeId: null });
  expect(replit?.nextStep).toContain("Replit");
});

test("offers a CLI install recipe when the tool is missing", async () => {
  const { env } = environment({});
  const providers = await inspectWebRelease(env, "/proj");
  const netlify = providers.find((provider) => provider.id === "netlify");
  expect(netlify).toMatchObject({
    cliInstalled: false,
    installRecipeId: "web-netlify-npm",
    canDeploy: false,
  });
  expect(netlify?.nextStep).toContain("Install");
});

test("saves a provider token under .amble/store and rejects invalid input", () => {
  const { env, written } = environment({});
  const saved = saveWebToken(env, { cwd: "/proj", provider: "vercel", token: "abc123" });
  expect(saved.status).toBe("saved");
  expect(written["/proj/.amble/store/web-vercel-token"]).toBe("abc123\n");

  expect(saveWebToken(env, { cwd: "/proj", provider: "vercel", token: "  " }).status).toBe(
    "invalid",
  );
  expect(
    saveWebToken(env, { cwd: "/proj", provider: "vercel", token: "line one\nline two" }).status,
  ).toBe("invalid");
});

test("installs only the declared recipe for the provider", async () => {
  const { env, calls } = environment({});
  const result = await installWebTool(env, {
    cwd: "/proj",
    provider: "railway",
    recipeId: "web-railway-npm",
  });
  expect(result.status).toBe("completed");
  expect(calls[0]).toEqual({
    command: "npm",
    args: ["install", "--global", "@railway/cli"],
    cwd: "/proj",
  });

  const refused = await installWebTool(env, {
    cwd: "/proj",
    provider: "railway",
    recipeId: "web-vercel-npm",
  });
  expect(refused.status).toBe("failed");
  expect(calls).toHaveLength(1);
});

test("deploys with the provider CLI and reports the URL", async () => {
  const { env, calls } = environment(
    { "/proj/.amble/store/web-vercel-token": "token-123\n" },
    { runResult: { ok: true, stdout: "Production: https://demo.vercel.app\n", stderr: "" } },
  );
  const result = await runWebRelease(env, { cwd: "/proj", provider: "vercel" });
  expect(result.ok).toBe(true);
  expect(result.url).toBe("https://demo.vercel.app");
  expect(calls[0]).toEqual({
    command: "vercel",
    args: ["deploy", "--prod", "--yes"],
    cwd: "/proj",
    envOverlay: { VERCEL_TOKEN: "token-123" },
  });
});

test("refuses to deploy without a saved token or without a CLI", async () => {
  const { env, calls } = environment({});
  await expect(runWebRelease(env, { cwd: "/proj", provider: "netlify" })).rejects.toThrowError(
    /token/,
  );
  expect(calls).toHaveLength(0);
});

test("Replit is guided, not deployed from the host", async () => {
  const { env } = environment({});
  await expect(runWebRelease(env, { cwd: "/proj", provider: "replit" })).rejects.toThrowError(
    /Replit/,
  );
});

test.each(["vercel", "netlify", "railway"] as const)(
  "%s recognizes the CLI account and publishes without a pasted token",
  async (provider) => {
    const { env, calls } = environment(
      {
        "/proj/.vercel/project.json": '{"projectId":"project","orgId":"team"}',
        "/proj/.netlify/state.json": '{"siteId":"site"}',
      },
      {
        native: true,
        installed: [provider],
        runResult: {
          ok: true,
          stdout: "https://app.example.test",
          stderr: "",
        },
      },
    );
    const status = (await inspectWebRelease(env, "/proj", { cliConnection: true })).find(
      (item) => item.id === provider,
    );
    expect(status).toMatchObject({ tokenSaved: false, cliAuth: "authenticated", canDeploy: true });
    const result = await runWebRelease(env, { cwd: "/proj", provider, useCliConnection: true });
    expect(result).toMatchObject({ ok: true, url: "https://app.example.test" });
    const publish = calls.at(-1)!;
    expect(publish.cwd).toBe("/proj");
    for (const key of ["VERCEL_TOKEN", "NETLIFY_AUTH_TOKEN", "RAILWAY_TOKEN", "RAILWAY_API_TOKEN"])
      expect(publish.envOverlay).toHaveProperty(key, undefined);
    expect(calls.some((call) => call.cwd === "/host-home")).toBe(true);
  },
);

test("older clients keep token-only readiness and never probe a global account", async () => {
  const { env, calls } = environment({}, { native: true, installed: ["vercel"] });
  const status = (await inspectWebRelease(env, "/proj"))[0];
  expect(status.canDeploy).toBe(false);
  expect(status).not.toHaveProperty("cliAuth");
  expect(calls.every((call) => call.args[0] === "--version")).toBe(true);
});

test("an expired CLI account never silently falls back to a different saved token", async () => {
  const { env, calls } = environment(
    { "/proj/.amble/store/web-vercel-token": "old-token" },
    { native: true, auth: false },
  );
  await expect(
    runWebRelease(env, { cwd: "/proj", provider: "vercel", useCliConnection: true }),
  ).rejects.toThrow(/could not be verified/);
  expect(calls.every((call) => call.args[0] !== "deploy")).toBe(true);
});

test("CLI account publication requires an explicit project link", async () => {
  const { env, calls } = environment({}, { native: true, installed: ["vercel"] });
  await expect(
    runWebRelease(env, { cwd: "/proj", provider: "vercel", useCliConnection: true }),
  ).rejects.toThrow(/Choose.*project/);
  expect(calls.every((call) => call.args[0] !== "deploy")).toBe(true);
});

test("revocation after the account probe prevents publishing", async () => {
  const { env, calls } = environment(
    { "/proj/.vercel/project.json": "{}" },
    { native: true, installed: ["vercel"] },
  );
  await expect(
    runWebRelease(env, {
      cwd: "/proj",
      provider: "vercel",
      useCliConnection: true,
      authorize: () => false,
    }),
  ).rejects.toThrow(/access changed/);
  expect(calls.every((call) => call.args[0] !== "deploy")).toBe(true);
});

test("malformed auth results and timed-out probes remain unknown", async () => {
  const { env } = environment({}, { native: true });
  env.run = async () => ({ ok: true, stdout: "not-json", stderr: "" });
  expect(await inspectWebCliAuth(env, "netlify")).toBe("unknown");
  env.run = async () => ({ ok: false, stdout: "", stderr: "", errorCode: "ETIMEDOUT" });
  expect(await inspectWebCliAuth(env, "vercel")).toBe("unknown");
});

test("clients that name no catalog receive only the original providers", async () => {
  const { env } = environment({});
  const ids = async (catalog?: number) =>
    (await inspectWebRelease(env, "/proj", { catalog })).map((provider) => provider.id);
  expect(await ids()).toEqual(["vercel", "netlify", "railway", "replit"]);
  expect(await ids(2)).toEqual([
    "vercel",
    "netlify",
    "railway",
    "replit",
    "cloudflare",
    "fly",
    "surge",
  ]);
});

const hosted = {
  cloudflare: {
    cli: "wrangler",
    variable: "CLOUDFLARE_API_TOKEN",
    files: { "/proj/wrangler.toml": 'name = "site"\npages_build_output_dir = "./dist"\n' },
    args: ["pages", "deploy", "./dist", "--project-name=site"],
  },
  fly: {
    cli: "flyctl",
    variable: "FLY_API_TOKEN",
    files: { "/proj/fly.toml": 'app = "site"\n' },
    args: ["deploy", "--remote-only"],
  },
  surge: {
    cli: "surge",
    variable: "SURGE_TOKEN",
    files: { "/proj/dist/CNAME": "site.surge.sh\n", "/proj/dist/index.html": "<p>" },
    args: ["./dist", "site.surge.sh"],
  },
} as const;

test.each(["cloudflare", "fly", "surge"] as const)(
  "%s deploys with host-built arguments and passes the token only through the environment",
  async (provider) => {
    const expected = hosted[provider];
    const { env, calls } = environment({
      ...expected.files,
      [`/proj/.amble/store/web-${provider}-token`]: "secret-token\n",
    });
    env.realPath = (path) => path;
    // Fly's builder receives the folder, so saved keys must be excluded.
    const ignore = ".amble\n.amble/\n";
    const read = env.readTextFile;
    env.readTextFile = (path) => (path === "/proj/.dockerignore" ? ignore : read(path));
    await runWebRelease(env, { cwd: "/proj", provider });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ command: expected.cli, args: expected.args, cwd: "/proj" });
    expect(calls[0]!.envOverlay?.[expected.variable]).toBe("secret-token");
    expect(JSON.stringify(calls[0]!.args)).not.toContain("secret-token");
    if (provider === "fly") expect(calls[0]!.envOverlay).toHaveProperty("FLY_ACCESS_TOKEN");
  },
);

test.each(["cloudflare", "fly", "surge"] as const)(
  "%s refuses to deploy a project that names no destination",
  async (provider) => {
    const { env, calls } = environment({
      [`/proj/.amble/store/web-${provider}-token`]: "secret-token",
    });
    env.realPath = (path) => path;
    await expect(runWebRelease(env, { cwd: "/proj", provider })).rejects.toMatchObject({
      code: "STORE_SUBMISSION_NOT_READY",
    });
    expect(calls).toHaveLength(0);
  },
);

test.each([".", "./", "..", "../../other", "/etc", ".amble", "link"])(
  "never uploads the folder %j",
  async (folder) => {
    const { env, calls } = environment({
      "/proj/wrangler.jsonc": `{ // site\n "name": "site", "pages_build_output_dir": "${folder}", }`,
      "/proj/.amble/store/web-cloudflare-token": "secret-token",
    });
    // "link" is a junction out of the project.
    env.realPath = (path) => (path === "/proj/link" ? "/elsewhere" : path);
    await expect(runWebRelease(env, { cwd: "/proj", provider: "cloudflare" })).rejects.toThrow(
      /inside the project/,
    );
    expect(calls).toHaveLength(0);
  },
);

test("a Cloudflare Worker needs something to deploy before it is ready", async () => {
  const files: Record<string, string> = {
    "/proj/wrangler.toml": 'name = "site"\n',
    "/proj/.amble/store/web-cloudflare-token": "secret-token",
  };
  const { env, calls } = environment(files);
  await expect(runWebRelease(env, { cwd: "/proj", provider: "cloudflare" })).rejects.toThrow(
    /Set "main"/,
  );
  files["/proj/wrangler.toml"] = 'name = "site"\nmain = "src/index.ts"\n';
  await runWebRelease(env, { cwd: "/proj", provider: "cloudflare" });
  expect(calls.map((call) => call.args)).toEqual([["deploy"]]);
});

test("Fly.io refuses to send saved keys to its builder", async () => {
  const { env, calls } = environment({
    "/proj/fly.toml": 'app = "site"\n',
    "/proj/.amble/store": "",
    "/proj/.amble/store/web-fly-token": "secret-token",
  });
  await expect(runWebRelease(env, { cwd: "/proj", provider: "fly" })).rejects.toThrow(
    /\.dockerignore/,
  );
  expect(calls).toHaveLength(0);
});

test("a Fly.io deploy token keeps its FlyV1 prefix; other spaces are refused", () => {
  const { env, written } = environment({});
  expect(saveWebToken(env, { cwd: "/proj", provider: "fly", token: "FlyV1 fm2_abc" }).status).toBe(
    "saved",
  );
  expect(written["/proj/.amble/store/web-fly-token"]).toBe("FlyV1 fm2_abc\n");
  expect(saveWebToken(env, { cwd: "/proj", provider: "fly", token: "FlyV1 a b" }).status).toBe(
    "invalid",
  );
  expect(saveWebToken(env, { cwd: "/proj", provider: "surge", token: "a b" }).status).toBe(
    "invalid",
  );
});

test("install recipes are closed and Fly.io is offered only on macOS with Homebrew", async () => {
  const { env, calls } = environment({});
  env.platform = "linux";
  const linux = await inspectWebRelease(env, "/proj", { catalog: 2 });
  expect(linux.find((item) => item.id === "fly")?.installRecipeId).toBeNull();
  expect(
    await installWebTool(env, { cwd: "/proj", provider: "fly", recipeId: "web-fly-brew" }),
  ).toMatchObject({ status: "failed" });
  expect(calls.some((call) => call.command === "brew")).toBe(false);

  for (const [provider, recipeId, command, args] of [
    ["cloudflare", "web-cloudflare-npm", "npm", ["install", "--global", "wrangler"]],
    ["surge", "web-surge-npm", "npm", ["install", "--global", "surge"]],
    ["fly", "web-fly-brew", "brew", ["install", "flyctl"]],
  ] as const) {
    env.platform = "darwin";
    await installWebTool(env, { cwd: "/proj", provider, recipeId });
    expect(calls.at(-1)).toMatchObject({ command, args });
  }
});

test("web CLI installation uses the host-owned directory", async () => {
  const { env, calls } = environment({}, { native: true });
  await installWebTool(env, { cwd: "/proj", provider: "vercel", recipeId: "web-vercel-npm" });
  expect(calls[0].cwd).toBe("/host-home");
});

test.runIf(process.platform === "win32").each(["vercel", "netlify", "railway"] as const)(
  "%s native identity cannot use mixed-case ambient tokens or fall back to a saved token",
  async (provider) => {
    const { env, calls } = environment(
      {
        [`/proj/.amble/store/web-${provider}-token`]: "saved-other-identity",
        "/proj/.vercel/project.json": "{}",
        "/proj/.netlify/state.json": "{}",
      },
      { native: true, installed: [provider] },
    );
    const ambient = {
      vercel_token: "ambient",
      NeTlIfY_Auth_Token: "ambient",
      railway_token: "ambient",
      rAiLwAy_ApI_tOkEn: "ambient",
      KEEP: "ordinary",
    };
    env.run = async (command, args, cwd, overlay) => {
      calls.push({ command, args, cwd, envOverlay: overlay });
      const child = createExternalProcessEnv(ambient, overlay ?? {});
      expect(child.KEEP).toBe("ordinary");
      expect(
        Object.keys(child).filter((key) =>
          /^(vercel_token|netlify_auth_token|railway(_api)?_token)$/i.test(key),
        ),
      ).toEqual([]);
      return { ok: false, stdout: "", stderr: "No saved CLI account" };
    };
    await expect(
      runWebRelease(env, { cwd: "/proj", provider, useCliConnection: true }),
    ).rejects.toThrow(/could not be verified/);
    expect(calls).toHaveLength(1);
    expect(calls[0].cwd).toBe("/host-home");
  },
);
