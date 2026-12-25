// This entry is launched only by the OS-bounded image supervisor. Never import it
// into the daemon: native decoding and its allocations belong in the owned child.
import { ImageInputError } from "./errors.js";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import {
  MAX_IMAGE_PIXELS,
  MAX_IMAGE_WIRE_BYTES,
  preflightImages,
  type InputImage,
} from "./preflight.js";

async function run(): Promise<void> {
  if (process.platform === "darwin") {
    const parent = Number(process.env.AMBLE_IMAGE_SUPERVISOR_PID);
    if (!Number.isSafeInteger(parent) || parent <= 1) throw new Error("DECODER_GUARD_UNAVAILABLE");
    const guardPath = fileURLToPath(
      new URL("./native/macos/ImageInputGuard.node", import.meta.url),
    ).replace(/([\\/])app\.asar([\\/])/i, "$1app.asar.unpacked$2");
    const guard: unknown = createRequire(import.meta.url)(guardPath);
    if (
      !guard ||
      typeof guard !== "object" ||
      !("initialize" in guard) ||
      typeof guard.initialize !== "function" ||
      guard.initialize(parent) !== true
    )
      throw new Error("DECODER_GUARD_UNAVAILABLE");
  }
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of process.stdin) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    length += bytes.length;
    if (length > MAX_IMAGE_WIRE_BYTES) throw new ImageInputError("IMAGE_ATTACHMENT_INVALID");
    chunks.push(bytes);
  }
  const input: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (!Array.isArray(input)) throw new ImageInputError("IMAGE_ATTACHMENT_INVALID");
  const images = preflightImages(input as InputImage[]);
  const { default: sharp } = await import("sharp");
  if (sharp.versions.sharp !== "0.35.5") throw new Error("DECODER_VERSION_UNAVAILABLE");
  sharp.cache(false);
  sharp.concurrency(1);
  for (const image of images) {
    try {
      const decoded = await sharp(image.bytes, {
        failOn: "warning",
        limitInputPixels: MAX_IMAGE_PIXELS,
      })
        .rotate()
        .toColourspace("srgb")
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      if (
        decoded.info.width * decoded.info.height !== image.width * image.height ||
        decoded.data.length !== image.width * image.height * 4
      )
        throw new ImageInputError("IMAGE_ATTACHMENT_INVALID");
    } catch {
      throw new ImageInputError("IMAGE_ATTACHMENT_INVALID");
    }
  }
  // No per-image partial results, output pixels, paths or native exception bodies.
  process.stdout.write("IMAGE_VALIDATION_OK\n");
}

void run().catch((error: unknown) => {
  process.stdout.write(
    error instanceof ImageInputError
      ? "IMAGE_VALIDATION_INVALID\n"
      : "IMAGE_VALIDATION_UNAVAILABLE\n",
  );
  process.exitCode = 1;
});
