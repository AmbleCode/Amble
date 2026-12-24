import React from "react";
import { flushSync } from "react-dom";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterAll, afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { VoiceButton } from "./button";
import { VoiceControlsMenu } from "./controls-menu";
import { managedVoiceMessage } from "./access";

const container = document.createElement("div");
container.style.cssText = "padding:100px 20px; background:#fafafa";
document.body.append(container);
const root = createRegistriesRoot(container);
const style = { width: 36, height: 36, alignItems: "center", justifyContent: "center" } as const;
const menuIcon = <span>Mic</span>;

afterEach(() => {
  flushSync(() => root.render(null));
});
afterAll(() => {
  root.unmount();
  container.remove();
});

function createPressRecorder() {
  let count = 0;
  return {
    onPress() {
      count += 1;
    },
    get count() {
      return count;
    },
  };
}

test("available voice has no usage warning and remains actionable", async () => {
  await page.viewport(1024, 700);
  const recorder = createPressRecorder();
  flushSync(() =>
    root.render(
      <>
        <ReducedMotionConfig mode={ReduceMotion.Always} />
        <VoiceButton
          disabled={false}
          label="Start dictation"
          hint="Dictation"
          style={style}
          onPress={recorder.onPress}
        >
          <span aria-hidden="true">🎙</span>
        </VoiceButton>
      </>,
    ),
  );
  expect(container.textContent).toBe("🎙");
  const button = page.getByRole("button", { name: "Start dictation" });
  await expect.element(button).toBeEnabled();
  await button.hover();
  await expect.element(page.getByTestId("voice-button-hint")).toHaveTextContent("Dictation");
  await button.click();
  expect(recorder.count).toBe(1);
});

test.each(["guest"])(
  "exhausted %s voice explains reset on hover and focus without recording",
  async (tier) => {
    await page.viewport(1024, 700);
    const now = Date.now();
    const hint = managedVoiceMessage(
      {
        capabilities: {
          ambleVoice: {
            version: 1,
            code: "VOICE_QUOTA_EXHAUSTED",
            usage: {
              tier,
              remainingMs: 0,
              allowed: false,
              maxAudioMs: 120000,
              expiresAt: new Date(now + 90000).toISOString(),
              resetAt: new Date(now + 10800000).toISOString(),
            },
          },
        },
      },
      now,
    );
    const recorder = createPressRecorder();
    flushSync(() =>
      root.render(
        <>
          <ReducedMotionConfig mode={ReduceMotion.Always} />
          <VoiceButton
            disabled
            label="Start dictation"
            hint={hint}
            style={style}
            onPress={recorder.onPress}
          >
            <span aria-hidden="true">🎙</span>
          </VoiceButton>
        </>,
      ),
    );
    expect(container.textContent).toBe("🎙");
    const button = page.getByRole("button", { name: "Voice usage will reset in 3 hours." });
    await expect.element(button).toBeDisabled();
    const trigger = page.getByTestId("voice-button-trigger");
    await trigger.hover();
    const tooltip = page.getByTestId("voice-button-hint");
    await expect.element(tooltip).toBeVisible();
    await expect.element(tooltip).toHaveTextContent("Voice usage will reset in 3 hours.");
    trigger.element().dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(recorder.count).toBe(0);
    await userEvent.keyboard("{Tab}");
    await expect.element(trigger).toHaveFocus();
    await expect.element(tooltip).toBeVisible();
    await userEvent.keyboard("{Enter}");
    expect(recorder.count).toBe(0);
  },
);

