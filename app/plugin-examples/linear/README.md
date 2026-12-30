<!-- Modified by Amble Contributors. See app/MODIFICATIONS.md. -->

# Linear plugin example

This example adds `Attach Linear issue` to the composer. Search by issue identifier
or title, then send a stable issue snapshot to the agent.

Save a Linear personal API key in Amble under **Settings > Integrations**. The plugin
reads that connected account through `server.integrations.read("linear")`, so the
same credential already used for Linear links works here without a second setup.
A plugin reads connected accounts only after you allow it: open the plugin under
**Settings > Plugins** and turn on **Allow connected accounts**. Until then the saved
account reads as not connected.

For a daemon that has not saved a Linear account, or has not allowed the plugin to read it,
the example falls back to
`LINEAR_API_KEY` in the daemon environment:

```bash
export LINEAR_API_KEY="lin_api_..."
```

Start your daemon with that environment variable set. Turn on **Enable plugins** in
**Settings > Plugins** and install the example:

```bash
amble plugin add /absolute/path/to/amble/plugin-examples/linear
amble plugin ls linear
```

Use `amble plugin reload linear` after source edits. Changing an environment API key
requires restarting the daemon with the new environment; installing or reloading
plugin source does not. A saved Integrations account is read on each search.

The split entry point demonstrates the complete attachment-source pattern:

- define the validated search RPC and attachment metadata in `shared/issues.ts`;
- handle it in the daemon subprocess from `server/issues.ts` and `index.server.ts`;
- register the attachment source from `index.client.ts`;
- keep credentials and vendor API calls out of the client bundle.
