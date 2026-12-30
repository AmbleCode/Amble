# Built extension source delivery

For public downloads use `release.py` and the
[October 19 release procedure](../../docs/implementation/extension-downloads-20261019.md).
It composes this audit/ZIP inspector, requires complete exact-input qualification
before staging and verifies anonymous public downloads. `icons.mjs` regenerates
catalog/package icons and retained licenses. Private preparation remains a source
candidate. Perspective's hold is unchanged; its inspection also reads its PNG and
icon license, without capturing the held viewer/WASM. Removed withdrawn prototypes
remain historical classifications rather than required directories.

This tool inventories the product packages listed in `inventory.json` and prepares
local source ZIPs without running an extension, package script, compiler, installer
or provider. VSCodium keeps its external desktop owner. Author recipes, withdrawn
prototypes and add-ons packaged by their own lane (`preparedElsewhere`) are classified
separately; a new directory fails inventory until someone reviews its classification.
A `preparedElsewhere` entry is classified only: this tool does not audit, prepare or
publish it.

Run from the repository root using the existing Python, Node and `app/node_modules`:

```powershell
python scripts/built-extension-delivery/delivery.py inventory
python scripts/built-extension-delivery/delivery.py prepare
python scripts/built-extension-delivery/delivery.py prepare --ids terminal-appearance github-panel
python scripts/built-extension-delivery/delivery.py inspect --archive <archive.zip> --receipt <archive.zip.receipt.json>
```

Each invocation creates a new directory under
`output/built-extension-delivery-20261018`. `--output` selects another output root;
source package and tool directories are rejected. Previous runs are never replaced.
`--amble-version` and `--foundation-version` select a metadata-check target; defaults
are `0.1.8-test` and `0.11.2`. Selecting a target adds no feature to an installed host.

Exit 0 means the requested inspection passed or inventory has no preparation holds.
Exit 2 means inventory completed with blocked products; permitted candidates may
still have been prepared. The report distinguishes preparation blockers from
product-range exclusions. Exit 1 means an invalid input, changed snapshot or failed
operation. Windows PowerShell may expose a native nonzero exit as shell exit 1;
`attempt.json` retains the actual tool status.

`inventory.json` is a reviewed explicit file allowlist, not an npm `files` expansion.
It pins current source versions. Runtime additions, missing members, unclassified
products and duplicate identities fail closed. Test fixtures, dependencies,
generated bundles and screenshots are excluded except the two declared Git Insights
listing images. All specified notices and licenses retain their original bytes.
marimo's package carries its Apache-2.0 LICENSE and the inherited foundation
text, which must match its bound source (`noticeBindings`). License metadata is pinned;
a missing notice, changed binding or unqualified dependency blocks preparation.
Perspective is held independently of its allowlist: the tool reads only its
metadata/notices and icon files, with no source archive or embedded WASM capture.

The metadata helper uses the existing host's TypeScript parser and semver library.
It reads the compiler's SDK/external module lists, checks static import closure and
records syntax/dependency failures. It never compiles or evaluates plugin entries,
runs npm, resolves a service credential or acquires a dependency. This inspection
does not replace the host's manifest/compiler or runtime authorization checks.
Product prereleases use strict semver matching; only foundation versions use the
existing stable-core fallback. Required capabilities are recorded, not presumed
negotiated or implemented because of a version label.

ZIPs use sorted explicit members, fixed timestamps and permissions, and ZIP_STORED
to avoid compressor-version variation. Two serializations must match before output.
The receipt records every member's length/hash and the archive SHA-256. Inspection
requires the exact member order, names, metadata and bytes, with size bounds and
link/path denials. Receipts provide integrity relative to the supplied receipt;
they are not signatures or independent proof of publisher identity.

Every prepared ZIP remains a **local source candidate**, including any manifest
that rejects the chosen product version. It is not a public download or a raw-ZIP
installer. A future qualified delivery can be extracted and reviewed through the
existing selected-computer Plugins source workflow. Existing trust, enablement,
compatibility, native-platform and host authorization gates retain their owners.

