# Project script catalog

Public entry: `features/knowledge-and-memory/project-scripts/index.ts` exports `ScriptCatalog` and its
optional protocol-derived `ScriptDiscovery` type. The component owns search and
bounded scrolling only. It receives the host catalog, names already in the draft,
and a selection callback. It neither reads files nor launches or saves commands.

Project settings composes the catalog below saved scripts and inside a blank Add
script form. Available scripts excludes both host-selected automatic defaults
already in the workspace menu and names in the current draft. Selecting an available
entry adds it to the existing revision-checked draft/save flow. Manual Add and
editing saved scripts retain their existing owners.
The host remains responsible for discovery, the five useful defaults and approved
project boundaries. Older hosts omit the optional catalog; manual Add still works.

The workspace menu uses its existing menu scrolling primitive, capped at the
available viewport height. Saved script and catalog lists each scroll independently;
their clipping card styles belong to wrappers so web wheel scrolling remains enabled.
Run/stop/restart, diagnostics, terminal access, refresh and Edit scripts keep their
existing owners and remain reachable for arbitrarily long saved lists.
