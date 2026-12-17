// Adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit,
// ConduitTests/HermesRingtoneTests.swift at ac64adba
// (testEveryNotificationSoundIsInTheBundleAsANotificationTakesIt and
// testThePickedSoundGoesOnlyOnAPushThatMakesOne).
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: run on the desktop and web tones and delivery. Amble's shortest tone is
// about a quarter of a second, so the lower length bound is 0.2 s instead of 0.5 s. The
// push-payload cases from that file belong with phone push sounds.
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/desktop/host", () => ({ getDesktopHost: () => null }));
const playTone = vi.hoisted(() => vi.fn());
vi.mock("./player", () => ({ playTone }));

import { withChosenNotificationSound } from "./delivery";
import { isToneId, TONE_IDS, toneDataUrl } from "./tones";

afterEach(() => vi.unstubAllGlobals());

it.each(TONE_IDS)("%s is linear PCM in a WAV, shorter than 3 seconds", (tone) => {
  const bytes = Buffer.from(toneDataUrl(tone).replace("data:audio/wav;base64,", ""), "base64");
  expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
  expect(bytes.toString("ascii", 8, 12)).toBe("WAVE");
  expect(bytes.readUInt16LE(20)).toBe(1); // WAVE_FORMAT_PCM
  const seconds = (bytes.length - 44) / bytes.readUInt32LE(28);
  expect(seconds).toBeGreaterThan(0.2);
  expect(seconds).toBeLessThan(3);
});

it("has no tone for the system's own sound", () => {
  expect(isToneId("system")).toBe(false);
});

it("changes which sound a notification plays, never whether one plays", async () => {
  vi.stubGlobal("localStorage", { getItem: () => "marimba" });
  vi.stubGlobal("Audio", function Audio() {});
  vi.stubGlobal("navigator", { userActivation: { hasBeenActive: true } });
  const send = vi.fn(async () => true);
  await withChosenNotificationSound({ silent: true }, send);
  expect(playTone).not.toHaveBeenCalled();
  await withChosenNotificationSound({ silent: false }, send);
  expect(playTone).toHaveBeenCalledExactlyOnceWith("marimba");
});

it("ships the same six tones as bundled WAV files for APNs and Android channels", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const dir = path.resolve(__dirname, "../../../../../assets/notifications");
  for (const tone of TONE_IDS) {
    const expected = Buffer.from(
      toneDataUrl(tone).replace("data:audio/wav;base64,", ""),
      "base64",
    );
    expect(fs.readFileSync(path.join(dir, `notification_${tone}.wav`))).toEqual(expected);
  }
});
