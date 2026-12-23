# VSCodium desktop Extension

`index.ts` owns the optional trusted main-frame IPC handlers and quit disposal.
`catalog.ts` pins reviewed official REH-web archives per target; targets awaiting
qualification retain 1.135.06055. Its selected release supplies download and cache
identity and the controller's status version. Metadata from the public community
registry cannot select executable sources. `controller.ts` owns the single
install/launch operation, native consent, cancellation and safe status.
`engine.ts` starts the authenticated loopback server with a minimal inherited
environment and descendant shutdown through the existing tool-runtime
project-process owner. `runtime.ts` composes that engine with an isolated
no-preload Electron window. Windows reuses ProjectJobHost and its existing native
build/unpack paths. `window.ts` owns navigation denial and the native Stay-default
unsaved-work guard. Failed cleanup retains ownership for retry.

`view.ts` and `view-handlers.ts` compose the embedded IDE page. It reuses the same
verified engine and starts it without a window, then returns only the authenticated
loopback origin, a dedicated persistent Amble session partition and a workbench URL. A
workspace file becomes the workbench `payload` (`openFile` plus goto line/column);
only files inside the selected workspace folder are accepted. Main allows exactly
one attach partition and origin, denies popups, blocks top-level navigation away
from that origin and removes the browser keyboard preload so editor shortcuts stay
native. The renderer parks an inactive page at 1x1 rather than destroying it, so
unsaved buffers survive tab switches. No agent composer, remote client or peer
protocol connection is added.

The workspace VSCodium IDE tab offers the download while the IDE is missing. Downloading does
not launch an IDE. Open IDE uses a native local folder chooser. Close warns to save
work and stops only this IDE; removal preserves projects and user IDE data.
Remove IDE is on the plugin's page in Settings > Plugins. It is refused while the separate IDE
window or the embedded engine is running; no engine is stopped to delete it, so quit and reopen
Amble first. This
is trusted local software, not sandboxed workspace execution or remote client access.
Once installed, opening a code file from a workspace Files view or the command-center
file search reveals the embedded page instead of a Amble editor tab; rendered previews
(Markdown, HTML, PDF, images, media, documents and spreadsheets) keep their readers.

See ADR-0048, `docs/implementation/vscodium-extension-20261003.md` and
`docs/implementation/vscodium-ide-page-20261101.md` at repository root for source
evidence and installed-platform limitations. The embedded page has no connection to
the agent composer, no automatic selection transfer and no alternate orchestration
lifecycle.

`remote-host.ts` lets the local daemon ask main to start this same engine for a project
folder so a remote Owner or Developer can view it through the rendered-browser stream (see
the ADR-0048 addendum). Main validates the folder, refuses while the standalone window is
open, and keeps the connection token in main; `IdeViewRuntime` serves every folder from one
engine and stops an idle streamed engine after five minutes.
