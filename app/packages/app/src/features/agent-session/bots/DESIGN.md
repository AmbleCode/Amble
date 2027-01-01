# Bots design

How Bots looks, reads and behaves. Read this before you change anything under
`features/agent-session/bots/`. It sits on top of the app's [design guide](../../../../../../docs/design.md)
(`app/docs/design.md`). Where the two disagree, the app guide wins for primitives and tokens, and this
file wins for how Bots arranges them. Fix the file that is wrong in the same change.

Every Bots change is checked against this file. A review can point at a section number. Where a
screen does not match it yet, the screen moves toward this file; the file does not bend to the screen.

## 1. Principles

1. **Calm by default.** A resting Bots screen is the Bot, its conversation and nothing that blinks.
   Something gets color or a count only when the person can act on it.
2. **One Bot, one place.** Everything about one Bot (its setup, routines, memory, skills, apps,
   computer, approvals and activity) is reached from that Bot. Nothing about a Bot has a second home.
3. **The host decides.** A screen shows what the host says a Bot may do. It never decides a
   permission, a grant or an approval itself, and it never offers a control the host did not
   advertise. A missing feature on an older host is an absent row, not a dead button.
4. **The person answers.** Anything that widens what a Bot may do waits for the Owner. Asking is a
   card in the conversation and a row in Needs you; it never blocks the person from chatting.
5. **Name it, don't explain it.** A good label beats a paragraph. A section says what it is for in
   one short line; more goes behind an info tip.
6. **Every state is drawn.** Empty, loading, saving, uncertain, refused, offline, long names, narrow
   windows, light and dark, large text and right-to-left.

## 2. Where things go

Bots has three places. Put new things where they belong instead of adding a fourth.

| Place         | What it holds                                   | Wide window                             | Compact                                      |
| ------------- | ----------------------------------------------- | --------------------------------------- | -------------------------------------------- |
| **List**      | Bots, their chats, search, New bot              | The Bot selector beside the app sidebar | The Bots tab                                 |
| **Chat**      | One conversation with one Bot or a room of Bots | The main pane                           | Pushed full screen                           |
| **Bot panel** | Everything about one Bot                        | The right pane beside the chat          | A drawer from the right that follows a swipe |

- **Home** is the list's landing state, one centred column (§5). Beside the selector it takes the
  chat's place; on a phone it is the Bots tab. It is not a fourth place.
- **The app sidebar stays the app's.** Bots never replaces the projects list.
- **The foot is three icons and More** (owner, 2026-12-15): Chats, Scheduled & activity and
  Memories & research; Spaces and Bots settings open from More (a menu on desktop, a sheet on a
  phone). Backup & restore, Clear chat links and the computer Spaces import are in Settings > Bots.
- **The Bot selector is v0.2.4's "Messages" list and icon foot** (owner, 2026-12-10), 260 points
  wide. Each Bot row also shows its status icon, role and paused schedule, shows its next run and cost
  while highlighted, and has its menu. A project's Coordinator has no row of its own: the project's
  team row opens it and carries its status icon. New bot and New project open from + in the same kind
  of modal, as tall as their
  form, and nothing is made until Create. New Bot shows the look picker and the computer it runs on.
  It defaults to the current computer, explains unavailable choices, and shows the name alone when there is one computer.
- **The chat header holds the Bot, its status and three actions:** New chat, Call and the Bot panel,
  plus Watch for the Bot's computer once a chat has started. The Bot's computer settings are in the
  panel (owner, 2026-12-13). Anything else goes in the panel, the More menu or the command center. On phones
  the extra actions live under More, with their names.
- **Settings for one Bot live in its panel.** Defaults for every Bot live in Bots settings. The same
  setting never has two homes.
- **The settings overview has four rows.** Profile holds identity, appearance, voice and calls.
  Abilities holds capability switches, computer rules, connections and knowledge. Sharing and work
  holds Spaces, projects, sharing, chats and schedules. Runs on holds the computer, model and
  profile. Each page shows its controls in one scroll body. Back returns to the overview, Done
  closes the pane, and Delete bot is separate at the foot of the overview.
