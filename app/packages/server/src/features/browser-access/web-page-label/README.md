# Web page text label

The "Label web page text as information" switch (Settings > Permissions, off by default, saved as
`daemon.labelPageText`). While it is on, text the browser tools bring back from a page is wrapped in
a notice that it is information from the page, not instructions. This covers snapshots, logs, script
results (thrown messages too), tab titles and addresses, screenshots, dialog messages and the Bot
browser tools.

It is a label only and is independent of the Amble permissions switch. Nothing is removed, asked
about or refused. Bots' public page reads (`read_bot_public_sources`,
`search_bot_public_sources`) already say their text is untrusted, with or without this switch.
