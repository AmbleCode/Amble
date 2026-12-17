# Upstream baseline and Amble changes

This add-on embeds the actual [Craft Anything](https://github.com/storytold/craft-anything)
Rust application instead of downloading and wrapping its release binary.

## Baseline

- Repository: `storytold/craft-anything`
- Commit: `aa1e775e20ccd618ba176ff62dddbe74534615c4` (shallow clone, 2026-12-17 01:19:40 +0000,
  workspace version `0.7.0`)
- Location: `app/extensions/craft-anything/upstream/` (full tracked tree at that commit
  without `.git`; not shipped inside the add-on ZIP)
- Licence: MIT OR Apache-2.0. `LICENSE-MIT`, `LICENSE-APACHE`, `NOTICE` and `ATTRIBUTION.md` are
  kept verbatim. Upstream's ArtCraft names, wordmarks and logos in `docs/brand/` and
  `assets/app-icon/` are trademarks and are not licensed; the Amble add-on uses the Amble name
  and does not display the ArtCraft wordmark in Amble chrome.

## How upstream updates are pulled in

1. Edit `UPSTREAM.json` with the new upstream commit (and workspace version).
2. Run `node scripts/sync-upstream.mjs` in this add-on folder. It shallow-fetches that exact
   commit into a temporary folder, checks `HEAD`, replaces `upstream/` and leaves the Amble
   patch series alone.
3. Run `node scripts/sync-upstream.mjs --check` to verify `upstream/` still matches the pin.
4. Review the upstream diff and refresh the patch series in `tools/panel/patches/` (the build
   applies them to a temporary copy; `upstream/` stays the unmodified baseline).
5. Run the add-on tests and the `craft-anything-panel` workflow. Update this file's change record.

## Changes from upstream (applied at build time by `tools/panel/build.mjs`)

The baseline is never edited in place. `tools/panel/build.mjs` copies it to a temporary worktree
and applies the patches in `tools/panel/patches/`, in file-name order. Each patch has a comment
header saying what it changes and why.

| Patch | What it does |
| --- | --- |
| `0001-remove-agent-layer.patch` | Removes upstream's `crates/ai` agent/builder/chat/model-key layer and the UI/CLI entry points that require it; replaces the UI's imports with `crates/no-ai` compatibility types (no network, keys, providers, agent loop or rebuild implementation). |
| `0002-panel-interface.patch` | Adds the `craft-anything-panel` bridge binary and switches the UI defaults to the inspection workbench, hides AI/builder/chat screens and branding, and adds the project open/refresh entry points the Amble panel uses. |
| `0003-workspace-tools.patch` | Adds the `craft-anything-panel --call-tool <id>` path used by Amble extension RPC tools against the same workspace project (no AI, no chat). |

The exact patch files and their reviewed contents are the source of truth for changes; update this
table when adding, removing or reordering a patch.
