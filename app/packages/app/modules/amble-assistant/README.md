# Assistant gesture and earbud taps (Android)

Native half of `src/features/voice/hands-free`. Android only.

- `AssistantGestureActivity` answers `ASSIST` and `VOICE_COMMAND`. It is **disabled** until the
  person turns the setting on, and it ignores any caller that is not a known system app, so another
  app cannot start a call. The request stays in this process; no intent or link can forge it.
- A `MediaSession` exists only during a voice call and counts earbud taps, again only from system
  apps. It needs Android 9, where the sender of a button press can be read.

Not tried on a real phone.
