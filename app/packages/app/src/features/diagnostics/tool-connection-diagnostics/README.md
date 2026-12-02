# Tool connection diagnosis

Tools composes this feature through `index.ts`. Diagnostics lives in a collapsed
settings drawer. Saved servers and optional conversations use the shared pickers;
conversation search includes all loaded conversations rather than the former first 40. With no saved servers, the drawer offers only the empty state. Selection is inert. Explicit review
reads the saved host registry; explicit Test initializes and lists tools on a
qualified JSON HTTP server, using headers held by the host. No native provider,
local command, tool call or authentication flow starts. The report is always a
timestamped last SDK probe, distinct from native provider authentication/history.

`model.ts` owns pending/review/report/schema state, safe errors, generation fences,
selection cancellation and disposal. `panel.tsx` uses existing controls/theme tokens.
`tools-section.tsx` owns the optional host-capability/Owner UI gates and invalidation
subscription; host authorization remains authoritative. Hidden/disconnected/revoked
views retire their model and cancel its operations. Config changes invalidate even
when registry summaries conceal changed credential values.

The drawer retains only the selected server and conversation display while closed.
Its visibility boundary unmounts the model and event subscription, aborting pending
requests and discarding reviews, reports and schemas. Reopening seeds the still-valid
selections without making a request; deleted servers or unloaded conversations are
pruned. Changing computer or client identity creates a fresh drawer. Selected schemas
use a searchable picker, so discovery does not introduce another long button list.
The settings disclosure exposes its expanded state to web and native accessibility.
Web selects the shared anchored picker at every width; native keeps the compact
sheet. The current web sheet scrollable calls an unsupported findNodeHandle API,
so the web path uses the existing supported presentation rather than mocking it.

Only names/count/partial status come back from a probe. A clicked discovered name
requests one cached schema; neither operation adds agent context. Native lazy
discovery remains unreported. A selected conversation's captured launch comparison
does not establish its current connection, authentication or per-transport support.
Conversation Project context → Compatibility retains native historical observations.

Manual checks: `docs/validation/research-12-20261008/07.md`. The acceptance fixture
lives under `app/test-fixtures/tool-diagnostics`, outside the renderer boundary.
Run the explicit `browser.config.mts` route; it uses real daemon/client/HTTP MCP and
themed controls, starts no live provider and uses owned headless browser resources.

## Native conversation connection

After selecting a saved server and conversation, **Check conversation connection**
reads the already loaded provider's native status through the optional
`nativeMcpHealth` capability. This action is separate from the saved HTTP SDK test.
An old host shows an update state without receiving an unknown RPC. Missing,
unknown, unavailable, failed, disabled and sign-in-required states remain distinct.
Connection status alone never establishes authentication.

Supported idle Claude sessions can offer **Reconnect selected server** after a
fresh observation. The separate action uses the original server/session/account
claim; it does not sign in, toggle a server, reload configuration or submit a tool
call. Codex currently supplies qualified native status only. No raw endpoint,
login URL, credential or native error is rendered.

`native-model.ts` owns explicit requests, cancellation, late-result fencing and
one-use recovery presentation. `native-panel.tsx` uses the shipped controls/theme
and memo-binds its model to client/server/conversation. Layout cleanup and inherited
panel visibility retire pending work. The outer diagnosis owner also unmounts on
disconnect/Owner loss and changes its identity on client/config invalidation.
No polling is introduced. Real light desktop and dark compact fixtures exercise
explicit status/reconnect, old hosts and late client replacement.
