# agent-browser-preview

Which browser tab each agent is driving right now (ADR-0362). It wraps the browser tools broker's
`execute`, so `browser_*` tools and Bot `computer_*` actions are both seen, and reads pixels only with
the secret-safe `live_frame` command. State is in memory. The Owner check is the live browser host's
(`features/agent-session/bots/live-browser/host.ts`).

## Take control / Hand back

A person can take the tab an agent is using (`take`) and hand it back (`handBack`). State is in memory,
per agent and tab, with an epoch that rises on every change.

- While a person holds, the agent's actions on that tab are refused at once, never queued. Other tabs,
  tab lists, and the person's own `live_frame` / `live_input` are untouched.
- An action already running when the person took the tab is discarded when it returns, captures too.
- After hand-back the agent must take a fresh snapshot or screenshot before it acts again. It never
  resumes by itself, and nothing times the hold out.
- The held tab stays the agent's preview while held. Closing the tab ends the hold. A host restart
  ends it too (state is in memory), so the agent could act again without a fresh snapshot.

Wire: `agent_take` / `agent_hand_back` in `bot-live-browser.ts`, dispatched by
`bots/live-browser/host.ts` behind the same Owner check as `preview`. `agentControl` is sent only to
clients that advertise `agentBrowserControl`. Bots keep their own control in `bots/live-browser`.
