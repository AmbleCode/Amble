# Channel connection Settings

`index.ts` exposes the Settings section composed by the existing Integrations
page. The selected host must advertise authorized `channelAgents` support.
The card heading and saved connections show the existing themed Teams/Discord
marks and the attributed Telegram mark. Names, status, scope and management
actions remain visible alongside these decorative icons. Saved connection icons
precede their platform names using the shared Settings row's `labelIcon` slot.
`setup-model.ts` owns drafts, current-field validation, review, enable, refresh,
credential replacement and disconnect. Host changes remount the feature;
offline epochs and disposal suppress stale responses without discarding drafts.

The owner-approved themed **Beta** label on the shared setup passed the affected
local unit and browser checks. It remains separate from host-reported operational
state. Results are recorded in the
[October 22 confidence record](../../../../../../docs/implementation/integration-confidence-20261022.md).
Beta describes reference/source and local-fixture confidence. It does not claim
real Teams registration/HTTPS ingress, Discord Gateway login, Telegram delivery
or installed-runtime acceptance. The record retains unrelated full-App type-check
failures and makes no whole-product release claim.

Add a Telegram, Discord or single-tenant Teams bot, enter credentials, and enter
exact user/channel IDs. Select General chat or an existing project and available
agent software. Review the resolved scope, then enable on the selected computer.
Selecting a platform, opening a guide or opening Settings does not enable a bot.
Credentials stay masked by default; successful save clears the submitted draft.
Cancel preserves platform drafts. Replace credentials keeps the connection ID
and scope, requires new credentials and a new review, and preserves Teams' callback
path. Disconnect removes the saved credential and revokes active channel work.

Telegram requires explicit migration if another webhook already uses the bot.
Discord needs the platform's Gateway/Message Content permissions. Teams requires
an existing public HTTPS ingress and a bot registered for the displayed exact
callback path, application and tenant. The Graph access token in the read-context
section is a separate credential. Refresh reports the current transport state;
Credential saved in the context-reader section does not claim a working bot.

General chat uses the existing qualified Claude profile with native tools disabled.
Project permissions and approvals remain with the host. Project replies direct
the person to Amble to review changes; they do not post source or full transcripts.

The focused model tests cover review, invalid edits, drafts and stale completions.
Browser tests exercise real shared controls in both palettes at desktop and 320 px,
with enlarged text, error/offline states, credential masking and recovery. They
use synthetic credentials and do not invoke a real platform or model.

## Matrix, Mattermost, Google Chat and WhatsApp Cloud (ADR-0196)

The platform picker offers every platform below. Matrix and Mattermost connect outbound from the
computer and need no callback. Google Chat and WhatsApp Cloud (like Teams) need the public HTTPS
callback path `/api/channel-agent/<connection id>`; the form requires it before review. A saved
connection whose host reports `CHANNEL_*_CALLBACK_REQUIRED` or `CHANNEL_*_AWAITING_CALLBACK` shows
a plain sentence next to the diagnostic code. A pasted Google service-account key is rebuilt into
64-column PEM before it is sent.

Older hosts: `channelAgents` is the only capability flag and there is none for the new platforms
(adding one is a protocol change). A host older than ADR-0196 rejects the configure request, and
the form reports `CHANNEL_CONFIGURE_FAILED` without blaming the version: a current computer fails
the same way for a wrong credential. An
older app cannot parse a list that contains a new platform, so it keeps working only on
connections it can see; this app draws a connection without a shipped mark by name alone.
Matrix encrypted rooms are not supported.

## Email, SMS, LINE, Webex, Zulip, Rocket.Chat, Feishu/Lark, DingTalk and IRC (ADR-0207, ADR-0210 to ADR-0218)

Each has its own credential fields in `credentialFields` and a plain hint under them; the hint names how people are listed
(email address, E.164 number, LINE user ID, Webex email, Zulip user ID, Rocket.Chat user ID, Feishu open ID, DingTalk staff
ID, IRC services account). Callback platforms (SMS, LINE, Webex, Feishu/Lark) need the public callback like Teams; Email,
Zulip, Rocket.Chat, DingTalk and IRC connect outbound. Email ports 143 and 587 mean STARTTLS and are sent as
`imapSecurity`/`smtpSecurity` only then. SMS and Email need no channel IDs. A host older than the platform's ADR rejects the
configure request. No shipped mark exists for these platforms, so the name carries them. None was exercised against a live account.

Hosts that advertise `channelAgentAccessPolicy` add direct-message and group policy,
approvers, home channels, bot user IDs and sender rules to the form, and a pairing
review panel when direct messages allow pairing codes (ADR-0202). Hosts that advertise
`channelAgentTelegramTopics` add a forum topics panel to Telegram connections: the owner
creates or renames topics in an approved group or an approved person's private chat
(ADR-0205). Older hosts never see these fields or RPCs.

## WeCom and QQ

Both are official bot interfaces the computer connects out to, so neither needs a callback. WeCom
takes a smart bot's Bot ID and long-connection secret; QQ takes a QQ Open Platform AppID and
AppSecret. QQ identifies people and groups by per-bot openids: pairing adds a person, while a group
needs its openid, which Amble does not show. QQ allows 4 replies within 60 minutes of a direct
message (5 within 5 minutes in a group) and has no restart notice. Source and owner approval
(2026-12-30, for 0.2.10): paseo-im 0.1.8, see `legal/third-party-notices.txt`. Personal WeChat and
personal WhatsApp are not approved. Neither transport has been run against a live account.
