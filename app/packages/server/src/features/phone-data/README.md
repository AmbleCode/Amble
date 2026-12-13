# Phone data

Lets an agent ask a person's phone for data the person shares: calendar, reminders, picked
contacts, photo search, location and place rules, alarms, Focus, listed Shortcuts and Apple
Health. The phone half is `app/src/features/phone-data`; the wire types are
`protocol/src/phone-data.ts`.

- The host keeps no copy. A phone registers what it shares while its app is connected, and each
  tool call is one request to it. A closed app cannot be asked.
- The answer is a tool result, so it is part of that chat's history like any other tool result and
  goes to the agent's AI provider.
- `broker.ts` decides which phone an agent may reach: the phone of the person whose message it is
  working on. Unknown senders and shared-chat guests reach none.
- `tools.ts` registers `phone_data` (read) and `phone_change` (asks on the phone first). Provider
  permission modes apply to them like any other tool.
- Nothing here logs arguments or answers.
