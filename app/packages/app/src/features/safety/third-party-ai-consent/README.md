# AI consent

The public `index.tsx` composes the per-provider consent switches for platforms that
require an opt-in before personal data is shared (iOS, Android, Mac App Store host).
`runtime/index.ts` exposes non-UI consent checks to runtime consumers.

Amble no longer offers hosted AI models, so the only registered Amble-operated recipient
is hosted voice (`managed-voice`, Groq). Store-distribution recipients for the person's own
configured models live in `store-recipients.tsx` and are unchanged.

COMPAT(managedAiConsent): a device that granted the retired `managed-ai` id keeps a stored
record naming it. `store.ts` drops unknown ids when reading and never rejects the record.
Managed-AI screening consent is host-owned history; the app no longer renders or requests it.
