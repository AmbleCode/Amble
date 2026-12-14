# Hands-free voice (Android)

The assistant gesture (phone or earbud) opens Amble and starts the ordinary voice call. During a
call the gesture mutes, one earbud tap mutes and two taps end. Off until turned on in
Settings > General. The native half is `modules/amble-assistant`; iOS, desktop and web have none.

The call passes the same access, AI consent and voice readiness checks as the call button. It needs
the phone unlocked: there is no microphone foreground service, so a call may also stop hearing once
Amble leaves the front. Nothing here has been tried on a real phone.

Design adapted from the `hands-free-voice` branch of MNPfleet/paseo at `ce1bfa76` (Apache-2.0) and
rewritten for Amble.
