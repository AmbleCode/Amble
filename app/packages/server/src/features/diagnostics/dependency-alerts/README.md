# Dependency alert session adapter

Public entry `index.ts` composes an injected bounded GitHub reader, the existing
host session/workspace authorization owner, and original-session final delivery.
There is no credential store or independent runner. A module lifetime aborts
pending work on dispose; at most two correlated reads are pending per session.
Successful replies have one-shot WeakMap ownership checked synchronously at the
actual transport send boundary. Forged, replayed, disconnected or revoked replies
are refused. All failures use bounded `DEPENDENCY_ALERTS_*` codes.

`integrations/github` owns provider behavior. It uses fixed shell-free CLI args,
5-second bounded origin reads, a 30-second/1 MiB API read and caller cancellation.
Only parsed github.com origin identities are admitted; no caller-selected remote
or server-supplied URL is followed. Exact origin and current authority are checked
after the API read. CLI credentials and diagnostic stderr never leave the host.
No source scan, global polling, package installation, GitHub write or native
provider inference occurs. Resource/authority owners remain unchanged.
