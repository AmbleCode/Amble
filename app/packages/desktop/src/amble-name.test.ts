import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { expect, test } from "vitest";

// Phase 1 guards display text while preserving installation and connection identity.
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
const formerName = /\bAmble\b/;

// The upstream product name is also not Amble's copy. Tokens that are executable,
// storage or API identifiers keep it, so they are removed before the check.
const upstreamName = /Paseo/;
const upstreamIdentifiers = [
  /\bPaseo(?=[A-Z])(?!CLI)[A-Za-z0-9]*\b/g,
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
      value.replace(/(?:https?:\/\/|amble(?:-foundation)?:\/\/)[^\s<>"'`]+/g, ""),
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
  server: ["app/packages/server/src"],
  protocol: ["app/packages/protocol/src"],
  client: ["app/packages/client/src"],
  relay: ["app/packages/relay/src"],
  app: ["app/packages/app/src"],
  addons: ["app/extensions", "app/plugins", "app/plugin-examples"],
};

// These groups joined the guard for the upstream name only. They still carry the former name in
// wire headers, install paths and other identities that other builds read.
const upstreamOnly = new Set(["server", "protocol", "client", "relay", "app", "addons"]);

// Exact held literals, scoped to their owners. New display copy is never exempted
// just because another literal in the same file contains an installation name.
const held: Record<string, readonly string[]> = {
  // Translation keys, which hold the displayed text "Open in Amble" and "In Amble".
  "app/packages/app/src/components/markdown/link-menu/internal/surface.tsx": [
    "workspace.linkActions.openInPaseo",
  ],
  "app/packages/app/src/utils/open-service-url.ts": ["serviceUrl.inPaseo"],
  // Desktop entry names written by upstream builds, matched to clean the environment.
  "app/packages/server/src/server/paseo-env.ts": ["Paseo.desktop"],
  // A field of the stash list on the wire, which the generated validator spells as a string.
  "app/packages/protocol/src/generated/validation/ws-outbound.aot.ts": ["isPaseo"],
  // HTTP header the plugin registry reads.
  "app/packages/server/src/server/plugins/managed-source/registry.ts": ["X-Paseo-Install"],
  "app/packages/cli/src/utils/desktop-app-paths.ts": [
    "Amble Foundation",
    "/opt/Amble/amble",
    "Amble-Foundation-",
    "Amble",
    "Amble.exe",
  ],
  "app/packages/cli/src/commands/hub/init-plan.ts": [
    "Mention `@Amble have a look` in Slack.",
    "Mention `@Amble have a look` in Discord.",
  ],
  "app/packages/desktop/src/features/navigation/open-on-startup/legacy-login-item.ts": [
    "Amble Foundation.exe",
    "Amble.exe",
    "electron.app.Amble",
    "electron.app.Amble Studio",
    "electron.app.Amble Foundation",
  ],
  "app/packages/desktop/src/integrations/cli-install/shell-rc.ts": ["\n# Added by Amble\n"],
  "app/packages/desktop/src/features/marketplace/install-prepare.ts": [
    "\n# Amble local development runtime, data and credentials\n.amble/\n.env\n.env.local\n**/.env\n**/.env.local\n",
  ],
  "app/packages/desktop/src/main.ts": ["Amble Foundation.desktop", "Amble Foundation"],
  "app/packages/desktop/src/product-identity.ts": ["Amble Studio", "Amble Foundation"],
  "app/packages/vscode/src/studio-capabilities/paired-session/index.ts": [
    "X-Amble-Native-Transport",
  ],
  "examples/phone-test-app/server.mjs": ["Amble phone test app listening on http://"],
  "examples/research-12-validation/mcp-server.mjs": ["Amble validation fixture"],
};

function filesIn(path: string): string[] {
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    if (["node_modules", "dist", "build", ".git", "design"].includes(entry.name)) return [];
    // Test support and the generated legal text, which quotes licence notices.
    if (/^(?:test-utils|test-support|tests|fixtures|e2e)$|\.generated\./.test(entry.name))
      return [];
    const file = join(path, entry.name);
    if (entry.isDirectory()) return filesIn(file);
    if (/(?:[.-](?:tests?|spec))\./.test(entry.name)) return [];
    return /\.(?:[cm]?[jt]sx?|json|html|swift|yaml)$/.test(entry.name) ||
      (file.includes(join("amble-plugin", "skills")) && entry.name.endsWith(".md"))
      ? [file]
      : [];
  });
}

