import { expect, test } from "vitest";
import { existsSync, readFileSync, statSync } from "node:fs";
import { RELEASE_MEDIA_PREFIX, parseExtensionDemo, usableDemo, type ExtensionDemo } from "./demo";
import { builtExtensions } from "./built-catalog";
import { resolveDemoImage } from "./demo-media";

const step = { image: "video-editor/import.png", caption: "Import footage.", alt: "Media bin" };
const demo = (overrides: Record<string, unknown> = {}) => ({
  recordedVersion: "0.1.0",
  steps: [step],
  ...overrides,
});

test("a bundled-image walkthrough with an optional release video is accepted", () => {
  const video = {
    src: `${RELEASE_MEDIA_PREFIX}v0.2.0/video-editor-demo.mp4`,
    poster: "video-editor/poster.png",
    alt: "Editing a clip while an agent trims it",
  };
  const parsed = parseExtensionDemo(demo({ video })) as ExtensionDemo;
  expect(parsed.steps).toHaveLength(1);
  expect(parsed.video?.src).toContain("video-editor-demo.mp4");
  expect(
    parseExtensionDemo(
      demo({
        steps: [
          {
            ...step,
            image: "video-editor/loop.gif",
            poster: "video-editor/loop.png",
            animated: true,
          },
        ],
      }),
    ),
  ).not.toBeNull();
});

test("malformed, unbounded or unsafe demo metadata is rejected", () => {
  const eight = Array.from({ length: 8 }, (_, index) => ({
    ...step,
    image: `video-editor/${index}.png`,
  }));
  expect(parseExtensionDemo(demo({ steps: eight }))).not.toBeNull();
  const rejected: unknown[] = [
    undefined,
    null,
    "demo",
    demo({ steps: [] }),
    demo({ steps: [...eight, step] }),
    demo({ recordedVersion: "" }),
    demo({ extra: true }),
    demo({ steps: [{ ...step, extra: 1 }] }),
    demo({ steps: [{ ...step, caption: "" }] }),
    demo({ steps: [{ ...step, alt: "x".repeat(241) }] }),
    demo({ steps: [{ ...step, image: "../../video-editor/import.png" }] }),
    demo({ steps: [{ ...step, image: "video-editor/../x.png" }] }),
    demo({ steps: [{ ...step, image: "/video-editor/import.png" }] }),
    demo({ steps: [{ ...step, image: "https://example.com/import.png" }] }),
    demo({ steps: [{ ...step, image: "video-editor/Import.PNG" }] }),
    demo({ steps: [{ ...step, image: "video-editor/clip.mp4" }] }),
    demo({ steps: [{ ...step, image: "import.png" }] }),
    // An animated step needs a still for reduced motion.
    demo({ steps: [{ ...step, image: "video-editor/loop.gif", animated: true }] }),
  ];
  for (const value of rejected) expect(parseExtensionDemo(value)).toBeNull();
});

test("video may only come from Amble's own release downloads", () => {
  const video = (src: string) => ({ src, poster: "video-editor/poster.png", alt: "Demo" });
  const base = RELEASE_MEDIA_PREFIX;
  expect(parseExtensionDemo(demo({ video: video(`${base}v1/a.webm`) }))).not.toBeNull();
  for (const src of [
    "https://example.com/a.mp4",
    "http://github.com/AmbleCode/amble-releases/releases/download/v1/a.mp4",
    "https://github.com/other/repo/releases/download/v1/a.mp4",
    "https://github.com.evil.test/AmbleCode/amble-releases/releases/download/v1/a.mp4",
    "https://user:pw@github.com/AmbleCode/amble-releases/releases/download/v1/a.mp4",
    `${base}v1/a.mp4?token=1`,
    `${base}v1/a.mp4#t=3`,
    `${base}v1/../../a.mp4`,
    `${base}v1/a.exe`,
    `${base}v1/a.mp4`.replace("https://", "https://\u0000"),
    `${base}${"x".repeat(400)}.mp4`,
    "javascript:alert(1)",
    "data:video/mp4;base64,AAAA",
  ])
    expect(parseExtensionDemo(demo({ video: video(src) }))).toBeNull();
});

