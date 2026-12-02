import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { AnimatedPet } from "./animated-pet.web";
import { CODEX_STATE_ROWS, FRAME_H, FRAME_W, type PetState } from "./pet-sheet";

// A synthetic 8x9 sheet in which every row is one distinct flat colour, so the row a status
// draws can be read back from the canvas without any real artwork.
function rowColor(row: number): [number, number, number] {
  return [20 + row * 25, 200 - row * 20, 40 + row * 15];
}
function sheetUrl(): string {
  const canvas = document.createElement("canvas");
  canvas.width = FRAME_W * 8;
  canvas.height = FRAME_H * 9;
  const ctx = canvas.getContext("2d")!;
  for (let row = 0; row < 9; row += 1) {
    const [r, g, b] = rowColor(row);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, row * FRAME_H, canvas.width, FRAME_H);
  }
  return canvas.toDataURL("image/png");
}

const mounts: { root: Root; host: HTMLElement }[] = [];
function mount(element: ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(element));
  mounts.push({ root, host });
  return host;
}
afterEach(() => {
  for (const { root, host } of mounts.splice(0)) {
    act(() => root.unmount());
    host.remove();
  }
});

function centerColor(host: HTMLElement): number[] {
  const canvas = host.querySelector("canvas")!;
  const ctx = canvas.getContext("2d")!;
  const data = ctx.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data;
  return [data[0], data[1], data[2]];
}
async function waitForRow(host: HTMLElement, row: number) {
  await expect.poll(() => centerColor(host), { timeout: 3000 }).toEqual([...rowColor(row)]);
}

const expected: [PetState, string][] = [
  ["idle", "idle"],
  ["run", "running"],
  ["waiting", "waiting"],
  ["failed", "failed"],
  ["review", "review"],
  ["jump", "jumping"],
  ["wave", "waving"],
];

for (const [state, rowName] of expected) {
  test(`a ${state} pet plays the ${rowName} row`, async () => {
    const host = mount(
      createElement(AnimatedPet, {
        spritesheetUrl: sheetUrl(),
        state,
        size: 60,
        reducedMotion: false,
      }),
    );
    await waitForRow(host, CODEX_STATE_ROWS.indexOf(rowName as (typeof CODEX_STATE_ROWS)[number]));
  });
}

test("the animation follows the bot's status without remounting", async () => {
  const url = sheetUrl();
  const render = (state: PetState) =>
    createElement(AnimatedPet, { spritesheetUrl: url, state, size: 60, reducedMotion: false });
  const host = mount(render("idle"));
  await waitForRow(host, 0);
  const canvas = host.querySelector("canvas");
  const root = mounts[0].root;
  act(() => root.render(render("run")));
  await waitForRow(host, CODEX_STATE_ROWS.indexOf("running"));
  act(() => root.render(render("failed")));
  await waitForRow(host, CODEX_STATE_ROWS.indexOf("failed"));
  expect(host.querySelector("canvas")).toBe(canvas);
});

test("a still pet and reduced motion hold the idle frame whatever the status", async () => {
  const url = sheetUrl();
  const still = mount(
    createElement(AnimatedPet, { spritesheetUrl: url, state: "failed", size: 60, still: true }),
  );
  await waitForRow(still, 0);
  const reduced = mount(
    createElement(AnimatedPet, {
      spritesheetUrl: url,
      state: "run",
      size: 60,
      reducedMotion: true,
    }),
  );
  await waitForRow(reduced, 0);
});
