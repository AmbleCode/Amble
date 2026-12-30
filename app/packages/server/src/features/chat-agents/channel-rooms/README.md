# Channel rooms

Per-channel settings for chat apps: the Bots a channel answers as, and group conversation.
Public entry: `index.ts`. Saved in `<home>/channel-agent/rooms.json`; a channel with no entry
behaves as before.

- `@Name` (or the name right after the app's mention) picks a Bot. A Bot here is a name and
  instructions, added to a tool-free General chat conversation. It is never the Bot's own
  conversation, so no private history, memory, tools or connected accounts come with it.
- Discord, Telegram and the other chat platforms (`chat` surface): General chat connections only,
  never project or direct-to-Bot connections, and never direct messages.
- Group conversation: allowed people in one thread share one conversation; each message is
  labelled with the sender's platform user id (display names are never used). Allow lists are
  checked on every message. Only the person who started a running turn can stop it.
- Slack (`slack` surface): extra Bots next to the channel's Bots Slack association. The Slack
  relay only carries the Owner's messages, so there is no group conversation. A channel with a
  tools review keeps its one Bot.
- In a Slack direct message, `@Name` also hands off: that Bot keeps answering until another is
  named, as long as it is still one of the channel's Bots.
- Messages from accounts listed as other bots are ignored in a configured channel.
- Slack `whenToSpeak` is optional and off (`mode: "off"`) by default; `mode: "when-needed"` uses
  a per-channel tool-free classifier only for authorised unmentioned messages delivered by the
  relay with `mentioned: false`. Errors fail closed with no reply. See the Slack host README.
