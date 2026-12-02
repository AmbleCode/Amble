# Store in-process providers

This adapter selects inference transport for the Mac App Store host edition. It
does not implement an agent core. `RemoteAgentClient` still constructs
`AmbleAiAgentSession`, owns private continuation through `RemoteContextStore`, and
composes the existing project filesystem gateway, approval modes, terminals and
Amble tools under their current host authority.

The registry admits positively identified saved local-model profiles and saved
API-key profiles from `DirectProviderKeys`. Keys come only from the profile's
effective host-owned environment. Launch input and ambient process credentials
cannot select or replace them. Local Ollama, LM Studio, llama.cpp and compatible
HTTP endpoints require no Amble account and start no CLI. Models and keys retain
their existing config owners; this adapter never changes configuration.

`integrations/store-in-process` maps inference-only requests onto the existing
bounded compatible streaming transport and first-party OpenAI transport.
Anthropic messages use native client tool-call/result data, without executing
tools at the service. Google and DeepSeek use JSON tool-request data: each
request serializes canonical history into one user text body and emits no native
tool declarations, tool-result roles or reasoning signatures. The existing
strict parser returns tool data to the same local approval/gateway loop. This is
a fixture-qualified inference contract, not native tool-history parity or live
vendor acceptance. Missing successful stop/DONE, truncation, refusal termination
and unexpected native tool calls fail before tools or final output.
The actual completion owner derives this mode from those known normalized
endpoints too, so saved compatible profiles cannot override it with native tool
capability metadata. Ordinary custom and local native-tool behavior is retained.

Unknown service dialects and native sign-in profiles stay
unavailable rather than selecting a hosted proxy. Existing native OpenCode
remote execution remains withheld: its `remoteModel` marker describes model
location, not an in-process executor.

## Retention map

| Existing behavior                           | Owner / destination                                     | Verification fixture                     |
| ------------------------------------------- | ------------------------------------------------------- | ---------------------------------------- |
| Saved local model and secret                | Local model catalog and config store, unchanged storage | Catalog + session add/Test fixtures      |
| Named API key                               | Existing direct-key source and effective environment    | Resolver and registry fixtures           |
| Read/edit/create and symlink isolation      | Existing project filesystem gateway                     | Actual temporary-project tool loop       |
| Build approvals and Plan denial             | `AmbleAiAgentSession`                                   | Approval, denial and withdrawal fixtures |
| Stop and subsequent turns                   | Existing session interrupt plus bounded transport       | In-flight cancellation fixture           |
| Persistent continuation and model switching | Existing private remote context store and authority     | BYOK reopen/switch fixture               |
| Terminal and Amble tool authority           | Existing `RemoteAgentClient` composition                | Existing terminal/context/gateway suites |
| Direct distribution                         | Original provider factories                             | Existing registry suites                 |

## Recipient permission and lifetimes

`BuildProviderRegistryOptions.storeInProcessRuntime` and
`LocalModelSessionOptions.storeInProcessRuntime` receive the host-owned consent
runtime. Each scoped request includes an explicit `purpose` (`catalog`,
`completion` or `screening`), exact provider, model and normalized endpoint. The
catalog model `*` is a metadata identifier; its grant cannot authorize completion.
The host owns grants, disclosure versioning, polling and revocation. Provider
code cannot grant permission.

One completion scope is pinned to its exact grant generation for the whole user
turn, through model iterations, approvals, tools and any pending checkpoint.
Revocation interrupts the existing session, including terminal and Amble tools;
an off/on cycle cannot grant an old turn a new scope. Cleanup captures that exact
turn and closes on completion, failure or cancellation. An explicit later user
turn may acquire new grants. Paid and Free screening also retain their own
purpose-specific turn scope through their existing transport owners.

Scopes check immediately before network and after response; original host,
context, harness and screening authority is checked again after consent awaits
at the outbound boundary. Compatible streaming stays bounded
by the existing transport. Redirects fail. Local-model HTTP discovery/Test keeps
its scope until response consumption or cancellation, and session revocation
aborts all owned requests. Async checks also run before tools, at the gateway's
write commit and before final output after any private checkpoint.
Native Amble-tool and terminal dispatch rechecks the same pinned recipient after
the existing awaited native-owner/terminal authorization, without waiting for a
revocation timer to notice a changed grant generation.

## Endpoint provenance and limits

