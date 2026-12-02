# Direct provider connections

## Missing agent software (2026-10-18)

Provider setup receives the underlying CLI identity. When **Verify and enable**
finds a saved API key's CLI missing, it opens that same installation flow instead
of reporting an invalid-key failure.
After explicit installation, the existing verification/rollback owner checks and
enables that saved key before loading models. Rechecking an already enabled key
does not disable it. Saving keys alone retains the existing save-only behavior;
unsupported credential checks cannot gain an authentication claim from a model list.

Both entry points use the selected host's latest supported reviewed CLI recipe,
with the same progress, cancellation, permission and older-host gates as Providers.
No software is installed by opening Connections, inspecting setup or closing the
sheet. See
[the Connections installation record](../../../../../../docs/implementation/connections-tool-install-20261018.md) for the retention map,
attempt evidence and installed-device limits.

Saved key and existing CLI account icons use the host snapshot's public
`directKeySource` or `cliAccountSource` identity through the shared provider icon
resolver. Opaque profile IDs and account names do not determine the mark. Explicit
profile SVGs retain priority; OpenCode Zen/Go reuse OpenCode's mark. Snapshot
replacement clears removed identities, and each computer keeps its own icon
metadata. Existing account selection, key order, secrets and host authority retain
their existing owners.
See the [icon retention and validation record](../../../../../../docs/implementation/provider-account-icons-20261002.md).

## One list of accounts and keys

Connections shows one **Accounts and keys** list, the credential pool's
([ADR-0341](../../../../../../../docs/adr/0341-one-account-system-on-the-credential-pool.md)). See the
[credential pool app README](../../providers/credential-pool/README.md). This feature still owns the flows
behind a row: `unified-accounts.tsx` hands the list its key check, CLI sign-in and rename.

The switch happens once the host sends `describesConnections`. An older host, and a session
without computer management, keeps the earlier **Providers & keys** group.

Connections shows only that list on a current host. Agent status, setup and local endpoints live in
**AI & agents > Providers** (owner decision 2026-11-27). The one notice the list cannot show, that
only an owner can manage keys, stays on Connections.

| Earlier action                                                | Where it is on a current host                                                                                        |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Add provider key, Add API key, Add OpenCode Go or Zen account | **Add account** > **API key** (same form, check before enable)                                                       |
| Add a CLI sign-in account                                     | **Add account** > **Sign in with the CLI**, for each supported agent except Claude and Codex (`addAccountCliAgents`) |
| Claude or Codex login                                         | **Add account** > **Claude sign-in** or **Codex sign-in**                                                            |
| Verify and enable, Disable (keys)                             | Row menu: **Check key and turn on**, **Turn off**                                                                    |
| Sign in and enable, Manage sign-in, Disable (accounts)        | Row menu: **Sign in**, **Turn on**, **Turn off**                                                                     |
| Edit, Replace, Rename                                         | Row menu: **Edit** or **Rename**. Environment keys have neither                                                      |
| Remove                                                        | Row menu: **Remove**                                                                                                 |
| Unverified, inactive and copied-login notes                   | Lines under the row                                                                                                  |
| Multiple-account notice                                       | Under each provider's accounts                                                                                       |
| Agent status and setup                                        | **Providers**: each agent's row and its **Set up**                                                                   |
| Local endpoint models, **Manage endpoint**                    | **Providers**: the endpoint's row, and **Local models** (the same sheet)                                             |
| Import from Hermes                                            | Removed. Existing logins already appear in the list                                                                  |

