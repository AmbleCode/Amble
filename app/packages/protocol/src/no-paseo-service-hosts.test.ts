import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

// Amble runs its own relay, app, plugin registry and Hub. Product source must not default to a
// service operated by another project, so a fresh install never adds load to, or depends on, their network.
const PACKAGES = path.resolve(__dirname, "../..");
const ROOTS = [
  "protocol/src",
  "server/src",
  "cli/src",
  "client/src",
  "relay/src",
  "desktop/src",
  "app/src",
];
const SKIP_DIRS = new Set(["node_modules", "dist", ".artifacts", "fixtures"]);
// Third-party notices name an upstream registry as attribution for a bundled component; that is
// text shown to people, not a network default.
const ATTRIBUTION_ONLY = new Set(["legal-text.generated.ts"]);
// Any host under paseo.sh: services, docs and the plugin list. Amble uses its own for each.
const FORBIDDEN = /\b(?:[a-z0-9-]+\.)?paseo\.sh\b/u;
// Plugin ties cut for 0.2.7 (owner, 2026-12-15): no default plugin registry belongs to another project.
const ALLOWED_LINES = new Map([
  // Upstream's doc comment for the offer parser names its own app host as an example URL shape.
  // The parser reads only the `#offer=` fragment and has no default host. The file stays at
  // upstream's bytes, so that one comment line is allowed here.
  [
    path.join("protocol", "src", "connection-offer-wire.ts"),
    " * Parse a pairing-offer URL of the form `https://app.paseo.sh/#offer=<base64url>`.",
  ],
  // The check that stops an older install's saved registry address from ever being contacted.
  [
    path.join("server", "src", "server", "plugins", "managed-source", "registry.ts"),
    '    return host === "paseo.sh" || host.endsWith(".paseo.sh");',
  ],
]);

function* sourceFiles(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) yield* sourceFiles(full);
    else if (/\.(?:ts|tsx|mjs|cjs|js)$/u.test(entry) && !/\.(?:test|spec)\./u.test(entry))
      yield full;
  }
}

it("no product source defaults to an outside service host", () => {
  const offenders: string[] = [];
  for (const root of ROOTS) {
    for (const file of sourceFiles(path.join(PACKAGES, root))) {
      if (file === __filename || ATTRIBUTION_ONLY.has(path.basename(file))) continue;
      const relative = path.relative(PACKAGES, file);
      const allowed = ALLOWED_LINES.get(relative);
      const lines = readFileSync(file, "utf8").split(/\r?\n/u);
      const remaining = allowed ? lines.filter((line) => line !== allowed) : lines;
      if (allowed) expect(lines.length - remaining.length, relative).toBe(1);
      FORBIDDEN.lastIndex = 0;
      if (FORBIDDEN.test(remaining.join("\n"))) offenders.push(relative);
    }
  }
  expect(offenders).toEqual([]);
});
