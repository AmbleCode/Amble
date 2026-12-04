# Host configuration schema

Amble's published JSON Schema for the persisted daemon configuration file (`config.json`,
`version: 1`), so an editor can validate it.

- **Published copy:** `docs/reference/paseo.config.v1.json`. Generated, never edited by hand.
- **Source of truth:** `PersistedConfigSchema` in `server/persisted-config.ts`, which is what the
  host actually parses.
- **Regenerate:** `npm run generate:config-schema --workspace=@getpaseo/server`. The generator
  writes the file and runs the repository's Prettier on it, so the result is what `pnpm format`
  expects.
- **Checked by:** `schema.test.ts`, which compares the published file's content with the schema in
  code. Formatting stays Prettier's business; the test compares parsed JSON.

## Why Amble keeps its own copy

Amble publishes the schema from its own path, so the generated file and its test live in this feature.