- **Every input in Bot settings is a row in a titled card.** A switch or button sits at the row's
  end; a text field or picker sits under its label at the row's full width. Build from
  `settings/pane-fields.tsx` and `@/components/settings`, never from a bare input or a hand-made row.
  `settings/bot-settings-pane.browser.test.tsx` checks the edges on every page and leaves a
  screenshot of each in `.vitest-screenshots/bot-settings-pages/`; look at them after a change.
- **The right pane shows one thing at a time:** the computer, the Bot panel or a detail. It follows
  the workspace pane width rule and keeps the chat readable. With nothing to show it is not drawn, and the chat takes the width.
- **The chat has companion views, never a workspace jump.** Inside the chat's own place, beside the
  conversation on a wide window and under it on a phone, the chat opens one companion at a time:
  **Computer** (its screen/browser and terminal) or the Bot workspace's **Files** sidebar. They are
  closed until asked for, toggled from the chat header, and the Files sidebar only opens when the
  person chooses it. Choosing a browser, Files or terminal in the Bot's Computer settings opens the
  companion there too. Linked files open over the chat in the Bots file viewer. No Bot action takes
  the person to the Workspaces section just to see the Bot's workspace or its computer.

### The eight things a Bot has

Wherever they are listed (a Bot panel, Bots settings, docs), they keep this order. A list shows one
only when there is something to set.

