# Secret redaction (app)

Masks passphrases in text the app shows or exports: check-in cards, session bundles and error
history (ADR-0376). Follows the host's shared redactor
(`server/src/features/safety/secret-redaction`); change both. Pure functions with no React or
platform imports. Matching is by shape and best effort; a clean result does not prove text holds no
secret. Other app redactors stay with their features.
