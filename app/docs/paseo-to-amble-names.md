<!-- Modified by Amble Contributors. See app/MODIFICATIONS.md. -->

# Paseo to Amble: every rename (old to new)

Release 0.2.9 renames every Paseo-era name inside the code to Amble and removes the old names. This file is the
record. The machine-readable list is [paseo-to-amble-names.json](paseo-to-amble-names.json): `tokens` is
`[old, new, category]` and `paths` is `[old path, new path]`. Upstream Paseo is merged into this tree often, so
every upstream change is translated old to new before it is merged; see "Intake" below.

What breaks for people who installed an earlier build is in [release-0.2.9-rename.md](release-0.2.9-rename.md).

## Why this exists

Upstream Paseo is merged into this tree often. Every upstream file still spells its names the Paseo way. To merge
an upstream change, translate it into Amble spelling first (`fromUpstream`), merge, and to compare our file
with upstream translate in the other direction for display only (`toUpstream`, best effort).

## Exact commands

```
# 1. Rename a checkout (writes files, moves paths, writes renames.json beside the scripts, or --out):
node evidence/paseo-rename/apply.mjs <repo root> [--dry] [--out <report.json>]
# 2. Rebuild this record from the report:
node evidence/paseo-rename/make-name-map.mjs <report.json> <out dir>
# 3. Translate one upstream file or patch (intake):
node evidence/paseo-rename/name-map.mjs from <upstream-path> < upstream-file > amble-file
node evidence/paseo-rename/name-map.mjs to <amble-path> < amble-file > upstream-like-file
```

`apply.mjs` is deterministic, per file and idempotent: a second run changes nothing. A new upstream name that
the generator does not recognise is caught by `git grep -il paseo` after the pass; the result must list only the
kept files below.

## Categories (old → new)

| Category          | Meaning                                                           | Distinct tokens | File occurrences | Most common                                                                                                                                                                                                                                                                  |
| ----------------- | ----------------------------------------------------------------- | --------------: | ---------------: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| lowercase-name    | Lowercase names: commands, ids, labels                            |            2376 |             3545 | `../test-utils/paseo-daemon.js` → `../test-utils/amble-daemon.js`<br>`paseo.parent-agent-id` → `amble.parent-agent-id`<br>`@getpaseo` → `@amble`<br>`paseo.pid` → `amble.pid`                                                                                                |
| identifier-pascal | Class, type and component identifiers                             |             852 |             2969 | `Paseo` → `Amble`<br>`createTestPaseoDaemon` → `createTestAmbleDaemon`<br>`isPaseoOwnedWorktree:` → `isAmbleOwnedWorktree:`<br>`PaseoToolDefinition` → `AmbleToolDefinition`                                                                                                 |
| constant          | Constants                                                         |             800 |             1495 | `PASEO_HOME:` → `AMBLE_HOME:`<br>`PASEO_LISTEN:` → `AMBLE_LISTEN:`<br>`PASEO_` → `AMBLE_`<br>`PASEO_AGENT_ID:` → `AMBLE_AGENT_ID:`                                                                                                                                           |
| npm-package       | Workspace and published package names (D1, D3)                    |             460 |             7951 | `@getpaseo/protocol/messages` → `@amble/protocol/messages`<br>`@getpaseo/client/internal/daemon-client` → `@amble/client/internal/daemon-client`<br>`@getpaseo/protocol/agent-types` → `@amble/protocol/agent-types`<br>`@getpaseo/plugin/client` → `@amble/plugin/client`   |
| project-config    | paseo.json, paseo-plugin.json and .paseo project folders (D2, D8) |             405 |             1807 | `paseo` → `amble`<br>`.paseo` → `.amble`<br>`paseo-plugin.json` → `amble-plugin.json`<br>`paseo.json` → `amble.json`                                                                                                                                                         |
| identifier-camel  | Variables, functions, properties                                  |             395 |             1595 | `paseoHome:` → `ambleHome:`<br>`paseoHome` → `ambleHome`<br>`daemon.paseoHome` → `daemon.ambleHome`<br>`options.paseoHome` → `options.ambleHome`                                                                                                                             |
| env-var           | Environment variables (D6)                                        |             296 |              668 | `PASEO_HOME` → `AMBLE_HOME`<br>`PASEO_LISTEN` → `AMBLE_LISTEN`<br>`PASEO_NODE_ENV` → `AMBLE_NODE_ENV`<br>`PASEO_MAESTRO_APP_ID` → `AMBLE_MAESTRO_APP_ID`                                                                                                                     |
| storage-key       | Client storage keys, databases, browser partitions (D6)           |             295 |             1025 | `paseo:` → `amble:`<br>`@paseo:app-settings` → `@amble:app-settings`<br>`@paseo:daemon-registry` → `@amble:daemon-registry`<br>`@paseo:create-agent-preferences` → `@amble:create-agent-preferences`                                                                         |
| wire              | Wire headers, subprotocols, message and attachment types (D6)     |              55 |              153 | `application/paseo-review` → `application/amble-review`<br>`paseo_worktree_archive_request` → `amble_worktree_archive_request`<br>`create_paseo_worktree_request` → `create_amble_worktree_request`<br>`paseo_worktree_archive_response` → `amble_worktree_archive_response` |
| native-module     | Java/Kotlin/Android namespaces and app identifiers (D7)           |              29 |              141 | `sh.paseo.debug` → `sh.amble.debug`<br>`sh.paseo.terminal` → `sh.amble.terminal`<br>`sh.paseo.keyboard` → `sh.amble.keyboard`<br>`sh.paseo.trace` → `sh.amble.trace`                                                                                                         |
| mcp-tool          | MCP tool names (D6)                                               |              26 |               51 | `mcp__paseo__create_agent` → `mcp__amble__create_agent`<br>`mcp__paseo__create_schedule` → `mcp__amble__create_schedule`<br>`mcp__paseo__kill_agent` → `mcp__amble__kill_agent`<br>`mcp__paseo__send_agent_prompt` → `mcp__amble__send_agent_prompt`                         |
| deep-link         | URL schemes (D6)                                                  |               4 |                5 | `paseo-owner://` → `amble-owner://`<br>`paseo-owner://$` → `amble-owner://$`<br>`paseo-owner://browser-host` → `amble-owner://browser-host`<br>`paseo-owner://host` → `amble-owner://host`                                                                                   |
| git-ref           | Git refs and stash markers (D6)                                   |               2 |                5 | `paseo-auto-stash:` → `amble-auto-stash:`<br>`u0000paseo-auto-stash:` → `u0000amble-auto-stash:`                                                                                                                                                                             |

