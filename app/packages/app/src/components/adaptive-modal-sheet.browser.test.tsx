// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import React, { act, type ReactNode } from "react";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { PortalHost, PortalProvider } from "@gorhom/portal";
import { createRoot, type Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import RotateCw from "lucide-react-native/icons/rotate-cw";
import Settings from "lucide-react-native/icons/settings";
import { afterEach, beforeEach, describe, expect, it, vi, onTestFinished } from "vitest";
import { page, userEvent } from "vitest/browser";
import {
  AdaptiveModalSheet,
  InlineHeaderView,
  SheetHeaderIconButton,
  SheetHeaderView,
  type SheetHeader,
} from "@/components/adaptive-modal-sheet";
import { AdaptiveRenameModal } from "@/components/rename-modal";
import { CoreRegistriesProvider } from "@/core-actions/testing";
import { i18n } from "@/i18n/i18next";
import { KeyboardRoot } from "@/keyboard";
import { ViewportProvider } from "@/shell-layout/viewport-provider";

const SAFE_AREA = {
  frame: { x: 0, y: 0, width: 1024, height: 768 },
  insets: { top: 0, right: 0, bottom: 0, left: 0 },
};

beforeEach(() => vi.stubGlobal("React", React));

let root: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

function noop() {}

const LONG_TITLE =
  "A sheet title long enough to fill the whole header row on a phone and then some more";

const header: SheetHeader = {
  title: LONG_TITLE,
  actions: (
    <>
      <SheetHeaderIconButton icon={RotateCw} label="Refresh" onPress={noop} testID="refresh" />
      <SheetHeaderIconButton icon={Settings} label="Settings" onPress={noop} testID="settings" />
    </>
  ),
};

function mount(node: React.ReactNode) {
  container = document.createElement("div");
  container.style.width = "390px";
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root?.render(node));
}

function rectOf(testID: string): DOMRect {
  const found = document.querySelector(`[data-testid="${testID}"]`);
  if (!(found instanceof HTMLElement)) throw new Error(`Nothing rendered as ${testID}`);
  return found.getBoundingClientRect();
}

/** Each button keeps its own width, follows the previous one and stays inside the row. */
function expectButtonsInRow(testIDs: string[]) {
  const row = container?.getBoundingClientRect();
  if (!row) throw new Error("Nothing mounted");
  const rects = testIDs.map(rectOf);
  for (const [index, rect] of rects.entries()) {
    expect(rect.width).toBeGreaterThan(0);
    expect(rect.right).toBeLessThanOrEqual(row.right + 1);
    const previous = rects[index - 1];
    if (previous) expect(rect.left).toBeGreaterThanOrEqual(previous.right);
  }
}

describe("sheet header with a long title", () => {
  it("truncates the title and keeps the actions and Close in place", () => {
    mount(<SheetHeaderView header={header} onClose={noop} closeTestID="close" />);

    expectButtonsInRow(["refresh", "settings", "close"]);
  });

  it("does the same in the inline header", () => {
    mount(<InlineHeaderView header={header} />);

    expectButtonsInRow(["refresh", "settings"]);
  });
});

const BOUNDED_HEADER: SheetHeader = { title: "Bounded sheet" };
const AUTO_HEADER: SheetHeader = { title: "Auto-sized sheet" };
const FLEX_CHILD_STYLE = { flex: 1, minHeight: 0 } as const;
const INTRINSIC_CHILD_STYLE = { height: 60 } as const;

function SheetProviders({ children }: { children: ReactNode }) {
  return (
    <I18nextProvider i18n={i18n}>
      <SafeAreaProvider initialMetrics={SAFE_AREA}>
        <ViewportProvider>
          <CoreRegistriesProvider>{children}</CoreRegistriesProvider>
        </ViewportProvider>
      </SafeAreaProvider>
    </I18nextProvider>
  );
}

/** Renders into the test's one tree, so a second call updates the open dialog. */
function mountSheet(node: ReactNode) {
  if (!root) {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  }
  act(() => {
    root?.render(
      <SheetProviders>
        <KeyboardRoot>
          <PortalProvider>
            <BottomSheetModalProvider>
              {node}
              <PortalHost name="modal" />
            </BottomSheetModalProvider>
          </PortalProvider>
        </KeyboardRoot>
      </SheetProviders>,
    );
  });
}

