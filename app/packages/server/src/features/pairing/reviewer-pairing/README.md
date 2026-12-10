# Reviewer pairing

**Refused for now (2026-11-29).** A Reviewer grant is limited to a list of projects. The 0.1.11
host enforced that list; the current base does not, so `RemoteAccess.requirePrincipal` refuses
every grant that carries one with `OWNER_CREDENTIAL_DENIED`. A code still enrolls and the signed
policy is untouched, but no session starts. Restoring review access needs the list enforced on
incoming requests and outgoing data first.

An operator-signed exception for the dedicated review computer. Normal pairing
invitations remain five-minute and single-use. There is no persistent invitation
setting or issuer RPC in the app.

`index.ts` is the feature entry point. `authorization.ts` validates the signed
host/code/project policy against the public pin in `authority.ts`; `store.ts`
uses the existing pairing SQLite transaction to commit Developer principals,
identity links and reviewer provenance together. Revocation tombstones remain
after code withdrawal. Bootstrap injects this owner into existing remote access
and reconciles stale reviewer principals after composition and before listeners.

The private key is an operator credential outside the repository. The target
needs only the signed policy and public host offer. Use the repository-only
tool from `app/` in a prepared checkout:

```sh
node --import tsx ../scripts/reviewer-pairing.mjs sign \
  --private-key /private/operator/signing-key.pem \
  --offer /private/operator/public-offer.json \
  --project DEMO_PROJECT_ID --label 'Apple review' \
  --confirm-host-execution --output /private/operator/new-invitation

# Only on the initialized target host, while its daemon is stopped:
node --import tsx ../scripts/reviewer-pairing.mjs install \
  --home /private/review-host-home --offer /private/public-offer.json \
  --signed-policy /private/signed-policy.json

node --import tsx ../scripts/reviewer-pairing.mjs revoke \
  --home /private/review-host-home --policy-id POLICY_UUID
```

Use actual absolute paths and confirmed public host identity. Signing creates a
new private artifact directory and never overwrites or prints the code.
Installation retries preserve the same code; revoked policies cannot be
reinstalled. Revoke requires local authority and no issuer private key.
Never stop the host running the operator's agent. Provision only the isolated
review environment: Developer access retains host-account command execution and
the existing desktop policy, not an OS sandbox.

For compatibility, retention and actual validation/deployment status, see
[the implementation record](../../../../../../docs/implementation/reviewer-pairing-20261016.md)
and [ADR-0075](../../../../../../docs/adr/0075-operator-issued-reviewer-pairing.md).