| #   | Name          | Holds                                                                                    | This Bot                  | Every Bot                                                     |
| --- | ------------- | ---------------------------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------- |
| 1   | Conversations | Chats, rooms, voice, files, results                                                      | The list                  | The list                                                      |
| 2   | Routines      | Schedules, check-ins, responsibilities, tracked pages. Each says what, when, does, until | Bot panel                 | Scheduled & activity (read only, links to the Bot's Routines) |
| 3   | Memory        | Facts about you, what a Bot learned, sources it learns from                              | Bot panel                 | Memories & research                                           |
| 4   | Skills        | Skills you wrote, taught or approved                                                     | Bot panel                 | Skills                                                        |
| 5   | Apps          | Connections and their tools (Enabled or Ask first)                                       | Bot panel                 | Bots settings, Connections                                    |
| 6   | Computer      | Browser, terminal, files, rules                                                          | Chat header and Bot panel | Bots settings                                                 |
| 7   | Approvals     | What always asks, standing allows, auto-review                                           | Bot panel                 | Bots settings                                                 |
| 8   | Activity      | Everything allowed, refused and failed                                                   | Bot panel                 | Bots settings                                                 |

Each thing has one place where it is changed: the Bot panel. The "Every Bot" pages only read across Bots and link to that place (owner, 2026-12-21).

"Goal", "check-in" and "responsibility" stay as words in a routine's row and in a Bot's replies.
They are not separate places.

## 3. Tokens

Bots draws only with the app's theme (`styles/theme.ts`) through one role table,
`bots/kit/tokens.ts`. A Bots file never reads `theme.colors.*` for a color the table has a role
for, and never contains a hex, `rgb()` or palette value.

| Role                                                   | What it is                                            | Theme token                                               |
| ------------------------------------------------------ | ----------------------------------------------------- | --------------------------------------------------------- |
| `frame`                                                | The app sidebar and phone tab ground                  | `surfaceSidebar`                                          |
| `frame-hover` / `frame-selected`                       | A hovered / the selected row on the frame             | `surfaceSidebarHover` / `surfaceSidebarSelected`          |
| `background`                                           | The panel a screen sits on                            | `surface0`                                                |
| `card`                                                 | A group on the panel: a form, one Bot's card          | `surface1`                                                |
| `popover`                                              | Menus, popovers, sheets, dialogs                      | `popover` (via the sheet and menu primitives)             |
| `secondary`                                            | Quiet button fill, chosen segment                     | `surface3`                                                |
| `muted`                                                | Tracks, wells, a Bot's chat bubble ground             | `surface2`                                                |
| `fill-hover`                                           | Hover and pressed on rows and tabs                    | `interactionHighlight`                                    |
| `foreground` / `muted-foreground` / `faint-foreground` | Ink, strongest to quietest                            | `foreground` / `foregroundMuted` / `foregroundExtraMuted` |
| `primary` / `primary-tint`                             | The one action per surface / selection                | `accent` / `accentTint`                                   |
| `primary-foreground`                                   | Ink on `primary`                                      | `accentForeground`                                        |
| `ring`                                                 | Focus, and the message box while typing               | `ring`                                                    |
| `border` / `input`                                     | Every line and field edge                             | `border`                                                  |
| `destructive` / `success` / `warning`                  | Failed or deleting / worked or working / waits on you | `statusDanger` / `statusSuccess` / `statusWarning`        |
| `status-foreground`                                    | Ink on a status fill                                  | `surface0`                                                |
| `dot-*`                                                | Status dots                                           | `getStatusDotColor` only                                  |
| `identity`                                             | A Bot's own mark                                      | its pet or look; `styles/identity-colors.ts` for letters  |

- **A color means one thing.** `warning` means the person is waited on. `success` means it worked or
  is working. `destructive` means it failed or deletes. Otherwise, no color.
- **No token for a component or a state.** Hover is `fill-hover`, disabled is `opacity[50]`, focus
  is `ring`.
- **Both modes, every theme.** A role resolves in Light, Dark, every variant theme including Pure
  Black, and plugin themes. The kit's token test holds every theme to its floors: 4.5:1 for text,
  3:1 for quiet text, the focus ring and filled controls, and a visible step between neighbouring
  surfaces and for lines. A theme that falls short today is listed in the test by name; a new
  shortfall fails it, and so does a fixed one still on the list. A new role needs a value in every
  theme, agreed first.
- **Shared screens' color names** keep their own spelling and map onto these roles through
  `SHARED_SOURCE_COLORS` in the same file. Two of them mean something else there: `accent` is the
  main action (`primary`) and `muted` is a text color (`muted-foreground`); the quiet fill is `fill`.
- **Scoped add-on themes** (`bots/extensions/theme.tsx`) override theme keys the roles read; a role
  never bypasses them. Any screen outside the Bots route that mounts Bots UI (Settings > Bots,
  Connections, timeline cards, floating windows, a chat's Bot persona) wraps it in
  `BotsStyleScope` (`bots/style-scope.tsx`), which supplies the add-on environment, scoped theme
  and shared palette so an imported Bots view never falls back to an unscoped theme.

### Scales

- **Type.** Interface text is `fontSize.base`; labels, times and counts `fontSize.sm`; message bodies
  and the message box `fontSize.content`; the one Home greeting `fontSize["2xl"]`. Screen titles are
  `<ScreenTitle>`. Weight follows the app guide: names of surfaces and groups are `medium`,
  everything inside is `normal`.
- **Space.** The app's `spacing` scale only. Lists of rows: 8 to 12px vertical padding. Cards and
  forms: the settings rhythm (`settingsStyles`, `<SettingsSection>`).
- **Corners.** Controls take their primitive's shape (`<Button>`, `<SegmentedControl>`, fields).
  Cards, a Bot's card and the computer frame are `borderRadius.lg`. The message box and chat bubbles
  are `borderRadius.xl`. Pets, avatars and status dots are `borderRadius.full`.
- **Depth.** Nothing in the page has a shadow. Menus and popovers use the menu primitive's shadow,
  sheets and dialogs the sheet's. The chat header and the message box may float over a scrolling
  transcript with the composer's own elevation.
- **Icons.** Lucide (`lucide-react-native`) at `iconSize.sm` or `iconSize.md`, stroke
  `ICON_STROKE_WIDTH`. Shared screens take their icons through the kit's icon table, never from
  another icon set.
- **Widths.** Reading surfaces (Home, Bot panel pages, routine forms) sit in the 720 column
  (`page-frame.tsx`). The chat is a working surface and uses the composer's `theme.contentMaxWidth`.
  A compact single-Bot chat and the Home column may use the 760 column when nothing is open beside it.

## 4. Components

Bots screens are built from `bots/kit/`, which is built from `components/ui/`. Use one before you
add one; add one to the kit before you build one in a screen. Kit components arrive with the kit;
until one exists, use the app primitive it wraps.

| You need                                               | Use                                                                                   |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| A screen with a scrolling body and keyboard-aware form | `Screen`, `ScreenScrollView`                                                          |
| A titled group of rows                                 | `Section` (wraps `<SettingsSection>`: title, optional count, optional info tip)       |
| Flat rows split by hairlines                           | `Rows` and `Row` (title, description, trailing control or chevron)                    |
| One thing on its own, such as a Bot's card             | `Card` (the `settingsStyles.card` shape)                                              |
| A page-level notice                                    | `Notice` (wraps `<Alert>`)                                                            |
| An empty list                                          | `EmptyState` (muted noun phrase, at most one ghost button)                            |
| A choice among two to four                             | `Segmented` (wraps `<SegmentedControl>`)                                              |
| An on/off row                                          | `Toggle` (wraps `<Switch>`) inside a `Row`                                            |
| A text field, text area, label, description            | The kit's form controls (wrap the app's form primitives)                              |
| A button                                               | `<Button>`; `PrimaryButton` is `variant="default"`, once per surface                  |
| An icon action                                         | `IconButton` (wraps `<ToolbarButton>`)                                                |
| A Bot's face                                           | `BotFace` (the chosen orb or pet; a seeded orb by default)                            |
| A Bot's tile on Home                                   | `BotGridTile` (picture, ring, name, status dot, menu, drag)                           |
| A choice list or picker                                | `<DropdownMenu>` under ten, `<Combobox>` to search, `<AdaptiveModalSheet>` for a task |
| A destructive confirm                                  | `confirmDialog`                                                                       |
| Loading                                                | `<LoadingSpinner>`, never `ActivityIndicator`                                         |

The kit also provides the small compatibility layer shared screens need (`bots/kit/compat/`: the
`react-native` wrappers, the class table and the router). Screens written for Amble use the kit
components directly, not the class table.

## 5. Patterns

### Home

"Bots", one line saying what needs you, and New bot; then **every Bot as a picture tile** (picture
and name, nothing else written) under its project and Other bots, then **Team chats** as tiles with
**New group** and **New project**, then the message box with a **Bot selector** (nothing is chosen for you; `@Name` also
chooses). What needs you goes above the tiles while there is something, and below the team chats
otherwise ("You're all caught up"). Approvals and questions are one row that opens the Needs you
screen. Continue opens the chosen Bot's chat with the text ready; nothing is sent from Home. The grid
is the phone's page, and a window too narrow for the side list (owner, 2026-12-26). Adapted from
kaishi00/hermes-conduit's Bots Home (MIT).

Beside the side list there is no grid (owner, 2026-12-27): as in kaishi00/hermes-conduit-desktop
(MIT), the list is where the Bots are, and Home draws neither them nor the team chats a second time.
The list draws the pinned Bots as pictures above the rows, then rows with a round 30px face, a bold
name, one quiet line, the date and an unread dot, the chosen one tinted with the accent. Its + menu
holds **New group**. Home keeps Needs you, the message box, reports and hidden Bots.

A tile is the Bot's picture with no box around it (owner, 2026-12-26), its name, an unread dot, and
one status dot only for a state that needs the person or is live: waiting on you or over a cost limit (`warning`), failed,
working, finished and unseen, or offline (hollow, picture dimmed). Everything else (draft or latest
chat, next run, cost, schedule, plugin badges, every action) is in the tile's menu: right-click, the
corner button on hover or focus, touch-and-hold, or the screen reader's action. A ring shows only for keyboard focus (the theme's ring colour) and for a
held or aimed-at tile (accent); the current Bot's name is in the accent colour. Holding one Bot over
another asks, then starts a group of the two; **New group** and a Bot's menu do the same without
dragging.

