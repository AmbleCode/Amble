// Loopback decode check: feeds a bitstream written by amble-native-encode (plus its --index file)
// to WebCodecs VideoDecoder inside Electron, as the viewer would, and checks what comes out:
// decoder accepted, frame format, colour space tags, and ramp luma against the pattern values.
// Usage: electron main.cjs <stream> <index.json> <hevc|av1> <sdr10|pq> <result.json>
const { app } = require("electron");
const fs = require("fs"),
  path = require("path");
app.setPath("userData", path.join(require("os").tmpdir(), "amble-native-encode-loopback"));
const [streamFile, indexFile, codecName, kindName, outFile] = process.argv.slice(-5);
const ACCEL = process.env.ACCEL || "prefer-hardware";
app.whenReady().then(async () => {
  const { BrowserWindow } = require("electron");
  const w = new BrowserWindow({ show: false });
  await w.loadFile(path.join(__dirname, "page.html"));
  const bytes = fs.readFileSync(streamFile).toString("base64");
  const index = JSON.parse(fs.readFileSync(indexFile, "utf8"));
  const res = await w.webContents
    .executeJavaScript(
      `(async () => { ${run2.toString()}; try { return await run2(${JSON.stringify({ bytes, index, codec: codecName, kind: kindName, accel: ACCEL })}); } catch (e) { return { thrown: String((e && (e.name + ': ' + e.message)) || JSON.stringify(e)) }; } })()`,
    )
    .catch((e) => ({ scriptError: String(e) }));
  fs.writeFileSync(outFile, JSON.stringify(res, null, 1));
  console.log(JSON.stringify(res));
  app.quit();
  return res;
});
async function run2({ bytes, index, codec, kind, accel }) {
  const data = Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0));
  const W = 1920,
    H = 1080;
  const cfg =
    codec === "hevc"
      ? {
          codec: "hev1.2.4.L153.B0",
          codedWidth: W,
          codedHeight: H,
          hardwareAcceleration: accel,
          hevc: { format: "annexb" },
        }
      : { codec: "av01.0.08M.10", codedWidth: W, codedHeight: H, hardwareAcceleration: accel };
  const supported = await VideoDecoder.isConfigSupported(cfg);
  const out = { config: cfg, supported: supported.supported, frames: [] };
  if (!supported.supported) return out;
  let decoded = [];
  const dec = new VideoDecoder({
    output: (f) => {
      out.count = (out.count || 0) + 1;
      if (out.count === 6) {
        decoded.push(f);
        out.sample = {
          format: f.format,
          colorSpace: f.colorSpace && f.colorSpace.toJSON ? f.colorSpace.toJSON() : null,
          codedSize: [f.codedWidth, f.codedHeight],
          displaySize: [f.displayWidth, f.displayHeight],
        };
      } else f.close();
    },
    error: (e) => (out.error = String(e)),
  });
  dec.configure(cfg);
  let off = 0,
    n = 0;
  for (const [size, key] of index) {
    dec.decode(
      new EncodedVideoChunk({
        type: key ? "key" : "delta",
        timestamp: n * 16667,
        data: data.subarray(off, off + size),
      }),
    );
    off += size;
    n++;
  }
  await Promise.race([
    dec.flush().catch((e) => (out.flushError = String(e))),
    new Promise((r) =>
      setTimeout(() => {
        out.timedOut = true;
        r();
      }, 15000),
    ),
  ]);
  out.decodedFrames = decoded.length;
  out.decoderState = dec.state;
  out.decodedFrames = out.count || 0;
  const f = decoded[0];
  if (f) {
    out.format = f.format;
    out.codedSize = [f.codedWidth, f.codedHeight];
    out.displaySize = [f.displayWidth, f.displayHeight];
    out.colorSpace = f.colorSpace && f.colorSpace.toJSON ? f.colorSpace.toJSON() : null;
    if (f.format === null) {
      out.note =
        "GPU-backed frame: pixel format not readable from script; pixels checked with ffmpeg instead";
      decoded.forEach((x) => x.close());
      return out;
    }
    // Ramp luma at row 200. 10-bit planes arrive as 16-bit little-endian words.
    const size = f.allocationSize();
    const buf = new Uint8Array(size);
    const layout = await f.copyTo(buf);
    out.layout = layout.map((l) => ({ offset: l.offset, stride: l.stride }));
    const yStride = layout[0].stride;
    const view = new DataView(buf.buffer);
    const bytesPer =
      f.format.includes("P10") || f.format === "P010" || f.format.includes("10") ? 2 : 1;
    const pq = (nits) => {
      const m1 = 2610 / 16384,
        m2 = (2523 / 4096) * 128,
        c1 = 3424 / 4096,
        c2 = (2413 / 4096) * 32,
        c3 = (2392 / 4096) * 32;
      const p = Math.min(Math.max(nits / 10000, 0), 1) ** m1;
      return ((c1 + c2 * p) / (1 + c3 * p)) ** m2;
    };
    const levels = new Set();
    let maxErr = 0,
      sumErr = 0;
    for (let x = 0; x < W; x++) {
      const got =
        bytesPer === 2 ? view.getUint16(200 * yStride + x * 2, true) : buf[200 * yStride + x];
      const t = x / (W - 1);
      const code = Math.round((kind === "sdr10" ? t : pq(t * 1000)) * 1023);
      const exp = 64 + (code / 1023) * 876;
      levels.add(got);
      const e = Math.abs(got - exp);
      maxErr = Math.max(maxErr, e);
      sumErr += e;
    }
    out.ramp = { bytesPerSample: bytesPer, levels: levels.size, maxErr, meanErr: sumErr / W };
  }
  decoded.forEach((x) => x.close());
  return out;
}