The model picker still groups existing connections under their provider.
Choose one manually, or choose **Automatic account switching**, with a separate
**Claude** group for that provider, set Account order and select a shared model.
Account/key order opens in its saved summary on every device. Use Edit to show
reorder/remove controls, then Done to return to the summary.
Duplicate login homes count once. Older hosts keep API keys in their own pool;
supporting hosts use the combined membership described below. Switching retains
the Amble conversation and history. Codex retains the native thread when the
backend account permits it; a different creator account gets a new native context
with retained visible messages and tool results. That context survives restart,
including a switch before sending another message. Image-containing and oversized
context transfers fail with recovery to the original account; older native messages
cannot be rewound across a context handoff. See the
[live verification record](../../../../../../docs/implementation/codex-account-live-verification-20261001.md).
On hosts containing the October 15 continuation fix, quota/sign-in failures in
Automatic select the next eligible connection and continue the interrupted
request under the existing host authorization and consent checks. Each connection
is attempted at most once per request, with duplicate native homes counted once.
Manual selection and Automatic off retain their existing behavior. Older hosts
can select the next account but still require a manual retry. This source change
does not update installed hosts or public downloads. See the
[continuation record](../../../../../../docs/implementation/automatic-account-continuation-20261015.md).
Chat names the affected connection and the replacement while switching, then
confirms the selection only after it succeeds. A failed switch retains the original
saved conversation and reports recovery. See the
[turnover record](../../../../../../docs/implementation/codex-account-turnover-20261001.md).

Browser coverage renders the production Connections surface in both themes and
checks narrow-screen bounds for the API-key and agent-setup actions. This is browser
evidence, not installed desktop or physical-device acceptance.

Settings → AI & agents → Connections has a searchable Add provider key picker for the
selected computer. It lists Anthropic and OpenAI native keys, the single-key
services supported by Amble's pinned Pi runtime, and a reviewed snapshot of
single-key OpenCode providers from Models.dev. OpenCode Zen and Go use native
OpenCode profiles. The picker labels the agent software used for each route;
Pi and OpenCode are agents, not issuers of model API keys. The OpenCode snapshot
is generated by packages/protocol/scripts/update-opencode-key-sources.mjs;
review changes before regenerating it. The research record is
app/docs/direct-provider-key-research.md.

On compact screens the setup action reads **Add key**; its accessibility name
retains **Add provider key**. Local endpoint setup stays with the existing
Local Models entry points. On a host without the one list, a saved local endpoint keeps
**Manage endpoint** in its row.

The public `ProviderKeySetupSheet` focuses this same named-key form on Claude,
Codex, OpenCode or Pi for onboarding. The host-advertised source catalog and owner
gates determine which rows offer keys. OpenCode has one agent row with separate
Zen/Go key choices and its other supported sources; Pi lists its own sources.
Switching source preserves the name and secret draft. `key-form.tsx` owns form
presentation; Connections retains drafts, saves, edit/remove and host authority.

The host atomically saves new and replacement credentials with the profile inactive.
Rename-only edits preserve the existing secret and enabled state. Dropped responses
and process interruptions cannot leave a newly saved, unverified credential enabled.
Onboarding also retires the saved profile before checking for compatibility with
older hosts, including a save finishing after close. **Save and check key** uses an explicit nonbillable credential route;
only accepted credentials plus a fresh model catalog activate/select the profile.
Sources without a supported credential check use **Save key**, report **Key saved,
unverified**, clear the entered secret and keep the profile inactive. A public model
list cannot activate a key. Failed checks preserve input for replacement. Cancel,
computer changes and owner-access loss retire pending results. The regular Settings
picker saves inactive, then exposes **Verify and enable** beside supported saved keys.
This action reuses onboarding's `verify-key.ts` credential/catalog owner and never
starts CLI login. Failed checks stay inactive and retryable; host changes roll back
pending activation. **Disable**, Add, Edit/Replace and Remove remain available.
Sources without a proof route show **Saved, unverified** without an enable action.
Existing enabled profiles are preserved and their status does not claim key proof.

