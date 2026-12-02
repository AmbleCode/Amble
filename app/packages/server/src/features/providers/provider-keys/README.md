# Provider keys

Saved provider connections, their native accounts and the projection of host settings.

## What a settings reply leaves out

`publicDaemonConfig` runs on every settings reply and change push.

- Provider environment variables, except the endpoint URLs `OPENAI_BASE_URL` and
  `ANTHROPIC_BASE_URL` (only without credentials in them) and the storage locations
  `XDG_DATA_HOME` and `OPENCODE_DB`.
- Provider params whose name marks a credential, URLs that carry one, and any list that holds one.
  The decision is by name: a secret stored under an unrelated name is sent.
- The MCP server registry. Screens read it with `mcp.registry.list`, which needs `daemon.manage`.
- For a session without `daemon.manage`: remote desktop TURN usernames and credentials, and stream
  app launch arguments.

**Still sent, to any session that can read settings:** provider `command` and `options`, terminal
profile commands and arguments, agent profile arguments and prompts, and the host's other prompts.
Do not put secrets in them.

## Saving

A client saves what it was shown, which lacks the values above. `keepSavedProviderValues` completes
each provider `env` and `params` map a save carries with the saved values, so leaving a value out
never removes it. An explicit empty string clears one. Removing a provider removes all of it.

## The endpoint guard is not a boundary

`bindProviderKeysToOrigin` clears a saved key when a settings save moves its endpoint to another
origin, so a key does not follow an edit by accident. It does not protect against a caller with
`daemon.manage`, who can set a provider's command or options and runs code on the computer.
