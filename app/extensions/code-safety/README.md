# Code Safety Warnings

When an agent writes code that matches a known risky pattern (`eval`, shell injection, unsafe
deserialization, disabled TLS verification and similar), Amble sends the agent a short warning so
it can fix the code or explain why it is safe.

- The check is 25 local regex and substring rules. No model call and no network request.
- It reads completed file edits and writes from the agent's timeline. It never blocks or changes a
  write.
- On a provider that accepts messages during a reply, the warning arrives in the same reply. On
  other providers it is queued until the reply ends. A reply you stop gets no warning.
- A rule warns once per file per conversation.
- A warning is an ordinary message to the agent, so acting on it uses tokens like any message.
- Pattern matches can be false positives, and no match is not proof that code is safe. Edits made
  through shell commands are not seen.
