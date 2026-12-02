# Amble in Slack settings

`index.ts` exports `SlackAgentSection` for the existing Integrations section.
The selected host must advertise `slackAgent` through its authorized session;
older hosts and app-only viewers do not gain these controls.

The visible **Amble in Slack** row carries a themed **Work in progress** label
during ongoing product verification, including configured and service-unavailable
states. It does not replace connection status or change setup/approval behavior.

The owner-approved themed **Beta** label on **Amble in Slack** passed the affected
local unit and browser checks recorded in the
[October 22 confidence record](../../../../../../docs/implementation/integration-confidence-20261022.md).
Beta denotes source/reference and local-fixture confidence, including configured
and service-unavailable states. It does not claim live Slack installation,
broker deployment or reply acceptance, replace connection status, or change
setup/approval behavior. The confidence record also retains the unrelated full-App
type-check failures; it makes no whole-product release claim.
The saved connection row also retains the Slack mark beside its workspace/person
identity and Disconnect action.

`settings-section.tsx` composes shared Settings/form controls and the Slack mark.
`setup-model.ts` owns drafts, identity review, one-use consumption, local approval,
connection removal and suppression of late responses after close.
Setup code and Review connection appear after **Add to Slack** opens the existing
setup website. Reopening that website preserves the entered code and review.
Saved connections and offline/load recovery remain available before setup starts;
starting setup does not inspect or consume a code or approve host access.
See the [disclosure verification record](../../../../../../docs/implementation/slack-setup-disclosure-20261017.md).
`setup-client.ts` bounds requests/responses and sends codes only to the configured
hosted HTTPS service, with redirect denial and no account credentials.

The renderer reads `EXPO_PUBLIC_SUPABASE_URL`. Desktop builds use
`app/scripts/export-desktop.mjs` to map the host's existing validated public
configuration into that setting. No private Slack or Supabase key is needed.
Installation in Slack and visiting the website do not approve a computer,
channel or project.

The [implementation record](../../../../../../docs/implementation/slack-integration-20261007.md)
owns service/host contracts and live acceptance limits. The
[build follow-up](../../../../../../docs/implementation/slack-build-wiring-20261007.md)
records the icon, entry points and source/export evidence.

## Code prompts in Slack (ADR-0197)

Under each saved connection, `settings-section.tsx` shows **Code prompts in Slack**: write-only fields for the bot token (`xoxb-`) and app-level token (`xapp-`) of your own Slack app, a Save and a Remove action, and a status badge (Not set up, Saved not connected, Connected) read from `slack.agent.prompt-app.status`. `prompt-app-model.ts` owns the form: the tokens live only in its closure, are checked against the protocol prefixes, are cleared before the request is sent and are never in state, errors or logs. A host without `features.slackPromptApp` shows `SLACK_HOST_UPDATE_REQUIRED` instead of the fields. The code still passes through Slack servers.
