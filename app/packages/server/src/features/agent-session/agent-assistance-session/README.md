# Agent assistance session composition

`createAgentAssistanceSession` is the narrow transport adapter for the existing
project filesystem/semantic-search owners and the Improve request feature. Session
constructs it once and aborts it at disposal. Bootstrap constructs and disposes the
single host semantic-search service; no route constructs another manager or index.

Semantic requests carry exact agent, workspace and checkout scope. Session retains
the agent's native session and resolves the existing code-intelligence access port.
The filesystem gateway and Owner authority authorize incoming operations
and outgoing citations again. (Developer access is retired, ADR-0146.) Owner access admits status/search/resolve only
within the approved source root; configuration, indexing, cancellation and disable
require current Owner authority. App-only viewers are denied in both directions.

Each semantic response retains its original access/native-session authority in a
two-stage guard keyed weakly by that exact response object. Async admission runs
after the existing Developer outbound queue/filter and on Owner delivery. The semantic
service rechecks current inventory, path grants and citation revisions, with the
original async authority check last. The actual modern send callback and legacy
delivery then synchronously consume the original scope/native/principal fence,
with no await before the socket callback. `SemanticSearchSessionAccess.current`
is a feature-specific synchronous port; the generic code-intelligence access
contract stays unchanged. A late session replacement, source edit, revocation,
disconnect or disposal suppresses delivery. Missing or already consumed guards deny;
there is no persistent request/fence map or new generic delivery mechanism.

Improve request retains a separate `daemon.manage` boundary. Its cancellation map
belongs to this connection and uses both original request ID and workspace. Disposal
aborts owned inference; no cancellation operation targets an existing chat run.
Failures return bounded diagnostic codes without provider paths or credentials.

New host capability flags are optional. The client gates every new request on the
corresponding host flag; existing connection/pairing versions and workflows retain
their owners. Peer release compatibility still requires the normal release matrix.
