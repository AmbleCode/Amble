# Provider conformance

Public entry: `index.ts`. `createProviderConformanceService` reads an already
loaded session through injected current host authorization, source and runtime
ports. `inspect` never starts a provider or inference. `diagnose` is an explicit
read-only action supported only by the exact installed version/session and
expected runtime/configuration identity. No diagnostic port means unsupported.
The native provider/tool diagnostic owner retains API/process/account authority.

Configured, delivered and observed are independent columns. Prepared Copilot
instruction files qualify configuration; plugin session config qualifies
delivery to that boundary. Neither qualifies native instruction consumption or
same-turn compaction. Observations require an exact runtime version, timestamp,
source, policy and native/installed diagnostic reference. Conflicting facts stay
unknown; wrong versions or changed sources are stale. Missing versions stay
unknown. Raw errors, source text, tools, arguments and credentials are excluded.

| Existing behavior                              | Retained owner / destination                          | Verification                                  |
| ---------------------------------------------- | ----------------------------------------------------- | --------------------------------------------- |
| Instruction transport                          | provider-instruction-delivery report                  | `qualification.test.ts` shared fixture matrix |
| Native capabilities, history and permissions   | loaded provider runtime evidence                      | exact version/source tests                    |
| Explicit installed diagnosis                   | injected existing native API, provider diagnostics UI | `service.test.ts` dispatch/denial/race tests  |
| Current grant/session/source and outgoing data | Session boundary and `assertResponseCurrent`          | revocation and stale-response tests           |

`assertResponseCurrent` must precede the Session's synchronous final outgoing
gate. `responseCurrent(report)` retains the original runtime/native-read guard
at that final gate; the enclosing runtime still owns current source fencing.
Disposal aborts owned requests; it does not cancel native tasks. Fixture
passes qualify adapter behavior only, never installed consumption. Actual
installed diagnostic acceptance remains an independent coordinator gate.
