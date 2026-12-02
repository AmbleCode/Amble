# Startup cleanup ownership

`index.ts` is the host-private entry point. AgentManager owns one instance beside
its registration, background-task and per-agent lifecycle owners. Launch contexts
receive a scoped reservation interface; it is never stored in agent configuration
or supplied by clients. Provider registry replacement does not replace this owner.

Codex reserves its verified original native home/thread before app-server startup
and binds the exact session plus its actual-closure callback before connecting.
Failures quarantine that session. Pending spawns, signal dispatch and child exit
stay owned after a bounded caller observation fails. Another agent cannot reserve
the same native identity, and the same agent cannot select another native key to
bypass its unfinished startup. Retrying an already failed cleanup retries the
same callback, without releasing the old native identity first.

Only AgentManager's registration handoff adopts a connected session, after it is
installed and activated. The owner checks the captured agent, project, workspace,
principal and generation. Stop, close, archive, replacement input, account-choice
changes and shutdown retire the existing generation through the manager's normal
continuation/lifecycle paths. Late canceled factory results retain weak tombstones
and cannot register after their process closes. Cleanup promises join the existing
host background-task drain; no second scheduler, runtime registry or global service
is introduced.

Standalone Codex consumers without this host owner await actual cleanup before
receiving a failed factory result. Ordinary metadata/history/archive transport
disposal retains its existing awaited behavior. Source and controlled unit tests
do not establish installed-runtime or native process-tree acceptance.

The bound callback tracks startup operation settlement and every spawned client
for every resume purpose, including history-only and same-home startup. Pending
spawns stay covered until the late child is tracked and truly closed. Cleanup
failure is not operation closure. The Codex startup callback retains a failed
ordinary disposal under its private actual-closure helper before settling.
