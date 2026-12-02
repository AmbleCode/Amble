# Native Settings search: one result tap

Use the explicitly selected QA build `net.lyrestudio.lyre.debug`, a compact phone,
English app language and an ordinary Settings-capable user. The case needs no new
pairing, provider, notification destination or external notification. It does not
change notification preferences. Preserve the existing QA identity and data.

Open a fresh Settings root with an empty search before replay. The flow focuses
search, types `notifications`, and presses the matching result exactly once with
`retries=0`. Inspect `settings-search-ime-before.png`: the software keyboard must
be visible and the result must be reachable. If the IME is absent, mark the run
invalid for QA-010; a keyboard-free pass cannot establish the fix. Do not hide the
keyboard or issue a second press to make the destination wait pass.

The result must open Notifications within five seconds; the mode radio group and
`settings-search-notifications-after-one-tap.png` establish the destination. On
the original build, the first press dismisses the keyboard and the destination
wait fails. This native replay exercises Android responder capture; browser and
flat Pressable tests cannot establish that behavior.

Retain these negative/manual checks on the same exact artifact:

- Return to Settings root, type the query, then tap blank space outside controls.
  The keyboard dismisses without navigating or clearing the search.
- With the keyboard hidden, one result tap still opens Notifications. Back returns
  normally, and a repeated fresh query stays usable.
- While the keyboard is visible, ordinary scrolling and an unmatched query remain
  usable. Dismissing the keyboard must not select an unrelated row.
- Repeat with a host-scoped result and a row/anchor result. Existing host selection,
  scoped reveal, drafts and running work remain unchanged.

Only Root's selected-device QA may execute this replay. Read-only/static review
and integration source checks do not claim native acceptance. Do not run against
the Play package, an unrelated app/profile, or a daemon hosting the coding agent.