The initial URL/dialect table came from a source list
Amble no longer carries. That metadata alone does not prove a
model-list route or native tool-history compatibility. Primary documentation read
on October 24, 2026 supports these direct catalog contracts:

| Source    | Primary catalog/transport documentation                                                                                                                                                             |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Anthropic | [Models](https://platform.claude.com/docs/en/api/models), [Messages](https://platform.claude.com/docs/en/api/messages/create)                                                                       |
| OpenAI    | Existing `integrations/openai` fixed first-party Responses owner and `integrations/provider-keys` protected model endpoint                                                                          |
| DeepSeek  | [Models](https://api-docs.deepseek.com/api/list-models/), [Chat](https://api-docs.deepseek.com/api/create-chat-completion/), [Thinking replay](https://api-docs.deepseek.com/guides/thinking_mode/) |
| Google    | [OpenAI compatibility](https://ai.google.dev/gemini-api/docs/openai), [Native signature requirements](https://ai.google.dev/gemini-api/docs/generate-content/thought-signatures)                    |
| Groq      | [API reference](https://console.groq.com/docs/api-reference), [Models](https://console.groq.com/docs/models)                                                                                        |
| Cerebras  | [Model list](https://inference-docs.cerebras.ai/api-reference/models/list-models)                                                                                                                   |
| Mistral   | [Model endpoints](https://docs.mistral.ai/api/endpoint/models)                                                                                                                                      |
| xAI       | [Models](https://docs.x.ai/developers/rest-api-reference/inference/models), [Chat](https://docs.x.ai/developers/model-capabilities/legacy/chat-completions)                                         |

Fireworks and Z.AI use configured exact model metadata; no speculative GET is
sent. The documented [Fireworks model-management API](https://docs.fireworks.ai/api-reference/list-models)
has a different account route and response shape. Its inference catalog is
unqualified here. The [Z.AI index](https://docs.z.ai/llms.txt) does not establish a
coding-endpoint model-list route. Without configured models, the provider reports
missing setup instead of inventing a catalog or claiming readiness.

Xiaomi and MiniMax remain withheld with saved keys preserved: their required
reasoning replay is not implemented by this adapter. See [Xiaomi replay](https://platform.xiaomimimo.com/docs/en-US/usage-guide/passing-back-reasoning_content)
and [MiniMax OpenAI compatibility](https://platform.minimax.io/docs/api-reference/text-openai-api).
BYOK OpenRouter, Vercel and Hugging Face routes also remain withheld pending an
exact downstream recipient policy; permission for a gateway origin is not proof
of permission for its selected model host. Model-list metadata never proves an
inference result, native tool support or live provider acceptance.
The same known-host policy applies to saved compatible-server profiles and local
add/Test HTTP boundaries, so a local profile cannot readmit these destinations.
Loopback, LAN and custom server choices remain available under their exact
configured endpoint consent; opaque downstream routes still need separate
qualification. This does not assert that an arbitrary custom server is local or
that its downstream recipients are known.

## Handoff — October 24, 2026

Delivered source: API/local transport adapter, registry selection, account-free
local model setup, scoped managed paid/Free turns, and optional async recipient
checks in the existing remote session. Focused fixtures exercise real file tools
over temporary approved roots and mock only the model transport/consent owner.

Validation belongs to the root's shared Windows FIFO. This worker ran no tests,
types, builds, dependency installs, provider inference or account operations.
The release ledger and root logs own actual results; fixture presence is not a
passing result or installed native acceptance.

Not delivered: a signed or installed Store application, bundled CLI/native account
qualification, arbitrary provider dialect support or live provider acceptance.
The supported API endpoint table is explicit in `config.ts`; a source absent
there remains unavailable. The main OpenAI, Anthropic, compatible vendor and
local HTTP paths need actual service acceptance separately. Whole-desktop,
source-host remote inference, Store billing and paired-preview qualification
retain their independent owners and gates.

Landmines: a catalog grant is not permission to send prompts. A renderer consent
switch is not host authority. `withFreeModel` retains the existing Free transport
and pins separate completion/screening scopes for each turn. Paid screening
retains the root-owned actual transport and its turn-scope hook. Each new turn
uses a distinct signal; old cleanup cannot dispose a later turn's scopes.
Recipient permission is separate from project authority;
neither permits filesystem access outside the selected gateway root.
