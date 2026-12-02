# Optional development tools

The desktop download recommends Node.js with npm for app dependencies and Git
for project history and cloning. These tools are optional system installations;
Amble's private provider runtimes retain their existing setup and consent owner.
No package manager, account, provider or model is enabled by opening setup.

On Windows, `../nsis/development-tools.nsh` contributes a page immediately before
installation. Both choices start unchecked, survive Back/Next, and run only
after that page is explicitly accepted. `customInstall` calls this feature
after Amble has been copied. Silent installation, automatic updates and
uninstallation cannot install tools. The existing graceful-stop and VDD hooks
remain in `../nsis/installer.nsh`.

`../nsis/development-tools.ps1` inspects PATH, freshly persisted machine/user PATH,
registry locations and normal installation folders without executing discovered
tools from an elevated installer. Available tools are kept; incomplete Node/npm
installations need explicit repair. Missing tools use only the installed,
Microsoft App Installer's verified WinGet and the fixed
`OpenJS.NodeJS.LTS` / `Git.Git` package IDs from its `winget` source. Machine scope,
normal integrity verification, no-upgrade behavior, publisher installers and OS
elevation stay with WinGet. The page discloses scope and agreements with links.

Successful package execution is followed by another file-availability check;
it does not establish runtime compatibility with every project. Restart-required
and failed outcomes retain Amble and offer vendor downloads. No tool is removed
when Amble is uninstalled. Diagnostics use fixed `TOOL_SETUP_*` codes without raw
installer errors or private paths. Real vendor downloads, UAC, PATH inheritance
into a newly launched Amble and partial/reboot outcomes need installed acceptance.

On Mac, `setup.applescript` presents explicit Node/npm, Git/build-tools and Check
tools choices. Done/Not now preserve current work. Node setup opens the official
download page with instructions for the LTS macOS `.pkg`; it does not download
or execute a script from the web. Git setup requests Apple's Command Line Tools
installer, which retains its terms and approval. The helper checks login-shell
tool discovery, treats `/usr/bin/git` as a stub until developer tools exist,
preserves version-manager choices and labels a requested installer as unfinished.
Check tools reports discovery, not a verified project build.

`index.cjs` compiles the AppleScript as an execute-only app under architecture
specific `dist/development-tools-*` during the existing Mac `beforePack` hook.
It never launches setup during packaging. `mac.extraResources` places the app
inside the main app's Resources for the existing recursive signing/notarization
owner. The generated app is excluded from ASAR and other platforms' payloads.
`afterPack` appends its physical packaged path to the existing DMG options object,
preserving the main app and Applications entries. DMG assembly copies signed
bytes later. The ZIP retains the nested helper without automatically running it.
The Mac release must verify the helper's signature, Gatekeeper and offline
launch from the final notarized DMG as well as ordinary app acceptance.

Run the focused Windows policy tests with Node:

```powershell
node --test app/packages/desktop/scripts/nsis/development-tools.test.mjs
node --test app/packages/desktop/scripts/nsis/upgrade-installer.windows.test.mjs
node --test app/packages/desktop/scripts/development-tools/packaging.node-test.cjs
```

The first two use native Windows fixtures without downloading development tools.
The third uses actual DMG option resolution and signing-path discovery. Its
AppleScript compile case runs only on Mac and requires the installed
`amble-build` launcher with real external-volume temporary/build paths. Native
dialogs, successful downloads, signing/notarization and final DMG acceptance
cannot be qualified from Windows. Exact attempts and limits are in
`docs/implementation/installer-development-tools-20261017.md` and the release
test ledger.

## Compact Windows installer layout — October 23, 2026

The official 0.1.8 clean-VM run at 1024 x 768 exposed consent text and three
license/source links below the optional-tools page. The v0.1.9 source now keeps
all controls inside the Modern UI's 140 dialog-unit page, retaining the original
consent copy, all links, unchecked defaults, Back/Next state and install gates.
The structural layout regression checks all controls for clipping and overlap;
it does not qualify text wrapping, high-DPI accessibility or the actual installer.
Those require a new artifact's interactive acceptance. The official 0.1.8 artifact
and VM failure snapshot remain unchanged.

Both optional tools also failed in that VM run. No raw helper exit/status was
exported, and both normal WinGet log folders were absent. The failure cause is
unproven; the layout correction does not claim to repair helper installation.
Existing helper discovery, publisher/signature verification, package IDs,
consent, machine scope, integrity checks and recovery remain unchanged.

### Windows package-signed WinGet

Some Store App Installer releases package-sign WinGet without an embedded
Authenticode signature. A missing embedded signature alone grants no trust. The
helper retains the valid Microsoft executable-signature path; a NotSigned file
requires the exact current-user Microsoft package identity, Store/System origin,
non-development registration, usable package status and successful Windows
VerifyContentIntegrityAsync verification. It rechecks registration/status after
verification. The exact installed package supplies winget.exe; PATH executables,
wrong packages, tampering, unavailable verification and a 15-second timeout are
rejected. No package registration, repair, update or download occurs during trust
verification. The API bridge and installed vendor setup still need native
qualification; fixture passes alone cannot establish an installed result.

Microsoft documents content verification separately from origin/status:
https://learn.microsoft.com/en-us/uwp/api/windows.applicationmodel.package.verifycontentintegrityasync
https://learn.microsoft.com/en-us/uwp/api/windows.applicationmodel.packagestatus.verifyisok