The add-key form bounds save/check/catalog waits to 30 seconds and keeps Cancel
available. Cancellation and timeout fence late activation results while retaining
the original host's late-save retirement. A hung rollback cannot hold the UI open;
late enable/catalog completion still retires that exact profile. Failed refresh
after a Settings save reports that the key was saved. A verification failure after a
known save switches the create form to an edit of the saved entry with a blank key,
so Save cannot add a duplicate. An unknown edit is only identity-checked and reports
that its credential may not have changed; the old key is never verified as the new
one. Retirement disables only an activation this check performed, so an already
enabled profile is left enabled. See the
[October 26 correction](../../../../../../docs/implementation/add-key-stall-20261026.md)
for evidence and installed-desktop acceptance limits.
See the provider onboarding and atomic key-save implementation records for the probe
allowlist, evidence and limits.

The host stores named key profiles locally and returns metadata only through
provider.keys. Edit preserves the profile ID and any existing secret if the
secret field is blank; supplying a new secret replaces it. Remove deletes only
profiles owned by this feature. A source's models appear only after the native
agent is installed and its catalog succeeds. A saved key alone is not an
availability check. Compatible endpoints and providers needing extra setup use
the existing Local Models and agent setup flows.

The host enforces daemon.manage before key request parsing. General daemon
config reads and patches omit provider environment credentials. Named retries
reuse an existing provider/name profile, including after rename. A version 2
request opts into expanded source IDs; responses to older clients include only
Claude/Codex metadata. New clients with older hosts see the original two
sources and retain the Replace flow. Host switches clear key drafts and
supersede pending responses.

On hosts without the one list, key rows, Add, Edit, Remove and account setup share the
**Providers & keys** group. Agent software installation
and the browse catalog remain in Providers; remote model
selection keeps its own owner. New Edit
replaces Replace on current hosts. Pi named profiles isolate credential
precedence through a temporary auth configuration that references the key's
environment variable while linking the user's Pi resources and preserving
session storage. OpenCode named profiles merge an explicit SDK key option into
the existing OpenCode config content. Both routes filter available models to
the selected model provider. Neither route writes to a user's native auth file.

Saved OpenAI API keys explicitly select a Codex Responses API provider using the
profile's `OPENAI_API_KEY`, defaulting to `https://api.openai.com/v1` when no custom
endpoint is configured. This applies to existing profiles as well as new ones;
the CLI's ChatGPT login is not the authentication source for these profiles.
API-key sessions do not reference ChatGPT subscription usage. Key editing,
switching and native conversation ownership retain their existing entry points.
Codex resume and rewind/fork requests select the saved key's provider at the top
level as well as in config. Codex loads the persisted thread's provider before
applying config overrides, so config alone cannot switch between saved key IDs.
Fake app-server coverage checks custom and built-in resume paths and rewind.
Local real-binary coverage uses isolated Codex homes, dummy keys and a Responses
stub to verify same-thread switching and bounded automatic continuation after
manager failover. Live API billing and installed-desktop switching require separate
acceptance.

Validation: protocol compatibility and redaction tests, host store and Pi
auth tests, OpenCode config preservation, registry model tests, unit and browser
picker coverage. Live provider authentication and inference need separate
acceptance.

On a host without the one list, saved local models on one computer and endpoint share one
Connections row. It
shows the combined model count, names and truthful status, with one **Manage
endpoint** action into the existing Local Models sheet. An older host without
the opaque endpoint key keeps its original per-provider rows.

The public `automatic/index.ts` entry owns the shared-model projection and key-order
editor used by the composer model picker. It receives enabled key metadata and
save callbacks; it does not load secrets or manage host profiles. The pure
`automatic/initial-selection/index.ts` entry applies the first eligible member of the draft's
order during draft form resolution, including restored drafts and later order edits. It uses host
snapshot identity and the existing same-service membership helpers; a remembered account cannot
override Automatic priority. The composer and creation request use this same resolved provider.
Model, permission mode and reasoning choices remain with the draft. Manual selection and existing
agents retain their current connection.

