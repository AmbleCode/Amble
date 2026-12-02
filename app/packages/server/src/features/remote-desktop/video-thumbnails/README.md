# Cached video thumbnails

`index.ts` exposes `VideoThumbnailCache` and platform availability. The WebSocket
composition root owns one cache for its daemon home, injects it into file sessions
and aborts it on shutdown. It stores at most 64 PNGs of 128 KiB each under
`$PASEO_HOME/cache/video-thumbnails`, with dimensions bounded to 320 pixels.

An optional `file_download_token_request.thumbnail` request uses the existing
workspace-read admission and upload/project filesystem scope. It returns only a
bounded poster in the existing response envelope and mints no download token.
Cache hits still check current access and the original file's revision. File
replacement, project access changes, issuer revocation and disconnect withhold
bytes. Thumbnail requests never change playback policy or grant app-only viewers
source access.

Misses enter one bounded background queue. The existing filesystem gateway checks
the file before a private hard link pins its inode for extraction; no whole-video
copy or client download is made. The staged inode and original source are checked
before and after extraction. Staging links are removed on completion/abort and
orphaned links are retired on the next daemon's first request. Filenames in the
durable cache are hashes of root, path and revision. Failed extraction is remembered
for five minutes in a bounded memory cache, avoiding repeated failed decoding.

Windows uses the Shell image factory with thumbnail-only and cache-first flags,
then permits extraction on a lower-priority hidden PowerShell process. macOS runs
the system Quick Look helper through `nice`. Each helper has an eight-second
timeout and bounded output. Native APIs choose the poster frame; this is not an
exact timestamp or a best-scene selection feature.

Linux and older peers retain the icon fallback. Native format support depends on
installed OS codecs. A file on a different volume from the daemon cache cannot be
hard-linked; it also retains the fallback rather than copying the video. macOS
runtime acceptance remains outstanding on this Windows workspace. The Windows
fixture measurement is recorded in the implementation record and does not predict
high-resolution video decoding cost.