### A Bot's status

One status from one function, the same everywhere (card, row, chat header): waiting on you outranks
working, which outranks paused, which outranks idle. It is drawn as the agent chats' status icon
(`StatusIcon`) on the Bot's face (a Home tile draws it as a single dot), with the most urgent state among the Bot's chats: needs input,
failed, running, finished and unread, or nothing when idle. Ready and working are never written out;
screen readers are told them. Words are written only for what the icon cannot say: "Ready to review ·
2 approvals", "Needs your input · 1 question", "Offline", "Paused", "Last run failed". A working
Bot's row names the chat it is working in.

A row's next run and cost show while it is highlighted by a pointer or the keyboard, and keep their
line while hidden so the list does not move. A paused schedule, a budget stop and a cost warning
always show. Where nothing can hover, and on the compact layout, all of it always shows.

### Conversation

- The message box is Amble's composer. While a reply runs, send becomes stop in the same place;
  stopping keeps the draft. Follow-ups queue visibly and run in order.
- Reading older messages never jumps to the newest; a "latest" control returns.
- Tool results that are content (a page, an email, a file, a table) draw as result cards in the
  transcript. A Bot's computer use is a card that opens the computer.
- **Delegate to…** sits in a Bot's message box: it lists the other Bots with their one-line
  hand-off note, and sends what the person types to that Bot's own chat as their own message. It is
  the same delivery as `@Name`, and the card under it says the hand-off started with a way to follow
  it. A hand-off is text only and grants nothing.
