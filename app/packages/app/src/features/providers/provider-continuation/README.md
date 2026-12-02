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

Failures leave the chat on its current provider and are explained by `explainContinueError`.
A running reply or a waiting permission blocks the move; the host enforces it too.
