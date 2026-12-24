# Request trust

Request-scoped check adapted from [n8n-io/nod](https://github.com/n8n-io/nod) (Apache-2.0; see
`legal/licenses/n8n-io-nod-Apache-2.0.txt`): does the person's own words cover this exact action
and its arguments?

## How it is used

`BrowserPressGuard` may call `HostRequestTrust.check` before showing an approval card for a held
browser press at the default `ask` level. If the check answers covered **and** its quote is an
exact substring of one of the person's own recent messages (24 hours), the press goes ahead
without another card. Anything else (model error, malformed answer, quote not found, old message,
script, unread target, `every`/`never` level) falls through to the normal card. With no model
configured the guard always asks.

## Safety rules

- Owner evidence is read from the agent's timeline: `user_message` rows only, excluding
  app/system notices (`<paseo-`, `<amble-`, `<amble-` prefixes). Tool results, pages and agent
  text are never checked as instructions.
- The model gets the action (kind, site, control label, URL, optional detail) and the recent
  person messages as quoted data. It must answer `{covered, quote}`; the quote is verified
  against the person's messages locally.
- The check is called once for the exact press the guard already re-probes before and after any
  approval; a changed page still fails with the guard's existing page-changed refusal.
- This is model judgement and fallible, so it is only an alternative to asking when the guard
  would otherwise ask; it never bypasses the guard's static word rules, the `every` level, the
  owner-only rule for approvals, or the host's other permissions.
- Diagnostics are never emitted with message text or quotes.
