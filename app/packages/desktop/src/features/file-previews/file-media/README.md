# Video range bridge

`registerFileMediaIpc(trusted)` is the public composition entry. Main supplies its
existing trusted-frame check before payload parsing. Open accepts only video size
and MIME metadata. Each renderer owns at most four opening or active sources.

`gateway.ts` serves an opaque, fixed-source URL on an ephemeral IPv4 loopback port.
GET/HEAD validate the exact Host and path. Single ranges use the shared protocol
parser; reads are bounded to 192 KiB and await socket writes. Remote bytes and
authorization remain with the existing connection in the renderer.

Replies belong to the source's original window and outstanding request ID. Navigation,
window destruction and main shutdown close listeners, sockets and pending reads.
This bridge accepts no files, credentials or remote destination.

The socket and IPC tests exercise seeking, denial and late-open retirement. Installed
Electron codec/playback acceptance remains separate from these source checks. See
[the implementation record](../../../../../../../docs/implementation/lan-video-streaming-20261006.md).
