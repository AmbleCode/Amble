# Amble Phone Data

Lets the agents on your computer use the phone information you choose to share: calendar,
reminders, contacts you pick, photo search, location, alarms and timers, listed Shortcuts and
Apple Health. Each type is off until you turn it on, on the phone.

What it reads, where that goes, and how to turn it off and remove it:
[app/docs/phone-data.md](../../docs/phone-data.md).

It needs an Amble phone app built with phone data. The add-on itself holds no phone code: it
registers the `phone_data` and `phone_change` agent tools on your computer and passes each request
to the app, which keeps your choices, asks you and reads the phone.

| Folder    | Holds                                                    |
| --------- | -------------------------------------------------------- |
| `server/` | the agent tools and the passing of requests to the phone |
| `client/` | the phone's subscription and the settings screen         |
| `shared/` | the request list and the two contracts                   |

The tools answer only a turn started by the computer's owner. Run its tests from `app/` with
`npx vitest run --root extensions/amble-phone-data`.
