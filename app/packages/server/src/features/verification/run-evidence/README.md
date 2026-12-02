# Run evidence

Import `index.ts`. `createRunEvidenceService` reads existing owners through
`RunEvidencePorts`; it does not start or settle work. Each exact computer,
project, workspace, agent and native run has separate scope. The current grant is
checked before lookup, after awaits and again by `assertResponseCurrent` at
delivery. The existing Session must retain its synchronous final transport gate.
Cloned or source-changed results cannot reuse the response proof.

| Existing behavior                            | Retained owner / destination                           | Verification          |
| -------------------------------------------- | ------------------------------------------------------ | --------------------- |
| Conversation request and native settlement   | Injected `run`, Activity / Review result               | `service.test.ts`     |
| Goal status and completion                   | Native or managed goal owner; distinct from settlement | `service.test.ts`     |
| Declared scripts and structured assertions   | Project review / Project tests receipts via `checks`   | `service.test.ts`     |
| Independent review                           | Existing reviewer receipt via `reviews`                | `service.test.ts`     |
| Task accounting and missing coverage         | Task budgets / runtime via `usage`                     | `service.test.ts`     |
| Source, policy, grant and outgoing authority | Injected Session/project owners                        | denial and race tests |

Source and policy changes stale previous receipts. Missing/failed owners stay
missing/unknown, never a success. Test/browser exit zero is process completion
unless the test owner supplied structured assertion evidence. Restart does not
synthesize history. No raw command output is accepted by this contract.
Full host/UI composition and installed acceptance are recorded by the coordinator
in the v0.2.0 implementation record.
