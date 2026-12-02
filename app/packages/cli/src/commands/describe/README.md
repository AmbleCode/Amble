# Offline CLI discovery

`amble-foundation describe [path...] --json` describes the registered Commander
command tree without executing the selected command or resolving a daemon target.
Omit the path for root discovery; add `--all` to expand every descendant. Names
and aliases resolve to canonical paths. Unknown paths exit with
`UNKNOWN_COMMAND_PATH` and no success output.

The versionless JSON shape contains `path`, `name`, `aliases`, `description`,
`arguments`, `options`, `inheritedOptions`, `output` and `commands`. Without
`--all`, children are summaries; with it, children have the same complete shape.
Registration order is preserved. Defaults and choices come from registration,
never from parsed options, credentials or environment values. Custom parsers,
implicit help commands and runtime validation are not inferred. Help and command
execution remain authoritative. Hidden compatibility commands remain discoverable.

Static output metadata may be attached through this feature's public
`setCommandOutputMetadata` entry point. Discovery itself documents its output;
existing commands return `output: null` because their result schemas currently
live in executing handlers, rather than Commander registration. Discovery does
not run handlers to obtain them or claim a complete output schema.

Existing help, actions, output wrappers and host authorization keep their current
owners. This feature adds one root command; it does not alter their output.
Human output uses readable JSON, and existing JSON/YAML/quiet rendering is reused.
Focused tests cover the real tree, nested paths, aliases, defaults, choices,
stable JSON, unknown paths and execution without network or daemon selection.
