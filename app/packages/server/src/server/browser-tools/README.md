# Browser tools

The daemon side of the `browser_*` agent tools: it validates a request, picks the browser host
that owns the tab, sends the command and returns the host's answer.

- `tools.ts` registers the tools and shapes their inputs. URLs are http or https only.
- `broker.ts` routes commands to registered browser hosts (a desktop window, or the headless host).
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

Loopback and private networks are still allowed: previews and local services are the point of the
browser. The guard blocks only the destinations a page must never reach from a cloud computer.
