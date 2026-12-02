# Chat file links

FilePanel also composes this public provider for Markdown files and workspace-backed
artifact tabs. Authored hrefs resolve from `relativePathBase` (the document-directory
input, also set by the Markdown preview); a panel that only knows its `documentPath` has the
base derived from it, so both agree. `workspaceRoot` retains the original read/download scope.
No document path is supplied for chat, preserving its current filename lookup.
The web anchor owns activation and focus; its visual text retains hover styling
without a second interactive link. Native selectable-text/long-press routing stays
unchanged. See the [Markdown file-link record](../../../../../docs/implementation/markdown-file-links-20261008.md).

Question/prompt text uses `LinkifiedText` from this public entry point. Labeled Markdown
links, bare URLs and host/workspace file paths dispatch through `AssistantMarkdownLink`,
including local App Preview routing and the existing file/browser context menus. Prompt
links use a single keyboard-focusable web anchor and nested native Text; the question's
layout, answers and submit/dismiss owner stay in `QuestionFormCard`. Code examples remain
literal. Links do not grant file access. See the
[implementation record](../../../../../docs/implementation/question-prompt-links-20260930.md).

Local HTTP/HTTPS webpage links dispatch to the injected App Preview handler.
`features/app-development/app-preview/links` owns host/service resolution and keeps page paths,
queries and fragments. Public URLs keep the existing external-browser behavior;
the link menu's Open uses the same dispatch as tapping. Phone builds retain their
existing preview profile switch; disabled builds report unavailable before requesting
a viewer. See the
[implementation record](../../../../../docs/implementation/local-web-preview-links-20260929.md).

File links use the existing host file resolver. Tap opens the file or its media preview;
long press on a phone (right click on desktop/web) opens the shared file actions menu.
Download uses `useFileDownload`, the same action as the project's Files list. Long press
also starts ambiguous-name lookup because native devices have no hover event.

The menu resolves the same read target as file previews. Download authorization remains
with the host's workspace file gateway and one-time token API; a link is not a grant.
Absolute and home-relative paths retain the host's existing access policy. Public web
links retain Open and Copy link rather than being fetched through the PC.

Authored CommonMark destinations may contain spaces when wrapped in angle brackets:
`[Report](<C:/Users/test/Company Records/report.md>)`. Enriched Markdown supplies
those spaces literally; the compatibility parser supplies URL escapes. Both resolve
the exact file through the same selected-host action. Keep the whitespace guard on
inferred prose/inline-code paths so commands remain literal. Percent-encoded spaces
(`Company%20Records`) also work and support older clients affected by the raw-space
bug. Use `C:/...` for Windows paths, without adding a leading slash or changing the
selected computer. See the [repair record](../../../../../docs/implementation/windows-document-links-20261023.md).

On a known Windows host, `/C:/...` file links normalize to `C:/...` for both previews
and desktop opening, including files outside the selected workspace. The host still
authorizes the request; Developer and app-only access remain restricted. Desktop-open
failures show translated file/folder guidance with `DESKTOP_OPEN_FAILED`, keeping
Electron IPC names and private paths in the diagnostic cause. See the
[Windows repair record](../../../../../docs/implementation/windows-external-file-links-20261007.md).

The shared download store uses the negotiated, authorized connection transfer for native
phones and installed desktops, and for browsers on relay. Secure account-LAN listeners
do not expose a plain HTTP file endpoint; capable phones use the connection even when
the active route is local. Received size and SHA-256 are verified before save/share.

Older hosts retain their direct HTTP fallback. Browsers on direct routes keep their
existing browser handoff. Legacy transports without route metadata retain their saved
direct address fallback when connection transfer is unavailable. An explicit relay never
falls back to a saved LAN address: an older host produces update guidance before issuing
a token. A changed direct endpoint during legacy authorization requires another Download.

Phone downloads stream to a uniquely reserved cache file and report progress. Negotiated
transfers support Cancel and reject corrupt bytes; legacy HTTP downloads reject error
bodies. Failed transfers clean partial files before opening the OS save/share sheet. Choose a
destination there to keep the file outside Amble's cache or open it in another app. The
cache alone is not a permanent Downloads library. Web delegates saving to the browser
and reports that handoff without claiming the transfer completed.

The root app layout's `DownloadToast` presents the active download in a compact,
bottom-right overlay with safe-area margins. It retains transfer progress, supported
Cancel, persistent errors with Close, and three-second dismissal for completed,
cancelled and browser-handoff states. Download, authorization, save/share and file-open
actions keep their existing owners. See the
[compact toast record](../../../../../docs/implementation/compact-downloads-20261016.md)
for the retention map and validation limits.

See [the original phone implementation](../../../../../docs/implementation/phone-file-downloads-20260929.md),
[connection transfer](../../../../../docs/implementation/remote-file-downloads-20261004.md),
and [the local phone repair](../../../../../docs/implementation/phone-local-downloads-20261006.md)
for retained behavior, validation and device-only limits.