function hasFormerName(value: string): boolean {
  // URLs, schemes and embedded native property keys are compatibility identifiers.
  return formerName.test(
    value
      .replace(/(?:https?:\/\/|amble(?:-foundation)?:\/\/)[^\s<>"'`]+/g, "")
      .replace(/Amble\.WindowSize\./g, ""),
  );
}

function stripHtmlComments(value: string): string {
  let result = value;
  for (;;) {
    const start = result.indexOf("<!--");
    if (start === -1) return result;
    const end = result.indexOf("-->", start + 4);
    result =
      end === -1 ? result.slice(0, start) : `${result.slice(0, start)}${result.slice(end + 3)}`;
  }
}

function visibleHits(file: string, matches: (value: string) => boolean): string[] {
  const source = readFileSync(file, "utf8");
  const name = relative(root, file).replaceAll("\\", "/");
  const hits: string[] = [];
  if (/\.(?:html|swift|yaml|md)$/.test(file)) {
    stripHtmlComments(source)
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
  if (!upstreamOnly.has(group)) {
    test(`Amble ${group} display text keeps the current name`, () => {
      expect(files.flatMap((file) => visibleHits(file, hasFormerName))).toEqual([]);
    });
  }
  test(`Amble ${group} display text does not show the upstream name`, () => {
    expect(files.flatMap((file) => visibleHits(file, hasUpstreamName))).toEqual([]);
    // Parsing the app and server trees takes a while on a small runner.
  }, 300_000);
}

// Line-based prose that people and agents read outside string literals: package READMEs,
// bundled skills, the setup dialogs and the plugin SDK doc comments. History lines
// ("Modified by Amble ...") are attribution and stay. Exact trimmed lines that name an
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
    "product name `Amble` and executable `Amble Foundation`: the builder's default",
  ],
  // Profile folder and macOS bundle names on disk are held until the installers move.
  "app/skills/amble-help/SKILL.md": [
    "- macOS desktop log: `~/Library/Application Support/Amble Foundation/logs/main.log`",
    "- Linux desktop log: `~/.config/Amble Foundation/logs/main.log`",
    "- Windows desktop log: `%APPDATA%\\Amble Foundation\\logs\\main.log`",
    "- macOS: `/Applications/Amble Foundation.app/Contents/Resources/bin/paseo`",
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
      !/\bModified by (?:Amble|Amble from Paseo)\b/.test(line) &&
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

// Translations name commands too. The installed command is `amble`; `paseo.json` is a file name.
const upstreamCommand = /(?<![-.@_/~\w])paseo(?![-._/\w])/;

test("translations name the amble command", () => {
  const files = filesIn(join(root, "app/packages/app/src/i18n/resources"));
  expect(
    files.flatMap((file) => visibleHits(file, (value) => upstreamCommand.test(value))),
  ).toEqual([]);
}, 120_000);

// Native sources, installer scripts and packaging: quoted text on a line that is not a comment.
const nativeRoots = [
  "app/packages/app/modules",
  "app/packages/app/ios-notification-service",
  "app/packages/app/android-notification-avatars",
  "app/packages/desktop/scripts/nsis",
];

function nativeFiles(path: string): string[] {
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    if (["node_modules", "build", "androidTest"].includes(entry.name)) return [];
    const file = join(path, entry.name);
    if (entry.isDirectory()) return nativeFiles(file);
    return /\.(?:swift|kt|java|m|mm|xml|plist|nsh|nix)$/.test(entry.name) ? [file] : [];
  });
}

test("Amble native and installer text does not show the upstream name", () => {
  const hits = nativeRoots
    .flatMap((path) => nativeFiles(join(root, path)))
    .flatMap((file) =>
      readFileSync(file, "utf8")
        .split(/\r?\n/)
        .flatMap((line, index) =>
          !/^\s*(?:\/\/|\*|\/\*|#|;)/.test(line) &&
          (line.match(/"[^"]*"/g) ?? []).some(hasUpstreamName)
            ? [`${relative(root, file)}:${index + 1}: ${line.trim()}`]
            : [],
        ),
    );
  expect(hits).toEqual([]);
}, 120_000);

test("the guard distinguishes display text from compatibility names", () => {
  expect(hasFormerName("Open Amble")).toBe(true);
  expect(hasFormerName("Open Amble.")).toBe(true);
  expect(hasFormerName("Amble-managed worktree")).toBe(true);
  expect(hasFormerName("Open Amble; amble://agent; AMBLE_HOME; @amble/plugin")).toBe(false);
  expect(hasFormerName("https://github.com/LyreStudio/amble-releases")).toBe(false);
  expect(hasUpstreamName("Open Paseo")).toBe(true);
  expect(hasUpstreamName("Saliendo dePaseo")).toBe(true);
  expect(
    hasUpstreamName(
      "paseo.json; requirements.paseo; $PASEO_HOME; getPaseoClient(); PaseoNativeTrace; https://paseo.sh/docs",
    ),
  ).toBe(false);
});
