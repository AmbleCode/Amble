# Hands-free voice on Android

Status: accepted by the owner on 2026-12-14. Not yet tried on a real phone.

## Context

A voice call starts only from a button on screen. On Android the assistant gesture, from the phone
or from earbuds, and the earbud button can start and control one without looking.

Source: the `hands-free-voice` branch of MNPfleet/paseo at `ce1bfa76` (Apache-2.0). The design is
adapted and the code is rewritten for Amble.

## Decision

- Off until the person turns it on. The activity that answers the gesture is disabled until then.
- The gesture starts the ordinary voice call in a chosen chat, or the most recently active one, and
  mutes during a call. It passes the call button's access, consent and readiness checks.
- Earbud taps work during a call only: one mutes, two end, each remappable.
- Gestures and taps are accepted only from known system apps, so another app cannot open or unmute
  the microphone. No exported receiver.
- Speech, turn detection, providers and cost are unchanged. No wake word, no new service.
- iOS, desktop and web are unchanged.

## Limits

- The phone must be unlocked. There is no microphone foreground service, so a call may stop hearing
  with the screen off or Amble in the background.
- Music apps, a Bluetooth call profile or a phone maker's own sender may keep a press from reaching
  Amble. Taps need Android 9.
