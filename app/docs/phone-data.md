# Phone data and Apple Health

Amble Phone Data is an optional add-on. It lets the agents on your computer use information from
your own phone, one type at a time.

It is not available yet: the add-on is not released, and the Amble apps in the stores are built
without the phone side. This page describes the code in this repository.

## Why it exists

An agent can do more for you when it can see what you see on your phone: what is on your calendar
today, what you meant to remember, how you have been sleeping. This add-on is for people who want
to connect and manage their own health and phone information with their own agent.

It is optional. Nothing is installed with Amble, nothing is on until you turn it on, and you can
remove it. It is not a medical product, and nothing an agent says about your Health data is medical
advice.

## What it can read and change

Each row is its own switch, per computer. "Ask first" means a card on your phone shows the change
and nothing happens unless you allow it.

| Type             | What an agent can get                                                                                       | What it can change                                |
| ---------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Calendar         | Events in all your calendars: title, times, place, notes, calendar name                                     | Add, change, delete. Ask first                    |
| Reminders (iOS)  | Reminders in all your lists: title, due time, notes, list name                                              | Add, change, complete, delete. Ask first          |
| People you pick  | Only contacts you pick or add this way: name, numbers, email addresses, organisation                        | Add, change, delete. Always asks                  |
| Photo search     | Date and size of matching photos, by date, screenshots or a saved place                                     | Sends one photo after you allow that photo        |
| Location         | Where you are when asked, and the names of places you saved. Inside a private place, only "a private place" | Nothing                                           |
| Place rules      | The rules you have                                                                                          | Add or remove a rule. Ask first                   |
| Alarms (Android) | Nothing                                                                                                     | Set an alarm or timer in the clock app. Ask first |
| Shortcuts (iOS)  | The names and notes of Shortcuts you listed                                                                 | Run a listed one. Ask first                       |
| Apple Health     | Daily totals, sleep per night and workouts for up to 90 days, for the categories you chose                  | Nothing                                           |

Health categories are separate switches: activity, heart, sleep, workouts and body measurements.

A photo is sent as a new JPEG of at most 1568 pixels on its long side, without the original's
camera or location details.

You can let new events, reminders, alarms and timers be added without a card, and let listed
Shortcuts run without a card while Amble is on screen. Both are off until you turn them on.

iOS and Android ask their own permission questions as well. For contacts the system's permission
covers your whole address book; Amble's code shares only the people you picked.

Not built: alarms on iPhone, Focus status, finding photos by what is in them, and reminders on
Android.

## Where it goes

1. From your phone to the computer you shared it with, over your normal Amble connection.
2. To the agent that asked, as the answer to its tool call.
3. To the AI provider that agent uses, because the agent's model has to read it.
4. Into that chat's history on your computer, including any photo you sent. The provider may also
   keep it under its own terms.

The add-on broker passes replies to the agent without creating a separate archive.
Your phone keeps your choices, the people and Shortcuts you listed, your saved places and rules,
and a list of the last 30 requests (what was asked and whether it was answered, never the data).

## Who can ask

- Only a turn you started, as the owner of the computer, from your own Amble app or CLI. A
  schedule, a wake-up, a message from another agent and a shared-chat guest get nothing. A
  subagent follows the agent that started it.
- Amble has to be open and connected on your phone.
- Messages your computer received before it last restarted do not count; send one again.

A place rule is the one thing that works while Amble is closed: your phone watches the place and
shows a reminder. Tapping it opens a new chat with your words typed in. You send it.

## "Ask about my screen" (iOS)

A Shortcut you build can take a screenshot and hand it to Amble, which puts it in an unsent chat.
iOS lists the "Ask about my screen" action in the Shortcuts app as soon as an Amble build with
phone data is installed, **even without the add-on**. The action saves nothing unless you have the
add-on and turned this on. Turn it off on each computer where you enabled it. If you remove the add-on while the phone is offline, the phone learns of removal when it reconnects.

## Turn it off and remove it

- **One type:** on your phone, open the computer's settings, then Phone data, and switch it off.
- **The add-on:** remove it in Settings > Plugins. The next time your phone connects, it forgets
  what you shared with that computer and stops watching places. Disabling it stops sharing and
  keeps your choices. If the phone will not connect again, switch the types off first or revoke
  the operating system permissions for Amble.
- **Phone permissions:** iOS Settings or Android Settings > Amble.
- **What was already sent:** delete the chat on your computer. What the AI provider kept is
  governed by that provider.

## What protects you, and what does not

The app, not the add-on, keeps your choices, draws the switches and the cards and checks every
request against them. That protects you from mistakes and from an agent asking for more than you
allowed.

It does not protect you from a computer you should not trust. Amble add-ons are not sandboxed: an
add-on's client code runs inside the app, so code from a malicious computer could try to get around
the app's checks. Your other limits are the permissions you gave the operating system and whether
your app was built with phone data at all. Connect your phone only to computers you control.

## For people building Amble

A normal build has none of the phone side: its libraries are not linked and no permission is
declared.

| Flag                       | Adds                                                        |
| -------------------------- | ----------------------------------------------------------- |
| `LYRE_PHONE_DATA=1`        | Everything below except the two marked features             |
| `LYRE_PHONE_HEALTH=1`      | Apple Health (needs the HealthKit capability on the App ID) |
| `LYRE_PHONE_PLACE_RULES=1` | Place rules (background location)                           |

F-Droid builds never include it.

## Where the code is

| Part                                           | Path                                                                                                            |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Add-on: agent tools and passing requests       | [`extensions/amble-phone-data/`](../extensions/amble-phone-data/)                                               |
| App: choices, cards, checks, reading the phone | [`packages/app/src/features/phone-data/`](../packages/app/src/features/phone-data/)                             |
| What an add-on is given                        | [`packages/plugin/src/client/device-data.ts`](../packages/plugin/src/client/device-data.ts)                     |
| Who asked for a turn                           | [`packages/server/src/server/agent/agent-requester.ts`](../packages/server/src/server/agent/agent-requester.ts) |
| Build flags and permission text                | [`packages/app/plugins/with-phone-data.js`](../packages/app/plugins/with-phone-data.js)                         |
| "Ask about my screen" action                   | [`packages/app/ios-phone-data/`](../packages/app/ios-phone-data/)                                               |
