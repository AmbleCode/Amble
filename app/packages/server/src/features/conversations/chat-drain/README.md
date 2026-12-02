# Chat drain

Makes an orderly host stop wait for in-flight chat-agent (`channel-agent`) and Slack (`slack-agent`)
turns instead of cutting them off.

Stop path (`server/bootstrap.ts`, before agents close): both services refuse new messages with a
notice (`/stop` stays honored in channel-agent), `drainChatAgents` waits up to the drain timeout for
admitted turns, then calls each service's `interruptActive()`: running turns are aborted and the
provider is asked to cancel, queued turns are not started, and every cut turn posts an
"interrupted, send again" notice (`INTERRUPTED_NOTICE`, `SLACK_INTERRUPTED_TEXT`). After the notices
get a short grace the stop goes ahead regardless; it never throws.

- Timeout: `AMBLE_CHAT_DRAIN_TIMEOUT_SECONDS` (default 20, `0` = do not wait, capped at 600), or
  `stop({ chatDrainTimeoutMs })`. Blank, non-numeric and non-finite values use the default.
- Notice grace: `AMBLE_CHAT_DRAIN_GRACE_SECONDS` (default 5, `0` skips it, capped at 60), kept separate from the wait.
- Budget: the wait plus the notice grace. `daemon-worker.ts` (force-exit timer) and
  `daemon-instance.ts` (`stopDaemonInstance`, `waitForDaemonInstanceExit`) add `chatDrainBudgetMs()`
  to their own deadlines so the supervisor does not kill a stop that is still draining.
- Logs carry counts only; never identifiers or message text.
- Slack does not poll the broker while draining, so a Slack `/stop` posted during the wait is not
  seen until the next host; the timeout path still ends the turn.

Includes MIT-licensed work, Copyright (c) 2025 Nous Research,
`restart_notice.py` and `restart_loop_guard.py`: zero-keeps-meaning-zero timeout parsing, a bounded
drain then force-interrupt, and a post-interrupt grace. Aligned (docs/implementation/hermes-alignment-20261124.md): a turn a restart
cut short (or a process that died mid-turn) is marked `resume` on its receipt, and the next message in that
thread carries one recovery note ("do not re-run finished tool calls"), within one hour. Also aligned: automatic
resume of an interrupted turn, queueing new input for the next start, the restart-loop guard, the home-channel online
notice, and a chat `/restart` for a configured owner (ADR-0240): it requests a restart through the host lifecycle intent,
so this drain runs, and the requesting chat is told when the host is back. Not ported: the drain-request marker file.
Amble's desktop supervisor still owns the restart itself.
