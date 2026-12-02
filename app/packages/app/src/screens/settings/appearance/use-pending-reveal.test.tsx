/** @vitest-environment jsdom */
import React, { useEffect } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { usePendingReveal } from "./use-pending-reveal";

interface Api {
  request: (testID: string, requestId?: number) => void;
}

const apiRef: { current: Api | null } = { current: null };
function handleReady(api: Api) {
  apiRef.current = api;
}
const notMeasured = () => null;
const measuredAt100 = () => 100;
const stablePerform = () => true;
const stableAcknowledge = () => {};

function Probe({
  isFocused,
  liveIntentId,
  resolveOffset,
  performReveal,
  onAcknowledge,
}: {
  isFocused: boolean;
  liveIntentId: number | undefined;
  resolveOffset: (testID: string) => number | null;
  performReveal: (testID: string, offset: number) => boolean;
  onAcknowledge: (requestId: number) => void;
}) {
  const pendingReveal = usePendingReveal({
    isFocused,
    liveIntentId,
    resolveOffset,
    performReveal,
    onAcknowledge,
  });
  handleReady(pendingReveal);
  return null;
}

afterEach(cleanup);

test("a search request applies on late measurement and acknowledges after apply", () => {
  const performReveal = vi.fn(() => true);
  const onAcknowledge = vi.fn();
  const { rerender } = render(
    <Probe
      isFocused
      liveIntentId={7}
      resolveOffset={notMeasured}
      performReveal={performReveal}
      onAcknowledge={onAcknowledge}
    />,
  );
  act(() => apiRef.current?.request("settings-appearance-fonts", 7));
  expect(performReveal).not.toHaveBeenCalled();
  expect(onAcknowledge).not.toHaveBeenCalled();

  // Late measurement arrives (a new callback identity, as the component produces).
  rerender(
    <Probe
      isFocused
      liveIntentId={7}
      resolveOffset={measuredAt100}
      performReveal={performReveal}
      onAcknowledge={onAcknowledge}
    />,
  );
  expect(performReveal).toHaveBeenCalledWith("settings-appearance-fonts", 100);
  expect(onAcknowledge).toHaveBeenCalledWith(7);
});

test("a newer request supersedes an older pending search before it applies", () => {
  const performReveal = vi.fn(() => true);
  const onAcknowledge = vi.fn();
  const { rerender } = render(
    <Probe
      isFocused
      liveIntentId={7}
      resolveOffset={notMeasured}
      performReveal={performReveal}
      onAcknowledge={onAcknowledge}
    />,
  );
  act(() => apiRef.current?.request("settings-appearance-fonts", 7));
  rerender(
    <Probe
      isFocused
      liveIntentId={8}
      resolveOffset={measuredAt100}
      performReveal={performReveal}
      onAcknowledge={onAcknowledge}
    />,
  );
  expect(performReveal).not.toHaveBeenCalled();
  expect(onAcknowledge).not.toHaveBeenCalled();
});

test("explicit navigation clearing the live request cancels the pending search", () => {
  const performReveal = vi.fn(() => true);
  const onAcknowledge = vi.fn();
  const { rerender } = render(
    <Probe
      isFocused
      liveIntentId={7}
      resolveOffset={notMeasured}
      performReveal={performReveal}
      onAcknowledge={onAcknowledge}
    />,
  );
  act(() => apiRef.current?.request("settings-appearance-fonts", 7));
  rerender(
    <Probe
      isFocused
      liveIntentId={undefined}
      resolveOffset={measuredAt100}
      performReveal={performReveal}
      onAcknowledge={onAcknowledge}
    />,
  );
  expect(performReveal).not.toHaveBeenCalled();
  expect(onAcknowledge).not.toHaveBeenCalled();
});

test("an ordinary chip action (no request id) still applies", () => {
  const performReveal = vi.fn(() => true);
  const onAcknowledge = vi.fn();
  const { rerender } = render(
    <Probe
      isFocused
      liveIntentId={undefined}
      resolveOffset={notMeasured}
      performReveal={performReveal}
      onAcknowledge={onAcknowledge}
    />,
  );
  act(() => apiRef.current?.request("settings-appearance-fonts"));
  rerender(
    <Probe
      isFocused
      liveIntentId={undefined}
      resolveOffset={measuredAt100}
      performReveal={performReveal}
      onAcknowledge={onAcknowledge}
    />,
  );
  expect(performReveal).toHaveBeenCalledWith("settings-appearance-fonts", 100);
  expect(onAcknowledge).not.toHaveBeenCalled();
});

test("blur cancels a queued reveal and releases the matching request", () => {
  const performReveal = vi.fn(() => true);
  const onAcknowledge = vi.fn();
  const { rerender } = render(
    <Probe
      isFocused
      liveIntentId={7}
      resolveOffset={notMeasured}
      performReveal={performReveal}
      onAcknowledge={onAcknowledge}
    />,
  );
  act(() => apiRef.current?.request("settings-appearance-fonts", 7));
  rerender(
    <Probe
      isFocused={false}
      liveIntentId={7}
      resolveOffset={measuredAt100}
      performReveal={performReveal}
      onAcknowledge={onAcknowledge}
    />,
  );
  expect(performReveal).not.toHaveBeenCalled();
  expect(onAcknowledge).toHaveBeenCalledWith(7);
});

test("a stable request callback does not re-enqueue on unrelated renders (StrictMode)", () => {
  const effectRuns: number[] = [];
  let requestIdentity: unknown;
  function IntegrationProbe() {
    const { request } = usePendingReveal({
      isFocused: true,
      liveIntentId: 7,
      resolveOffset: notMeasured,
      performReveal: stablePerform,
      onAcknowledge: stableAcknowledge,
    });
    requestIdentity = request;
    // Mirrors the Appearance consume effect: depend on the callback, not the
    // returned object, so an unchanged live intent does not re-enqueue per render.
    useEffect(() => {
      effectRuns.push(1);
      request("settings-appearance-fonts", 7);
    }, [request]);
    return null;
  }
  const view = render(
    <React.StrictMode>
      <IntegrationProbe />
    </React.StrictMode>,
  );
  const afterMount = effectRuns.length;
  expect(afterMount).toBeGreaterThan(0);
  view.rerender(
    <React.StrictMode>
      <IntegrationProbe />
    </React.StrictMode>,
  );
  view.rerender(
    <React.StrictMode>
      <IntegrationProbe />
    </React.StrictMode>,
  );
  // The effect does not re-run on unrelated renders, so no repeated enqueue.
  expect(effectRuns.length).toBe(afterMount);
  expect(requestIdentity).toBeDefined();
});