describe("AdaptiveModalSheet wide scrollable={false} height contract", () => {
  it("applies explicit desktopHeight and flex: 1 static body so flex children stay bounded on native Yoga", async () => {
    await page.viewport(1024, 768);
    mountSheet(
      <AdaptiveModalSheet
        visible
        onClose={noop}
        header={BOUNDED_HEADER}
        scrollable={false}
        desktopHeight="80%"
        testID="bounded-sheet"
      >
        <View style={FLEX_CHILD_STYLE} testID="flex-child">
          <Text>Body</Text>
        </View>
      </AdaptiveModalSheet>,
    );

    const dialog = document.querySelector('[data-testid="bounded-sheet"] [role="dialog"]');
    expect(dialog).toBeInstanceOf(HTMLElement);
    expect((dialog as HTMLElement).style.height).toBe("80%");

    const flexChild = document.querySelector('[data-testid="flex-child"]');
    expect(flexChild).toBeInstanceOf(HTMLElement);
    expect((flexChild as HTMLElement).getBoundingClientRect().height).toBeGreaterThan(400);
    // Parent SheetContent wrapper must flex-grow when desktopHeight is fixed.
    const sheetContent = (flexChild as HTMLElement).parentElement!;
    expect(getComputedStyle(sheetContent).flexGrow).toBe("1");
  });

  it("keeps desktopHeight='auto' content-sized without forcing a fixed card height", async () => {
    await page.viewport(1024, 768);
    mountSheet(
      <AdaptiveModalSheet
        visible
        onClose={noop}
        header={AUTO_HEADER}
        scrollable={false}
        desktopHeight="auto"
        testID="auto-sheet"
      >
        <View style={INTRINSIC_CHILD_STYLE} testID="intrinsic-child">
          <Text>Short status</Text>
        </View>
      </AdaptiveModalSheet>,
    );

    const dialog = document.querySelector('[data-testid="auto-sheet"] [role="dialog"]');
    expect(dialog).toBeInstanceOf(HTMLElement);
    expect((dialog as HTMLElement).style.height).toBe("");
    // Card stays compact around the 60pt child rather than stretching to 80% of 768px.
    expect((dialog as HTMLElement).getBoundingClientRect().height).toBeLessThan(260);
  });
});

function renameDialog(visible: boolean, onClose: () => void = noop) {
  return (
    <>
      {/* Stands in for the screen beneath: the control that opened the dialog, and a composer. */}
      <button type="button">Behind the dialog</button>
      <AdaptiveRenameModal
        visible={visible}
        title="Rename workspace"
        initialValue="main"
        onClose={onClose}
        onSubmit={noop}
        testID="rename"
      />
    </>
  );
}

const renameField = () => document.querySelector<HTMLInputElement>('[data-testid="rename-input"]');
const behindTheDialog = () =>
  [...document.querySelectorAll("button")].find(
    (button) => button.textContent === "Behind the dialog",
  )!;

describe("AdaptiveModalSheet focus in a dialog with a field", () => {
  it("opens in the field with its name selected, without focusing anything else first", async () => {
    await page.viewport(1024, 768);
    const focused: EventTarget[] = [];
    const record = (event: FocusEvent) => focused.push(event.target!);
    document.addEventListener("focusin", record, true);
    onTestFinished(() => document.removeEventListener("focusin", record, true));

    mountSheet(renameDialog(true));

    await vi.waitFor(() => expect(document.activeElement).toBe(renameField()));
    await userEvent.keyboard("trunk");
    expect(renameField()!.value).toBe("trunk");
    expect(focused).toEqual([renameField()]);
  });

  it("gives focus and the caret back to the field when the screen beneath takes them", async () => {
    await page.viewport(1024, 768);
    mountSheet(renameDialog(true));
    await vi.waitFor(() => expect(document.activeElement).toBe(renameField()));
    await userEvent.keyboard("tru");

    // What a composer does when its autofocus runs late, behind an open dialog.
    act(() => behindTheDialog().focus());

    await vi.waitFor(() => expect(document.activeElement).toBe(renameField()));
    await userEvent.keyboard("nk");
    expect(renameField()!.value).toBe("trunk");
  });

  it("moves on to a control with Shift+Tab after a click on the dialog's own text", async () => {
    await page.viewport(1024, 768);
    mountSheet(renameDialog(true));
    await vi.waitFor(() => expect(document.activeElement).toBe(renameField()));
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    await userEvent.click(page.getByText("Rename workspace"));
    expect(document.activeElement).toBe(dialog);

    await userEvent.tab({ shift: true });

    await vi.waitFor(() => {
      expect(dialog.contains(document.activeElement)).toBe(true);
      expect(document.activeElement).not.toBe(dialog);
    });
  });

  it("opens in the field again when reopened before it has faded out", async () => {
    await page.viewport(1024, 768);
    mountSheet(renameDialog(false));
    act(() => behindTheDialog().focus());
    mountSheet(renameDialog(true));
    await vi.waitFor(() => expect(document.activeElement).toBe(renameField()));
    const field = renameField();

    mountSheet(renameDialog(false));
    expect(document.activeElement).toBe(behindTheDialog());
    mountSheet(renameDialog(true));

    expect(renameField()).toBe(field);
    await vi.waitFor(() => expect(document.activeElement).toBe(field));
    await userEvent.keyboard("trunk");
    expect(field!.value).toBe("trunk");
  });

  it("closes on Escape and returns focus to where it was opened from", async () => {
    await page.viewport(1024, 768);
    const onClose = vi.fn(() => mountSheet(renameDialog(false, onClose)));
    mountSheet(renameDialog(false, onClose));
    act(() => behindTheDialog().focus());
    mountSheet(renameDialog(true, onClose));
    await vi.waitFor(() => expect(document.activeElement).toBe(renameField()));

    await userEvent.keyboard("{Escape}");

    expect(onClose).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(document.activeElement).toBe(behindTheDialog()));
  });
});
