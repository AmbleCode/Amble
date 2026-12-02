# Claude Code mods in Amble (formerly Amble)

This bundled Amble plugin manages Claude's native plugins on the selected computer.
Mods are JavaScript or TypeScript components inside Claude plugins; they do not
become Amble client plugins. Installation and updates remain owned by Claude Code.

Open **Settings → Plugins → Claude Code mods**, or select **Manage Claude Code mods**
in Command Center. Existing Claude installations appear in the list. To install
another one, add its GitHub or HTTPS marketplace if needed, enter the same
`name@marketplace` used in Claude Code, and review the computer, user scope and
trust notice before applying the change. This also changes native Claude Code
outside Amble. Opening the screen never installs or enables anything.

The screen manages user installations only. Project, local, managed and synced
entries remain visible with their existing owner. Removal, enablement and updates
use the same review step. Marketplaces requiring a custom install command must be
reviewed in Claude's terminal manager; this plugin never supplies blanket command
approval.

Removal keeps the plugin's persistent data directory. Claude may delete its saved
options and secrets when the last installation is removed; the review states this
before applying the change.

Claude Code **2.1.287 or later** is required. The manager uses the host's configured
Claude command and environment. Native mod hooks work in SDK sessions; native
Claude panes and UI replacements do not render in Amble. Other providers do not use
these plugins. Existing sessions are not restarted by settings changes.

Plugins and mods are trusted, unsandboxed code. They can access files, credentials,
programs and the network and can change Claude's permission decisions. Host owner
authorization is required for these RPCs; a project developer or app-only viewer
does not gain permission to manage computer-wide Claude plugins.

Implementation and source-bound acceptance are tracked in
[the Mods implementation record](../../../docs/implementation/claude-code-mods-20261002.md).
In particular, listing an enabled installation is not proof of successful loading
or execution in an SDK session.

After acquiring the shared runtime slot, run
`app/plugins/claude-code-mods/acceptance/run-native-sdk.ps1 -ClaudeExecutable <absolute-isolated-executable> -ExecutableSha256 <verified-sha256>`
on Windows for isolated native acceptance. The Job supervisor creates a private Claude home and a
locally authored mod, uses a loopback model endpoint and no user credentials, and
checks both enabled execution and disabled loading through the SDK's existing
settings sources. It verifies the CLI minimum before fixture mutation and terminates
the job and confirms zero descendants before removing the private home. It makes no
changes to the user's Claude installation settings. Download/extraction/compilation
and execution wait for the coordinator's runtime slot; installed 2.1.282 is unsuitable.

References: [Mods overview](https://code.claude.com/docs/en/plugins/mods/overview),
[CLI plugin commands](https://code.claude.com/docs/en/plugins/cli-reference),
[SDK plugins](https://code.claude.com/docs/en/agent-sdk/plugins).
