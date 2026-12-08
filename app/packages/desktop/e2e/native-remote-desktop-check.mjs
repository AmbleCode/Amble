import { pathToFileURL } from "node:url";
import pattern from "./native-remote-desktop-pattern.cjs";

export const { fixtureColors, frameMatches } = pattern;

const TIMEOUT_MS = 30_000;
const INTERVAL_MS = 250;
const RESULT_CODES = new Set([
  "INVALID_TEST_NONCE",
  "TEST_CDP_LOOPBACK_REQUIRED",
  "TEST_VIEWER_URL_REQUIRED",
  "TEST_VIEWER_UNAVAILABLE",
  "TEST_SOURCE_CHOOSER_REQUIRED",
  "TEST_CONTROL_SESSION_REQUIRED",
  "TEST_FIXTURE_FRAME_UNAVAILABLE",
  "TEST_MEDIA_TRACK_UNAVAILABLE",
  "TEST_POINTER_NOT_OBSERVED",
  "TEST_KEY_NOT_OBSERVED",
  "TEST_VIDEO_NOT_ADVANCING",
  "TEST_VIEW_ONLY_UNAVAILABLE",
  "TEST_RECONNECT_FRAME_UNAVAILABLE",
  "TEST_RECONNECT_TRACK_UNCHANGED",
  "TEST_VIEW_ONLY_FRAME_UNAVAILABLE",
  "TEST_VIEW_ONLY_INPUT_LEAK",
  "TEST_SESSION_CLEANUP_FAILED",
]);

function options(argv) {
  const input = Object.fromEntries(
    argv.flatMap((arg, index) =>
      arg.startsWith("--") && argv[index + 1] && !argv[index + 1].startsWith("--")
        ? [[arg.slice(2), argv[index + 1]]]
        : [],
    ),
  );
  fixtureColors(input.nonce);
  input.viewerUrl = input["viewer-url"];
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(input.cdp ?? ""))
    throw new Error("TEST_CDP_LOOPBACK_REQUIRED");
  if (!/^paseo:\/\/app\/h\/srv_[^/]+\/workspace\/wks_[^/?#]+/.test(input.viewerUrl ?? ""))
    throw new Error("TEST_VIEWER_URL_REQUIRED");
  return input;
}

async function until(check, code, timeout = TIMEOUT_MS) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, INTERVAL_MS));
  }
  throw new Error(code);
}

async function readFrame(page) {
  return page
    .locator('video[aria-label$="remote desktop"]')
    .evaluate((video) => {
      if (
        !(video instanceof HTMLVideoElement) ||
        video.readyState < 2 ||
        video.videoWidth < 320 ||
        video.videoHeight < 200
      )
        return null;
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 1;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return null;
      context.drawImage(
        video,
        0,
        Math.floor(video.videoHeight / 2),
        video.videoWidth,
        1,
        0,
        0,
        canvas.width,
        1,
      );
      const pixels = context.getImageData(0, 0, canvas.width, 1).data;
      const samples = [];
      for (let index = 0; index < pixels.length; index += 4)
        samples.push([pixels[index], pixels[index + 1], pixels[index + 2]]);
      return {
        width: video.videoWidth,
        height: video.videoHeight,
        samples,
        trackId:
          video.srcObject instanceof MediaStream ? video.srcObject.getVideoTracks()[0]?.id : null,
        frames: video.getVideoPlaybackQuality?.().totalVideoFrames ?? null,
      };
    })
    .catch(() => null);
}

async function waitForPattern(page, colors, code) {
  let observed = null;
  await until(async () => {
    observed = await readFrame(page);
    return observed && frameMatches(observed.samples, colors);
  }, code);
  return observed;
}

