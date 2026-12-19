import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Dimensions, Text, View } from "react-native";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import {
  STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
  type StreamDesktopAvailability,
} from "@getpaseo/protocol/whole-desktop";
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

// The breakpoint runtime is stubbed here, so read the width the test sets.
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useIsCompactFormFactor: () => window.innerWidth < 720,
}));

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

test("a phone puts the Add action under the virtual screen copy, not beside it", async () => {
  await page.viewport(390, 900);
  renderChooser({ ...twoScreens, virtualDisplay: ready });
  await expect.element(page.getByTestId("add-virtual-screen")).toBeVisible();
  expect(box("add-virtual-screen").top).toBeGreaterThanOrEqual(
    box("virtual-screen-summary").bottom,
  );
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

const sizes: NonNullable<StreamDesktopAvailability["virtualDisplay"]> = {
  state: "ready",
  modes: [
    { width: 1280, height: 720, refreshHz: 60 },
    { width: 1920, height: 1080, refreshHz: 60 },
    { width: 2560, height: 1440, refreshHz: 60 },
  ],
  maxDisplays: 1,
  customMode: STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
};

async function openPicker(
  width: number,
  screen = { width: 1920, height: 1080, scale: 1, fontScale: 1 },
) {
  vi.spyOn(Dimensions, "get").mockImplementation((name) =>
    name === "screen" ? screen : { width, height: 1000, scale: 1, fontScale: 1 },
  );
  await page.viewport(width, 1000);
  renderChooser({ ...twoScreens, screens: [], virtualDisplay: sizes }, { onCreateVirtual: create });
  await expect.element(page.getByRole("radiogroup")).toBeVisible();
}

const radio = (name: string) => page.getByRole("radio", { name });
const createButton = () => page.getByRole("button", { name: "Create and view virtual screen" });

test.each([380, 1024])(
  "the picked size is marked and sizes are grouped, without overflow at %s px",
  async (width) => {
    await openPicker(width);
    await expect.element(page.getByText("Common sizes", { exact: true })).toBeVisible();
    // The widest preset is the host's default, so it is the one marked recommended.
    await expect
      .element(radio("1920 by 1080 at 60 hertz"))
      .toHaveAttribute("aria-selected", "true");
    await expect.element(page.getByText("Recommended", { exact: true })).toBeVisible();
    await expect.element(page.getByText("16:9 · 60 Hz").first()).toBeVisible();
    // A tile's copy stacks below its screen shape and stays inside the card border.
    const tile = radio("1280 by 720 at 60 hertz").element().getBoundingClientRect();
    const detail = [...radio("1280 by 720 at 60 hertz").element().querySelectorAll("*")]
      .find((node) => node.textContent === "16:9 \u00b7 60 Hz")
      ?.getBoundingClientRect();
    expect(detail).toBeDefined();
    expect(detail!.top).toBeGreaterThanOrEqual(tile.top);
    expect(detail!.bottom).toBeLessThanOrEqual(tile.bottom);
    await radio("1280 by 720 at 60 hertz").click();
    await expect.element(radio("1280 by 720 at 60 hertz")).toHaveAttribute("aria-selected", "true");
    await expect
      .element(radio("1920 by 1080 at 60 hertz"))
      .toHaveAttribute("aria-selected", "false");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  },
);

test("the size radiogroup takes one tab stop and moves with the arrow keys", async () => {
  await openPicker(380);
  const small = radio("1280 by 720 at 60 hertz");
  const middle = radio("1920 by 1080 at 60 hertz");
  const large = radio("2560 by 1440 at 60 hertz");
  await expect.element(middle).toHaveAttribute("tabindex", "0");
  await expect.element(small).toHaveAttribute("tabindex", "-1");
  middle.element().focus();
  await userEvent.keyboard("{ArrowRight}");
  await expect.element(large).toHaveAttribute("aria-selected", "true");
  expect(document.activeElement).toBe(large.element());
  await userEvent.keyboard("{ArrowRight}");
  await expect.element(small).toHaveAttribute("aria-selected", "true");
  await userEvent.keyboard("{ArrowLeft}");
  await expect.element(large).toHaveAttribute("aria-selected", "true");
  await userEvent.keyboard("{Home}");
  await expect.element(small).toHaveAttribute("aria-selected", "true");
  await userEvent.keyboard("{End}");
  await expect.element(large).toHaveAttribute("aria-selected", "true");
  await createButton().click();
  expect(create).toHaveBeenCalledExactlyOnceWith(sizes.modes[2]);
});

test.each([380, 1024])(
  "custom size is a disclosure with inline checks and a reset at %s px",
  async (width) => {
    await openPicker(width);
    const toggle = page.getByRole("button", { name: "Custom resolution / refresh rate" });
    const widthField = page.getByRole("textbox", { name: "Virtual Screen width" });
    await expect.element(toggle).toHaveAttribute("aria-expanded", "false");
    await expect.element(widthField).not.toBeInTheDocument();
    await toggle.click();
    await expect.element(toggle).toHaveAttribute("aria-expanded", "true");
    await expect.element(widthField).toBeVisible();
    await expect.element(createButton()).toBeEnabled();
    await widthField.fill("39e");
    await expect.element(page.getByText("Whole pixels:", { exact: false }).first()).toBeVisible();
    await expect.element(createButton()).toBeDisabled();
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect.element(widthField).toHaveValue("1920");
    await expect.element(createButton()).toBeEnabled();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await toggle.click();
    await expect.element(widthField).not.toBeInTheDocument();
    await expect
      .element(radio("1920 by 1080 at 60 hertz"))
      .toHaveAttribute("aria-selected", "true");
  },
);

test("the create action stays disabled while the host is busy or cannot create", async () => {
  await page.viewport(380, 1000);
  renderChooser(
    { ...twoScreens, screens: [], virtualDisplay: sizes },
    { onCreateVirtual: undefined },
  );
  await expect.element(createButton()).toBeDisabled();
  renderChooser(
    { ...twoScreens, screens: [], virtualDisplay: sizes },
    { onCreateVirtual: create, virtualBusy: true },
  );
  await expect.element(createButton()).toBeDisabled();
  await expect.element(radio("1280 by 720 at 60 hertz")).toBeDisabled();
});

test("the device's own size leads as the recommended pick and can be left", async () => {
  await openPicker(380, { width: 1600, height: 900, scale: 2, fontScale: 1 });
  await expect.element(page.getByText("Quick pick", { exact: true })).toBeVisible();
  await expect
    .element(radio("Match this device's resolution"))
    .toHaveAttribute("aria-selected", "true");
  await expect.element(page.getByText("This device · 3200 × 1800", { exact: true })).toBeVisible();
  await expect.element(page.getByText("Recommended", { exact: true })).toBeVisible();
  await radio("2560 by 1440 at 60 hertz").click();
  await expect
    .element(radio("Match this device's resolution"))
    .toHaveAttribute("aria-selected", "false");
  await createButton().click();
  expect(create).toHaveBeenCalledExactlyOnceWith(sizes.modes[2]);
});
