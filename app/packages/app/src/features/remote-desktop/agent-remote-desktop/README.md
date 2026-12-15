# Agent remote desktop, client side (ADR-0158 step 3)

Presentation for an agent viewing a computer's screen, shown on every Owner device that is connected to that computer.

- `model.ts`: pure view-state. The "an agent is viewing" note, the approval wording (agent, computer, scope: still
  images with no click or type, one session only, 2-minute expiry), the filter for unexpired requests and the poll
  backoff.
- `callout-source.tsx`: shows those as sidebar callouts. The note is non-dismissible with a Stop action; the approval
  prompt has Allow and Don't allow.
- `host.tsx` (`AgentRemoteDesktopHost`): mounted once in `app/_layout.tsx`. One watcher per connected host. Each polls that host's
  Owner-only `stream.desktop.agent.request` list every 3 seconds and sends approve, deny or stop back to the same host.
  A host that refuses (a Viewer or app-only device) or does not know the message (an older host) just backs off, up to 60
  seconds. A failed call keeps the last rows and never approves anything. An agent from another computer is shown as
  "an agent on another computer".

## Control (ADR-0165)

When a host advertises `agentDesktopControl`, the watcher also says it shows the control note (the host offers control
only while someone does). A control request gets its own prompt, and while a grant lasts the note carries Take over,
Pause, Hand back and Stop. `control-setting.tsx` is the host's off-by-default switch, shown in Remote Desktop settings
only when the computer has a screen. The computer itself shows its own notice with Stop while an agent can control it, and a person using it takes control back (ADR-0165); Hand back is how they give it again.

The host owns every decision and re-checks Owner authority. Nothing here can capture, click or type.

## Not done

- A mounted-browser test in the full app harness, and tests for the control prompt and note. `host.test.tsx` (jsdom,
  runtime hooks and callout context mocked) covers the watchers, prompt, Stop, deny, expiry, refusal backoff and
  unmount; the model has its own unit tests.
