import { afterEach, expect, test, vi } from "vitest";
import {
  createPreviewAuthLauncher,
  finishBrowserAuthReturn,
  parsePreviewAuthReturn,
} from "./web-launcher";
const id = "a".repeat(32),
  origin = "https://app.lyrestudio.net";
class Channel extends EventTarget {
  static channels: Channel[] = [];
  postMessage = vi.fn();
  close = vi.fn();
  constructor(readonly name: string) {
    super();
    Channel.channels.push(this);
  }
}
afterEach(() => {
  vi.unstubAllGlobals();
  Channel.channels = [];
});
test("exact web and device returns reject alternate paths, parameters and schemes", () => {
  expect(parsePreviewAuthReturn(`${origin}/preview-auth/return#attempt=${id}`, origin)).toBe(id);
  expect(parsePreviewAuthReturn(`amble://preview-auth/return?attempt=${id}`)).toBe(id);
  for (const value of [
    `${origin}/preview-auth/return?extra=1#attempt=${id}`,
    `${origin}/preview-auth/return/#attempt=${id}`,
    `https://user:pass@app.lyrestudio.net/preview-auth/return#attempt=${id}`,
    `https://other.example.com/preview-auth/return#attempt=${id}`,
    `${origin}/preview-auth/return#attempt=${id}&code=secret`,
  ])
    expect(parsePreviewAuthReturn(value, origin)).toBeNull();
  for (const value of [
    `amble://preview-auth/return?attempt=${id}&code=secret`,
    `amble://preview-auth/return?attempt=${id}#extra`,
    `file:///preview-auth/return?attempt=${id}`,
  ])
    expect(parsePreviewAuthReturn(value)).toBeNull();
});
test("gesture opens synchronously, removes opener before navigation and accepts only exact live channel signal", () => {
  vi.stubGlobal("BroadcastChannel", Channel);
  const actions: string[] = [];
  const popup = {
    set opener(_value: null) {
      actions.push("isolate");
    },
    location: { replace: vi.fn((_url: string) => actions.push("navigate")) },
  };
  const browser = {
    location: { origin },
    open: vi.fn(() => {
      actions.push("open");
      return popup;
    }),
  };
  const returned = vi.fn();
  const launch = createPreviewAuthLauncher({ control: vi.fn() }, browser as never).prepare(
    id,
    returned,
  );
  launch.start("https://auth.example.com/start?request=public");
  expect(actions).toEqual(["open", "isolate", "navigate"]);
  expect(
    new URL(popup.location.replace.mock.calls[0]?.[0] ?? "").searchParams.get("amble_return"),
  ).toBe(`${origin}/preview-auth/return#attempt=${id}`);
  Channel.channels[0]!.dispatchEvent(
    new MessageEvent("message", { data: { attemptId: id, code: "secret" } }),
  );
  expect(returned).not.toHaveBeenCalled();
  Channel.channels[0]!.dispatchEvent(new MessageEvent("message", { data: { attemptId: id } }));
  expect(returned).toHaveBeenCalledTimes(1);
  launch.close();
  Channel.channels[0]!.dispatchEvent(new MessageEvent("message", { data: { attemptId: id } }));
  expect(returned).toHaveBeenCalledTimes(1);
});
test("blocked creation is an explicit failure and return strips fragment immediately", () => {
  vi.stubGlobal("BroadcastChannel", Channel);
  const launch = createPreviewAuthLauncher({ control: vi.fn() }, {
    location: { origin },
    open: () => null,
  } as never).prepare(id, vi.fn());
  expect(() => launch.start("https://auth.example.com/start")).toThrow(
    "PREVIEW_AUTH_BROWSER_BLOCKED",
  );
  launch.close();
  const history = { replaceState: vi.fn() };
  expect(
    finishBrowserAuthReturn(
      { href: `${origin}/preview-auth/return#attempt=${id}`, origin } as Location,
      history as never,
      Channel as never,
    ),
  ).toBe(true);
  expect(history.replaceState).toHaveBeenCalledWith(null, "", "/preview-auth/return");
  expect(Channel.channels.at(-1)!.postMessage).toHaveBeenCalledWith({ attemptId: id });
});
