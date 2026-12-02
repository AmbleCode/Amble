# Chords quick actions

Client-only Amble (formerly Amble) example: two chips fill the current bot's composer draft and one
section demonstrates the existing plugin settings controls. Review and Send stay
with the composer. The tip switch is component-local demonstration state; it is
not a saved setting. Capture the existing `client.rpc` in setup if your plugin
needs its own host-backed settings; the Chords hook supplies no RPC or storage.

Requires `chords-v1` on both the computer and viewing app. The SDK entry is
`@getpaseo/plugin/client/chords` (also resolved through the current SDK spelling
when the host supports it). Use the host's existing plugin-authoring command:

```sh
amble-foundation plugin check app/plugin-examples/chords-quick-actions --json
```

Run from the repository root. Static checking does not install, enable or execute
the plugin and does not prove renderer acceptance. UI slot wiring is a separate
integration step; see `packages/app/src/features/agent-session/bots/extensions/README.md`.
No server entry, preparation command, dependency install or activation is required.
