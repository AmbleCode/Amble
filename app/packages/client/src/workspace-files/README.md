# Project file reads for extensions

The public client exposes optional `paseo.files.read` and `paseo.files.list`.
Both take explicit project/workspace IDs and a relative path. The facade resolves
the live workspace before dispatch, uses its actual directory in the existing
Explorer RPC, and checks the same identity and directory before returning data.
The host's existing filesystem gateway retains path, link, authorization and
transport enforcement. No new endpoint or permission is introduced.

Reads default to 1 MiB, permit an explicit limit up to 16 MiB, and use a 30-second
transfer timeout. Larger responses are refused rather than silently truncated.
Listings return up to 250 entries by default, at most 1,000, with an explicit
`truncated` flag; host enumeration and transport limits retain their owners.
Disposal fences late results. An earlier SDK can lack `files`; an extension must
show an update requirement instead of bypassing the gateway with Node file reads.

`read` returns the existing bytes, MIME, size, path, kind, modification time and
optional revision. It grants no execution or preview permission. Launching an
executable notebook remains a separate explicit operation and requires its own
launch-target validation and process lifecycle.
