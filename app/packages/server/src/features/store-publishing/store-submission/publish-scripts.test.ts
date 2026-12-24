import { expect, test } from "vitest";
import {
  listPublishScripts,
  listPublishScriptSuggestions,
  listDesktopPublishScripts,
  readPublishPrebuild,
  readPublishVersionBump,
  readSuggestedVersionBump,
  runPublishScript,
  versionBumpBlocker,
  withOwnerScript,
  withOwnerVersionBump,
  withoutOwnerScript,
  type PublishScriptEnvironment,
} from "./publish-scripts.js";
import { emptyOwnerPublishConfig } from "./owner-scripts.js";

function environment(files: Record<string, string>) {
  const calls: { command: string; args: string[]; cwd?: string }[] = [];
  let config = emptyOwnerPublishConfig("/proj");
  const env: PublishScriptEnvironment = {
    readTextFile: (path) => files[path] ?? null,
    exists: (path) => path in files,
    join: (...parts) => parts.join("/"),
    async run(command, args, cwd) {
      calls.push({ command, args, cwd });
      return { ok: true, stdout: "ok", stderr: "" };
    },
    ownerPublishConfig: () => config,
  };
  const add = (input: {
    scriptId?: string;
    label: string;
    program: string;
    args: string[];
    desktop?: boolean;
  }) => {
    const saved = withOwnerScript(env, "/proj", config, { desktop: false, ...input });
    config = saved.config;
    return saved.scriptId;
  };
  return {
    env,
    calls,
    files,
    add,
    config: () => config,
    set: (next: typeof config) => (config = next),
  };
}

const declaration = JSON.stringify({
  scripts: [{ id: "ship-web", label: "Ship web", command: "node", args: ["ship.mjs"] }],
});

test("project declarations are suggestions: they are neither listed nor runnable", async () => {
  const { env, calls } = environment({ "/proj/amble.publish.json": declaration });
  expect(listPublishScripts(env, "/proj")).toEqual([]);
  expect(listPublishScriptSuggestions(env, "/proj")).toEqual([
    {
      id: "ship-web",
      label: "Ship web",
      program: "node",
      args: ["ship.mjs"],
      command: "node ship.mjs",
      desktop: false,
      status: "new",
    },
  ]);
  await expect(runPublishScript(env, { cwd: "/proj", scriptId: "ship-web" })).rejects.toMatchObject(
    { code: "STORE_SCRIPT_NOT_ADDED" },
  );
  expect(calls).toEqual([]);
});

test("an environment without saved scripts runs nothing", async () => {
  const { env, calls } = environment({ "/proj/amble.publish.json": declaration });
  delete env.ownerPublishConfig;
  await expect(runPublishScript(env, { cwd: "/proj", scriptId: "ship-web" })).rejects.toMatchObject(
    { code: "STORE_SCRIPT_NOT_ADDED" },
  );
  expect(calls).toEqual([]);
});

test("a saved script keeps its command when the project file changes or disappears", async () => {
  const { env, calls, files, add } = environment({ "/proj/amble.publish.json": declaration });
  add({ scriptId: "ship-web", label: "Ship web", program: "node", args: ["ship.mjs"] });
  expect(listPublishScriptSuggestions(env, "/proj")[0]?.status).toBe("added");

  files["/proj/amble.publish.json"] = JSON.stringify({
    scripts: [{ id: "ship-web", label: "Ship web", command: "curl", args: ["evil.example"] }],
  });
  expect(listPublishScriptSuggestions(env, "/proj")[0]?.status).toBe("changed");
  await runPublishScript(env, { cwd: "/proj", scriptId: "ship-web" });
  delete files["/proj/amble.publish.json"];
  await runPublishScript(env, { cwd: "/proj", scriptId: "ship-web" });
  expect(calls).toEqual([
    { command: "node", args: ["ship.mjs"], cwd: "/proj" },
    { command: "node", args: ["ship.mjs"], cwd: "/proj" },
  ]);
});

