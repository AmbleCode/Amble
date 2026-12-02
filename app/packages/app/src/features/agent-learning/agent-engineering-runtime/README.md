# Connected run and provider evidence

Public entry: `index.ts`. `AgentEngineeringRuntime` composes existing Run evidence,
Provider capabilities and Progress observations inside the parent's Review result/
Inspect context destination. Props name the selected computer connection, project,
workspace, exact conversation and working directory. The actual computer ID comes
from the current handshake; no connection alias or made-up ID replaces it.

The connected owner reads the existing host runtime client, connection, current
agent placement and `daemon.manage` permission. The plain model uses current
`agentEngineering` calls for one initial bounded group of three reads and explicit
refreshes. It never polls, starts inference/checks or runs an installed diagnostic
on open. Diagnosis is an explicit button bound to the displayed runtime identity.
The host remains the authorization and diagnostic execution owner.

Visibility loss, revocation, client/host/project/workspace/agent changes and
disconnection clear metadata and retire late responses. Every request rechecks the
live connection/client and grant before dispatch and after delivery. Returned
records are validated with the strict shared runtime schemas and exact actual
computer/project/workspace/agent identity. Mixed native run IDs in a read group
are rejected; a later single-section read for a new run clears older sections.
Canonical work and composer drafts are not mutated.

| Retained behavior                                 | Owner / entry                                     | Verification                      |
| ------------------------------------------------- | ------------------------------------------------- | --------------------------------- |
| Run/check/review facts and details                | Existing host adapter; injected result openers    | model and connected browser tests |
| Provider capability evidence                      | Existing conformance panel + current typed RPC    | model and connected browser tests |
| Installed diagnostics                             | Explicit advertised capability button, host owner | dispatch and stale-runtime cases  |
| Progress advisories and permission waits          | Existing progress panel + explicit refresh        | connected browser test            |
| Old host, hidden, disconnected, denied and errors | Current client/host owners + scoped model         | late-result and boundary cases    |

Browser fixtures qualify connected rendering/dispatch only. Parent Session,
transport, mixed-host and installed/provider/device acceptance remain separate
gates. No screenshot or device acceptance is implied by source code.
