# Reply speed

Tokens per second under each finished reply, behind Settings > Chat > Show reply speed. Off by
default and kept on the device.

Amble already measures the number.

- The value is the host's own turn metric, `Speed` (Pi, OMP) or `Whole turn` (OpenCode 2), formatted
  by the host as `~N tok/s`. The app draws it on the reply's footer row and computes nothing.
- A turn without that metric shows nothing. Claude, Codex, ACP agents (Copilot and others),
  OpenCode 1 and the plugin providers report no timed per-turn output today. Claude Code's
  `duration_api_ms` appears to be a running total, so dividing a turn's output tokens by it would be
  wrong; showing Claude needs host-side timing.
- Never fall back to the estimate behind the "Token speed" setting (`agent-telemetry`), which divides
  streamed characters by wall time, tool waits included.
- Replies keep their speed across an app reload. After the computer restarts, only providers that
  rebuild turn metrics from their own history show it again.
