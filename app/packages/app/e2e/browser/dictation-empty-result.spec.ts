import { expect, test } from "../support/fixtures";
import {
  composerLocator,
  expectComposerVisible,
  fillComposerDraft,
} from "../support/helpers/composer";
import {
  discardDictation,
  expectEmptyDictation,
  installSyntheticMicrophone,
  recordDictation,
  retryDictation,
  standInForHostDictation,
} from "../support/helpers/dictation";
import { openAgentRoute, seedMockAgentWorkspace } from "../support/helpers/mock-agent";

test.describe("Dictation empty result", () => {
  test("the daemon accepts the same recording through repeated empty-result retries", async ({
    page,
  }) => {
    const agent = await seedMockAgentWorkspace({
      repoPrefix: "dictation-empty-",
      title: "Empty dictation",
    });
    const observed = await standInForHostDictation(page, { silent: true });
    await installSyntheticMicrophone(page, { silent: true });
    try {
      await openAgentRoute(page, agent);
      await expectComposerVisible(page);
      await fillComposerDraft(page, "Keep this draft");
      await recordDictation(page, observed);
      await expectEmptyDictation(page);
      await page.keyboard.press("ControlOrMeta+d");
      await page.keyboard.press("ControlOrMeta+Shift+d");
      await page.keyboard.press("Enter");
      await expectEmptyDictation(page);
      await page.getByRole("button", { name: "Retry dictation" }).press("Enter");
      await expect.poll(() => observed.recordings.length).toBe(2);
      await expectEmptyDictation(page);
      await retryDictation(page);
      await expectEmptyDictation(page);

      expect(observed.recordings).toHaveLength(3);
      expect(observed.recordings[0].audio.length).toBeGreaterThan(0);
      expect(observed.recordings[0].finalSeq).toBe(observed.recordings[0].audio.length - 1);
      expect(observed.recordings[0].text).toBe("");
      expect(observed.recordings[1]).toEqual(observed.recordings[0]);
      expect(observed.recordings[2]).toEqual(observed.recordings[0]);
      await page.getByRole("button", { name: "Cancel dictation" }).press("Enter");
      await expect(composerLocator(page)).toBeEditable();
      await expect(composerLocator(page)).toHaveValue("Keep this draft");
    } finally {
      await agent.cleanup();
    }
  });

  test.describe("narrow composer", () => {
    test.use({ viewport: { width: 390, height: 844 } });
    test("explains and discards an empty result", async ({ page }) => {
      const agent = await seedMockAgentWorkspace({
        repoPrefix: "dictation-silent-",
        title: "Silent dictation",
      });
      const observed = await standInForHostDictation(page, { silent: true });
      await installSyntheticMicrophone(page, { silent: true });
      try {
        await openAgentRoute(page, agent);
        await expectComposerVisible(page);
        await composerLocator(page).press("ControlOrMeta+d");
        await observed.waitForAudio();
        await page.keyboard.press("ControlOrMeta+d");
        await expectEmptyDictation(page);
        await page.keyboard.press("Escape");
        await expect(composerLocator(page)).toBeEditable();
        await expect(composerLocator(page)).toBeFocused();
        await expect(composerLocator(page)).toHaveValue("");
      } finally {
        await agent.cleanup();
      }
    });
  });
});

test("shows a transcription failure in place of the timer", async ({ page }) => {
  const agent = await seedMockAgentWorkspace({
    repoPrefix: "dictation-error-",
    title: "Transcription error",
  });
  const observed = await standInForHostDictation(page, { silent: false });
  await installSyntheticMicrophone(page);
  try {
    await openAgentRoute(page, agent);
    await expectComposerVisible(page);
    await recordDictation(page, observed);
    // The same words are also announced to screen readers, so name the visible alert.
    await expect(page.getByRole("alert").filter({ hasText: /^Dictation failed/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Retry dictation" })).toBeVisible();
    await expect(page.getByText(/^\d{2}:\d{2}$/)).toHaveCount(0);
    await discardDictation(page);
    await expect(composerLocator(page)).toBeEditable();
  } finally {
    await agent.cleanup();
  }
});
