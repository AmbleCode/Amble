// Quick actions in the new layout: an installed extension's actions sit under the start composer
// and only fill the draft. A fill reaches the composer as one request it applies once, a draft over
// 16,000 characters is refused with a notice, and the frame's own request wins while it is open.
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import type { Dot } from "../model";
import { BotQuickActions, useQuickDraft } from "./quick-actions";

vi.mock("react-native-unistyles", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-native-unistyles")>();
  const palettes = await import("@/styles/theme");
  return {
    ...original,
    useUnistyles: () => ({ theme: palettes.lightTheme, rt: original.useUnistyles().rt }),
    StyleSheet: {
      ...original.StyleSheet,
      create: (styles: unknown) =>
        typeof styles === "function"
          ? (styles as (t: unknown) => unknown)(palettes.lightTheme)
          : styles,
    },
  };
});
// The slot and registry have their own suites: here an action is a button that fills a text.
vi.mock("../extensions/index", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../extensions/index")>()),
  useChordsBotScope: () => ({}),
  ChordsQuickActions: function Actions({ fillDraft }: { fillDraft(text: string): void }) {
    const press = React.useCallback(
      (event: React.MouseEvent<HTMLButtonElement>) => fillDraft(event.currentTarget.dataset.text!),
      [fillDraft],
    );
    return (
      <>
        <button type="button" data-text="Summarise the launch" onClick={press}>
          Fill short
        </button>
        <button type="button" data-text={"x".repeat(16001)} onClick={press}>
          Fill long
        </button>
      </>
    );
  },
}));

const writer: Dot = { id: "writer", name: "Writer", instructions: "", spaceId: null };
let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
});

interface Request {
  key: string;
  text: string;
}
const latest = { request: undefined as Request | undefined, applied: (_key: string) => {} };
const frameApplied = vi.fn();

function Harness({ frame }: { frame?: Request }) {
  const draft = useQuickDraft(frame, frameApplied);
  latest.request = draft.request;
  latest.applied = draft.applied;
  return <BotQuickActions dot={writer} chats={[]} fill={draft.fill} />;
}

async function mount(frame?: Request) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  latest.request = undefined;
  frameApplied.mockClear();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<Harness frame={frame} />));
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
}

describe("quick actions in the new layout", () => {
  it("fill the draft once, and do not send", async () => {
    await mount();
    await page.getByRole("button", { name: "Fill short" }).click();
    expect(latest.request?.text).toBe("Summarise the launch");
    const key = latest.request!.key;
    await act(async () => latest.applied(key));
    expect(latest.request).toBeUndefined();
    await page.getByRole("button", { name: "Fill short" }).click();
    expect(latest.request?.key).not.toBe(key);
  });

  it("refuse a draft over 16,000 characters, say so, and leave the draft alone", async () => {
    await mount();
    await page.getByRole("button", { name: "Fill long" }).click();
    expect(latest.request).toBeUndefined();
    await expect
      .element(page.getByText("This draft exceeds 16,000 characters. CHORDS_EXTENSION_INVALID"))
      .toBeVisible();
    await page.getByRole("button", { name: "Fill short" }).click();
    expect(document.body.textContent).not.toContain("exceeds 16,000");
  });

  it("let the frame's own request win and be released through the frame", async () => {
    await mount({ key: "writer:1", text: "From Home" });
    await page.getByRole("button", { name: "Fill short" }).click();
    expect(latest.request).toEqual({ key: "writer:1", text: "From Home" });
    await act(async () => latest.applied("writer:1"));
    expect(frameApplied).toHaveBeenCalledWith("writer:1");
  });
});
