Agents and Bots answer with interactive charts, diagrams, maps, plans, tables and forms drawn in the chat. Sliders, toggles and tables update on your device without another model call. Buttons and forms send your choice back as your next message.

Generative UI comes with Amble and is on. You can turn it off under **Settings > Plugins**, and it stays off. It is by anh-chu, ported from ComicBit's bb-plugin-genui (both Apache-2.0).

## Setup

New agents and Bots get the component reference automatically. For a chat that already exists, run `/genui`.

## Which cards agents use

Two switches under **Settings > Appearance > Generative UI**:

- **Interactive cards** (on): the core set, such as tables, charts, diagrams, maps, plans, forms, tests and logs.
- **Extra cards** (off, shown while interactive cards are on): everything else, such as calendars, photo galleries, coverage and roadmaps.

The switches change what agents are told about and what `render_ui` accepts. A chat that is already open keeps the reference it was given until you run `/genui` in it. Cards already in chats keep showing.

## What it can reach

- **Files**: reads data, log, image and audio files in the agent's workspace, its own scratch folder, `/tmp` and any folders you add in the plugin's settings.
- **Git and GitHub**: cards that show changes, commits or a pull request run `git` and `gh` on the agent's computer with its sign-in.
- **Web**: on by default. The agent's computer searches Wikimedia Commons for photos, Photon for places, loads OpenStreetMap tiles, and fetches any public `https` image address an agent writes, without asking first. An agent or Bot that has read untrusted content could be tricked into putting private text in such an address. Turn off **Web lookups** in the plugin's settings to stop these requests.
- **Automatic follow-ups**: when a card fails to draw, it sends the agent one message asking for a fix, which uses a model turn. It also approves its own `render_ui` tool.

No account, subscription or API key is needed.

## Limits

Sandboxed mini-apps need the desktop or web app; phones show their source.