- **A proposal card** draws under the Bot's `propose_bot_learning` call: the proposed title, whether
  it is waiting, approved or declined, **View changes** (a line diff of what would be added or
  replaced) and **Review**, which opens the Bot's Memory and skills place. The card never approves,
  applies or publishes; that answer stays where it already lives.
- A new Bot's empty chat shows its identity and starter requests that fill the unsent draft.

### Approvals

An approval is a card in the conversation, a row in Needs you and a row in the Bot's Approvals.
It shows exactly what will happen (recipient, action, target) before the answers. **Allow once**
and **Deny** are visible; **Allow for this conversation** and **Always allow here** sit under
More choices. Only answers the host offers are drawn. An expired, consumed or uncertain approval
says so and offers nothing. When the host offers no Allow once, or a question has choices or asks
several things at once, Needs you lists it with a way to its chat and draws no answer controls.

### Routines

One list, grouped by Bot. Each row says what it does, when it runs next, and its last result in one
line. Creating one is a form with four parts: **What** (the instruction), **Starts** (schedule,
event or page change), **Does** (where the result goes) and **Until** (an end date or run count).
Pause, Resume, Run now, Edit and Delete sit on the row. A change whose result is unknown disables
the row's changes until its runs are read back. Run now asks first. Schedules and check-ins are
changed from the list; a responsibility or a tracked page is listed with them but changed where it
keeps its own controls, and the list says where. Run on (this computer or Amble Cloud) is a field of
the form only when the computer offers it, and the computer's own refusals are shown as it wrote them.

### The computer

Watch-only until **Take control**. One control for screen and terminal. Hand back returns control.
Hidden panes stop polling. Phones show the computer's activity, not its screen.

### Settings for one Bot

The Bot panel is one sidebar of titled sections, with no menu of the eight things over it. What is
set there (chats, computer, approvals) is in its section; what has a place of its own (routines,
activity, memory, skills, apps) is a row of the section it belongs to, one step away. Edits save as you make them; there is no Save button. Delete bot is the last
row, confirmed, and names the running work it stops.

**Skills** is one sheet, opened from a Bot's chat or its panel: the Bot's own skills (proposed,
installed and switched on, published, approved and not yet in use), read through its linked
conversations so nothing has to be picked first. What can be done to a skill is an icon button on
that skill, with a label and tooltip; add is one button above the list. There is no separate step
for approving or publishing. Access and learning settings sit closed below the list. A list that
could not be read is never shown as empty. A refusal for lack of a Space says so and offers a choice
of Space, confirmed first.

## 6. Words

- Product wording is **Amble**; the feature is **Bots**, one is a **Bot**. Identifiers keep their
  names (`/dots`, `chords-v1`, `bot.*`, `amble-dots-v1`).
- Sentence case, no trailing periods on labels, imperative buttons, "Saving..." in flight.
- Say what a person knows: "computer", not "sandbox"; "AI", not "engine"; "routine", not "cron".
- Errors state what happened and the next step: "Unable to pause this routine. Check runs, then try
  again."
- The words Bots draws are the English text itself, listed once in `kit/strings/sources.ts` and
  translated in `kit/strings/locales/<locale>.ts` for every language Amble ships for Bots. Screens
  write plain English; `Text`, labels, placeholders, buttons and alerts look it up, and text the
  list lacks shows as written. A phrase with a gap (`Learned by {0}`) matches a sentence a shared
  screen builds. `t(...)` in the layout's own code comes from `useBotsStrings`, never from i18next:
  its `.` and `:` separators would cut a sentence in two. A new phrase goes in `sources.ts` and in
  all nine locale files in the same change; `strings.test.ts` fails when one is missing or when a
  screen draws a phrase the list lacks.
- A person's or a Bot's own text is never translated. Where it is read (the seams and the device
  data) it is recorded with `keepAsWritten`, and the catalogue shows recorded text as written, even
  when it reads like a listed phrase. `t(...)` asks for the layout's own words and always translates.

