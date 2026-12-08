import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Text, View } from "react-native";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { StreamDesktopAvailability } from "@getpaseo/protocol/whole-desktop";
import { DesktopSourceChooser } from "./source-chooser";

const container = document.createElement("div");
document.body.append(container);
const root = createRoot(container);
const choose = vi.fn();
const editApps = vi.fn();
const create = vi.fn();
afterEach(() => {
  flushSync(() => root.render(null));
  vi.clearAllMocks();
});
afterAll(() => {
  root.unmount();
  container.remove();
});

const pageStyle = { minHeight: 700 } as const;
const apps = <Text>Saved apps</Text>;
const twoScreens = {
  available: true,
  protocol: "native",
  reason: null,
  screens: [
    { id: "left", label: "Left display", width: 2560, height: 1440, refreshHz: 60 },
    { id: "right", label: "Right display", width: 3440, height: 1440 },
  ],
} satisfies StreamDesktopAvailability;

function renderChooser(
  availability: StreamDesktopAvailability,
  extra: Partial<Parameters<typeof DesktopSourceChooser>[0]> = {},
) {
  flushSync(() =>
    root.render(
      <View style={pageStyle}>
        <DesktopSourceChooser
          hostName="DESKTOP-5J75BB5"
          hostPlatform="windows"
          connected
          availability={availability}
          onChoose={choose}
          onEditApps={editApps}
          apps={apps}
          {...extra}
        />
      </View>,
    ),
  );
}

function box(testId: string) {
  return page.getByTestId(testId).element().getBoundingClientRect();
}

test("the header names the computer, its connection and the page's job", async () => {
  await page.viewport(1024, 800);
  renderChooser(twoScreens);
  await expect
    .element(page.getByTestId("desktop-chooser-host-name"))
    .toHaveTextContent("DESKTOP-5J75BB5");
  await expect.element(page.getByText("Open a screen or app")).toBeVisible();
  await expect.element(page.getByLabelText("Connected")).toBeVisible();
  renderChooser(twoScreens, { connected: false });
  await expect.element(page.getByLabelText("Not connected")).toBeVisible();
});

test("screens sit side by side as cards on a wide page and each opens its own screen", async () => {
  await page.viewport(1024, 800);
  renderChooser(twoScreens);
  await expect.element(page.getByTestId("desktop-screen-card-right")).toBeVisible();
  // The grid starts at one column and takes its columns once measured.
  await expect
    .poll(() =>
      Math.abs(box("desktop-screen-card-left").top - box("desktop-screen-card-right").top),
    )
    .toBeLessThanOrEqual(1);
  const left = box("desktop-screen-card-left");
  const right = box("desktop-screen-card-right");
  expect(Math.abs(left.width - right.width)).toBeLessThanOrEqual(1);
  expect(right.left).toBeGreaterThan(left.right);
  await expect.element(page.getByText("2560 × 1440")).toBeVisible();
  await expect.element(page.getByText("Display 1 · 60 Hz")).toBeVisible();
  await expect.element(page.getByText("Display 2", { exact: true })).toBeVisible();
  expect(choose).not.toHaveBeenCalled();
  await page.getByRole("button", { name: "View desktop screen Right display" }).click();
  expect(choose).toHaveBeenCalledExactlyOnceWith({ kind: "screen", id: "right" });
  // The preview is a larger pointer target for the same action, hidden from assistive technology.
  await page.getByTestId("desktop-screen-preview-left").click();
  expect(choose).toHaveBeenLastCalledWith({ kind: "screen", id: "left" });
  expect(page.getByRole("button", { name: /Left display/ }).elements()).toHaveLength(1);
});

test("a phone stacks screen cards in one column without horizontal overflow", async () => {
  await page.viewport(320, 800);
  renderChooser(twoScreens);
  await expect.element(page.getByTestId("desktop-screen-card-right")).toBeVisible();
  const left = box("desktop-screen-card-left");
  const right = box("desktop-screen-card-right");
  expect(right.top).toBeGreaterThan(left.bottom);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
});

