# amble-native-encode (prototype, off by default)

A Windows helper that converts a frame to 10-bit P010 on the GPU and encodes it with the GPU
vendor's hardware encoder (HEVC Main 10 or AV1 10-bit). It is phase 1 of a native high-quality
path for Remote Desktop. **Nothing in Amble starts it.** WebRTC stays the default transport and the
fallback; this helper is not wired into the host, the relay or the viewer yet.

## Sources and licences

Only operating-system APIs, reached through the `windows` crate (Microsoft, MIT or Apache-2.0):

| Used for                     | API                                                                                                                        |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Display capture              | DXGI Desktop Duplication (`IDXGIOutputDuplication`)                                                                        |
| RGB to P010 and colour space | Direct3D 11 video processor (`ID3D11VideoContext1`)                                                                        |
| Hardware encode              | Media Foundation hardware encoder MFTs (`AMDh265Encoder`, `AMDav1Encoder` on AMD; the same interface for NVIDIA and Intel) |

No vendor SDK is bundled or linked, and no code or strings come from Moonlight or Sunshine (GPLv3,
behaviour reference only). The helper itself is Apache-2.0.

## Use

```
cargo build --release
amble-native-encode probe
amble-native-encode encode --codec hevc|av1 --source sdr10|pq|desktop \
  [--width N --height N --frames N --fps N --bitrate-kbps N --adapter N] \
  --out FILE [--report report.json] [--index frames.json]
```

- `sdr10`: synthetic 10-bit BT.709 ramp and bars. `pq`: synthetic BT.2020 PQ (ST 2084) ramp to 1000
  nits and bars at 203-nit reference white (an HDR test pattern, no HDR display needed).
  `desktop`: the real display (8-bit; with Windows HDR on it takes the scRGB path, untested).
- `--out -` writes the raw stream to stdout. `--index` lists each encoded frame's size and keyframe flag.
- `cargo test` checks the PQ maths and the pattern generator on any Windows machine.
- `tools/loopback/main.cjs` decodes a stream with WebCodecs in Electron, as the viewer would.

## Measured on the development PC (AMD RX 7900 GRE, Windows 11)

See `LyreEngineering/evidence/moonlight-gap/hdr-phase1/`. Hardware HEVC Main 10 and AV1 10-bit
streams, both SDR (BT.709) and PQ (BT.2020, ST 2084); `ffprobe` reports profile, 10-bit pixel
format and the colour tags; the PQ ramp decodes within 0.7 code values (mean) of the pattern, with
more than 256 distinct luma levels (true 10-bit). Electron WebCodecs hardware-decodes all of them.

Known findings, not yet resolved:

- The driver applies a transfer conversion to the SDR path (G22 desktop to the BT.709 curve), so a
  gray ramp is not code-for-code. Whether to pass codes through instead is a design decision.
- The AMD AV1 encoder reports 1920x1082 for a 1080-line input (no crop/render size set).
- Desktop capture repeats nothing on an idle screen; a real host needs a timer to resend the last frame.
- Real HDR (scRGB desktop on an HDR display) is untested: no HDR display exists here.
