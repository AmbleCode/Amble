# AI consent

Amble sends nothing to an Amble-operated third-party AI provider. Hosted voice (Groq), the
last one, was removed in 0.2.7 together with its switch.

What remains is `store-recipients.tsx`: the Mac App Store build's per-destination permissions
for the person's own configured models. `index.tsx` renders it only in that build, and
`requiresThirdPartyAiConsent` still tells other screens whether a store opt-in policy applies.
