# Provider continuation

Moves a running chat to a model on another provider. The host keeps the agent id, timeline,
title and workspace and replaces the native session underneath (`continueAgentOnProvider`,
gated on `server_info.features.providerContinuation`, ADR-0111). The history goes to a new
vendor; picking the model is the person's decision, so nothing asks first and no approval is
stored.

Two surfaces use it:

- The Bot panel's model selector (`features/agent-session/bots/bot-dock`).
- The composer's model selector on a live chat (`composer/agent-controls/use-continue-on-provider.tsx`).
  A model on the chat's own account source still switches in place; any other enabled provider
  is listed too and a pick runs the continuation. Amble Routing is never a target.

## When the composer moves a chat at once

On a host that stages provider switches, a pick on a finished chat is staged and goes with the next
message. Two picks use this continuation instead (`movesChatNow`): a chat whose last turn failed,
and Amble Routing. A refused move falls back to staging.

## Carrying a cut off request on

When the chat's last turn failed (a spent limit, a crashed provider), a person's switch also asks
the new connection to finish the request, once, with no message from them. This covers moving to
another provider, saved connection or Amble Routing, and choosing another model. A finished reply
or one the person stopped starts nothing, and neither does a switch an agent makes with
`switch_agent_account`. A target that cannot receive the earlier messages is not asked to carry
on. The host decides this (`agent-account-switch/interrupted-turn.ts`).

The host also starts nothing when:

- an approval is still waiting, or a turn is already running;
- the move leaves the chat in a looser permission mode, as a Routing entry's saved mode can, or in
  one that cannot be ranked.

The carried on turn runs with the same access checks as a message from the person who picked, goes
out once even if they pick twice, and replaces any waiting automatic restart. The new connection is
told to check whether a step already happened before changing or sending anything; that is an
instruction to the model, not something the host can enforce.

The history carried to the new session is never stored on, or shown with, a message.

Failures leave the chat on its current provider and are explained by `explainContinueError`.
A running reply or a waiting permission blocks the move; the host enforces it too.
