import { afterEach, describe, expect, test, vi } from "vitest";
import {
  recordDeviceError,
  resetErrorHistoryDeviceIdentity,
  resolveDeviceFields,
  setErrorHistoryDeviceIdentity,
} from "./record";
import { createErrorHistoryStore } from "./store";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));

afterEach(() => {
  resetErrorHistoryDeviceIdentity();
});

describe("recordDeviceError", () => {
  test("derives this-device fields when none are supplied", () => {
    const fields = resolveDeviceFields({ code: "CLIENT_UNHANDLED_ERROR" });
    expect(fields.deviceKind).toBe("app");
    expect(fields.deviceId).toBe("client:this-device");
    expect(fields.deviceLabel).toBe("This device");
  });

  test("uses the primed client identity", () => {
    setErrorHistoryDeviceIdentity({ clientId: "cid_123", label: "My Phone" });
    const fields = resolveDeviceFields({ code: "CLIENT_UNHANDLED_ERROR" });
    expect(fields.deviceId).toBe("client:cid_123");
    expect(fields.deviceLabel).toBe("My Phone");
  });

  test("derives host device fields from context", () => {
    const fields = resolveDeviceFields({
      code: "PREVIEW_LAUNCH_FAILED",
      deviceKind: "host",
      context: { serverId: "srv-1", hostLabel: "Studio Mac" },
    });
    expect(fields.deviceId).toBe("host:srv-1");
    expect(fields.deviceLabel).toBe("Studio Mac");
  });

  test("records through an injected store", async () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: async (key: string) => data.get(key) ?? null,
      setItem: async (key: string, value: string) => {
        data.set(key, value);
      },
      removeItem: async (key: string) => {
        data.delete(key);
      },
    };
    const store = createErrorHistoryStore(storage);
    await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
    const entry = recordDeviceError({ code: "CLIENT_FATAL_ERROR" }, store);
    expect(entry.code).toBe("CLIENT_FATAL_ERROR");
    expect(store.getState().entries).toHaveLength(1);
  });

  test("attaches an authorized connection id as the session context", async () => {
    const storage = {
      getItem: async () => null,
      setItem: async () => {},
      removeItem: async () => {},
    };
    const store = createErrorHistoryStore(storage);
    await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
    const entry = recordDeviceError(
      { code: "PREVIEW_LAUNCH_FAILED", connectionId: "conn-a" },
      store,
    );
    expect(entry.sessionId).toBe("conn-a");
  });

  test("keeps an explicit session id over the connection id", async () => {
    const storage = {
      getItem: async () => null,
      setItem: async () => {},
      removeItem: async () => {},
    };
    const store = createErrorHistoryStore(storage);
    await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
    const entry = recordDeviceError(
      { code: "PREVIEW_LAUNCH_FAILED", sessionId: "s1", connectionId: "conn-a" },
      store,
    );
    expect(entry.sessionId).toBe("s1");
  });
});
