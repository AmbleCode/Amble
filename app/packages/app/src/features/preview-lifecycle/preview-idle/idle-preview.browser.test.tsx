import React, { act, useCallback, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { RetainedPanel } from "@/components/retained-panel";
import { IdlePreview } from "./idle-preview";
import { usePreviewActivity } from "./activity";
import { PREVIEW_IDLE_TIMEOUT_MS, PREVIEW_RELAY_IDLE_TIMEOUT_MS } from "./controller";

/** A computer whose owner chose two hours for Local previews. */
const TWO_HOURS_LOCAL = { localMinutes: 120, relayMinutes: 30 } as const;

let root: Root | null;
let container: HTMLDivElement;
afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = null;
  container?.remove();
  vi.useRealTimers();
});

async function mount(children: React.ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(children));
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
}

// Fake timers are installed before opening so the shipped lifetime owns the test clock.
async function open(children: React.ReactNode) {
  await mount(null);
  await act(async () => root?.render(children));
}
async function advance(ms: number) {
  await act(async () => vi.advanceTimersByTime(ms));
}

function NativeInputProbe() {
  const activity = usePreviewActivity();
  return (
    <button type="button" data-testid="native-input" onClick={activity}>
      Forward native input
    </button>
  );
}

test("closing the preview unmounts its local viewer at two hours and leaves other work mounted", async () => {
  const dispose = vi.fn();
  function Viewer() {
    React.useEffect(() => () => dispose(), []);
    return <div>App preview</div>;
  }
  function Surface() {
    const [visible, setVisible] = useState(true);
    const close = useCallback(() => setVisible(false), []);
    return (
      <>
        <textarea aria-label="Agent draft" defaultValue="Keep this draft" />
        {visible && (
          <IdlePreview
            idleSettings={TWO_HOURS_LOCAL}
            inactivityRoute="local"
            identity="app"
            onIdle={close}
          >
            <Viewer />
          </IdlePreview>
        )}
      </>
    );
  }
  await open(<Surface />);
  await advance(5 * 60_000);
  expect(dispose).not.toHaveBeenCalled();
  await advance(115 * 60_000 - 1);
  expect(dispose).not.toHaveBeenCalled();
  await advance(1);
  expect(dispose).toHaveBeenCalledTimes(1);
  expect(container.querySelector("textarea")?.value).toBe("Keep this draft");
});

test("pointer, wheel, keyboard and forwarded native input extend only their own preview", async () => {
  const first = vi.fn();
  const second = vi.fn();
  await open(
    <>
      <IdlePreview
        idleSettings={TWO_HOURS_LOCAL}
        inactivityRoute="local"
        identity="first"
        onIdle={first}
      >
        <NativeInputProbe />
      </IdlePreview>
      <IdlePreview
        idleSettings={TWO_HOURS_LOCAL}
        inactivityRoute="local"
        identity="second"
        onIdle={second}
      >
        <input aria-label="Second preview" />
      </IdlePreview>
    </>,
  );
  await advance(PREVIEW_IDLE_TIMEOUT_MS * 0.4);
  const button = container.querySelector("button")!;
  for (const event of [
    new PointerEvent("pointermove", { bubbles: true }),
    new WheelEvent("wheel", { bubbles: true }),
    new KeyboardEvent("keydown", { bubbles: true, key: "a" }),
  ])
    button.dispatchEvent(event);
  await advance(PREVIEW_IDLE_TIMEOUT_MS * 0.4);
  button.click();
  await advance(PREVIEW_IDLE_TIMEOUT_MS * 0.2);
  expect(second).toHaveBeenCalledTimes(1);
  expect(first).not.toHaveBeenCalled();
  await advance(PREVIEW_IDLE_TIMEOUT_MS * 0.8);
  expect(first).toHaveBeenCalledTimes(1);
});

test("hidden retained previews still expire and refuse hidden activity", async () => {
  const close = vi.fn();
  await open(
    <RetainedPanel active={false}>
      <IdlePreview
        idleSettings={TWO_HOURS_LOCAL}
        inactivityRoute="local"
        identity="hidden"
        onIdle={close}
      >
        <button type="button">Hidden</button>
      </IdlePreview>
    </RetainedPanel>,
  );
  await advance(PREVIEW_IDLE_TIMEOUT_MS * 0.8);
  container
    .querySelector("button")!
    .dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  await advance(PREVIEW_IDLE_TIMEOUT_MS * 0.2);
  expect(close).toHaveBeenCalledTimes(1);
});

