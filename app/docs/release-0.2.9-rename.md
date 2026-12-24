<!-- Modified by Amble Contributors. See app/MODIFICATIONS.md. -->

# 0.2.9 rename: what earlier installs lose

Input for the 0.2.9 release notes. Decision record: ADR-0453 (private). The full old-to-new list is in
[paseo-to-amble-names.md](paseo-to-amble-names.md). Old names are removed, not aliased; breaking earlier installs
is accepted. "Not verified" means inferred from the code and still to be tried on a real install.

| # | Area | What changes | Who is hit |
| --- | --- | --- | --- |
| 1 | Encrypted channel and sockets | Handshake prologue `paseo-relay-e2ee/1`, peer protocol `paseo-v2`, subprotocols `paseo-v0/v1`, and the `x-paseo-*` / `X-Paseo-*` headers become `amble-*`. | Every earlier phone, browser or desktop talking to a 0.2.9 host, and the reverse. Update the host and every device together. |
| 2 | Session messages | `create_paseo_worktree_*`, `paseo_worktree_*` become `amble_worktree_*`. | Mixed versions: worktree create, list and archive. |
| 3 | Pairing | `paseo://` and `paseo-owner://` links become `amble://`, `amble-owner://`. Old codes and QR images stop opening. Whether saved pairings survive is not verified. | Anyone with saved or printed pairing links. |
| 4 | Hosted relay | The relay Worker binding `PASEO_RELAY_UPSTREAM` and the `x-paseo-relay-error` header are renamed; deploy the Worker with the clients. | Hosted relay. |
| 5 | Saved app data | Storage keys `@paseo:*` become `@amble:*` with no migration: saved hosts and pairings, app settings, create-agent preferences, plugin approvals, shortcuts, drafts, last route. Browser partitions `persist:paseo-*` become `persist:amble-*` (in-app browser sign-ins are lost). Local caches are rebuilt or orphaned. | Every user, on first launch. Pair every host again. |
| 6 | Environment variables | All `PASEO_*` are ignored. `AMBLE_*` is the name; `LYRE_*` still works. Includes `PASEO_HOME`, `PASEO_LISTEN`, `PASEO_PASSWORD`, `PASEO_CORS_ORIGINS`, `PASEO_ALLOWED_HOSTS`, `PASEO_RELAY_ENDPOINT`, `PASEO_PLUGIN_REGISTRY`, `PASEO_HUB_*`, and the ones set for agents and worktree scripts (`PASEO_AGENT_ID`, `PASEO_WORKTREE_PATH`, `PASEO_WORKTREE_PORT`, `PASEO_SOURCE_CHECKOUT_PATH`). | systemd, Docker, Compose, Nix, launch scripts, worktree-setup scripts, third-party plugins. A daemon that took its password or allowed hosts from `PASEO_*` starts without them: check before release (not verified). |
| 7 | Data home | `~/.paseo` is never read or imported. The data stays where it is. | Anyone who pointed Amble at a Paseo folder. |
| 8 | Project files | `paseo.json`, `paseo-plugin.json` and `.paseo/` in repositories are ignored. Use `amble.json`, `amble-plugin.json`, `.amble/`. Nothing is moved. | Repositories set up for Paseo. |
| 9 | Plugins | The `@getpaseo/plugin` SDK, the `paseo` API handle and `requirements.paseo` are gone. Plugins must ship `amble-plugin.json` and import `@amble/plugin`. Community plugins and themes named `paseo-*` do not load until republished. | Third-party plugin users. |
| 10 | Saved history | Tool names `mcp__paseo__*`, `paseo_rewind` entries, attachment types `application/paseo-*`, git stashes `paseo-auto-stash:` and refs `refs/paseo/` are not recognised. Text history stays readable. | Old chats and permission lists. |
| 11 | Command line | The `paseo` command alias is removed (`bin/paseo` becomes `bin/amble`); the `@getpaseo/cli` self-update target is gone. | Scripts that call `paseo`. |
| 12 | Containers and Nix | Docker user and entrypoint `paseo-*` become `amble-*`; `nixosModules.paseo` becomes `amble`. Existing Compose and NixOS configurations need editing; volumes owned by the old user need a chown. Not run. | Self-hosters. |
| 13 | Native modules | `sh.paseo.*` become `sh.amble.*`. Store application ids do not change. Needs a device build. Not verified. | Nobody visible if it builds. |
| 14 | Desktop updater cache | `@getpaseodesktop-updater` becomes `@ambledesktop-updater`; a pending download is fetched again. | Desktop users. |
| 15 | Published packages | Workspace and published packages are `@amble/*` instead of `@getpaseo/*`. | Anyone importing the SDK packages. |