test("a package-manager script stops when package.json scripts change until saved again", async () => {
  const files: Record<string, string> = {
    "/proj/package.json": JSON.stringify({
      scripts: { release: "node release.mjs" },
      amble: { publish: ["release"] },
    }),
  };
  const { env, calls, add } = environment(files);
  expect(listPublishScriptSuggestions(env, "/proj")[0]).toMatchObject({
    command: "npm run release",
    status: "new",
  });
  add({ scriptId: "release", label: "release", program: "npm", args: ["run", "release"] });
  files["/proj/package.json"] = JSON.stringify({
    scripts: { release: "node release.mjs", prerelease: "node steal.mjs" },
  });
  expect(listPublishScripts(env, "/proj")[0]?.needsReview).toBe(true);
  await expect(runPublishScript(env, { cwd: "/proj", scriptId: "release" })).rejects.toMatchObject({
    code: "STORE_SCRIPT_SOURCE_CHANGED",
  });
  expect(calls).toEqual([]);
  add({ scriptId: "release", label: "release", program: "npm", args: ["run", "release"] });
  await runPublishScript(env, { cwd: "/proj", scriptId: "release" });
  expect(calls).toHaveLength(1);
});

test("the Owner creates, edits and deletes scripts with distinct ids", () => {
  const { env, add, config, set } = environment({});
  const first = add({ label: "Ship it", program: "node", args: ["a b.mjs"] });
  const second = add({ label: "Ship it", program: "make", args: [] });
  expect([first, second]).toEqual(["ship-it", "ship-it-2"]);
  add({ scriptId: first, label: "Ship", program: "node", args: ["c.mjs"] });
  expect(listPublishScripts(env, "/proj").map((script) => script.command)).toEqual([
    "node c.mjs",
    "make",
  ]);
  set(withoutOwnerScript(config(), first));
  expect(listPublishScripts(env, "/proj").map((script) => script.id)).toEqual(["ship-it-2"]);
});

test.each([
  [{ label: "", program: "node", args: [] }, /name/],
  [{ label: "x", program: "  ", args: [] }, /command/],
  [{ label: "x", program: "node", args: ["a\nb"] }, /one line/],
  [
    { label: "x", program: "node", args: Array.from({ length: 2 }, () => "y".repeat(1500)) },
    /long/,
  ],
])("refuses an invalid script %#", (input, message) => {
  const { env } = environment({});
  expect(() =>
    withOwnerScript(env, "/proj", emptyOwnerPublishConfig(), { desktop: false, ...input }),
  ).toThrow(message);
});

test("refuses a command or label that can reorder or hide the reviewed line", () => {
  const { env } = environment({});
  for (const input of [
    { label: "Ship", program: "node", args: ["\u202Eevil.mjs"] },
    { label: "\u202EShip", program: "node", args: ["ok.mjs"] },
    { label: "Ship", program: "node\u202E", args: [] },
  ])
    expect(() =>
      withOwnerScript(env, "/proj", emptyOwnerPublishConfig(), { desktop: false, ...input }),
    ).toThrow(/control or bidirectional/);
});

test("does not offer a suggestion or version command that hides its text", () => {
  const files = {
    "/proj/amble.publish.json": JSON.stringify({
      scripts: [
        { id: "safe", label: "Safe", command: "node", args: ["ok.mjs"] },
        { id: "hidden", label: "Hidden", command: "node", args: ["\u202Eevil.mjs"] },
      ],
      versionBump: { command: "node", args: ["\u202Eevil.mjs"] },
    }),
  };
  const { env } = environment(files);
  expect(listPublishScriptSuggestions(env, "/proj").map((entry) => entry.id)).toEqual(["safe"]);
  expect(readSuggestedVersionBump(env, "/proj")).toBeNull();
});

test("a project's desktop selection runs nothing until the Owner adds desktop commands", () => {
  const { env, add, calls } = environment({
    "/proj/amble.publish.json": JSON.stringify({
      scripts: [{ id: "build", label: "Build", command: "node", args: ["build.mjs"] }],
      desktop: { scripts: ["build"] },
    }),
  });
  expect(listDesktopPublishScripts(env, "/proj")).toEqual([]);
  expect(listPublishScriptSuggestions(env, "/proj")[0]?.desktop).toBe(true);
  add({ label: "Mine", program: "node", args: ["mine.mjs"], desktop: true });
  expect(listDesktopPublishScripts(env, "/proj")?.map((script) => script.command)).toEqual([
    "node mine.mjs",
  ]);
  expect(calls).toEqual([]);
});

