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