Path renames: 249 files or folders (see JSON, category `path`).

## What the generator keeps (never mapped)

- upstream and third-party URLs: 860 file occurrences
- third-party name: 479 file occurrences
- upstream GitHub organisation and repository names: 204 file occurrences
- line already names both spellings: 165 file occurrences
- hosts Paseo operates until Amble-run hosts exist (D4): 95 file occurrences
- attribution, upstream or install statement: 60 file occurrences
- names of retained licence files: 25 file occurrences
- names the upstream organisation: 19 file occurrences
- export-listed public files: 3 file occurrences
- names of upstream intake files: 3 file occurrences

Rules (regular expressions) are in `keptRules` of the JSON. Licence and notice files, upstream intake tooling,
`paseo.sh` hosts until Amble-run hosts exist (D4), github.com URLs, third-party plugin and theme names, and
attribution lines never change.

## Intake procedure

1. Take the upstream diff or files.
2. `fromUpstream` each file (path and content) with `name-map.mjs from`.
3. Apply to `app/`. Divergence of a file is measured as `fromUpstream(upstream) != ours`, never by raw bytes.
4. `UNMODIFIED-FILES.sha256` stays keyed to upstream bytes; the ledger and divergence JSON keep the upstream
   path as key and gain an `amblePath` column.
5. Afterwards `git grep -il paseo` must list only kept files.

## Lyre to Amble (owner decision, 2026-12-24)

Every Lyre spelling becomes Amble, with the same stance as Paseo: no compatibility, old installs may
break. The machine-readable list is the `lyre` section of [paseo-to-amble-names.json](paseo-to-amble-names.json):
`tokens` is `[old, new, category]`, `collisions` lists names whose Amble spelling already existed,
`paths` lists renamed files and `exclusions` lists what was left alone. The generator is
`evidence/lyre-rename/` (`rename-lyre.mjs`, `apply.mjs`); it is case-sensitive (`LYRE_` to `AMBLE_`,
`Lyre` to `Amble`, `lyre` to `amble`) and deterministic. Upstream Paseo text has no Lyre spelling, so the
Paseo intake in this file is unchanged.

Rewritten, by category (distinct old names): environment variable 744, other 471, wire message, label or event name 319, storage key, header or wire literal 119, code identifier 100, tool or SQL name 77, deep link 58, package, file or folder 18.
Deep links `lyre://` become `amble://`; environment variables `LYRE_*` become `AMBLE_*`; wire and label
names `lyre.*` become `amble.*`; storage keys `lyre-*` and `@lyre:*` become `amble-*` and `@amble:*`; the
SDK name `@lyre/plugin` is gone (`@amble/plugin`); `lyre.json`, `lyre.pid`, `.lyre/` become `amble.json`,
`amble.pid`, `.amble/`.

### Collisions (two names became one)

334 old names already had an Amble spelling in the tree (listed in the json). Where the code accepted both
spellings, it now holds one: duplicate array entries, `a ?? a` fallbacks, repeated object keys, adjacent
duplicate lines and enum entries were collapsed, and the old-versus-new precedence tests were removed.
Environment variables that collided (`LYRE_X` and `AMBLE_X` both existed): 65. The rest: 269.

One collision was a different meaning, not a duplicate: plugin manifests had `requirements.paseo` (foundation
range, already renamed `requirements.amble`) and `requirements.lyre` (product version range). The product
range is now `requirements.product`, in `PluginRequirementsSchema`, the nine first-party manifests and the
delivery scripts.

### Left alone, and why

- `LyreStudio, LyreEngineering, syncre02`: Private repository and workspace names (syncre02/LyreStudio, the Lyre engineering workspace). They are not part of the shipped product.
- `lyrestudio.net hosts and addresses (app., relay., www., support@)`: Domains the owner runs. Moving them is an infrastructure change, not a code rename; see the provisioning list.
- `net.lyrestudio.lyre and its .debug, .desktop, .mas-host forms; group.net.lyrestudio.lyre`: Store, signing and App Group identifiers. Changing them makes a different app in the stores and breaks updates; owner decision.
- `lyrestudio.amble-studio, lyrestudio.amble-agents, lyrestudio.github.io`: Marketplace publisher id and an Amble-run site host.
- `readonlyrecommended`: The English words read-only and recommended joined by a generated name; not Lyre.
- `legal/**, docs/research/**`: Licence texts, notices and research records that quote the old name as history.
- `app/docs/paseo-to-amble-names.*, release-0.2.9-rename.md, app/MODIFICATIONS.md`: Records of the old names.
