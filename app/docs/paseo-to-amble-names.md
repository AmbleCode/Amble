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
- `app/packages/relay/src/nearby-pairing.test.ts, nearby-pairing.transcript.json`: The context string `lyre-owner-nearby-v1/host/pin/permissions` is an input to a frozen known-answer vector (M1, M2, verifier are derived from it). Renaming it needs the vector regenerated. The product uses `amble-owner-nearby-v1`; the string is test data only.
- `app/packages/app/assets/legal/third-party-notices*.txt, legal-text.generated.ts, documents.generated.ts, manifest.json, NOTICE, legal/licenses/lyre-dependency-security-backports-2026-10-03-NOTICE.txt`: Shipped legal text and its generated copies. They state the product name as it was when the notices were written and are pinned by the notice checks. Retitling them is a legal-text change for the owner: edit `legal/`, regenerate, and re-run the change-notice check together. OPEN.
- `Speech vendor notices (kokoro/vendor/NOTICE, sherpa native-runtime/bridge/NOTICE) and the Kokoro dictionary line `LYRE``: Vendor files kept as supplied. The dictionary line is the English word (the instrument), not the product.
- `Former-name guard tests: desktop/src/amble-name.test.ts, app navigation/branding amble-name.test.ts, protocol compat/cross-version.test.ts, amble-design i18n.test.ts and amble-export-prompt.test.ts, scripts/mac-permissions.cjs (its guard regex)`: They contain the old names as inputs so the tests can prove the old names no longer appear. Removing the old names would remove the tests' meaning.
- `Prebuilt desktop native helpers (toolchain/native-desktop-input/runtime/amble-input, native-virtual-display/runtime/amble-virtual-display)`: Binary files carrying an old name inside. Fixed by the next native helper rebuild, not by a text edit.
- `examples/file-readers/saved-QuickLook-Preview.pdf`: A PDF fixture; a longer name would break its byte offsets and the reader test that opens it.
- `release/notes/0.2.0.md to 0.2.3.md, release/extension-acceptance/**`: Published release notes and acceptance records of shipped versions. They record what was true then (for example the pinned source importing `@lyre/plugin`). Left byte-for-byte as in 0.2.8.
- `docs/reference/paseo.config.v1.json (path), `$schema`URL`paseo.sh/schemas/...``: The public export manifest in private main names this path, and the schema host is not ours. Rename the file and the URL together with the manifest and an Amble-run schema host.

## Paseo names that stay, and why (0.2.9 audit)

After the generator and the hand passes, `git grep -il paseo` lists only the files below. Each line is a
reason; the same list is `paseoExclusions` in the JSON.