test("a demo with any image that is not bundled is never shown", () => {
  const known = new Set(["video-editor/import.png"]);
  const resolve = (path: string) => (known.has(path) ? 1 : null);
  expect(usableDemo(demo(), resolve)).not.toBeNull();
  expect(usableDemo(demo(), resolve, "other-extension")).toBeNull();
  expect(
    usableDemo(demo({ steps: [step, { ...step, image: "video-editor/missing.png" }] }), resolve),
  ).toBeNull();
  expect(
    usableDemo(
      demo({
        video: {
          src: `${RELEASE_MEDIA_PREFIX}v1/a.mp4`,
          poster: "video-editor/missing-poster.png",
          alt: "Demo",
        },
      }),
      resolve,
    ),
  ).toBeNull();
});

test("every catalogue demo is valid and fully bundled, and entries without one stay honest", () => {
  for (const entry of builtExtensions) {
    if (entry.demo === undefined) {
      expect(entry, entry.id).toHaveProperty("demoUnavailable", "No demo available yet");
      continue;
    }
    expect(usableDemo(entry.demo, resolveDemoImage), entry.id).not.toBeNull();
    const parsed = parseExtensionDemo(entry.demo)!;
    // A recording of another version is labelled as such in the view; it must still name one.
    expect(parsed.recordedVersion?.length, entry.id).toBeGreaterThan(0);
    const metadata = entry.demo as { images: { src: string; alt: string; caption: string }[] };
    const packageRoot = new URL(`../../../../../../${entry.directory}/`, import.meta.url);
    const manifest = JSON.parse(
      readFileSync(
        new URL(
          existsSync(new URL("amble-plugin.json", packageRoot))
            ? "amble-plugin.json"
            : "paseo-plugin.json",
          packageRoot,
        ),
        "utf8",
      ),
    );
    expect({
      ...manifest.demo,
      images: manifest.demo.images.map((image: { src: string; alt: string; caption: string }) => ({
        alt: image.alt,
        caption: image.caption,
        src: `${entry.id}/${image.src.split("/").at(-1)}`,
      })),
    }).toEqual(entry.demo);
    for (const image of metadata.images) {
      expect(image.src.startsWith(`${entry.id}/`)).toBe(true);
      const asset = new URL(`./assets/demos/${image.src}`, import.meta.url);
      expect(statSync(asset).size).toBeLessThanOrEqual(600 * 1024);
      expect(
        readFileSync(asset).equals(
          readFileSync(new URL(`assets/demo/${image.src.split("/").at(-1)}`, packageRoot)),
        ),
      ).toBe(true);
    }
  }
});

test("catalog walkthrough metadata has bounded text and local captioned images", () => {
  const value = {
    title: "Edit imported footage",
    summary: "The real video editor with a sample project.",
    recordedVersion: "0.1.0",
    steps: ["Import a local clip.", "Select the clip in the timeline."],
    images: [{ src: "video-editor/import.png", alt: "Media bin", caption: "Imported footage" }],
    agentUses: ["Inspect the project and apply timeline edits."],
  };
  expect(parseExtensionDemo(value)).not.toBeNull();
  for (const change of [
    { title: "x".repeat(121) },
    { summary: "x".repeat(601) },
    { steps: Array(9).fill("Step") },
    { agentUses: Array(13).fill("Use") },
    { images: Array(9).fill(value.images[0]) },
    { images: [{ ...value.images[0], src: "https://example.com/demo.png" }] },
    { images: [{ ...value.images[0], src: "video-editor/../demo.png" }] },
    { images: [{ ...value.images[0], alt: "" }] },
  ])
    expect(parseExtensionDemo({ ...value, ...change })).toBeNull();
});
