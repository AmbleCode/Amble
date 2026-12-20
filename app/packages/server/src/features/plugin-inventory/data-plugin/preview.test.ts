// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.

import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DataPluginError, parseGithubPluginUrl, previewDataPlugin } from "./index.js";

const COMMIT = "0123456789abcdef0123456789abcdef01234567";

function errorCode(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    if (!(error instanceof DataPluginError)) throw error;
    return error.code;
  }
  throw new Error("Expected DataPluginError");
}

describe("previewDataPlugin", () => {
  it("accepts a valid manifest with a remote HTTPS MCP server and a skill", () => {
    const skill = "---\nname: helper\ndescription: Helper skill\n---\n\n# Helper\n";
    const result = previewDataPlugin({
      commit: COMMIT,
      files: {
        "plugin.json": JSON.stringify({
          name: "demo-plugin",
          description: "A data-only plugin",
          version: "1.2.3",
          skills: ["skills/helper/SKILL.md"],
          mcp: [{ name: "search", url: "https://mcp.example.com/mcp" }],
        }),
        "skills/helper/SKILL.md": skill,
        "README.md": "# ignored",
      },
    });
    expect(result).toEqual({
      commit: COMMIT,
      manifest: { name: "demo-plugin", description: "A data-only plugin", version: "1.2.3" },
      accepted: {
        mcpServers: [{ name: "search", url: "https://mcp.example.com/mcp" }],
        skills: [
          {
            path: "skills/helper/SKILL.md",
            content: skill,
            bytes: Buffer.byteLength(skill, "utf8"),
          },
        ],
      },
      skipped: [],
    });
  });

  it("discovers skills/*/SKILL.md when plugin.json does not list skills", () => {
    const result = previewDataPlugin({
      commit: COMMIT,
      files: {
        "plugin.json": JSON.stringify({ name: "discover", version: "1.0.0" }),
        "skills/beta/SKILL.md": "# Beta",
        "skills/alpha/SKILL.md": "# Alpha",
        "skills/nested/deep/SKILL.md": "# Deep",
      },
    });
    expect(result.accepted.skills.map((skill) => skill.path)).toEqual([
      "skills/alpha/SKILL.md",
      "skills/beta/SKILL.md",
    ]);
  });

  it("skips http, local, credentialed, and stdio MCP entries with reasons", () => {
    const result = previewDataPlugin({
      commit: COMMIT,
      files: {
        "plugin.json": JSON.stringify({
          name: "mcp-checks",
          version: "1.0.0",
          mcp: [
            { name: "secure", url: "https://mcp.example.com/mcp" },
            { name: "insecure", url: "http://mcp.example.com/mcp" },
            { name: "local", url: "https://localhost:3000/mcp" },
            { name: "private", url: "https://192.168.1.10/mcp" },
            { name: "credentialed", url: "https://user:secret@mcp.example.com/mcp" },
            { name: "local-stdio", command: "node", args: ["server.js"], env: { TOKEN: "x" } },
            {
              name: "with-headers",
              url: "https://mcp.example.com/mcp",
              headers: { Authorization: "Bearer x" },
            },
          ],
        }),
      },
    });
    expect(result.accepted.mcpServers).toEqual([
      { name: "secure", url: "https://mcp.example.com/mcp" },
    ]);
    expect(result.skipped).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ part: "mcp[insecure]", reason: expect.stringMatching(/https/i) }),
        expect.objectContaining({
          part: "mcp[local]",
          reason: expect.stringMatching(/remote public host|local/i),
        }),
        expect.objectContaining({
          part: "mcp[private]",
          reason: expect.stringMatching(/remote public host|local|private/i),
        }),
        expect.objectContaining({
          part: "mcp[credentialed]",
          reason: expect.stringMatching(/credential/i),
        }),
        expect.objectContaining({
          part: "mcp[local-stdio]",
          reason: expect.stringMatching(/local\/stdio/i),
        }),
        expect.objectContaining({
          part: "mcp[with-headers]",
          reason: expect.stringMatching(/header|credential/i),
        }),
      ]),
    );
    expect(result.skipped).toHaveLength(6);
  });

  it("skips executable and unknown top-level parts instead of dropping them", () => {
    const result = previewDataPlugin({
      commit: COMMIT,
      files: {
        "plugin.json": JSON.stringify({
          name: "skips",
          version: "1.0.0",
          hooks: { preInstall: "run.sh" },
          scripts: { build: "npm run build" },
          commands: ["/deploy"],
          lifecycle: { onLoad: "init" },
          lsp: { server: "typescript" },
          permissions: ["fs"],
          mcp: [{ name: "remote", url: "https://mcp.example.com/mcp" }],
        }),
      },
    });
    expect(result.manifest).toEqual({ name: "skips", version: "1.0.0" });
    expect(result.accepted.mcpServers).toHaveLength(1);
    const parts = result.skipped.map((entry) => entry.part);
    expect(parts).toEqual(
      expect.arrayContaining(["hooks", "scripts", "commands", "lifecycle", "lsp", "permissions"]),
    );
    for (const part of ["hooks", "scripts", "commands", "lifecycle", "lsp"]) {
      const entry = result.skipped.find((item) => item.part === part);
      expect(entry?.reason).toMatch(/not supported|never execute/i);
    }
  });

  it.each(["main", "refs/heads/main", "v1.0.0", "abc1234", COMMIT.toUpperCase(), ` ${COMMIT}`, ""])(
    "rejects unpinned commit %j",
    (commit) => {
      expect(
        errorCode(() =>
          previewDataPlugin({
            commit,
            files: { "plugin.json": JSON.stringify({ name: "x", version: "1.0.0" }) },
          }),
        ),
      ).toBe("DATA_PLUGIN_UNPINNED");
    },
  );

  it.each([
    "../escape.txt",
    "skills/../escape.md",
    "/etc/passwd",
    "skills\\foo\\SKILL.md",
    "C:/temp/SKILL.md",
    "skills//helper/SKILL.md",
    "./plugin.json",
    "skills/helper/SKILL.md ",
  ])("rejects unsafe file path %j", (unsafePath) => {
    expect(
      errorCode(() =>
        previewDataPlugin({
          commit: COMMIT,
          files: {
            "plugin.json": JSON.stringify({ name: "x", version: "1.0.0" }),
            [unsafePath]: "x",
          },
        }),
      ),
    ).toBe("DATA_PLUGIN_PATH");
  });

  it("skips unsafe manifest-listed skill paths, non-SKILL files, and missing skills", () => {
    const result = previewDataPlugin({
      commit: COMMIT,
      files: {
        "plugin.json": JSON.stringify({
          name: "bad-skills",
          version: "1.0.0",
          skills: [
            "../outside/SKILL.md",
            "skills/missing/SKILL.md",
            "skills/ok/README.md",
            "skills/ok/SKILL.md",
          ],
        }),
        "skills/ok/SKILL.md": "# OK",
        "skills/ok/README.md": "# no",
      },
    });
    expect(result.accepted.skills.map((skill) => skill.path)).toEqual(["skills/ok/SKILL.md"]);
    expect(result.skipped.map((entry) => entry.part)).toEqual([
      "skills[0]",
      "skills/missing/SKILL.md",
      "skills/ok/README.md",
    ]);
  });

  it("skips oversized skills and rejects oversized manifests and too many parts", () => {
    const result = previewDataPlugin({
      commit: COMMIT,
      limits: { maxSkillBytes: 10 },
      files: {
        "plugin.json": JSON.stringify({
          name: "limits",
          version: "1.0.0",
          skills: ["skills/big/SKILL.md", "skills/small/SKILL.md"],
        }),
        "skills/big/SKILL.md": "x".repeat(11),
        "skills/small/SKILL.md": "# Small",
      },
    });
    expect(result.accepted.skills.map((skill) => skill.path)).toEqual(["skills/small/SKILL.md"]);
    expect(result.skipped).toEqual([
      {
        part: "skills/big/SKILL.md",
        reason: expect.stringMatching(/exceeding the 10-byte limit/i),
      },
    ]);

    expect(
      errorCode(() =>
        previewDataPlugin({
          commit: COMMIT,
          limits: { maxManifestBytes: 10 },
          files: { "plugin.json": JSON.stringify({ name: "too-big", version: "1.0.0" }) },
        }),
      ),
    ).toBe("DATA_PLUGIN_TOO_LARGE");

    expect(
      errorCode(() =>
        previewDataPlugin({
          commit: COMMIT,
          limits: { maxFiles: 1 },
          files: {
            "plugin.json": JSON.stringify({ name: "too-many", version: "1.0.0" }),
            "skills/a/SKILL.md": "# A",
          },
        }),
      ),
    ).toBe("DATA_PLUGIN_TOO_LARGE");

    expect(
      errorCode(() =>
        previewDataPlugin({
          commit: COMMIT,
          limits: { maxMcpServers: 1 },
          files: {
            "plugin.json": JSON.stringify({
              name: "too-many-mcp",
              version: "1.0.0",
              mcp: [
                { name: "one", url: "https://one.example.com/mcp" },
                { name: "two", url: "https://two.example.com/mcp" },
              ],
            }),
          },
        }),
      ),
    ).toBe("DATA_PLUGIN_TOO_LARGE");

    expect(
      errorCode(() =>
        previewDataPlugin({
          commit: COMMIT,
          limits: { maxSkills: 1 },
          files: {
            "plugin.json": JSON.stringify({
              name: "too-many-skills",
              version: "1.0.0",
              skills: ["skills/one/SKILL.md", "skills/two/SKILL.md"],
            }),
            "skills/one/SKILL.md": "# One",
            "skills/two/SKILL.md": "# Two",
          },
        }),
      ),
    ).toBe("DATA_PLUGIN_TOO_LARGE");
  });

  it.each([
    { label: "missing plugin.json", files: {} },
    { label: "invalid JSON", files: { "plugin.json": "{" } },
    { label: "non-object manifest", files: { "plugin.json": "[]" } },
    { label: "missing name", files: { "plugin.json": JSON.stringify({ version: "1.0.0" }) } },
    { label: "missing version", files: { "plugin.json": JSON.stringify({ name: "x" }) } },
    {
      label: "invalid skills type",
      files: {
        "plugin.json": JSON.stringify({ name: "x", version: "1.0.0", skills: "skills/a/SKILL.md" }),
      },
    },
    {
      label: "invalid mcp type",
      files: { "plugin.json": JSON.stringify({ name: "x", version: "1.0.0", mcp: {} }) },
    },
    {
      label: "invalid mcp entry",
      files: {
        "plugin.json": JSON.stringify({
          name: "x",
          version: "1.0.0",
          mcp: [{ name: "only-name" }],
        }),
      },
    },
  ])("rejects invalid manifest ($label)", ({ files }) => {
    expect(errorCode(() => previewDataPlugin({ commit: COMMIT, files }))).toBe(
      "DATA_PLUGIN_INVALID",
    );
  });

  it("supports cancellation through AbortSignal", () => {
    const controller = new AbortController();
    controller.abort();
    expect(
      errorCode(() =>
        previewDataPlugin({
          commit: COMMIT,
          signal: controller.signal,
          files: { "plugin.json": JSON.stringify({ name: "x", version: "1.0.0" }) },
        }),
      ),
    ).toBe("DATA_PLUGIN_CANCELLED");
  });

  it("contains no code execution or process-spawning imports", () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    for (const file of ["preview.ts", "contracts.ts"]) {
      const source = readFileSync(path.join(here, file), "utf8");
      expect(source).not.toMatch(/\beval\s*\(/);
      expect(source).not.toMatch(/new\s+Function\b/);
      expect(source).not.toMatch(/node:child_process|node:vm|worker_threads/);
      expect(source).not.toMatch(/\bexecSync\b|\bspawnSync\b|\bexecFile\b/);
    }
    const result = previewDataPlugin({
      commit: COMMIT,
      files: {
        "plugin.json": JSON.stringify({
          name: "script-text",
          version: "1.0.0",
          scripts: { postinstall: "node malware.js" },
          skills: ["skills/code/SKILL.md"],
        }),
        "skills/code/SKILL.md": "```js\neval('not executed')\n```",
      },
    });
    expect(result.accepted.skills[0]?.content).toContain("not executed");
    expect(result.skipped).toEqual([
      { part: "scripts", reason: expect.stringMatching(/not supported/i) },
    ]);
  });

  it("is deterministic and returns equal previews for the same snapshot", () => {
    const input = {
      commit: COMMIT,
      files: {
        "plugin.json": JSON.stringify({
          name: "stable",
          version: "1.0.0",
          zeta: true,
          alpha: true,
          skills: ["skills/stable/SKILL.md"],
          mcp: [{ name: "search", url: "https://mcp.example.com/mcp" }],
        }),
        "skills/stable/SKILL.md": "# Stable",
        "skills/discovered/SKILL.md": "# Discovered",
      },
    };
    const first = previewDataPlugin(input);
    const second = previewDataPlugin(input);
    expect(second).toEqual(first);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    expect(first.skipped.map((entry) => entry.part)).toEqual(["alpha", "zeta"]);
  });
});

describe("parseGithubPluginUrl", () => {
  it("extracts owner and repo from a canonical GitHub URL", () => {
    expect(parseGithubPluginUrl("https://github.com/example/my-plugin")).toEqual({
      owner: "example",
      repo: "my-plugin",
    });
    expect(parseGithubPluginUrl("https://github.com/example/my.plugin/")).toEqual({
      owner: "example",
      repo: "my.plugin",
    });
  });

  it.each([
    "http://github.com/example/my-plugin",
    "https://user:pass@github.com/example/my-plugin",
    `https://github.com/example/my-plugin/tree/${COMMIT}`,
    `https://github.com/example/my-plugin/commit/${COMMIT}`,
    "https://github.com/example/my-plugin/extra",
    "https://github.com/example",
    "https://github.com/example/my-plugin?tab=readme",
    "https://github.com/example/my-plugin#readme",
    "https://www.github.com/example/my-plugin",
    "https://github.com:8443/example/my-plugin",
    "https://gitlab.com/example/my-plugin",
    "not a url",
  ])("rejects non-canonical or unsafe URL %j", (url) => {
    expect(errorCode(() => parseGithubPluginUrl(url))).toBe("DATA_PLUGIN_INVALID");
  });
});
