# Phone data

Agents can ask this phone for the person's own data: calendar, reminders, picked contacts,
photos, location and place rules, alarms, listed Shortcuts and Apple Health. Every kind is off
until the person turns it on, per computer, in Settings > that computer.

## How a request travels

The phone tells each connected computer what it shares (`phone.data.register.request`). An
agent calls `phone_data` or `phone_change`; the host sends one request to the phone and returns
the answer. The host keeps no copy. The answer is a tool result, so it stays in that chat's
history and goes to the agent's AI provider.

A phone is reachable only for the person whose message the agent is working on, or for the
host owner's own phone. A guest of a shared chat reaches no phone.

Changes show a card on the phone. An unanswered card is a no. The person may let new events,
reminders, alarms and timers, or listed Shortcuts, go through without asking. Sending a photo
and changing a contact always ask.

Amble has to be open and connected. Scheduled or unattended agents cannot reach a closed app.

## Parts

| File                                         | Holds                                                            |
| -------------------------------------------- | ---------------------------------------------------------------- |
| `settings.ts`, `store.ts`                    | what is shared, and the phone's own lists; never the data        |
| `executor.ts`                                | checks each request against the choices and asks before a change |
| `platform.native.ts`, `health-source.ios.ts` | the system frameworks                                            |
| `host.tsx`, `confirm-sheet.tsx`              | the connection and the card                                      |
| `place-monitor.native.ts`                    | place rules; a reminder opens an unsent chat                     |
| `ask-screen.ts`, `ios-phone-data/`           | "Ask about my screen"                                            |

## Build flags

A normal build has none of this: the libraries are not linked and no permission is declared.

| Flag                       | Adds                                                        |
| -------------------------- | ----------------------------------------------------------- |
| `LYRE_PHONE_DATA=1`        | everything below except the two marked features             |
| `LYRE_PHONE_HEALTH=1`      | Apple Health (needs the HealthKit capability on the App ID) |
| `LYRE_PHONE_PLACE_RULES=1` | place rules (background location; store review asks why)    |

F-Droid builds never include it.

## Not built

- Setting alarms on iPhone (AlarmKit) and sharing Focus status.
- Searching photos by what is in them.
- Reminders, listing or cancelling alarms on Android.
