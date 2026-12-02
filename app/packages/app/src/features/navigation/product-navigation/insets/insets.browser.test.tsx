import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { MobileNavigationInsetScope, useComposerBottomInset } from "./index";

const fixture = vi.hoisted(() => ({ keyboard: false }));
vi.mock("@/hooks/use-keyboard-visibility", () => ({
  useKeyboardVisibility: () => fixture.keyboard,
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }),
}));

function ComposerFixture() {
  const bottom = useComposerBottomInset();
  return <div data-testid="composer-gap">{16 + bottom}</div>;
}

test("retained navigation owns the safe area with the keyboard open; standalone composers retain their inset", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <MobileNavigationInsetScope enabled>
          <ComposerFixture />
        </MobileNavigationInsetScope>,
      ),
    );
    expect(container.textContent).toBe("16");
    fixture.keyboard = true;
    await act(async () =>
      root.render(
        <MobileNavigationInsetScope enabled>
          <ComposerFixture />
        </MobileNavigationInsetScope>,
      ),
    );
    expect(container.textContent).toBe("16");
    fixture.keyboard = false;
    await act(async () =>
      root.render(
        <MobileNavigationInsetScope enabled={false}>
          <ComposerFixture />
        </MobileNavigationInsetScope>,
      ),
    );
    expect(container.textContent).toBe("50");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
