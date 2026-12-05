# Reinstall offers

Amble Design and Video Editor shipped inside the installer until 2026-12-02 (ADR-0409). After an
update the ADR-0157 migration drops their saved entries once the old shipped folder is gone.
`PluginService` passes each dropped entry here; one that was turned on becomes an offer in
`<home>/plugin-reinstall-offers.json`.

`plugin.list.response` carries the open offers as the optional `reinstallOffers` field, and
Settings > Plugins shows one Reinstall button for them (`app/.../extensions/reinstall-prompt.tsx`),
which uses the same verified add-on download as Install. Nothing downloads automatically. An
offer is removed for good once the add-on is configured again, however it was installed.
