import { z } from "zod";
import type { ImageSourcePropType } from "react-native";

/**
 * Demo metadata a catalogue entry may carry. A demo is a recording of the actual
 * extension, supplied with the entry itself: step images are bundled with the app
 * (see demo-media.ts) and a video may only come from Amble's own release downloads.
 * Nothing here is fetched from an arbitrary address, and nothing contacts the host.
 */
export const RELEASE_MEDIA_PREFIX =
  "https://github.com/AmbleCode/amble-releases/releases/download/";

const text = (max: number) => z.string().trim().min(1).max(max);

/** Bundled still or animated image, as `<extension-id>/<file>`; no traversal, no case tricks. */
const IMAGE_PATH =
  /^[a-z0-9][a-z0-9-]{0,63}\/(?:[a-z0-9][a-z0-9-]{0,63}\/)?[a-z0-9][a-z0-9._-]{0,63}\.(?:png|jpg|webp|gif)$/u;
const imagePath = z
  .string()
  .max(200)
  .regex(IMAGE_PATH)
  .refine((path) => !path.includes(".."), "Path traversal is not allowed.");

function releaseMedia(extensions: readonly string[]) {
  return z
    .string()
    .max(400)
    .refine((value) => {
      let url: URL;
      try {
        url = new URL(value);
      } catch {
        return false;
      }
      return (
        value.startsWith(RELEASE_MEDIA_PREFIX) &&
        url.protocol === "https:" &&
        url.host === "github.com" &&
        !url.username &&
        !url.password &&
        !url.search &&
        !url.hash &&
        // URL parsing normalizes dot segments away, so inspect the raw text.
        !/\.\.|%2e|\\/iu.test(value) &&
        extensions.some((extension) => url.pathname.toLowerCase().endsWith(`.${extension}`))
      );
    }, "Media must be an Amble release download.");
}

export const demoStepSchema = z
  .strictObject({
    image: imagePath,
    /** A still frame, required for an animated image so reduced motion can show it instead. */
    poster: imagePath.optional(),
    animated: z.boolean().optional(),
    caption: text(240),
    alt: text(240),
  })
  .refine((step) => !step.animated || step.poster !== undefined, {
    message: "An animated step needs a still poster.",
  });

/** The captioned steps are the video's text alternative; a track would need cross-origin CORS. */
export const demoVideoSchema = z.strictObject({
  src: releaseMedia(["mp4", "webm"]),
  poster: imagePath,
  alt: text(240),
});

const recordedDemoSchema = z.strictObject({
  /** The extension version the recording was made with, shown beside the demo. */
  recordedVersion: text(64),
  steps: z.array(demoStepSchema).min(1).max(8),
  video: demoVideoSchema.optional(),
});

/** Static package/catalog metadata. Image paths resolve only through the bundled asset map. */
export const catalogDemoSchema = z.strictObject({
  title: text(120),
  summary: text(600),
  recordedVersion: text(64).optional(),
  steps: z.array(text(500)).max(8),
  images: z
    .array(
      z.strictObject({
        src: imagePath.refine((value) => !value.endsWith(".gif"), "Use a still image"),
        alt: text(240),
        caption: text(240),
      }),
    )
    .min(1)
    .max(8),
  agentUses: z.array(text(500)).max(12),
});

// COMPAT(extensionDemo): retain the earlier recorded walkthrough format. No wire change.
export const extensionDemoSchema = z
  .union([recordedDemoSchema, catalogDemoSchema])
  .transform((demo) => {
    if (!("images" in demo)) return demo;
    return {
      title: demo.title,
      summary: demo.summary,
      walkthrough: demo.steps,
      agentUses: demo.agentUses,
      recordedVersion: demo.recordedVersion,
      steps: demo.images.map(({ src, ...image }) => ({ ...image, image: src })),
    };
  });

export type DemoStep = z.infer<typeof demoStepSchema>;
export type DemoVideo = z.infer<typeof demoVideoSchema>;
export interface ExtensionDemo {
  title?: string;
  summary?: string;
  walkthrough?: string[];
  agentUses?: string[];
  recordedVersion?: string;
  steps: DemoStep[];
  video?: DemoVideo;
}

/** Returns null for a missing or malformed demo so the entry falls back cleanly. */
export function parseExtensionDemo(value: unknown): ExtensionDemo | null {
  const result = extensionDemoSchema.safeParse(value);
  return result.success ? result.data : null;
}

export type ImageResolver = (path: string) => ImageSourcePropType | null;

/**
 * A demo is usable only when every image it names is actually bundled; a partly
 * missing recording is never shown.
 */
export function usableDemo(
  value: unknown,
  resolve: ImageResolver,
  extensionId?: string,
): ExtensionDemo | null {
  const demo = parseExtensionDemo(value);
  if (!demo) return null;
  const paths = [
    ...demo.steps.flatMap((step) => [step.image, ...(step.poster ? [step.poster] : [])]),
    ...(demo.video ? [demo.video.poster] : []),
  ];
  return paths.every(
    (path) => (!extensionId || path.startsWith(`${extensionId}/`)) && resolve(path) !== null,
  )
    ? demo
    : null;
}
