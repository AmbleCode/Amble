# Agent engineering session boundary

`index.ts` composes scoped task context, worker retrieval, reviewed lessons,
explicit selected evidence and runtime observations through injected existing
owners. Parent Session owns role/principal/workspace/project/agent admission and
real transport registration. Every new request checks its newly resolved authority
before group reuse. Groups retain exact principal/placement/native-session scope
and own context, retrieval and runtime disposal.

Replies retain one original-object proof and a serialized payload fingerprint.
Only one async admission may validate a reply; altered metadata/content, clones,
replay, revoked scope, cancellation or disposal fail closed. Final synchronous
consume checks the same payload and retained authority. Source owners revalidate
context/retrieval, and lessons require `assertLessonsCurrent` before execution
and outgoing delivery. Selected evidence is re-resolved from the same explicit
conversation/message identities, never supplied as client text.

Runtime uses the worker's public execute/async freshness/synchronous freshness/
dispose contract. Protocol parsing may clone its wire result, so the original
runtime object remains bound to the runtime's own proof for both output checks.
Missing runtime/lesson owners remain unavailable. No provider, index, filesystem
service, orchestration core or approval engine is constructed here.

`index.test.ts` covers injected source checks, payload mutation, concurrent
admission, group reuse denial, runtime source identity and lesson freshness.
`host.test.ts` drives actual Session dispatch with file-backed registered scope,
the real skills catalog and selected committed timeline. `egress.test.ts` drives
actual modern/legacy Session output and final consumption, including late
revocation, changed roots/native identity, source changes, Memory blocks, inert
draft scanning and replay. Their shared `test-fixture.ts` starts no provider or
process and removes only its verified temporary directory.

The adjacent SDK and authorization suites cover old hosts, real request/waiter
correlation, mutable caller inputs, exact scope/action matching and management
permission in both directions. These integrated suites await the coordinator's
input-bound FIFO receipt; source fixtures are not installed-host acceptance.
