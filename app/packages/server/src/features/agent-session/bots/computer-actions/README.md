# Bot computer actions

Public entry: `index.ts`. This module layers explicit Bot browser grants and a
redacted journal over the existing `BrowserToolsBroker`. It does not construct a
browser host, desktop streamer, filesystem gateway or process runner.

The host adapter resolves the canonical agent's current Bot page binding,
workspace, owner and working directory. Owner grant/revoke requests name an exact
host/specialist/agent/workspace/tab and use expected revision. Browser tab
membership and nonprivate availability are freshly checked by the existing native
browser owner. The existing browser-tools preference remains required. Enrollment
is independent of grants: the raw browser facade (`guard.ts`) is written to deny
enrolled Bot agents even if their explicit grant is missing, disabled or
inaccessible. **It is not wired (found 2026-11-28):** the daemon hands agent tools
the unguarded broker, so the ordinary `browser_*` tools reach Bots, and neither
this guard nor the Owner's computer rules apply to them.

The Owner's computer rules editor (`computer-policy/rpc.ts`) uses its own wider
lookup, `rulesScope`: a Pages binding, else the conversation's runtime enrollment
or saved Bots chat. Grants and these actions still require the binding.

Only navigate/read/snapshot/screenshot/logs/click/type/key/scroll are available here.
`logs` returns the tab's console messages and network requests with cookies, keys and auth values
masked by `redact-log.ts`; headers and bodies are not captured. It is journaled as `read`. The owner
reads the same log with the `browser_log` request (feature `botComputerBrowserLog`).
Input requires an opaque one-use receipt from a snapshot taken within 30 seconds,
bound to the current grant, Bot binding, exact tab and durable pause/resume
revision. A fresh native snapshot must still match before input; native reference
fingerprints and workspace authorization run as usual. Every awaited boundary
rechecks authority; late responses after revoke/pause are suppressed. Receipts are
memory-only, so restarting cannot revive them. The existing broker owns transport
timeouts and requests already dispatched to a native host; cancel/revoke cannot
undo an input it has already accepted.

The atomic private store keeps at most 512 exact grants and 200 journal records.
Grant/revoke records are committed with their policy revision. Journal fields are
strict enums, actor/status/time and opaque target IDs; no input, commands, paths,
page text, URLs, screenshots or credentials are stored. The host's canonical
file/shell event projection adds observations only and cannot execute or authorize
those tools. Pending journal entries from a previous process are presented as
interrupted. Existing conversation history remains canonical and more complete.

Native view/control/takeover and manual pointer/keyboard activity retain their
existing viewer owner. No continuous screenshot polling or new capture authority
is created. The inline card renders actual canonical tool results and opens the
existing explicitly selected viewer through an injected action.
