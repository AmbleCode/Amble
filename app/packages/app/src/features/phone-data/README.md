# Phone data

The phone side of the optional **Amble Phone Data** add-on (`extensions/amble-phone-data`).
The public description of what it does is [docs/phone-data.md](../../../../../docs/phone-data.md).

Without the add-on installed on a computer there is no settings screen, no card and no agent
tool. The add-on gets `client.deviceData` (`bridge.ts`), which only its id receives, and carries
requests between its server and this folder. This folder keeps what the person chose, draws the
controls and cards, reads the phone and enforces the choices.

| File                                         | Holds                                                            |
| -------------------------------------------- | ---------------------------------------------------------------- |
| `bridge.ts`, `device-data.tsx`               | what the add-on is given                                         |
| `operations.ts`, `executor.ts`               | checks each request against the choices and asks before a change |
| `settings.ts`, `store.ts`                    | what is shared, and the phone's own lists; never the data        |
| `settings-section.tsx`, `confirm-sheet.tsx`  | the controls and the card                                        |
| `platform.native.ts`, `health-source.ios.ts` | the system frameworks                                            |
| `host.tsx`                                   | stops sharing when the add-on is disabled or removed             |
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