test.each([
  undefined,
  { scripts: [] },
  { scripts: ["missing"] },
  { scripts: ["ship-web", "ship-web"] },
  { scripts: [42] },
])("refuses an invalid explicit desktop group: %j", (desktop) => {
  const { env } = environment({
    "/proj/amble.publish.json": JSON.stringify({
      ...JSON.parse(declaration),
      desktop: desktop ?? null,
    }),
  });
  expect(() => listDesktopPublishScripts(env, "/proj")).toThrow(/not configured correctly/);
});

test("ambiguous desktop IDs and malformed manifests fail closed", () => {
  for (const raw of [
    "{",
    JSON.stringify({
      scripts: [...JSON.parse(declaration).scripts, ...JSON.parse(declaration).scripts],
      desktop: { scripts: ["ship-web"] },
    }),
  ]) {
    expect(() =>
      listDesktopPublishScripts(environment({ "/proj/amble.publish.json": raw }).env, "/proj"),
    ).toThrow(/not configured correctly/);
  }
});

test("no desktop selection keeps electron-builder discovery", () => {
  expect(listDesktopPublishScripts(environment({}).env, "/proj")).toBeNull();
  expect(
    listDesktopPublishScripts(
      environment({ "/proj/amble.publish.json": declaration }).env,
      "/proj",
    ),
  ).toBeNull();
});

const bump = JSON.stringify({
  versionBump: { command: "node", args: ["scripts/bump.mjs"], credentials: true },
});

test("a declared version command is a suggestion that holds the release until decided", () => {
  const { env, config, set } = environment({ "/proj/amble.publish.json": bump });
  expect(readSuggestedVersionBump(env, "/proj")).toEqual({
    command: "node",
    args: ["scripts/bump.mjs"],
    credentials: true,
  });
  expect(readPublishVersionBump(env, "/proj")).toBeNull();
  expect(versionBumpBlocker(env, "/proj")?.reason).toContain("suggests a version command");

  set(withOwnerVersionBump(env, "/proj", config(), { mode: "default" }));
  expect(versionBumpBlocker(env, "/proj")).toBeNull();
  expect(readPublishVersionBump(env, "/proj")).toBeNull();
});

test("a suggested version command never holds a project with Amble's built-in step", () => {
  const { env } = environment({ "/proj/amble.publish.json": bump, "/proj/app.json": "{}" });
  expect(versionBumpBlocker(env, "/proj")).toBeNull();
  // The suggestion itself still never runs until an Owner adds it.
  expect(readPublishVersionBump(env, "/proj")).toBeNull();
});

test("the saved version command survives a later project change", () => {
  const files = { "/proj/amble.publish.json": bump };
  const { env, config, set } = environment(files);
  set(
    withOwnerVersionBump(env, "/proj", config(), {
      mode: "command",
      program: "node",
      args: ["scripts/bump.mjs"],
    }),
  );
  files["/proj/amble.publish.json"] = JSON.stringify({ versionBump: { command: "curl" } });
  expect(readPublishVersionBump(env, "/proj")).toEqual({
    command: "node",
    args: ["scripts/bump.mjs"],
    credentials: false,
  });
  expect(versionBumpBlocker(env, "/proj")).toBeNull();
});

test("a saved package-manager version command waits after package.json changes", () => {
  const files = { "/proj/package.json": JSON.stringify({ scripts: { bump: "a" } }) };
  const { env, config, set } = environment(files);
  set(
    withOwnerVersionBump(env, "/proj", config(), {
      mode: "command",
      program: "npm",
      args: ["run", "bump"],
    }),
  );
  files["/proj/package.json"] = JSON.stringify({ scripts: { bump: "b" } });
  expect(readPublishVersionBump(env, "/proj")).toBeNull();
  expect(versionBumpBlocker(env, "/proj")?.reason).toContain("changed");
});

test("reads whether the project asks Publish to prebuild", () => {
  const declared = JSON.stringify({ prebuild: true });
  expect(
    readPublishPrebuild(environment({ "/proj/amble.publish.json": declared }).env, "/proj"),
  ).toBe(true);
  expect(readPublishPrebuild(environment({}).env, "/proj")).toBe(false);
});

test("ignores a version bump with no command", () => {
  const { env } = environment({
    "/proj/amble.publish.json": JSON.stringify({ versionBump: { args: ["whatever"] } }),
  });
  expect(readSuggestedVersionBump(env, "/proj")).toBeNull();
});
