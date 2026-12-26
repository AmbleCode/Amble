import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import { describe, expect, test } from "vitest";
import { createDesktopInputRoute } from "./input-route";

const key = (name: string, down = true): StreamInputEvent => ({ kind: "key", key: name, down });
const move = (x: number): StreamInputEvent => ({ kind: "pointer", x, y: 1, space: "normalized" });
const button = (down: boolean): StreamInputEvent => ({
  kind: "pointer",
  x: 1,
  y: 1,
  down,
  button: "left",
  space: "normalized",
});

function fixture() {
  let time = 10_000;
  let open = false;
  const path: string[] = [];
  const send = createDesktopInputRoute({
    nowMs: () => time,
    direct: (event) => {
      if (!open) return false;
      path.push(`direct:${label(event)}`);
      return true;
    },
    relay: (event) => void path.push(`relay:${label(event)}`),
  });
  return {
    send,
    path,
    open: (value = true) => {
      open = value;
    },
    advance: (ms: number) => {
      time += ms;
    },
  };
}

function label(event: StreamInputEvent) {
  if (event.kind === "key") return `${event.key}${event.down === false ? "-up" : ""}`;
  if (event.kind === "pointer")
    return event.down === undefined ? `move${event.x}` : `button-${event.down ? "down" : "up"}`;
  return event.kind;
}

describe("desktop input route", () => {
  test("relays until the channel opens, and moves switch at once", () => {
    const f = fixture();
    f.send(move(1));
    f.open();
    f.send(move(2));
    f.send(key("a"));
    expect(f.path).toEqual(["relay:move1", "direct:move2", "direct:a"]);
  });

  test("a relayed press keeps every later event on its path until released and settled", () => {
    const f = fixture();
    f.send(button(true));
    f.open();
    f.advance(2_000);
    f.send(move(2));
    f.send(button(false));
    f.send(key("a"));
    expect(f.path).toEqual(["relay:button-down", "relay:move2", "relay:button-up", "relay:a"]);
    f.send(key("a", false));
    f.advance(500);
    f.send(key("b"));
    expect(f.path.at(-1)).toBe("direct:b");
  });

  test("falls back when the channel closes, including the release of a direct press", () => {
    const f = fixture();
    f.open();
    f.send(button(true));
    f.open(false);
    f.send(button(false));
    expect(f.path).toEqual(["direct:button-down", "relay:button-up"]);
  });
});

describe("elevated input in the route", () => {
  test("an event the elevated hook takes goes no further; otherwise routing is unchanged", () => {
    const path: string[] = [];
    const taken: string[] = [];
    const send = createDesktopInputRoute({
      elevated: (event) => {
        const take = event.kind === "key" && event.key === "taken";
        if (take) taken.push(event.key);
        return take;
      },
      direct: () => false,
      relay: (event) => void path.push(event.kind === "key" ? event.key : event.kind),
    });
    send(key("taken"));
    send(key("a"));
    send(move(1));
    expect(taken).toEqual(["taken"]);
    expect(path).toEqual(["a", "pointer"]);
  });

  test("without the hook the route is exactly as before", () => {
    const path: string[] = [];
    const send = createDesktopInputRoute({
      direct: () => false,
      relay: (event) => void path.push(event.kind),
    });
    send(key("a"));
    expect(path).toEqual(["key"]);
  });
});

describe("desktop input route, pointer modes", () => {
  const relative: StreamInputEvent = { kind: "pointer-relative", dx: 1, dy: 1 };
  const relativeButton = (down: boolean): StreamInputEvent => ({
    kind: "pointer-relative",
    dx: 0,
    dy: 0,
    button: "left",
    down,
  });
  const pen = (phase: "hover" | "down" | "move" | "up"): StreamInputEvent => ({
    kind: "pen",
    phase,
    x: 1,
    y: 1,
    space: "normalized",
  });
  const touch = (phase: "down" | "move" | "up", id = 0): StreamInputEvent => ({
    kind: "touch",
    phase,
    id,
    x: 1,
    y: 1,
    space: "normalized",
  });
  const tag = (event: StreamInputEvent) => `${event.kind}`;

  function build() {
    let time = 10_000;
    let open = false;
    const path: string[] = [];
    const send = createDesktopInputRoute({
      nowMs: () => time,
      direct: (event) => {
        if (!open) return false;
        path.push(`direct:${tag(event)}`);
        return true;
      },
      relay: (event) => void path.push(`relay:${tag(event)}`),
    });
    return {
      send,
      path,
      open: () => {
        open = true;
      },
      advance: (ms: number) => {
        time += ms;
      },
    };
  }

  test("relative motion, pen hover and touch moves switch to the faster path at once", () => {
    const f = build();
    f.send(relative);
    f.open();
    f.send(relative);
    f.send(pen("hover"));
    f.send(touch("move"));
    expect(f.path).toEqual([
      "relay:pointer-relative",
      "direct:pointer-relative",
      "direct:pen",
      "direct:touch",
    ]);
  });

  test("a relayed relative button keeps its release on the same path", () => {
    const f = build();
    f.send(relativeButton(true));
    f.open();
    f.advance(2_000);
    f.send(relativeButton(false));
    expect(f.path).toEqual(["relay:pointer-relative", "relay:pointer-relative"]);
  });

  test("a relayed pen press and each relayed touch contact keep their lifts on the relay", () => {
    const f = build();
    f.send(pen("down"));
    f.send(touch("down", 3));
    f.open();
    f.advance(2_000);
    f.send(touch("move", 3));
    f.send(pen("up"));
    f.send(touch("up", 3));
    expect(f.path).toEqual(["relay:pen", "relay:touch", "relay:touch", "relay:pen", "relay:touch"]);
    f.advance(500);
    f.send(pen("hover"));
    expect(f.path.at(-1)).toBe("direct:pen");
  });
});
