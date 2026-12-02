import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { expect, test } from "vitest";

// Phase 1 guards display text while preserving installation and connection identity.
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
const formerName = /\bLyre\b/;

// The upstream product name is also not Amble's copy. Tokens that are executable,
// storage or API identifiers keep it, so they are removed before the check.
const upstreamName = /Paseo/;
const upstreamIdentifiers = [
  /\bPaseo(?=[A-Z])(?!CLI)[A-Za-z]*\b/g,
  /(?<=[a-z])Paseo(?=[A-Z])/g,
  /\busePaseo\b/g,
  /\bpaseo\.json\b/g,
  /\brequirements\.paseo\b/g,
  /\$PASEO_[A-Z0-9_]+\b/g,
];

function hasUpstreamName(value: string): boolean {
  return upstreamName.test(
    upstreamIdentifiers.reduce(
      (text, pattern) => text.replace(pattern, ""),
      value.replace(/(?:https?:\/\/|lyre(?:-foundation)?:\/\/)[^\s<>"'`]+/g, ""),
    ),
  );
}
const groups = {
  desktop: ["app/packages/desktop/src"],
  cli: ["app/packages/cli/src", "app/packages/cli/package.json"],
  plugin: ["app/packages/plugin/src"],
  editors: [
    "app/packages/vscode/src",
    "app/packages/vscode/media",
    "app/packages/vscode/package.json",
    "app/packages/vscode-agents/src",
    "app/packages/vscode-agents/media",
    "app/packages/vscode-agents/package.json",
  ],
  examples: ["examples"],
};

// Exact held literals, scoped to their owners. New display copy is never exempted
// just because another literal in the same file contains an installation name.
const held: Record<string, readonly string[]> = {
  "app/packages/cli/src/utils/desktop-app-paths.ts": [
    "Lyre Foundation",
    "/opt/Lyre/lyre",
    "Lyre-Foundation-",
    "Lyre",
    "Lyre.exe",
  ],
  "app/packages/cli/src/commands/hub/init-plan.ts": [
    "Mention `@Lyre have a look` in Slack.",
    "Mention `@Lyre have a look` in Discord.",
  ],
  "app/packages/desktop/src/features/navigation/open-on-startup/legacy-login-item.ts": [
    "Lyre Foundation.exe",
    "Lyre.exe",
    "electron.app.Lyre",
    "electron.app.Lyre Studio",
    "electron.app.Lyre Foundation",
  ],
  "app/packages/desktop/src/integrations/cli-install/shell-rc.ts": ["\n# Added by Lyre\n"],
  "app/packages/desktop/src/features/marketplace/install-prepare.ts": [
    "\n# Lyre local development runtime, data and credentials\n.lyre/\n.env\n.env.local\n**/.env\n**/.env.local\n",
  ],
  "app/packages/desktop/src/main.ts": ["Lyre Foundation.desktop", "Lyre Foundation"],
  "app/packages/desktop/src/product-identity.ts": ["Lyre Studio", "Lyre Foundation"],
  "app/packages/vscode/src/studio-capabilities/paired-session/index.ts": [
    "X-Lyre-Native-Transport",
  ],
  "examples/phone-test-app/server.mjs": ["Lyre phone test app listening on http://"],
  "examples/research-12-validation/mcp-server.mjs": ["Lyre validation fixture"],
};

function filesIn(path: string): string[] {
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    if (["node_modules", "dist", "build", ".git", "design"].includes(entry.name)) return [];
    const file = join(path, entry.name);
    if (entry.isDirectory()) return filesIn(file);
    if (/(?:[.-](?:tests?|spec))\./.test(entry.name)) return [];
    return /\.(?:[cm]?[jt]sx?|json|html|swift|yaml)$/.test(entry.name) ||
      (file.includes(join("lyre-plugin", "skills")) && entry.name.endsWith(".md"))
      ? [file]
      : [];
  });
}

