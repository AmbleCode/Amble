import { describe, expect, it, vi } from "vitest";
import { bindNativeNotificationResponses, type NativeNotificationResponse } from "./binding";
import * as fdroidNotifications from "@/fdroid/expo-notifications";

interface Response extends NativeNotificationResponse {
  chat: string;
}
const response = (chat = "old-chat", date = 1, actionIdentifier = "default"): Response => ({
  notification: { date, request: { identifier: "notice" } },
  actionIdentifier,
  chat,
});

function nativeBridge() {
  let cached: Response | null = null;
  let listener: ((value: Response) => void) | null = null;
  return {
    get cached() {
      return cached;
    },
    set cached(value: Response | null) {
      cached = value;
    },
    subscribe: (receive: (value: Response) => void) => {
      listener = receive;
      return {
        remove: vi.fn(() => {
          listener = null;
        }),
      };
    },
    readInitial: async () => cached,
    peekLast: () => cached,
    clearLast: vi.fn(() => {
      cached = null;
    }),
    emit: (value: Response) => {
      cached = value;
      listener?.(value);
    },
  };
}

describe("native notification response consumption", () => {
  it("does not replay a handled tap over the selected chat after its native router restarts", async () => {
    const bridge = nativeBridge();
    let selected = "initial-chat";
    const handle = vi.fn((value: Response) => {
      selected = value.chat;
    });
    let dispose = bindNativeNotificationResponses({ ...bridge, handle, onError: vi.fn() });
    await Promise.resolve();
    bridge.emit(response());
    expect(selected).toBe("old-chat");
    selected = "chosen-chat";
    dispose();
    dispose = bindNativeNotificationResponses({ ...bridge, handle, onError: vi.fn() });
    await Promise.resolve();
    expect(selected).toBe("chosen-chat");
    expect(handle).toHaveBeenCalledOnce();
    dispose();
  });

  it("handles a fresh startup tap once and clears its native receipt", async () => {
    const bridge = nativeBridge();
    bridge.cached = response();
    const handle = vi.fn();
    const dispose = bindNativeNotificationResponses({ ...bridge, handle, onError: vi.fn() });
    await Promise.resolve();
    expect(handle).toHaveBeenCalledOnce();
    expect(bridge.cached).toBeNull();
    dispose();
  });

  it("deduplicates live delivery and the startup snapshot of the same tap", async () => {
    const bridge = nativeBridge();
    const tap = response();
    const handle = vi.fn();
    const dispose = bindNativeNotificationResponses({
      ...bridge,
      readInitial: async () => tap,
      handle,
      onError: vi.fn(),
    });
    bridge.emit(tap);
    await Promise.resolve();
    expect(handle).toHaveBeenCalledOnce();
    expect(bridge.cached).toBeNull();
    dispose();
  });

  it("does not let a delayed startup snapshot override a newer live response", async () => {
    const bridge = nativeBridge();
    let resolve!: (value: Response) => void;
    const handle = vi.fn();
    const dispose = bindNativeNotificationResponses({
      ...bridge,
      readInitial: () =>
        new Promise<Response>((yes) => {
          resolve = yes;
        }),
      handle,
      onError: vi.fn(),
    });
    bridge.emit(response("new-chat", 2));
    resolve(response("old-chat", 1));
    await Promise.resolve();
    expect(handle).toHaveBeenCalledOnce();
    expect(handle.mock.calls[0][0].chat).toBe("new-chat");
    dispose();
  });

  it("does not clear a newer response whose event has not arrived yet", async () => {
    const bridge = nativeBridge();
    const old = response();
    const newer = response("new-chat", 2);
    const dispose = bindNativeNotificationResponses({
      ...bridge,
      readInitial: async () => old,
      handle: () => {
        bridge.cached = newer;
      },
      onError: vi.fn(),
    });
    await Promise.resolve();
    expect(bridge.cached).toBe(newer);
    expect(bridge.clearLast).not.toHaveBeenCalled();
    dispose();
  });

  it("allows new deliveries sharing an identifier and distinct permission actions", async () => {
    const bridge = nativeBridge();
    const handle = vi.fn();
    const dispose = bindNativeNotificationResponses({ ...bridge, handle, onError: vi.fn() });
    await Promise.resolve();
    bridge.emit(response("first", 1));
    bridge.emit(response("second", 2));
    bridge.emit(response("second", 2, "approve"));
    bridge.emit(response("second", 2, "deny"));
    expect(handle).toHaveBeenCalledTimes(4);
    expect(bridge.cached).toBeNull();
    dispose();
  });

  it("does not replay a permission action after its router restarts", async () => {
    const bridge = nativeBridge();
    const respondToPermission = vi.fn();
    let dispose = bindNativeNotificationResponses({
      ...bridge,
      handle: respondToPermission,
      onError: vi.fn(),
    });
    await Promise.resolve();
    bridge.emit(response("permission-chat", 1, "approve"));
    dispose();
    dispose = bindNativeNotificationResponses({
      ...bridge,
      handle: respondToPermission,
      onError: vi.fn(),
    });
    await Promise.resolve();
    expect(respondToPermission).toHaveBeenCalledOnce();
    dispose();
  });

  it("retires late startup responses and permission fallbacks on disposal", async () => {
    const bridge = nativeBridge();
    let resolve!: (value: Response) => void;
    let isCurrent!: () => boolean;
    const handle = vi.fn((_response: Response, current: () => boolean) => {
      isCurrent = current;
    });
    const dispose = bindNativeNotificationResponses({
      ...bridge,
      readInitial: () =>
        new Promise<Response>((yes) => {
          resolve = yes;
        }),
      handle,
      onError: vi.fn(),
    });
    bridge.emit(response());
    expect(isCurrent()).toBe(true);
    dispose();
    expect(isCurrent()).toBe(false);
    resolve(response("late"));
    await Promise.resolve();
    expect(handle).toHaveBeenCalledOnce();
  });

  it("a newer response invalidates an older permission fallback", async () => {
    const bridge = nativeBridge();
    let firstCurrent!: () => boolean;
    const dispose = bindNativeNotificationResponses({
      ...bridge,
      handle: (_response, current) => {
        firstCurrent ??= current;
      },
      onError: vi.fn(),
    });
    await Promise.resolve();
    bridge.emit(response("first"));
    expect(firstCurrent()).toBe(true);
    bridge.emit(response("second", 2));
    expect(firstCurrent()).toBe(false);
    dispose();
  });

  it("retains a startup receipt when its handler throws", async () => {
    const bridge = nativeBridge();
    const tap = response();
    bridge.cached = tap;
    const onError = vi.fn();
    const dispose = bindNativeNotificationResponses({
      ...bridge,
      handle: () => {
        throw new Error("navigation unavailable");
      },
      onError,
    });
    await Promise.resolve();
    expect(bridge.cached).toBe(tap);
    expect(onError).toHaveBeenCalledWith("NOTIFICATION_RESPONSE_HANDLE_UNAVAILABLE");
    dispose();
  });

  it("reports native clear failure without replaying within the mounted owner", async () => {
    const bridge = nativeBridge();
    const handle = vi.fn();
    const onError = vi.fn();
    const dispose = bindNativeNotificationResponses({
      ...bridge,
      clearLast: () => {
        throw new Error("native unavailable");
      },
      handle,
      onError,
    });
    await Promise.resolve();
    bridge.emit(response());
    bridge.emit(response());
    expect(handle).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenCalledWith("NOTIFICATION_RESPONSE_CLEAR_UNAVAILABLE");
    dispose();
  });

  it("reports startup read failure without navigating", async () => {
    const bridge = nativeBridge();
    const handle = vi.fn();
    const onError = vi.fn();
    const dispose = bindNativeNotificationResponses({
      ...bridge,
      readInitial: async () => {
        throw new Error("native unavailable");
      },
      handle,
      onError,
    });
    await Promise.resolve();
    expect(handle).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith("NOTIFICATION_RESPONSE_READ_UNAVAILABLE");
    dispose();
  });

  it("reports a failed cache read after handling without throwing or clearing", async () => {
    const bridge = nativeBridge();
    const handle = vi.fn();
    const onError = vi.fn();
    const dispose = bindNativeNotificationResponses({
      ...bridge,
      peekLast: () => {
        throw new Error("native unavailable");
      },
      handle,
      onError,
    });
    await Promise.resolve();
    bridge.emit(response());
    expect(handle).toHaveBeenCalledOnce();
    expect(bridge.clearLast).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith("NOTIFICATION_RESPONSE_READ_UNAVAILABLE");
    dispose();
  });

  it("retains the notification-free F-Droid adapter", async () => {
    const handle = vi.fn();
    const onError = vi.fn();
    const dispose = bindNativeNotificationResponses({
      subscribe: fdroidNotifications.addNotificationResponseReceivedListener,
      readInitial: fdroidNotifications.getLastNotificationResponseAsync,
      peekLast: fdroidNotifications.getLastNotificationResponse,
      clearLast: fdroidNotifications.clearLastNotificationResponse,
      handle,
      onError,
    });
    await Promise.resolve();
    expect(handle).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    dispose();
  });
});
