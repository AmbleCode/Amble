# Phone app icon badge

The number on Amble's icon on iPhone, iPad and Android: how many chats wait on you.
Decision and limits: [ADR-0356](../../../../../../../docs/adr/0356-phone-app-icon-badge.md).
Includes MIT-licensed work, Copyright (c) 2026 kaishi00; see `legal/third-party-notices.txt`.

## What counts

| Choice (Settings > Notifications) | Counts                                                      |
| --------------------------------- | ----------------------------------------------------------- |
| Unread chats (default)            | Activity's Needs your input and Ready to review chats       |
| Needs you only                    | Activity's Needs your input: approvals, questions, failures |
| Off                               | Nothing; the icon shows no number                           |

A chat is a top-level agent. Children roll into it, so a delegated task never counts twice.
Counting reads the agent directory and acknowledges nothing. Muting a workspace silences its
alerts; its chats still count, as they still appear in Activity.

The desktop dock keeps its own workspace count (`hooks/use-favicon-status.ts`) and has no choice
here. F-Droid builds have no notifications and show no card.

## Where the number comes from

- **App running:** `controller.ts` recounts 500 ms after the agent directory, a computer's
  connection or the choice changes. A computer is _live_ when it is online with a current
  directory. Other computers keep their last known chats (saved on the phone) plus the chats
  named by notifications still shown. A notification for a chat a live computer reported read is
  remembered as retired, so it does not come back when that computer goes offline.
- **App closed, iOS:** the computer sending a push sets `badge` to its own count plus what the
  phone last said was waiting on its other computers (`registration.ts`, sent with the push token
  to hosts that advertise `features.pushAppBadge`).
- **App closed, Android:** Expo pushes cannot carry a number to Android. The launcher marks the
  icon while a notification is waiting, and the number is set when Amble opens.

## Limits

- Changes on a computer that sends no push (read on another device, or alerts off) show when
  Amble next runs.
- With several computers, a push is exact for the sending computer and as old as the last app run
  for the others.
- An exact number for every push needs an iOS notification service extension (a second App ID
  and App Group), which Amble does not have.