test("isolated-frame activity is accepted only from that preview's iframe", async () => {
  const close = vi.fn();
  await open(
    <IdlePreview
      idleSettings={TWO_HOURS_LOCAL}
      inactivityRoute="local"
      identity="pdf"
      onIdle={close}
    >
      <iframe title="PDF" sandbox="allow-scripts" />
    </IdlePreview>,
  );
  const frame = container.querySelector("iframe")!;
  await advance(PREVIEW_IDLE_TIMEOUT_MS * 0.4);
  window.dispatchEvent(
    new MessageEvent("message", {
      data: { type: "lyre.preview.activity" },
      source: frame.contentWindow,
    }),
  );
  await advance(PREVIEW_IDLE_TIMEOUT_MS * 0.4);
  window.dispatchEvent(
    new MessageEvent("message", { data: { type: "lyre.preview.activity" }, source: window }),
  );
  await advance(PREVIEW_IDLE_TIMEOUT_MS * 0.2);
  expect(close).not.toHaveBeenCalled();
  await advance(PREVIEW_IDLE_TIMEOUT_MS * 0.4);
  expect(close).toHaveBeenCalledTimes(1);
});

test("changing the selected preview cancels its old timer and polling does not extend the new one", async () => {
  const old = vi.fn();
  const next = vi.fn();
  await open(
    <IdlePreview idleSettings={TWO_HOURS_LOCAL} inactivityRoute="local" identity="old" onIdle={old}>
      <div>Old</div>
    </IdlePreview>,
  );
  await advance(PREVIEW_IDLE_TIMEOUT_MS * 0.8);
  await act(async () =>
    root?.render(
      <IdlePreview
        idleSettings={TWO_HOURS_LOCAL}
        inactivityRoute="local"
        identity="new"
        onIdle={next}
      >
        <div>New</div>
      </IdlePreview>,
    ),
  );
  await advance(PREVIEW_IDLE_TIMEOUT_MS * 0.2);
  expect(old).not.toHaveBeenCalled();
  await act(async () =>
    root?.render(
      <IdlePreview
        idleSettings={TWO_HOURS_LOCAL}
        inactivityRoute="local"
        identity="new"
        onIdle={next}
      >
        <div>Fresh status</div>
      </IdlePreview>,
    ),
  );
  await advance(PREVIEW_IDLE_TIMEOUT_MS * 0.8);
  expect(next).toHaveBeenCalledTimes(1);
});

test("unmount cancels callbacks and removes external interaction subscriptions", async () => {
  const close = vi.fn();
  const unsubscribe = vi.fn();
  const subscribe = vi.fn(() => unsubscribe);
  await open(
    <IdlePreview
      idleSettings={TWO_HOURS_LOCAL}
      inactivityRoute="local"
      identity="viewer"
      onIdle={close}
      subscribeActivity={subscribe}
    >
      <div>Viewer</div>
    </IdlePreview>,
  );
  expect(subscribe).toHaveBeenCalledTimes(1);
  await act(async () => root?.unmount());
  root = null;
  await advance(PREVIEW_IDLE_TIMEOUT_MS);
  expect(unsubscribe).toHaveBeenCalledTimes(1);
  expect(close).not.toHaveBeenCalled();
});

test.each([undefined, "local", "relay"] as const)(
  "%s viewers close at their route-specific inactivity deadline",
  async (route) => {
    const close = vi.fn();
    await open(
      <IdlePreview
        idleSettings={TWO_HOURS_LOCAL}
        identity="app"
        inactivityRoute={route}
        onIdle={close}
      >
        <textarea defaultValue="preserved" />
      </IdlePreview>,
    );
    const timeout = route === "relay" ? PREVIEW_RELAY_IDLE_TIMEOUT_MS : PREVIEW_IDLE_TIMEOUT_MS;
    await advance(timeout - 1);
    expect(close).not.toHaveBeenCalled();
    await advance(1);
    expect(close).toHaveBeenCalledOnce();
  },
);

