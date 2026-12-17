/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { BotLookProvider, useBotLook, useBotLookSource } from "./bot-look-context";

const hoisted = vi.hoisted(() => ({ pet: null as unknown }));
vi.mock("../use-pet", () => ({ usePet: () => hoisted.pet }));
afterEach(() => {
  cleanup();
  hoisted.pet = null;
});

function Probe({ choice }: { choice?: string }) {
  const look = useBotLook();
  const source = useBotLookSource("bot-1", choice);
  return <span data-testid="out">{JSON.stringify({ look, kind: source.kind })}</span>;
}
const read = (view: ReturnType<typeof render>) =>
  JSON.parse(view.getByTestId("out").textContent ?? "{}");

test("without a provider the default look draws each Bot's own look (a ball by default)", () => {
  const view = render(<Probe />);
  expect(read(view)).toEqual({ look: { id: "pet", raw: null, drawn: false }, kind: "ball" });
});

test("an unknown look id reads as the default, is exposed unchanged, and is never rewritten", () => {
  const view = render(
    <BotLookProvider value="future-look">
      <Probe />
    </BotLookProvider>,
  );
  expect(read(view).look).toEqual({ id: "pet", raw: "future-look", drawn: false });
  view.rerender(
    <BotLookProvider value="future-look">
      <Probe choice="dot-2" />
    </BotLookProvider>,
  );
  // The saved value a caller would write back is still exactly what was saved.
  expect(read(view).look.raw).toBe("future-look");
  expect(read(view).kind).toBe("ball");
});

test("a resolved pet is drawn from its sheet or catalog entry", () => {
  hoisted.pet = { slug: "x", spritesheetUrl: "x.webp" };
  const view = render(
    <BotLookProvider>
      <Probe choice="mypet:x" />
    </BotLookProvider>,
  );
  expect(read(view).kind).toBe("sheet");
});