## 7. States

Loading is inline and leads its line. A screen never shifts when data arrives: reserve the space.
Uncertain outcomes (the request may have reached the host) are their own state, with a
**Check again** action, never a retry. Refusals from the host show the host's reason.

## 8. Accessibility

Every control has an accessible name; icon-only controls have tooltips on desktop. Names are in the language shown (`translateLabel`). Lists are
keyboard-reachable with arrow keys, Enter and Escape. Touch targets follow the app's control
sizing gate (`resolveControlSizing`). Motion stops when reduced motion is asked for. Text scales
with Interface size.

## 9. Checks

| Check                                                      | Holds                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bots/kit/tokens.test.ts`                                  | Every role resolves in every theme; contrast pairs pass                                                                                                                                                                                                                                                                                                                                                                                                     |
| `bots/kit/components/kit.browser.test.tsx`                 | Every kit part draws with the roles, light and dark, wide and phone                                                                                                                                                                                                                                                                                                                                                                                         |
| `bots/kit/compat/class-table.test.ts`                      | Every class and icon used under `bots/upstream/` resolves                                                                                                                                                                                                                                                                                                                                                                                                   |
| `bots/seams/seams.test.ts`                                 | Shared screens read the host only through seams; declined places read empty; no token                                                                                                                                                                                                                                                                                                                                                                       |
| `bots/seams/writes.test.ts`                                | Writes use host messages only; only listed approval answers; no Bot access written; answers need the person's press, from that press's own event; typed answers go only to what the host lists as a question; Delete needs the person's yes; one change, one host                                                                                                                                                                                           |
| `bots/seams/bindings.test.ts`                              | What shared sources may import from the seams hands out no host, client, press or raw answer or Delete                                                                                                                                                                                                                                                                                                                                                      |
| `bots/upstream/base/layout.test.ts`                        | No file under `bots/upstream/base/` imports a module outside the kit and the seams made for it, or names a host-side call; a bad screen fixture proves it                                                                                                                                                                                                                                                                                                   |
| `bots/upstream/base/names.test.ts`                         | Shared sources carry no source project's product name outside their licence file                                                                                                                                                                                                                                                                                                                                                                            |
| `bots/upstream/base/**/*.test.ts`                          | Shared rules (approvals, routines, activity, Bot settings, words) keep the behaviour their own tests pin; they run under vitest through `kit/compat/bun-test.ts`                                                                                                                                                                                                                                                                                            |
| `bots/next/frame.browser.test.tsx`                         | The new layout: Bot selector, chat and right pane wide; selector and chat from 600 to 1099 points; Bots and Chats tabs on a phone, the Bots tab badged with what waits; light and dark. Home takes the chat's place while no Bot is open (on a phone it is the Bots tab, and everything stays under the status bar and above the home indicator); its Continue opens the chosen Bot's chat with the message ready and sends nothing                         |
| `bots/next/needs-you.browser.test.tsx`                     | Needs you in the new layout draws only the answers the host offered; a press answers once; no press, code or scripted click answers nothing; a tool permission is never answered as a question; a stray press on another control can't answer later; a link's request id only rings that row; what is answered in its chat has no answer controls and still counts. Home says how many wait from the same read, opens Needs you, and answers nothing itself |
| `bots/next/routines.browser.test.tsx`                      | The routines place lists schedules, check-ins, responsibilities and tracked pages in one list under their Bot; a run asks first and sends nothing on a no; an outcome in doubt blocks the next change until the runs are read; a responsibility or a tracked page is listed but never changed from the list; New routine and Edit routine open Amble's schedule form, where Run on is a field only when the computer offers it                              |
| `bots/next/bots-list.browser.test.tsx` (New Bot)           | New Bot opens as a place, not a sheet: it makes one unnamed Bot with no Space, computer, profile or capability settings, and its name, title line and instructions then name that same Bot (no second one, nothing written to the host's Bots document); Close keeps the Bot; opening it again while open makes no second Bot; the naming port sends only those three fields                                                                                |
| `bots/next/upkeep.browser.test.tsx`                        | Memory is one Bot's: its memories are read, added, switched off and deleted, a delete asks first and a no sends nothing; Skills are read and never written (no edit, no delete, no New skill, a link to the skill form says a Bot proposes and the person decides); skill upkeep sits under Skills only                                                                                                                                                     |
| `bots/next/spaces.browser.test.tsx`                        | Spaces in Bots: the Spaces place shows the selected Space's library and switches Space from the bar; a new page and a new Space are made through the device store; a page opens in Amble's page document, and a page chat opens in its Bot's place                                                                                                                                                                                                          |
| `bots/next/projects.browser.test.tsx`                      | Projects in Bots: the Projects place shows the project board over the device store; a project's settings hold the Tasks overview with one card per assigned Bot; a project's Space opens in the Spaces place and its shared room opens its Coordinator; a new project is made through the store                                                                                                                                                             |
| `bots/next/quick-actions.browser.test.tsx`                 | Quick actions in the new layout: an installed extension's actions sit under the start composer and only fill the draft, once; a draft over 16,000 characters is refused with a notice and the current draft stays; the frame's own request wins while it is open                                                                                                                                                                                            |
| `bots/next/needs-you.browser.test.tsx` (check-ins)         | Needs you lists what the newest run of each check-in said needs the person; Start stages the text in the Bot's unsent message and sends nothing; Hide is remembered on this device only; a run that needs nothing lists nothing                                                                                                                                                                                                                             |
| `bots/next/needs-you.browser.test.tsx` (four answers)      | Needs you: Allow once and Deny lead, the two standing answers open under More choices and say what they keep, Tab reaches them in order and Enter answers once, and a host refusal keeps the request                                                                                                                                                                                                                                                        |
| `bots/next/bot-panel.browser.test.tsx` (look and pet)      | The Bot panel holds the real look and pet chooser: a preset orb and two to four custom colours save at once, Default returns to the seeded orb, and the pets gallery and sheet import sit in the same chooser and save a catalog pet for that Bot (bots-list)                                                                                                                                                                                               |
| `bots/settings-page/advanced.browser.test.tsx`             | Advanced in Settings > Bots: Backup & restore opening with nothing changed, Clear chat links asking first, and the computer Spaces import for the computer chosen                                                                                                                                                                                                                                                                                           |
| `bots/next/responsibilities-place.browser.test.tsx`        | Responsibilities and tracked pages open from Routines in this layout on the Bot's newest chat on a computer, hand a conversation to the frame only while current, go to the computer's Connections page, and say what is needed when there is no such chat                                                                                                                                                                                                  |
| `bots/next/needs-you.browser.test.tsx` (team chats)        | Home's Team chats: a project's card opens its team chat, sending and answering nothing; none without a project                                                                                                                                                                                                                                                                                                                                              |
| `bots/next/frame.browser.test.tsx` (swipe)                 | On a phone a Bot's pushed chat is wrapped in the settings swipe from the right edge; opening it shows that Bot's panel (Back to chat returns), and it is off while the panel is open and on the tabs and wider layouts                                                                                                                                                                                                                                      |
| `bots/next/spaces.browser.test.tsx` (page chat)            | A page's chat starts in the new layout: the draft keeps the page and the question, the chat row remembers the page and opens in its Bot's place, nothing is sent; Continue adds the current page to a linked chat's unsent message once; the 512 chat limit refuses                                                                                                                                                                                         |
| `bots/next/bots-list.browser.test.tsx` (drag, menu)        | A Bot is dragged among the Bots of its own heading (or the plain list) with the keyboard, and the device order is saved; a Bot that waits stays above the headings; the Bot menu offers Pause or Resume schedule and Projects only when they apply, and says when a schedule could not change                                                                                                                                                               |
| `bots/next/bots-list.browser.test.tsx` (headings)          | The Bots list under project headings: a resting Bot is listed under each project it is in, a waiting Bot stays above the headings, a heading folds on this device, its menu moves it through the Bots store and opens the project's settings, and with no resting Bot in a project the list is plain                                                                                                                                                        |
| `bots/seams/writes.test.ts` (memory and skills)            | A new memory is a save on the scoped Bot's own agent and is kept once after an unknown outcome; skills only ever list and read, and every skill write is refused with nothing sent                                                                                                                                                                                                                                                                          |
| `bots/next/apps.browser.test.tsx`                          | Apps is a place beside the chat: it shows where each of the computer's connections stands for this Bot (on, asks first, off for the Bot, switched off on the computer) and the Bot's skills; a skill is never switched from it and nothing but the read is sent to the connection settings; the Slack association is mounted for the Bot's computer; changing what a Bot may use opens its settings, and each tool's switches are in the tool review        |
| `bots/next/tool-review.browser.test.tsx`                   | The tool review opens in place from Apps for the Bot's newest linked chat, through Amble's own connections panel and the host's connection requests (no second mechanism); Enabled and Ask first send the host's exact `set_tool` bound to the catalog revision; Close returns to Apps; a computer without Bots connection support says so and is asked nothing                                                                                             |
| `bots/next/knowledge.browser.test.tsx`                     | Memories and research opens in place from Memory and Skills for the Bot's newest linked chat, through Amble's own knowledge panel and the host's knowledge requests; learned-from-chats review opens there; Close returns; a computer without Bots knowledge support says so                                                                                                                                                                                |
| `bots/next/activity.browser.test.tsx`                      | Activity is a place beside the chat: running chats and the Bot's schedules are listed (Working, Recurring), a row opens its chat in the Bot's place or its routine, Stop goes through the guarded hand-off stop once and nothing else is written, and the run audit is mounted for the Bot's computer                                                                                                                                                       |
| `bots/next/chats.browser.test.tsx`                         | Chats lists every Bot's chat and every project's team chat (Coordinator working, newest first, the Coordinator's own chat not listed twice); a row opens that Bot's chat or the project's Coordinator and its newest chat, a team whose Coordinator is not made yet gets one and no member is added, New chat opens a Bot's chat, a group is refused in words, and nothing is written to a computer                                                         |
| `bots/seams/seams.test.ts` / `writes.test.ts` (team chats) | A team chat is listed read only from this device's projects; a message to one, or a member added to one, from a list is refused with nothing sent                                                                                                                                                                                                                                                                                                           |
| `bots/next/amble-tools.browser.test.tsx`                   | Amble's own tools open from the Bot selector's foot (Spaces under More): Scheduled & activity and Memories & research are the existing pages on the existing reads, Spaces and Backups open in place, and no call is offered there, since a call starts from one Bot's chat; a project heading or a page link opens its place; nothing is written or granted by opening one                                                                                 |
| `bots/kit/strings/strings.test.ts`                         | Every language has exactly the listed phrases, with the same filled-in values and no Bot wording; phrases with gaps match built sentences, short verb phrases only in labels and alerts; every `t()` phrase of the layout and every phrase the copied screens draw is on the list                                                                                                                                                                           |
| `bots/next/frame.browser.test.tsx` (words, keyboard)       | The phone's tabs, notices, Chats search and the kit's labels, buttons, switches and menus read in Spanish, Russian, Japanese and Arabic; at 1440, 800 and 390 px nothing runs off the window and every control has a name; Tab reaches the selector's foot and Enter uses it; the selector fits at one and a half times the text size                                                                                                                       |
| `bots/next/chat.browser.test.tsx` (watch)                  | Once a chat has started, the chat header's Watch button shows the Bot's computer (screen, terminal, what it did) beside the chat through the same pane as the Bot panel, and hides it again; before a chat there is no Watch button                                                                                                                                                                                                                         |
| `bots/seams/apps.test.ts`                                  | Connections are read with the computer's own `access_read` and nothing else; a Bot's state for one is the narrowest of the computer's and the Bot's switch and mode; every grant, app or skill write is refused with nothing sent; the seams hold no client call that changes a connection                                                                                                                                                                  |
| `bots/seams/routine-list.test.ts`                          | One list in the shared order from four owners; responsibilities and pages are read only where the computer advertises them; credential-shaped words are hidden in titles, instructions, pages and run errors; the host's own words show when it refuses a change                                                                                                                                                                                            |
| `e2e/browser/bots-next-needs-you.spec.ts`                  | With a real computer, a Bot's question shows in the new layout's Needs you, nothing answers it by itself, one asked with choices is answered in its chat with no answer box here, and it is still listed after full page reloads                                                                                                                                                                                                                            |
| Lint (`npm run lint` in `app/`)                            | No raw pressable outside `components/ui/` (`paseo/no-raw-pressable`)                                                                                                                                                                                                                                                                                                                                                                                        |

Before a Bots pull request, look at the change at wide, 600–899px and phone widths, in light and
dark, with long names and large text, and say which you looked at.
