import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { FloatingBotPet } from "./floating-pet.web";
import { usePetPrefsStore } from "./pet-prefs-store";
import { FRAME_H, FRAME_W, type PetState } from "./pet-sheet";
import { PET_BASE_SIZE } from "./pet-state";

function sheetUrl(): string {
  const canvas = document.createElement("canvas");
  canvas.width = FRAME_W * 8;
  canvas.height = FRAME_H * 9;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "rgb(40,160,90)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
}
const pet = { slug: "test", displayName: "Test", creator: "me", spritesheetUrl: sheetUrl() };

const mounts: { root: Root; host: HTMLElement }[] = [];
function mount(element: ReactElement) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(element));
  mounts.push({ root, host });
  return { host, root };
}
const render = (state: PetState) => createElement(FloatingBotPet, { pet, state });

beforeEach(() => {
  usePetPrefsStore.setState({ floating: true, roam: false, scale: 1, position: null });
});
afterEach(() => {
  for (const { root, host } of mounts.splice(0)) {
    act(() => root.unmount());
    host.remove();
  }
});

function pointer(type: string, x: number, y: number, target: Element) {
  target.dispatchEvent(
    new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, button: 0, bubbles: true }),
  );
}

test("it floats at the bottom right at the saved size and stays on screen", () => {
  const { host } = mount(render("idle"));
  const el = host.querySelector<HTMLElement>('[data-testid="floating-bot-pet"]')!;
  const box = el.getBoundingClientRect();
  expect(el.style.position).toBe("fixed");
  expect(box.height).toBe(PET_BASE_SIZE);
  expect(box.right).toBeLessThanOrEqual(window.innerWidth);
  expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
  expect(box.left).toBeGreaterThan(window.innerWidth / 2);
});

test("the bubble follows the bot's state and is silent at rest", () => {
  const { host, root } = mount(render("idle"));
  const bubble = () => host.querySelector('[data-testid="floating-bot-pet-bubble"]');
  expect(bubble()).toBeNull();
  act(() => root.render(render("waiting")));
  expect(bubble()?.textContent).toMatch(/your turn|all yours|over to you|awaiting orders/);
  act(() => root.render(render("failed")));
  expect(bubble()?.textContent).toMatch(/snag|welp|broke|oof/);
  act(() => root.render(render("idle")));
  expect(bubble()).toBeNull();
});

test("dragging moves it and remembers where it was dropped as window fractions", () => {
  const { host } = mount(render("idle"));
  const el = host.querySelector<HTMLElement>('[data-testid="floating-bot-pet"]')!;
  const start = el.getBoundingClientRect();
  el.setPointerCapture = () => undefined;
  act(() => pointer("pointerdown", start.left + 10, start.top + 10, el));
  act(() => pointer("pointermove", 110, 130, el));
  act(() => pointer("pointerup", 110, 130, el));
  const moved = el.getBoundingClientRect();
  expect(moved.left).toBeCloseTo(100, 0);
  expect(moved.top).toBeCloseTo(120, 0);
  const saved = usePetPrefsStore.getState().position!;
  expect(saved.x).toBeCloseTo(100 / window.innerWidth, 3);
  expect(saved.y).toBeCloseTo(120 / window.innerHeight, 3);
});

test("it cannot be dragged off the window", () => {
  const { host } = mount(render("idle"));
  const el = host.querySelector<HTMLElement>('[data-testid="floating-bot-pet"]')!;
  const start = el.getBoundingClientRect();
  el.setPointerCapture = () => undefined;
  act(() => pointer("pointerdown", start.left + 5, start.top + 5, el));
  act(() => pointer("pointermove", -500, -500, el));
  act(() => pointer("pointerup", -500, -500, el));
  const moved = el.getBoundingClientRect();
  expect(moved.left).toBeGreaterThanOrEqual(0);
  expect(moved.top).toBeGreaterThanOrEqual(0);
});

test("Alt and the wheel resize it; a plain wheel leaves the size alone", () => {
  const { host } = mount(render("idle"));
  const el = host.querySelector<HTMLElement>('[data-testid="floating-bot-pet"]')!;
  const wheel = (init: WheelEventInit) =>
    act(() => {
      el.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init }));
    });
  wheel({ deltaY: -100 });
  expect(usePetPrefsStore.getState().scale).toBe(1);
  wheel({ deltaY: -100, altKey: true });
  expect(usePetPrefsStore.getState().scale).toBeCloseTo(1.1);
  expect(el.getBoundingClientRect().height).toBe(Math.round(PET_BASE_SIZE * 1.1));
  wheel({ deltaY: 100, altKey: true });
  wheel({ deltaY: 100, altKey: true });
  expect(usePetPrefsStore.getState().scale).toBeCloseTo(0.9);
});

test("a clean finish throws a burst of stars", () => {
  const { host, root } = mount(render("run"));
  const canvases = () => host.querySelectorAll("canvas").length;
  expect(canvases()).toBe(1);
  act(() => root.render(render("wave")));
  expect(canvases()).toBe(2);
});

test("with wandering off it stays where it is while the bot is idle", async () => {
  const { host } = mount(render("idle"));
  const el = host.querySelector<HTMLElement>('[data-testid="floating-bot-pet"]')!;
  const before = el.getBoundingClientRect().left;
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(el.getBoundingClientRect().left).toBe(before);
});

test("with wandering on it walks while the bot is idle and stops when the bot starts working", async () => {
  usePetPrefsStore.setState({ roam: true });
  const { host, root } = mount(render("idle"));
  const el = host.querySelector<HTMLElement>('[data-testid="floating-bot-pet"]')!;
  const before = el.getBoundingClientRect().left;
  await expect.poll(() => el.getBoundingClientRect().left, { timeout: 9000 }).not.toBe(before);
  act(() => root.render(render("run")));
  await new Promise((resolve) => setTimeout(resolve, 100));
  const held = el.getBoundingClientRect().left;
  await new Promise((resolve) => setTimeout(resolve, 600));
  expect(el.getBoundingClientRect().left).toBe(held);
}, 15000);

test("a wandering pet dropped above a perch falls onto it and stands there", async () => {
  const perch = document.createElement("div");
  perch.setAttribute("data-pet-perch", "");
  Object.assign(perch.style, {
    position: "fixed",
    left: "100px",
    top: "400px",
    width: "600px",
    height: "50px",
  });
  document.body.append(perch);
  try {
    usePetPrefsStore.setState({
      roam: true,
      position: { x: 300 / window.innerWidth, y: 100 / window.innerHeight },
    });
    const { host } = mount(render("idle"));
    const el = host.querySelector<HTMLElement>('[data-testid="floating-bot-pet"]')!;
    // The pet's feet sit a few pixels below its box, on the perch's top edge.
    await expect
      .poll(() => Math.round(el.getBoundingClientRect().bottom), { timeout: 5000 })
      .toBe(404);
  } finally {
    perch.remove();
  }
}, 15000);