test("compact exhausted voice shows its hint on tap without recording", async () => {
  await page.viewport(390, 700);
  const recorder = createPressRecorder();
  flushSync(() =>
    root.render(
      <>
        <ReducedMotionConfig mode={ReduceMotion.Always} />
        <VoiceButton
          disabled
          label="Start dictation"
          hint="Voice usage will reset in 1 hour."
          style={style}
          onPress={recorder.onPress}
        >
          <span aria-hidden="true">🎙</span>
        </VoiceButton>
      </>,
    ),
  );
  expect(container.textContent).toBe("🎙");
  const button = page.getByRole("button", { name: "Voice usage will reset in 1 hour." });
  await expect.element(button).toBeDisabled();
  page
    .getByTestId("voice-button-trigger")
    .element()
    .dispatchEvent(new MouseEvent("click", { bubbles: true }));
  await expect.element(page.getByTestId("voice-button-hint")).toBeVisible();
  expect(recorder.count).toBe(0);
  expect(container.scrollWidth).toBeLessThanOrEqual(390);
});

test.each([1024, 320])("voice menu selects labeled actions at %i px", async (width) => {
  await page.viewport(width, 700);
  const dictation = createPressRecorder();
  const realtime = createPressRecorder();
  flushSync(() =>
    root.render(
      <>
        <ReducedMotionConfig mode={ReduceMotion.Always} />
        <VoiceControlsMenu label="Voice mode" icon={menuIcon} style={style}>
          <VoiceButton
            disabled={false}
            label="Start dictation"
            hint="Dictation"
            style={style}
            onPress={dictation.onPress}
          >
            <span aria-hidden="true">Mic</span>
          </VoiceButton>
          <VoiceButton
            disabled={false}
            label="Enable Voice mode"
            hint="Enable Voice mode"
            style={style}
            onPress={realtime.onPress}
          >
            <span aria-hidden="true">Audio</span>
          </VoiceButton>
        </VoiceControlsMenu>
      </>,
    ),
  );
  const trigger = page.getByTestId("message-input-voice-options");
  await trigger.click();
  await page.getByRole("menuitem", { name: "Start dictation" }).click();
  expect(dictation.count).toBe(1);
  expect(realtime.count).toBe(0);
  await expect.element(page.getByTestId("voice-menu-action")).not.toBeInTheDocument();
  trigger.element().focus();
  await userEvent.keyboard("{Enter}");
  await expect
    .poll(
      () =>
        page.getByRole("menuitem", { name: "Start dictation" }).element().getBoundingClientRect()
          .left,
    )
    .toBeGreaterThanOrEqual(0);
  await expect
    .poll(() => {
      const surface = page
        .getByRole("menuitem", { name: "Start dictation" })
        .element()
        .closest('[data-menu-surface="true"]');
      return surface ? getComputedStyle(surface).opacity : undefined;
    })
    .toBe("1");
  await expect.element(page.getByRole("menuitem", { name: "Start dictation" })).toHaveFocus();
  await userEvent.keyboard("{ArrowDown}");
  await expect.element(page.getByRole("menuitem", { name: "Enable Voice mode" })).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  expect(dictation.count).toBe(1);
  expect(realtime.count).toBe(1);
  await expect.element(page.getByTestId("voice-menu-action")).not.toBeInTheDocument();
  await expect.element(trigger).toHaveFocus();
});

test.each([1024, 320])("voice menu shows disabled recovery at %i px", async (width) => {
  await page.viewport(width, 700);
  const recorder = createPressRecorder();
  flushSync(() =>
    root.render(
      <>
        <ReducedMotionConfig mode={ReduceMotion.Always} />
        <VoiceControlsMenu label="Voice mode" icon={menuIcon} style={style}>
          <VoiceButton
            disabled
            label="Start dictation"
            hint="Voice usage will reset in 1 hour."
            style={style}
            onPress={recorder.onPress}
          >
            <span aria-hidden="true">Mic</span>
          </VoiceButton>
        </VoiceControlsMenu>
      </>,
    ),
  );
  await page.getByTestId("message-input-voice-options").click();
  const action = page.getByRole("menuitem", { name: /Start dictation/ });
  await expect.element(action).toBeDisabled();
  await expect.element(action).toHaveTextContent("Voice usage will reset in 1 hour.");
  action.element().dispatchEvent(new MouseEvent("click", { bubbles: true }));
  await userEvent.keyboard("{Enter}");
  expect(recorder.count).toBe(0);
});
