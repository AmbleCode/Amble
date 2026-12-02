import { writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

// Public models.dev metadata is the source OpenCode uses for provider IDs and
// environment variable names. Run deliberately when reviewing a new snapshot.
const response = await fetch("https://models.dev/api.json");
if (!response.ok) throw new Error("Could not fetch models.dev provider metadata");
const body = await response.text();
const catalog = JSON.parse(body);
const entries = Object.entries(catalog)
  .filter(
    ([id, provider]) =>
      /^[a-z][a-z0-9-]*$/.test(id) &&
      !/^(azure|amazon-bedrock|cloudflare|google-vertex|github-copilot|opencode$|opencode-go$)/.test(
        id,
      ) &&
      Array.isArray(provider.env) &&
      provider.env.length === 1 &&
      /(?:API_KEY|TOKEN)$/.test(provider.env[0]) &&
      Object.keys(provider.models ?? {}).length > 0 &&
      typeof provider.name === "string" &&
      provider.name.length <= 100,
  )
  .map(([id, provider]) => ({
    id: `opencode-provider-${id}`,
    label: `${provider.name} (OpenCode)`,
    agent: "opencode",
    env: provider.env[0],
    modelProvider: id,
  }))
  .sort((left, right) => left.label.localeCompare(right.label));
if (entries.length < 75 || entries.length > 300)
  throw new Error("Unexpected OpenCode provider count");
const output = [
  "// Generated from https://models.dev/api.json; review before updating.",
  "// Includes only providers with one advertised API key or token environment variable.",
  "// Source SHA-256: " + createHash("sha256").update(body).digest("hex"),
  "// Snapshot date: " + new Date().toISOString().slice(0, 10),
  "export const OPENCODE_SINGLE_KEY_SOURCES = " + JSON.stringify(entries, null, 2) + " as const;",
  "",
].join("\n");
await writeFile(new URL("../src/opencode-key-sources.ts", import.meta.url), output);
console.log(`Wrote ${entries.length} OpenCode single-key sources`);
