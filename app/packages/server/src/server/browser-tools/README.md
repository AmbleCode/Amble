# Browser tools

The daemon side of the `browser_*` agent tools: it validates a request, picks the browser host
that owns the tab, sends the command and returns the host's answer.

- `tools.ts` registers the tools and shapes their inputs. URLs are http or https only.
- `broker.ts` routes commands to registered browser hosts (a desktop window, or the headless host).
  A host that disconnects fails its in-flight requests as retryable. Its tabs are remembered as
  stranded (bounded, oldest dropped) so the agent is told the app disconnected; the same window
  reconnecting takes them back. Before an agent opens a tab the broker asks the host for the
  workspace's tabs and refuses with `browser_denied` at the limit (8 by default,
  `maxTabsPerWorkspace`, 0 turns it off). The host's own list is the count, so a tab a person closed
  frees its place at once; an unreadable list does not block the agent.
- `diagnostics.ts` keeps redacted counters: command name, outcome code and duration only. It never
  holds a URL, page text, ref, tab id, workspace id or credential, and it is read with
  `broker.getDiagnostics()`.
- `headless-host.ts` is the Chromium host used on Amble Cloud computers. It has a tab cap and blocks
  cloud metadata and link-local destinations.
- `egress-guard.ts` makes that block hold against names. The headless browser sends every request
  through a loopback proxy that resolves the name once, refuses the connection if any answer is a
  blocked address (metadata services, `169.254.0.0/16`, `fe80::/10`, including IPv4-mapped forms),
  and dials the address it validated. The browser never does its own lookup, so a name that answers
  a public address first and a blocked one next (DNS rebinding) cannot reach a blocked address. The
  proxy listens on loopback only and requires per-launch credentials. If it cannot start, the browser
  does not launch. WebRTC is limited to proxied paths.
- `policy.ts` is the owner's browser tools switch.
- `access-policy.ts` decides which agents may use the tools while that switch is on. `all` (the
  default, and what every host had before) allows every agent; `listed` allows only the agents and
  workspaces the owner named, so an agent another agent creates has no access unless it or its
  workspace is listed. The broker applies it to every call a `browser_*` tool makes (`source:
  "agent-tool"`) before choosing a host, so a refused agent reaches no host and learns nothing about
  tabs. The Bots, sign-in and preview features call the broker for the owner's own purposes and keep
  their own gates. The policy lives in `<home>/browser-access/`, not in the config a paired client
  can patch; `access-routes.ts` is the only way to change it, behind the local-owner check. An
  unreadable policy file fails closed. Refusals (once per caller and command per minute) and policy
  changes go to `browser-access-audit.jsonl` as ids, command names and counts: no URLs or page data.

Loopback and private networks are still allowed: previews and local services are the point of the
browser. The guard blocks only the destinations a page must never reach from a cloud computer.