test("Local, Relay and unresolved reconnect retain the same viewer deadline", async () => {
  const close = vi.fn();
  const frame = (route?: "local" | "relay") => (
    <IdlePreview
      idleSettings={TWO_HOURS_LOCAL}
      identity="same-owner"
      inactivityRoute={route}
      onIdle={close}
    >
      <span>App</span>
    </IdlePreview>
  );
  await open(frame("local"));
  await advance(10 * 60_000);
  await act(async () => root?.render(frame("relay")));
  await advance(PREVIEW_RELAY_IDLE_TIMEOUT_MS - 10 * 60_000 - 1000);
  await act(async () => root?.render(frame()));
  await advance(1000);
  expect(close).toHaveBeenCalledOnce();
});

test.each([undefined, "local"] as const)(
  "route classification from %s preserves the real iframe, draft and deadline",
  async (initialRoute) => {
    const opened = vi.fn(),
      disposed = vi.fn(),
      expired = vi.fn();
    function Guest() {
      React.useEffect(() => {
        opened();
        return () => disposed();
      }, []);
      return (
        <>
          <iframe title="Retained guest" sandbox="allow-scripts" srcDoc="<p>Guest document</p>" />
          <textarea aria-label="Guest draft" defaultValue="Retain me" />
          <NativeInputProbe />
        </>
      );
    }
    function Surface({ route, enabled = true }: { route?: "local" | "relay"; enabled?: boolean }) {
      const [visible, setVisible] = useState(true);
      const close = useCallback(() => {
        expired();
        setVisible(false);
      }, []);
      return visible ? (
        <IdlePreview
          idleSettings={TWO_HOURS_LOCAL}
          identity="same-admitted-owner"
          inactivityRoute={route}
          enabled={enabled}
          onIdle={close}
        >
          <Guest />
        </IdlePreview>
      ) : (
        <div>Closed</div>
      );
    }
    await open(<Surface route={initialRoute} />);
    const guest = container.querySelector("iframe")!;
    const guestWindow = guest.contentWindow;
    const draft = container.querySelector("textarea")!;
    draft.value = "Unsaved guest draft";
    const retained = () => {
      expect(container.querySelector("iframe")).toBe(guest);
      expect(guest.contentWindow).toBe(guestWindow);
      expect(container.querySelector("textarea")).toBe(draft);
      expect(draft.value).toBe("Unsaved guest draft");
      expect(opened).toHaveBeenCalledTimes(1);
      expect(disposed).not.toHaveBeenCalled();
      expect(expired).not.toHaveBeenCalled();
    };
    const update = async (route?: "local" | "relay", enabled = true) => {
      await act(async () => root?.render(<Surface route={route} enabled={enabled} />));
      retained();
    };
    await advance(5 * 60_000);
    await act(async () => container.querySelector("button")!.click());
    retained();
    await update("relay");
    await advance(5 * 60_000);
    retained();
    await update("local");
    await advance(5 * 60_000);
    retained();
    await update();
    await advance(5 * 60_000);
    retained();
    await update("relay", false);
    await advance(PREVIEW_IDLE_TIMEOUT_MS + 1000);
    retained();
    await update("relay"); // Explicitly re-enabling starts a fresh inactivity period.
    await advance(PREVIEW_RELAY_IDLE_TIMEOUT_MS - 1000);
    await update(); // Unresolved reconnect retains this owner's Relay deadline.
    await advance(999);
    retained();
    await advance(1);
    expect(expired).toHaveBeenCalledTimes(1);
    expect(opened).toHaveBeenCalledTimes(1);
    expect(disposed).toHaveBeenCalledTimes(1);
    expect(container.querySelector("iframe")).toBeNull();
  },
);

test("with nothing saved, a Local viewer is never closed for inactivity", async () => {
  const close = vi.fn();
  await open(
    <IdlePreview identity="app" inactivityRoute="local" onIdle={close}>
      <span>App</span>
    </IdlePreview>,
  );
  await advance(24 * 60 * 60_000);
  expect(close).not.toHaveBeenCalled();
});
