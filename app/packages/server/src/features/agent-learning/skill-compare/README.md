# Try a skill change before approving it

Public entry: `index.ts`. Owner-only `bot.skill-compare` RPC (`daemon.manage`).

- `tasks` lists the person's recent requests to an agent, `estimate` sizes a comparison without
  calling a model, `answer` returns one reply to one task with one skill text, or with none.
- Every reply is a single call on the host's existing no-tool inference path
  (`features/models/remote-models`) with the chat's own provider and model. It has no tools, so a
  test cannot send, post, buy, delete or otherwise act. A provider without a proven no-tool mode
  is reported as `BOT_SKILL_COMPARE_MODEL` and nothing runs.
- Nothing runs on its own: the app calls `answer` only after the person presses Run on a shown
  estimate. Which side is new is chosen and hidden by the app until the person picks.
- No skill is read from or written to disk, and there is no approve path; approval and its checks
  are unchanged.