- LICENSE, NOTICE, PASEO-LICENSE.txt, LICENSE-PASEO.txt, Paseo-APACHE-2.0.txt, legal/\*_, THIRD_PARTY_NOTICES.md, third-party-notices_.txt, `Adapted from ...` / `Copied from ...` headers: Licence text and attribution. Apache-2.0 and MIT require the upstream name to stay.
- github.com/getpaseo/\* and other upstream or third-party repositories (gpui-fast, react-native-gpui, zod-aot, paseo-plugins forks, nix homepage, issue and pull request links): Repositories we do not own; the names are part of the URL.
- paseo.sh, relay.paseo.sh, app.paseo.sh, plugins.paseo.sh (code trust list in server/plugins/managed-source/registry.ts, test and doc sample data): Hosts Paseo operates. No Amble-run equivalent exists yet (owner provisioning list in release-0.2.9-rename.md). `relay.amblecode.com` and `app.amblecode.com` are used where Amble hosts exist.
- Third-party plugin, theme and package names `paseo-*`, `@scope/paseo-*`, registry tarball URLs, `docs/research/paseo-plugin-*`: Names other people chose and published; the catalog, notices and audit records must match them.
- scripts/check-paseo-updates.mjs, scripts/paseo-vendor.mjs, docs/architecture/paseo-\*.json, vendor/paseo, the `foundation-windows-test.yml` file check that lists the script: Upstream intake tooling and its records. Their job is to talk about Paseo.
- Negative tests that prove an old name is ignored: amble-home.test.ts, amble-env.test.ts, plugins/manifest-names.test.ts, login-shell-env.test.ts, no-paseo-service-hosts.test.ts, built-extension-delivery/test_release.py (earlier manifest name), product-name tests: They need the old spelling as input.
- app/packages/app/amble-product.node-test.cjs inputs (`sh.paseo`, `getpaseo`, `PASEO_EXPO_PROJECT_ID`): The input is an upstream-shaped Expo config that `applyAmbleIdentity` must rewrite; the Paseo Expo project id is the value the output must not contain.
- e2e fixtures `github.com/paseo-e2e/*`, `getpaseo/paseo` repository searches: Sample repository data shaped like upstream pull request and forge responses.
- app/plugins/muse-provider/test/fixtures/*.ndjson (`paseo_phase0`), pi-subagents `*session.jsonl`: Recorded protocol traces from other programs, replayed as captured.
- app/packages/protocol/tests/fixtures/plugin-overview.json and markdown tests using `paseo.sh@evil.example` links: Spoofed-host security fixtures; they need a host that looks like a trusted one.
- Comments that name Paseo as the upstream a behaviour differs from (host-routes.ts, config.ts, schedule/store.ts, websocket-server.ts, mcp-server docs, release notes 0.2.8 and earlier, MODIFICATIONS.md): They describe the upstream, which is still Paseo.
- app/packages/server/src/features/providers/harness-experiments/evaluation/fixtures.ts and fixtures.test.ts (`paseo.json` as a made-up legacy file name): Synthetic benchmark data whose answers and citations are matched by exact text; the name is only a label for a legacy file in a made-up repository.

## Collision check: `AMBLE_*` names

A collision is a name that existed under two or three spellings (`AMBLE_X`, `LYRE_X`, `PASEO_X`) in the 0.2.8 tree, so
the rename made two meanings into one. Counts come from the 0.2.8 tree: 335 `AMBLE_` names, 457 `PASEO_`, 390 `LYRE_`.

| Set                                     | Count | Names                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------- | ----: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AMBLE, LYRE and PASEO                   |    20 | `CALLS_GATEWAY_TOKEN`, `CLOUD_RUNTIME_TOKEN`, `DESKTOP_MANAGED`, `HOME`, `HOST`, `LISTEN`, `NODE_ENV`, `PASSWORD`, `PLUGIN_REGISTRY`, `PORT`, `RELAY_ENABLED`, `SERVICE_API_PORT`, `SERVICE_API_URL`, `SERVICE_DAEMON_PORT`, `SERVICE_DAEMON_URL`, `SERVICE_WEB_PORT`, `SERVICE_WEB_URL`, `SUPERVISED`, `TEST_CHROMIUM_PATH`, `URL`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| AMBLE and LYRE                          |    41 | `AGENT_ARCHIVED`, `AGENTS_SCREENSHOTS`, `AGENTS_STUDIO_UPDATE_REQUIRED`, `ARCHIVE_BROWSER_LEGACY`, `ARG_TEST`, `BUILD_OUTPUT`, `CLOUD_COMPUTER_ID`, `CLOUD_CONTROL_URL`, `CLOUD_RUNTIME_URL`, `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_SLUG`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `HOST_ACCOUNT_EMAIL`, `HOST_ACCOUNT_PASSWORD`, `HOST_DIRECTORY_ENABLED`, `MAS_RUN_DIRECTORY`, `MAS_TEAM_ID`, `MCP_ALLOWED_PRIVATE_HOSTS`, `MICROSOFT_OAUTH_CLIENT_ID`, `MOBILE_REFRESH_TOKEN`, `NPM_TEST_FOUNDATION`, `OPENCODE_ACCOUNT_HOME`, `RCODESIGN`, `RELEASE_TAG`, `REQUIRE_ACCOUNT_CONFIG`, `SAFETY_REPORTS_ENABLED`, `VSCODE_BUILD_EVIDENCE_DIRECTORY`, `VSCODE_CONNECTED_HOME`, `VSCODE_CONNECTED_RECEIPT`, `VSCODE_EXECUTABLE`, `VSCODE_INSTALLED_TEST`, `VSCODE_PAIR_OBSERVATION`, `VSCODE_PAIR_TEST`, `VSCODE_SCREENSHOTS`, `VSCODE_STUDIO_SAVE_TEST`, `VSCODE_STUDIO_TEST_HOME`, `VSCODE_TEST_ARTIFACT_SHA256`, `VSCODE_TEST_DEBUG_PORT`, `VSCODE_TEST_RUN_ID`, `VSCODE_UI_EVIDENCE_DIRECTORY` |
| AMBLE and PASEO                         |     7 | `EXPO_PROJECT_ID`, `HOSTNAMES`, `HUB_URL`, `MCP_SERVER_NAME`, `TERMINAL_SURVIVAL`, `TOKEN`, `TRUSTED_PROXIES`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| LYRE and PASEO only (new `AMBLE_` name) |    18 | `AGENT_CWD`, `AGENT_ID`, `ARG_SECRET`, `CLI`, `DESKTOP_CLI`, `DESKTOP_SANDBOX_REASON`, `DEV_ROOT`, `HOOK_CLI`, `NODE_INSPECT`, `PEER_COORDINATION`, `PORT_UNLISTED`, `RELAY_ENDPOINT`, `RELAY_PUBLIC_ENDPOINT`, `RELAY_PUBLIC_USE_TLS`, `RELAY_USE_TLS`, `SERVER_ID`, `TERMINAL_ID`, `WORKSPACE_ID`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

Where the code read more than one spelling, the reads collapsed to the single AMBLE\_ name; duplicate fallbacks, repeated keys and the old-versus-new precedence tests were removed. The Amble value always won before, so no value changed. In 0.2.9 `applyProductEnvAliases` (which copied between spellings) was deleted. `PASEO_EXPO_PROJECT_ID` and `AMBLE_EXPO_PROJECT_ID` were two different Expo project ids (upstream's and ours), not one setting; the first stays only as a test constant. `PASEO_MCP_SERVER_NAME` and `AMBLE_MCP_SERVER_NAME` were both the constant `"amble"` after the rename and became one constant.

The 334 Lyre-side pairs and the 65 environment variables among them are in `lyre.collisions` in the JSON. Names in the AMBLE and LYRE or PASEO sets were read through a fallback chain (`AMBLE_X ?? LYRE_X ?? PASEO_X`); the chains are gone. `AMBLE_*` is also what `scripts/lib/amble-test-environment.mjs` and the test helpers strip from child environments; they no longer strip `PASEO_*`.
