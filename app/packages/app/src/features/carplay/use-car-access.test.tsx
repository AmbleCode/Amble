/**
 * @vitest-environment jsdom
 */
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCarAccess } from "./use-car-access";

const fixture = vi.hoisted(() => ({ probe: vi.fn(async () => true) }));
vi.mock("react-native", () => ({
  AppState: { addEventListener: () => ({ remove: () => undefined }) },
}));
vi.mock("@/features/account-billing/age-assurance", () => ({
  createBackgroundAgeProbe: () => fixture.probe,
}));

const locked = { connected: true, admitted: false, blocked: false };

describe("useCarAccess", () => {
  beforeEach(() => {
    fixture.probe.mockClear();
    fixture.probe.mockResolvedValue(true);
  });

  it("lets the background check stand in while the car is connected", async () => {
    const { result } = renderHook(() => useCarAccess(locked));
    await waitFor(() => expect(result.current).toBe(true));
  });

  it("stays shut when the background check does not pass", async () => {
    fixture.probe.mockResolvedValue(false);
    const { result } = renderHook(() => useCarAccess(locked));
    await waitFor(() => expect(fixture.probe).toHaveBeenCalled());
    expect(result.current).toBe(false);
  });

  it("never overrides a refusal and does not ask without a car", () => {
    expect(renderHook(() => useCarAccess({ ...locked, blocked: true })).result.current).toBe(false);
    expect(renderHook(() => useCarAccess({ ...locked, connected: false })).result.current).toBe(
      false,
    );
    expect(fixture.probe).not.toHaveBeenCalled();
  });

  it("drops the pass as soon as the gate refuses", async () => {
    const { result, rerender } = renderHook((input) => useCarAccess(input), {
      initialProps: locked,
    });
    await waitFor(() => expect(result.current).toBe(true));
    rerender({ ...locked, blocked: true });
    expect(result.current).toBe(false);
  });
});
