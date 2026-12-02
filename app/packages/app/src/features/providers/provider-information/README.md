# Provider information

`index.tsx` exports the shared `ProviderInformation` action and
`OpenCodeDataNotice` presentation. The About action opens the existing adaptive
sheet with the project's description, Amble's independence statement and official
policy/license links. OpenCode also links model data policies. License links use the revisions retained in the research.

The visible OpenCode data notice is composed by provider quick start and provider
setup before installation or completion. Below it, one row places **About OpenCode**
on the left and **Data Policies** on the right.

The notice's About action uses the shared `xs` ghost-button tier without horizontal
padding, matching the policy link's label size and fitting the same row in narrow
Connect AI sheets. The row still wraps when necessary; the button retains hit slop
and its existing focus and sheet behavior. Standalone About actions retain their
normal presentation. See the [layout follow-up](../../../../../../docs/implementation/opencode-notice-inline-20261022.md).

Inside About, the data notice keeps
only its policy link. It applies to hosted models; local model
and provider choices retain their existing owners. About uses only local UI state
and the existing external-link helper. Opening, following a policy link or closing
it cannot install software, authenticate, enable a provider or start inference.

Host authorization, installation consent/cancellation, runtime lifecycle, model
selection and drafts stay in their callers. The shared presentation has no timers,
RPCs, credentials or saved preferences. App-only access is not expanded.

These explanations supplement the existing legal-document owner. They do not
establish artifact license coverage or resolve the retained Commons Clause and
provider-service questions. See the [research](../../../../../../docs/research/provider-integration-legal-review-2026-10-19.md)
and [implementation/validation record](../../../../../../docs/implementation/provider-notices-20261019.md).
