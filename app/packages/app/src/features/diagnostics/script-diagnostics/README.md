# Script diagnostics

`output.tsx` renders the host's retained output as selectable plain text in the existing
workspace scripts menu. It owns no RPC, process, terminal or workspace state. The shared
scroll primitive bounds the visible region on browser, Electron and native surfaces.
The stopped row shows one summary line and a Show output disclosure. Its accessible exit
badge opens an exact-run diagnostics tab on hosts advertising
`workspaceScriptExecutions`. The tab fetches the retained event timeline and read-only
terminal transcript by workspace, script name and execution ID. A live associated
terminal opens as a second reachable tab; exited runs keep their transcript in the
diagnostics tab after terminal disposal. A bounded Recent runs disclosure opens each
older run in its own immutable diagnostics tab. Both response envelope and detail identities are
checked before output renders. Older hosts fall back to the retained output disclosure
and only focus a terminal that remains live. A newly reported run resets the disclosure.

Successful exits show a neutral **Completed** badge. Interrupted runs and explicit
terminal shutdowns show **Stopped**, with the same diagnostics and output access.
Windows Ctrl+C status (signed or unsigned) and shell SIGINT are neutral on older
hosts too; other nonzero codes retain the existing failure treatment. A script
that has never run has no exit badge. See the
[exit-status record](../../../../../../docs/implementation/script-exit-status-20261017.md).

The optional `WorkspaceScriptPayload.outputTail` field is passive status enrichment; old
hosts omit it and existing controls still work. It is delivered under `workspace.read`,
the same daemon permission as terminal capture. This does not add per-device/project
authorization. Do not interpret project-authored output as HTML or Markdown.

The current host keeps at most 20 runs per script and 200 in total, with 64 KiB of
transcript per run and explicit truncation. A run ID survives a retry and exited terminal
disposal, but history is memory-bound and does not survive daemon restart. Older hosts
retain only the last 16,000-character status tail, replaced on restart. Neither path
looks up a disposed terminal by stale ID.

`fix-prompt.ts` composes the per-script "Ask agent to fix" request behind the scripts menu's
wand action. It names the script and its lifecycle/exit/health state, and quotes at most the
newest 4,000 characters of the retained output so project-authored output cannot crowd out
the instructions. Routing stays inside the selected workspace through `useAppDiagnosis`; it
never overwrites an existing composer draft.

Run `pnpm foundation:test:script-diagnostics-ui` from the Amble root for the real browser
failure/retry flow, and `pnpm foundation:test:preview-multiple` for service failure output
and independent process cleanup. Native-device and POSIX service-exit verification remain
separate requirements; the current shell-exit adaptation targets Windows cmd.