function hasFormerName(value: string): boolean {
  // URLs, schemes and embedded native property keys are compatibility identifiers.
  return formerName.test(
    value
      .replace(/(?:https?:\/\/|lyre(?:-foundation)?:\/\/)[^\s<>"'`]+/g, "")
      .replace(/Lyre\.WindowSize\./g, ""),
  );
}

function visibleHits(file: string, matches: (value: string) => boolean): string[] {
  const source = readFileSync(file, "utf8");
  const name = relative(root, file).replaceAll("\\", "/");
  const hits: string[] = [];
  if (/\.(?:html|swift|yaml|md)$/.test(file)) {
    source
      .replace(/<!--[\s\S]*?-->/g, "")
      .split(/\r?\n/)
      .forEach((line, index) => {
        const comment = file.endsWith(".yaml") ? /^\s*#/ : /^\s*\/\//;
        if (!comment.test(line) && matches(line)) {
          hits.push(`${name}:${index + 1}: ${line.trim()}`);
        }
      });
    return hits;
  }
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  function visit(node: ts.Node): void {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node) ||
      ts.isJsxText(node)
    ) {
      if (matches(node.text) && !held[name]?.includes(node.text)) {
        const line = ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1;
        hits.push(`${name}:${line}: ${node.text.slice(0, 160)}`);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return hits;
}

for (const [group, paths] of Object.entries(groups)) {
  const files = paths.flatMap((path) =>
    /\.[a-z]+$/.test(path) ? [join(root, path)] : filesIn(join(root, path)),
  );
  test(`Amble ${group} display text keeps the current name`, () => {
    expect(files.flatMap((file) => visibleHits(file, hasFormerName))).toEqual([]);
  });
  test(`Amble ${group} display text does not show the upstream name`, () => {
    expect(files.flatMap((file) => visibleHits(file, hasUpstreamName))).toEqual([]);
  });
}

// Line-based prose that people and agents read outside string literals: package READMEs,
// bundled skills, the setup dialogs and the plugin SDK doc comments. History lines
// ("Modified by Lyre ...") are attribution and stay. Exact trimmed lines that name an
// installed identity are held below with the reason.
const prose = {
  readmes: [
    "app/packages/desktop/README.md",
    "app/packages/desktop/scripts/development-tools/README.md",
    "app/packages/desktop/scripts/development-tools/setup.applescript",
    "app/packages/desktop/scripts/dev.sh",
    "app/packages/desktop/scripts/dev.ps1",
    "app/packages/vscode/README.md",
    "app/packages/vscode/src/host/README.md",
    "app/packages/vscode/src/local-host/README.md",
    "app/packages/vscode/src/view/README.md",
    "app/packages/vscode-agents/README.md",
  ],
  skills: ["app/skills"],
  pluginDocs: ["app/packages/plugin/src"],
};
const heldLines: Record<string, readonly string[]> = {
  // The electron-builder productName and executable name are install identity (ADR-0092).
  "app/packages/desktop/README.md": [
    "product name `Lyre` and executable `Lyre Foundation`: the builder's default",
  ],
  // Profile folder and macOS bundle names on disk are held until the installers move.
  "app/skills/lyre-help/SKILL.md": [
    "- macOS desktop log: `~/Library/Application Support/Lyre Foundation/logs/main.log`",
    "- Linux desktop log: `~/.config/Lyre Foundation/logs/main.log`",
    "- Windows desktop log: `%APPDATA%\\Lyre Foundation\\logs\\main.log`",
    "- macOS: `/Applications/Lyre Foundation.app/Contents/Resources/bin/paseo`",
  ],
};

function proseFiles(path: string): string[] {
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    if (["node_modules", "dist", "build", ".git"].includes(entry.name)) return [];
    const file = join(path, entry.name);
    if (entry.isDirectory()) return proseFiles(file);
    return /\.(?:md|ts|tsx)$/.test(entry.name) && !/(?:[.-](?:tests?|spec))\./.test(entry.name)
      ? [file]
      : [];
  });
}

function proseHits(file: string, matches: (value: string) => boolean): string[] {
  const name = relative(root, file).replaceAll("\\", "/");
  const markdown = file.endsWith(".md");
  return readFileSync(file, "utf8")
    .split(/\r?\n/)
    .flatMap((line, index) =>
      // Source files contribute comments only; code identifiers are not prose.
      (markdown || /^\s*(?:\*|\/\/|\/\*)/.test(line)) &&
      matches(line) &&
      !/\bModified by (?:Lyre|Amble from Paseo)\b/.test(line) &&
      !/\bpre-Paseo\b/.test(line) &&
      !heldLines[name]?.includes(line.trim())
        ? [`${name}:${index + 1}: ${line.trim().slice(0, 160)}`]
        : [],
    );
}

for (const [group, paths] of Object.entries(prose)) {
  const files = paths.flatMap((path) =>
    /\.[a-z0-9]+$/.test(path) ? [join(root, path)] : proseFiles(join(root, path)),
  );
  test(`Amble ${group} prose keeps the current name`, () => {
    expect(files.flatMap((file) => proseHits(file, hasFormerName))).toEqual([]);
  });
  test(`Amble ${group} prose does not show the upstream name`, () => {
    expect(files.flatMap((file) => proseHits(file, hasUpstreamName))).toEqual([]);
  });
}

test("the guard distinguishes display text from compatibility names", () => {
  expect(hasFormerName("Open Lyre")).toBe(true);
  expect(hasFormerName("Open Lyre.")).toBe(true);
  expect(hasFormerName("Lyre-managed worktree")).toBe(true);
  expect(hasFormerName("Open Amble; lyre://agent; LYRE_HOME; @lyre/plugin")).toBe(false);
  expect(hasFormerName("https://github.com/LyreStudio/lyre-releases")).toBe(false);
  expect(hasUpstreamName("Open Paseo")).toBe(true);
  expect(hasUpstreamName("Saliendo dePaseo")).toBe(true);
  expect(
    hasUpstreamName(
      "paseo.json; requirements.paseo; $PASEO_HOME; getPaseoClient(); PaseoNativeTrace; https://paseo.sh/docs",
    ),
  ).toBe(false);
});
