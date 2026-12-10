# Auto Restart

When every account in a chat's Amble Routing list, or Automatic switching list, has hit a usage
limit, Amble schedules one continuation of that chat for just after the soonest reset a provider
reported. It is opt-in (ADR-0372): off until the owner turns on the host setting `autoRestart` under
Settings > Tools & prompts. A saved
choice is kept; a computer that never saved one is off.

The idea follows the MIT-licensed [Usage Auto Resume](https://github.com/babo-jeonguk/paseo-usage-auto-resume)
plugin. No code, text or tests were taken from it; this is Amble's own implementation on
the existing owners.

## When a limit is hit

Each chat has a policy for a usage limit (`@getpaseo/protocol/limit-policy`):

| Policy             | What happens                                                                                                                                                         |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `wait`             | The chat stays on its account and continues when that account's usage resets.                                                                                        |
| `switch-then-wait` | The chat moves through its switching list; once every account is limited, it continues at the soonest reset. A chat with no switching list waits on its own account. |
| `switch`           | The chat moves through its switching list and never continues on its own.                                                                                            |
| `ask`              | The chat stops and says when usage returns; the person decides.                                                                                                      |

The policy comes from the chat's `lyre.limits.policy` label, then the workspace's choice, then the
label of the Bot that started the chat, then the host default (the `whenUsageRunsOut` setting: a
`default` and per-`workspaces` choices). With none chosen, a chat with a switching list keeps the
original behaviour (`switch-then-wait`) and any other chat is not continued. Nothing applies until
the owner turns Auto Restart on. Request throttling, billing and sign-in failures are left to the
ordinary retry and switching paths.

A chat that waits on its own account is recorded with the source `same-account`. The reset time
comes from `features/providers/usage-resets`: the failure's own time, else the live usage window
the provider last reported for that connection, else the usage registry's cached report.

## How it works

1. `features/agent-session/agent-account-switch` reaches the end of a list: no routing entry can run, or no
   untried Automatic connection is left. It passes the limited accounts here. It does the same when
   its cap on account changes stops a chat, with no reset earlier than the time the cap lifts.
2. `plan.ts` takes the soonest reset a provider reported, plus 30 seconds, never less than a minute
   away. Nothing is scheduled without a reported time, when no account hit a usage limit (request
   throttling alone), when an account can still run, or when one failed for another reason.
   Accounts rejected at sign-in are left out.
3. `service.ts` creates one ordinary one-time schedule on the chat in the schedule service,
   replacing any earlier one, and adds a notice to the chat.
4. The schedule appears as background work of kind `auto-restart`. The app shows it above the
   message box with **Cancel**, which uses the existing background-work Stop. Older apps list it as
   other background work, also with Stop. It is also visible in Schedules.

Reset times are read by `features/routing/amble-routing` (`limit-info.ts`, `reset-time.ts`): provider
headers, error body fields, durations such as `118h58m`, and clock or calendar times with an IANA
zone. A time without a zone is in the computer's zone, which is also the zone shown. Routing keeps
the reported reset itself, also for an account whose cooldown the credential pool holds, and
whether that account can run now is still decided by the cooldown.

## Notifications

Four moments also reach the person outside the chat, through the same push and in-app owners as an
agent that needs attention. Delivery follows their notification settings, per-workspace mutes and
whether they are already looking at the chat; nothing here adds a setting or bypasses one.

| Moment                                                        | Sent as                   | Default                  |
| ------------------------------------------------------------- | ------------------------- | ------------------------ |
| The chat is waiting, with the time it will continue           | needs attention (`error`) | on                       |
| The continuation was sent                                     | news (`finished`)         | off, like finished chats |
| A continuation was not sent because the host stopped mid-send | needs attention           | on                       |
| Auto Restart stopped after 5 continuations in a row           | needs attention           | on                       |

The wording is fixed by the host. It never carries the chat's title, a message, or an account name.
Amble has no quiet-hours setting, so none applies. A chat that is not loaded when the host starts
cannot show the Not sent notification; it still shows Not sent in the Waiting section of Schedules.

## When it is cancelled

A message from the person, a completed turn, a manual account or provider switch, leaving routing
(including choosing a model by hand), turning Automatic switching off, Cancel, deleting the
schedule, archiving the chat, or turning the setting off.

Before sending, the schedule service asks `admitDueRun`. It refuses, and the schedule is removed,
when the setting is off, the schedule is no longer the chat's pending one, the chat is archived, or
it moved off the connection or switching list it was waiting on. Editing the routing list while
waiting does not reschedule; the continuation picks from the list as it is when it runs.

## Sleep and restart

The schedule service persists the continuation; `auto-restart.json` in the Amble home records which
schedule belongs to which chat. A time that passed while the computer was asleep or Amble was
closed fires on the next tick. Amble does not wake the computer. A continuation interrupted by a
restart is not sent again.

## Limits and authority

- It is a normal message to the same chat in its current permission mode. It grants nothing and
  never answers an approval: while one is pending, or the chat is busy, the schedule waits.
- Hidden internal agents and runs that carry their own delivery rules (Bot responsibility wakes)
  are left to their owners.
- After 5 continuations in a row that each hit a limit again, it stops and says so
  (`AUTO_RESTART_STOPPED`). A schedule that cannot be created reports
  `AUTO_RESTART_SCHEDULE_FAILED`.
- No provider is contacted to check quota ahead of time. If the account is still limited, the
  continuation fails like any message and is planned again from the new reported time.
