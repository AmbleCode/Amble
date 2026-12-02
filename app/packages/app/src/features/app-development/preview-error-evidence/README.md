# Scoped preview error evidence

`index.ts` exports `getScopedPreviewErrorEvidence(scope)` for review-packet
composition, plus the local guest collector. Scope is `{ serverId, workspaceId,
browserId, cwd }`; `cwd` participates in equality but is never returned in evidence.
The parent owns review-packet composition. This feature adds no RPC/provider probe.

The Electron pane attaches only to its existing project webview `console-message`
event. Installed Electron defines level 3 as error. An online same-computer host,
loopback web page and non-private preview are required. Hidden panes pause
collection. Navigation refreshes support; unmount/scope changes remove listeners
and mark retained observations historical. Native, remote, public and non-Electron
surfaces report unavailable; collection never spans the user's browser.

The store retains at most 32 scopes and 20 observations per scope with an overflow
count. An observation has a timestamp, constant diagnostic, bounded constant error
summary and numeric line. Arbitrary console text, stacks, source IDs, URLs and
paths are discarded rather than relying on regexes to recognize every credential.
Evidence copies cannot mutate stored observations. A replaced collector cannot
alter the new owner's entry.

Availability means collection support, never healthy rendering. Empty observations
mean only that no eligible error was observed. A paused/disposed collector retains
last-known observations with explicit scope/status. `collector.test.ts` covers
these boundaries. A hidden Electron 44.2.0 webview probe exercises the actual event,
redaction, hidden pause and disposal; it does not qualify an installed Amble release.
