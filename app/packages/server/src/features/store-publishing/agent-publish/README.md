# Publication agent preparation

`index.ts` composes the existing store-submission and optional local-publish
owners through `createAgentPublishHostPort`. Its scoped registrar supplies
`inspect_publish`, `prepare_publish` and `get_publish_preparation`. The catalog
and bootstrap composition are integration-owned; supplying schemas alone grants
no authority. There is no execute or approve method.

An explicit `agentSchemas` scope registers schemas for provider process
manifests before a caller is bound. This keeps the tools in OpenCode's native
and compact manifest intersection. Every unbound handler denies before actor
resolution or service access. Ordinary public catalogs and voice-only scopes
remain excluded; bound calls retain their original actor checks.

The host resolves the canonical caller's **current** registered workspace and
original principal into `AgentPublishAccess`. `authorize` must recheck that same
agent/session/owner, live Publish rule, approved project and canonical directory.
It must deny app-only, revoked, archived, retargeted and unsupported proxy scopes.
`scopeId` is a stable opaque host binding, never caller-selected. The feature
checks authorization before inspection, every subprocess probe, after probe
results and before outgoing data. Existing filesystem and credential owners
remain authoritative; no input can select a root, command, credential or account.

Inspection uses the existing mobile planner, desktop configuration inspector,
web inspector, declared publish scripts and fixed fastlane catalog. Mobile
inspection never enables `allowProjectCode`. Fastlane readiness explicitly skips
host/device probes (including `adb devices`), while preserving static unmet
requirements and parameter validation. Web checks local CLI versions and saved
configuration/token presence; existing CLI accounts remain unprobed and cannot
be inferred missing from token-only readiness. Credentials and raw process
output stay local. Custom commands and local recipes are represented by digests,
not command bodies. Dokploy was removed (2026-11-16).

Omitting the inspect selection discovers available IDs. A preparation requires
an explicit selection, including mobile source. The person's saved mobile source
is held in client AsyncStorage, so this API reports it unavailable rather than
assuming the current workspace matches that saved preference. Existing UI source
selection and drafts remain untouched.

Preparations freeze the validated selection and inspection under a server-issued
ID for 15 minutes. Repeating a request ID with the same choices joins the original
read-only preparation; different choices conflict. Recovery checks the exact
agent/workspace/project/directory/scope binding and live authority. Returned
objects are copies. The instance retains at most 64 preparations (16 per scope),
each at most 128 KiB, and releases them on disposal. Expiry or daemon restart
loses these review preparations. At most two inspections run concurrently; other
calls receive a busy diagnostic. Neither expiry nor a restart
can lose an executing job because this
feature never starts one.

## Human review and results

Every preparation returns `AGENT_PUBLISH_APPROVAL_UNAVAILABLE`,
`executable: false` and a Publish handoff. Common workflow discovery can open the
existing Publish sheet for the exact current client/workspace. Opening it grants
no approval and does not replay the frozen selection. The owner selects/reviews
the choices against a fresh host check and explicitly runs through the current
Publish controls. Setup, login, signing, external release review and Android
production acknowledgment keep their owners.

Existing store/web/desktop/custom RPCs accept `confirm: true`, not a trusted
immutable human approval receipt. They replan current source and do not provide
a durable job-status/reconnection endpoint. This feature therefore cannot report
post-review upload status. `get_publish_preparation` reports only preparation;
unknown Publish RPC results still require checking the destination/computer
before retry. Local inspection may show its real retained release/last-build
facts, without claiming they resulted from this preparation.

Execution remains blocked until a trusted human review transport binds the exact
source, destination, effects and current authority to a single-use host action,
with durable execution/result recovery. A model-supplied `confirm` or a visible
tool must never stand in for that receipt.

## Retention and checks

| Existing capability                                    | Agent entry or unchanged owner                                  | Evidence                                     |
| ------------------------------------------------------ | --------------------------------------------------------------- | -------------------------------------------- |
| Mobile readiness/source                                | Inspect/prepare selection; static existing planner              | `inspection.test.ts`                         |
| Bundled fastlane and fixed parameters                  | Existing resolver/catalog/validation, static readiness          | `inspection.test.ts`, action-readiness suite |
| Desktop/web/custom choices                             | Existing inspectors, explicit selection; full review in Publish | `inspection.test.ts`, mounted registrar test |
| Saved local recipes and results                        | Existing manager inspect only                                   | `inspection.test.ts`                         |
| Saved source, credentials, login and release execution | Existing Publish UI                                             | Source inventory; no live acceptance claimed |
| Scoped preparation/recovery                            | Immutable service and scoped registrar                          | `service.test.ts`, `tools.test.ts`           |

No renderer behavior changes in this module. Parent integration must verify
catalog/host registration, exact client/workspace navigation, policy filtering,
principal isolation and live revocation. Source tests do not qualify installed
clients, physical devices, previous peers or real store publication.