The tool also writes `next-source-manifests.patch` and input-bound JSON proposals.
Those propose new package identities and explicit `0.1.8-test` admission while
preserving earlier stable support. They never edit source packages, weaken the
product matcher or alter public Teams preview.3. Accepting a proposal requires
fresh source/package checks and a new inventory version pin.
Accepted proposals have been removed from the current policy's pending entries;
their original patches remain in the dated evidence directories.

Amble's released plugins and add-ons, including marimo Notebooks, are Apache-2.0 in the
source (owner decision 2026-12-02); each package's own `LICENSE` and notices ship with it.

The focused stdlib regression suite is:

```powershell
python -B scripts/built-extension-delivery/test_delivery.py
```

Its fixtures stay under this task's output directory. The shared-resource hold
must permit test execution before running it. Actual plugin compilation,
registration/cleanup, installed desktop/paired-client behavior, external tools and
public delivery remain separately qualified. See the
[implementation record](../../docs/implementation/built-extension-delivery-20261018.md).

## Add-ons released from their own repository

Amble Design (`AmbleCode/amble-design`) and Video Editor (`AmbleCode/amble-video-editor`) have
their own repository as the only source. Their entries in `inventory.json` carry `publishedFrom`
(release tag, SHA-256, size and source commit) instead of a file list. `delivery.py` neither audits
nor packages them; `release.py prepare`, `check` and `carry` take the pinned archive from
`AmbleCode/amble-releases`, or from the add-on's own repository (tag `vX`) when
`release/addon-repositories.json` says it releases itself, refuse any other bytes and check its contents. Their folders under
`app/extensions` are no longer read by any release step.

To release version `X`:

1. In the add-on repository, raise the version in `package.json` and in its own file list
   (`.github/package/product.json` for Design, `tools/package/inventory-entry.json` for Video
   Editor), write `.github/release-notes.md` naming `X`, and merge to `main`. `X` must be newer
   than everything already offered: an installed copy is never replaced by the same version.
2. Run that repository's **Release** workflow. It is rehearsal-only by default; publishing needs
   the approval phrase and the `release` environment. It uses no secrets.
3. Here, download the published ZIP and run
   `node scripts/plugin-release.mjs adopt <id> X --zip <zip> --commit <released commit> --report <report.json>`.
   Copy any new required notices and reviewed runtime files from the add-on's file list into the
   inventory entry, and update the catalog entry if operations or description changed. Merging this
   pull request is Amble's review of the bytes that will ship.
4. Run **Plugin release** with `rehearse` on the branch (`plugin` and `version` inputs). It takes
   the archive, checks the pin, the build attestation and the package, and publishes nothing.
5. Tag the merged commit `plugins/<id>-vX`, run **Plugin release** from the tag and approve the
   `plugin-release` environment. It copies the same bytes to `AmbleCode/amble-releases` and updates
   the add-on feed and plugin list.

`node scripts/plugin-release.mjs newer <id> <version>` checks the version against the feed, the
latest release manifest and the published release tags.

The Video editor carries its recognition and segmentation models, so its archive and feed entry may
be up to 150 MB and packages with deflate. Every other add-on stays at 50 MB stored. Apps and
computers older than the desktop app that added 150 MB support refuse a larger archive.

Design injects one fixed script into preview frames and the desktop admits it by hash. If a release
changes that script, regenerate the digest with
`node app/packages/app/scripts/build-design-overlay.mjs --source <unpacked>/client/comments/overlay-runtime.ts`
and ship a desktop release before, or together with, requiring it: older desktops block a new script.

### Removing the old folders later

Deleting `app/extensions/amble-design` and `video-editor` does not affect packaging or release
checks. In the same change, move or delete what still imports them: the browser tests in
`app/packages/app/src/features/plugin-inventory/extensions/`, the Design picker test in
`app/packages/desktop/src/features/safety/renderer-security/index.test.ts`,
`app/packages/server/src/server/plugins/amble-design.e2e.test.ts`, the per-directory check in
`demo.test.ts`, their entries in `app/oxlint-baseline.json`, the `.gitleaks.toml` allowlist line and
`build-design-overlay.mjs`'s fallback path.
