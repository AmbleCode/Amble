# Managed tool runtime

The public `index.ts` exports the existing verified Node preparation, bounded
download/ZIP extraction, path validation, isolated environment and cancellable
process runner. It has no Electron, daemon, account or renderer authority. Callers
must own a fresh private destination and supply only approved sources and commands.

This code was extracted from Marketplace so provider onboarding can use the same
checksum table and process cleanup. Marketplace's adapters retain its existing
error codes; provider installation exposes its own safe status. Original marketplace
archive and descendant-cancellation regression tests exercise the shared implementation.
Changing these helpers requires checking both consumers.