export async function runNativeDesktopCheck(input, chromium) {
  const palette = fixtureColors(input.nonce);
  const browser = await chromium.connectOverCDP(input.cdp, { timeout: 10_000 });
  let stage = "viewer";
  let ownedPage = null;
  let failure = null;
  let result = null;
  try {
    const candidates = browser.contexts().flatMap((context) => context.pages());
    const pages = candidates.filter((page) => page.url() === input.viewerUrl);
    if (pages.length !== 1) throw new Error("TEST_VIEWER_UNAVAILABLE");
    const page = pages[0];
    if (!(await page.evaluate(() => Boolean(window.paseoDesktop))))
      throw new Error("TEST_VIEWER_UNAVAILABLE");
    const opener = page.getByRole("button", { name: "View Whole Desktop", exact: true });
    if (!(await opener.isVisible())) throw new Error("TEST_SOURCE_CHOOSER_REQUIRED");
    ownedPage = page;
    await opener.click();
    await until(
      () => page.getByText("Live · Control", { exact: true }).isVisible(),
      "TEST_CONTROL_SESSION_REQUIRED",
    );
    const video = page.locator('video[aria-label$="remote desktop"]');
    stage = "video";
    const initial = await waitForPattern(page, palette[0], "TEST_FIXTURE_FRAME_UNAVAILABLE");
    if (!initial.trackId) throw new Error("TEST_MEDIA_TRACK_UNAVAILABLE");
    const initialFrames = initial.frames;
    stage = "pointer";
    const controlBounds = await video.boundingBox();
    if (!controlBounds) throw new Error("TEST_FIXTURE_FRAME_UNAVAILABLE");
    await video.click({
      position: { x: controlBounds.width / 2, y: controlBounds.height / 2 },
      timeout: 5_000,
    });
    await waitForPattern(page, palette[1], "TEST_POINTER_NOT_OBSERVED");
    stage = "keyboard";
    await page.keyboard.press("x");
    const afterKey = await waitForPattern(page, palette[2], "TEST_KEY_NOT_OBSERVED");
    if (initialFrames !== null && afterKey.frames !== null && afterKey.frames <= initialFrames)
      throw new Error("TEST_VIDEO_NOT_ADVANCING");
    stage = "reconnect";
    await page.getByRole("button", { name: "Preview options" }).click();
    await page.getByRole("menuitem", { name: /Interaction/ }).click();
    await page.getByRole("menuitem", { name: "View only", exact: true }).click();
    await until(
      () => page.getByText("Live · View only", { exact: true }).isVisible(),
      "TEST_VIEW_ONLY_UNAVAILABLE",
    );
    const viewFrame = await waitForPattern(page, palette[2], "TEST_RECONNECT_FRAME_UNAVAILABLE");
    if (!viewFrame.trackId || viewFrame.trackId === initial.trackId)
      throw new Error("TEST_RECONNECT_TRACK_UNCHANGED");
    stage = "view_only";
    const viewVideo = page.locator('video[aria-label$="remote desktop"]');
    const bounds = await viewVideo.boundingBox();
    if (!bounds) throw new Error("TEST_VIEW_ONLY_FRAME_UNAVAILABLE");
    await viewVideo.click({
      position: { x: bounds.width / 2, y: bounds.height / 2 },
      timeout: 5_000,
    });
    await page.keyboard.press("y");
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    const deniedFrame = await readFrame(page);
    if (
      !frameMatches(deniedFrame?.samples, palette[2]) ||
      frameMatches(deniedFrame?.samples, palette[3])
    )
      throw new Error("TEST_VIEW_ONLY_INPUT_LEAK");
    result = {
      status: "pass",
      code: "NATIVE_DESKTOP_ACCEPTED",
      stage: "complete",
      capture: {
        width: initial.width,
        height: initial.height,
        framesAdvanced:
          afterKey.frames !== null && initialFrames !== null
            ? afterKey.frames - initialFrames
            : null,
      },
      pointer: "observed",
      keyboard: "observed",
      viewOnly: "denied",
      reconnect: "observed",
    };
  } catch (error) {
    error.testStage = stage;
    failure = error;
  } finally {
    try {
      if (ownedPage) {
        await ownedPage.getByRole("button", { name: "Disconnect" }).click({ timeout: 5_000 });
        await until(
          () =>
            ownedPage.getByRole("button", { name: "View Whole Desktop", exact: true }).isVisible(),
          "TEST_SESSION_CLEANUP_FAILED",
          10_000,
        );
      }
    } catch {
      failure = Object.assign(new Error("TEST_SESSION_CLEANUP_FAILED"), {
        testStage: "cleanup",
      });
    } finally {
      await browser.close();
    }
  }
  if (failure) throw failure;
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = { status: "blocked", code: "TEST_NOT_STARTED", stage: "preflight" };
  try {
    const input = options(process.argv.slice(2));
    const { chromium } = await import("playwright");
    Object.assign(result, await runNativeDesktopCheck(input, chromium));
  } catch (error) {
    result.status = "failed";
    result.stage = error?.testStage ?? "preflight";
    result.code = RESULT_CODES.has(error?.message) ? error.message : "TEST_UNEXPECTED_FAILURE";
    if (
      new Set([
        "TEST_VIEWER_UNAVAILABLE",
        "TEST_SOURCE_CHOOSER_REQUIRED",
        "TEST_CONTROL_SESSION_REQUIRED",
      ]).has(result.code)
    )
      result.status = "blocked";
    process.exitCode = 1;
  }
  process.stdout.write(`${JSON.stringify(result)}\n`);
}
