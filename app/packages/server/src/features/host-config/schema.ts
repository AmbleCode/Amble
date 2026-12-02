import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";

import { PersistedConfigSchema } from "../../server/persisted-config.js";

/**
 * Amble's published copy of the daemon configuration schema.
 */
export const PUBLISHED_SCHEMA_RELATIVE_PATH = "docs/reference/paseo.config.v1.json";

/** The schema as it is published, built from the schema the host actually parses. */
export function buildPublishedSchema() {
  const schema = z.toJSONSchema(PersistedConfigSchema, {
    target: "draft-07",
    unrepresentable: "any",
    io: "input",
  });
  schema.title = "PaseoConfigV1";
  return schema;
}

/**
 * Writes the published copy under `repoRoot` and formats it with the repository's Prettier, so a
 * regenerated file is what `pnpm format` expects rather than a second opinion about whitespace.
 */
export function writePublishedSchema(repoRoot: string): string {
  const outPath = path.join(repoRoot, PUBLISHED_SCHEMA_RELATIVE_PATH);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(buildPublishedSchema(), null, 2)}\n`, "utf8");
  formatWithRepositoryPrettier(outPath, repoRoot);
  return outPath;
}

function formatWithRepositoryPrettier(outPath: string, repoRoot: string): void {
  const prettier = path.join(repoRoot, "app/node_modules/prettier/bin/prettier.cjs");
  if (!fs.existsSync(prettier)) {
    process.stdout.write(
      `Prettier is not installed at ${prettier}; format ${outPath} before committing\n`,
    );
    return;
  }
  execFileSync(process.execPath, [prettier, "--write", outPath], { stdio: "inherit" });
}