`computer-order/index.ts` decides which order a draft has
([ADR-0341](../../../../../../../docs/adr/0341-one-account-system-on-the-credential-pool.md)). On a
computer that keeps the order, a new chat follows it, an edit applies to that chat only, and an
unedited chat is saved with no order of its own. On an older computer the order saved on this
device still applies. See the
[starting-account fix record](../../../../../../docs/implementation/automatic-draft-account-20261007.md).
Existing agent controls save
conversation order through their scoped `updateAgent` client. The host agent manager
uses the shared protocol ordering helper after a rate-limit/key error, retaining
native sessions and the host's Automatic opt-in for bounded continuation. `providerKeyOrder` gates order
editing on older hosts. Individual-key model selection disables Automatic; the
Automatic model list and trigger make the selected mode visible. The detailed
retention and verification record is
`docs/implementation/automatic-key-switching-20260930.md`.

## Automatic switching membership

Hosts advertising `providerConnectionSwitching` present one switching list for
sign-in accounts and compatible saved API keys. Compatibility requires the same
native agent adapter and model service; a key routed through a different agent
does not qualify. Existing lists keep their selected connections until Edit list
adds a key. Both kinds share reorder, remove, shared-model and failed-save owners.
An explicit manual selection can use a compatible key without adding it to the
automatic list. Native-only providers keep connections created by their own CLI.

Combined membership is saved under `connections:<agent>[:<service>]`, with
original native/key memberships mirrored for older hosts. Hosts without the
optional feature retain their separate lists. The host derives eligible providers
from its own registry and requires an explicitly saved combined list before a
cross-method switch; it never trusts the renderer's presentation metadata.
Older clients editing their original pool update the corresponding part of a
combined list. See the [combined-list record](../../../../../../docs/implementation/combined-account-keys-20261007.md).

The automatic list supports removing a connection without deleting it, adding an
enabled existing connection, and opening the selected computer's Connections page
to add an API key. Existing choices appear as named rows with an Add action;
creation is a separate navigation row. Duplicate profile IDs and native login
homes are excluded. Membership changes update the shared-model intersection.

The optional `providerKeySelection` feature gates editing. Draft selections are
stored per computer on this device; existing conversations retain their own
selection in bounded `lyre.keys.selection` metadata. The host filters enabled
same-service candidates before switching. An absent selection keeps the legacy
pool; an explicit empty list has no fallback accounts. Connections still adds API
keys under the existing owner-only workflow. See the
[membership implementation record](../../../../../../docs/implementation/automatic-account-membership-20261002.md)
for retained behavior, validation and browser captures.

## Managed accounts

`cli-account` profiles stay on disk and in the host inventory, and appear as rows in the list.
Removing one keeps the CLI's own login and conversation files, and is refused while an agent uses
it.

Automatic uses the host's existing CLI/service pools and verified homes with shared
selectable models. Switching reopens the native conversation under the selected
login or uses the adapter's existing checked context transfer. Updated hosts can
continue failed requests when Automatic and the original host checks permit it.
Legacy host fallbacks and existing key/profile actions retain their owners.
Installed desktop, live sign-in and two-account inference have not been exercised
by these fixtures.

## Provider-wide turnover

In automatic switching mode, the composer reads **Auto · current connection · model**
from the live agent's provider. A confirmed failover updates the middle name in place
for both saved keys and native accounts. Key/account priority and shared-model pool
availability do not choose that name; a pool shrinking to one connection or a model
catalog refresh preserves it. Manual model presentation and host failover authority
retain their existing owners. See the
[label regression and verification record](../../../../../../docs/implementation/failover-current-connection-20261006.md).

Named progress/result notices and recovery apply to each supported account/key
pool. Native CLI redaction preserves distinct usage, rate and authentication
categories. Configured Google Gemini CLI ACP profiles with separate native homes
now have a Gemini CLI Automatic group and exact native history transfer; a fresh
native context retains the Amble conversation. Connections does not create a managed
Gemini sign-in either. See the [provider turnover record](../../../../../../docs/implementation/provider-account-turnover-20261001.md)
for native setup, compatibility, source checks and live/installed limits.