test("a single screen is the page's primary action", async () => {
  await page.viewport(390, 800);
  renderChooser({
    ...twoScreens,
    screens: [{ id: "entire", label: "Entire screen", width: 3440, height: 1440 }],
  });
  await page.getByRole("button", { name: "View whole desktop" }).click();
  expect(choose).toHaveBeenCalledExactlyOnceWith({ kind: "screen", id: "entire" });
  await expect.element(page.getByText("Whole desktop", { exact: true })).toBeVisible();
});

const ready: NonNullable<StreamDesktopAvailability["virtualDisplay"]> = {
  state: "ready",
  modes: [{ width: 1920, height: 1080, refreshHz: 60 }],
  maxDisplays: 1,
};

test("a ready virtual screen is one Add action until the person asks for its options", async () => {
  await page.viewport(390, 900);
  renderChooser({ ...twoScreens, virtualDisplay: ready }, { onCreateVirtual: create });
  await expect.element(page.getByText("Preview", { exact: true })).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Create and view virtual screen" }))
    .not.toBeInTheDocument();
  await page.getByRole("button", { name: "Add virtual screen" }).click();
  await expect
    .element(page.getByRole("button", { name: "Create and view virtual screen" }))
    .toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect
    .element(page.getByRole("button", { name: "Create and view virtual screen" }))
    .not.toBeInTheDocument();
  expect(create).not.toHaveBeenCalled();
  await page.getByRole("button", { name: "Add virtual screen" }).click();
  await page.getByRole("radio", { name: "1920 by 1080 at 60 hertz" }).click();
  await page.getByRole("button", { name: "Create and view virtual screen" }).click();
  expect(create).toHaveBeenCalledExactlyOnceWith(ready.modes[0]);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
});

test("the long virtual screen explanation is one Learn more away", async () => {
  await page.viewport(1024, 800);
  renderChooser({ ...twoScreens, virtualDisplay: ready });
  const details = page.getByText("It stays until you remove it", { exact: false });
  await expect.element(details).not.toBeInTheDocument();
  await page.getByRole("button", { name: "Learn more" }).click();
  await expect.element(details).toBeVisible();
  await page.getByRole("button", { name: "Show less" }).click();
  await expect.element(details).not.toBeInTheDocument();
});

test("with no other screen the virtual screen options are already open", async () => {
  await page.viewport(390, 900);
  renderChooser({ ...twoScreens, screens: [], virtualDisplay: ready }, { onCreateVirtual: create });
  await expect
    .element(page.getByRole("button", { name: "Create and view virtual screen" }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Add virtual screen" }))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByRole("button", { name: "Cancel", exact: true }))
    .not.toBeInTheDocument();
});

test("a remote Windows computer gets one concise setup step", async () => {
  await page.viewport(390, 900);
  renderChooser({
    ...twoScreens,
    virtualDisplay: { state: "setup-required", modes: [], maxDisplays: 1 },
  });
  await expect
    .element(
      page.getByText(
        "On the Windows computer, install Amble for all users and approve virtual display setup once, then refresh.",
      ),
    )
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Add virtual screen" }))
    .not.toBeInTheDocument();
});

test("the Windows computer itself offers setup in place", async () => {
  await page.viewport(390, 900);
  const run = vi.fn();
  renderChooser(
    { ...twoScreens, virtualDisplay: { state: "setup-required", modes: [], maxDisplays: 1 } },
    { virtualSetup: { busy: false, run } },
  );
  await page.getByRole("button", { name: "Set up virtual screens" }).click();
  expect(run).toHaveBeenCalledTimes(1);
});

test("the disconnect note and Edit apps stay on the page", async () => {
  await page.viewport(390, 800);
  renderChooser(twoScreens);
  await expect
    .element(page.getByText("Your apps and agents keep running when you disconnect."))
    .toBeVisible();
  await page.getByRole("button", { name: "Edit apps" }).click();
  expect(editApps).toHaveBeenCalledTimes(1);
});
