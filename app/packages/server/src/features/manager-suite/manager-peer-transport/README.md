# Manager peer transport

`index.ts` exposes a dedicated proof-admitted socket door and daemon-owned client.
The existing pinned encrypted transport supplies the channel. Bootstrap owns
construction and disposal. No ordinary Owner Session, provider, filesystem gateway
or saved credential is constructed here.

Tiny challenges and proofs are bounded separately from task payloads. Payloads
contain selected IDs only and are parsed after proof admission. Every reply has
strict correlation, task/grant/generation binding and a byte bound. The service
retains human approval, scoped current authority, reservations and evidence owners.
Disconnect retires its issuer lease. Transport timeouts preserve unknown mutation
identities; callers inspect the durable result before retrying.

This module alone does not establish target task execution or remote background
support. The enrollment, source approval and target Manager adapters must be mounted
and qualified separately before that capability is advertised.
