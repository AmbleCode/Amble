# Bots Hermes settings panels

Owner-only UI for ADR-0319, rendered in Bots settings after the look chooser.

| Panel        | Host RPC               | What it shows                                                                                                                  |
| ------------ | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Checkpoints  | `song.bot-checkpoints` | Per-Bot list, trigger ("taken at turn start"), changes against the work tree, and a two-step restore that names the overwrite. |
| Skill upkeep | `song.bot-curator`     | What the curator would do, what it submitted, pins, and archived skills with a restore request.                                |
| Import       | `song.bot-import`      | Package text, the paused draft, excluded credential-looking names, and "Preview created nothing".                              |

Each panel renders only when the host advertises its own `server_info.features` flag and the
session holds `daemon.manage`. On an older host the section is absent, not a dead control.
