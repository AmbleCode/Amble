# Bots Hermes settings panels

Owner-only UI for ADR-0319. Skill upkeep sits under Skills, Import preview in the Bot panel and
Proactive work in Settings > Bots.

| Panel        | Host RPC          | What it shows                                                                                     |
| ------------ | ----------------- | ------------------------------------------------------------------------------------------------- |
| Skill upkeep | `bot.bot-curator` | What the curator would do, what it submitted, pins, and archived skills with a restore request.   |
| Import       | `bot.bot-import`  | Package text, the paused draft, excluded credential-looking names, and "Preview created nothing". |

Each panel renders only when the host advertises its own `server_info.features` flag and the
session holds `daemon.manage`. On an older host the section is absent, not a dead control.
