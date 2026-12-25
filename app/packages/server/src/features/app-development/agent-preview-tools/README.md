# Agent preview tools

The `preview_*` tools let an agent see and drive the app preview in its own workspace, the way
`browser_*` lets it drive a page.

- `tools.ts` registers `preview_list`, `preview_start`, `preview_stop`, `preview_screenshot`,
  `preview_tap`, `preview_elements`, `preview_swipe`, `preview_type`, `preview_press_button`, `preview_rotate` and
  `preview_logs`.
- `service.ts` checks authority and drives the existing native preview host.

Web previews are workspace browser tabs on the service's proxy URL, so the `browser_*` tools drive
them. `preview_list` names them and their URLs.

## Who may do what

- The tools share the browser tools' switch and the owner's list of agents allowed to use them.
  They register only when browser tools do, and every call checks both again.
- The person who started the agent must be connected with access to the agent's workspace. The
  tools reach no other workspace.
- Viewing needs that person's view grant on the target, and control needs their control grant. The
  local owner and an owner pairing hold both; any other pairing needs the stored native grant. A
  view-only device refuses control for everyone.
- There is one input path. Screenshots and input use a channel lease from the preview host, checked
  on every frame and input like a viewer's.
- An agent stops only the previews it started. Starting a target that is already running is
  refused, so a person's preview is never restarted. Input to a person's running preview follows
  the same rule as a second viewer with a control grant: both may send.
- Previews and leases end when the agent is closed, the tools are turned off or the host shuts
  down. A lease unused for five minutes is closed.

Logs are the host's safe summaries (codes, compiler issues and runtime console records), never raw
build or device output.

The tool surface (list devices, screenshot, tap, swipe, type, buttons, orientation, logs, launch
and terminate) follows `src/server.ts` of
[mobile-next/mobile-mcp](https://github.com/mobile-next/mobile-mcp) (Apache-2.0). No code is
copied: the tools call Amble's own preview host.
