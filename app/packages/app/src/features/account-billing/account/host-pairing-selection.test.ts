import { beforeEach, expect, test, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async () => null,
    setItem: async () => {},
    removeItem: async () => {},
  },
}));

import { useAccountHostPairingStore } from "./host-pairing-selection";

beforeEach(() => useAccountHostPairingStore.setState({ selectedByAccount: {} }));

test("toggling adds and removes a server id for one account only", () => {
  const { toggle } = useAccountHostPairingStore.getState();
  toggle("user-a", "srv_1");
  toggle("user-a", "srv_2");
  toggle("user-b", "srv_3");
  expect(useAccountHostPairingStore.getState().selectedByAccount).toEqual({
    "user-a": ["srv_1", "srv_2"],
    "user-b": ["srv_3"],
  });
  useAccountHostPairingStore.getState().toggle("user-a", "srv_1");
  expect(useAccountHostPairingStore.getState().selectedByAccount["user-a"]).toEqual(["srv_2"]);
});

test("clearAccount drops only that account's selection", () => {
  const { toggle, clearAccount } = useAccountHostPairingStore.getState();
  toggle("user-a", "srv_1");
  toggle("user-b", "srv_2");
  clearAccount("user-a");
  expect(useAccountHostPairingStore.getState().selectedByAccount).toEqual({ "user-b": ["srv_2"] });
});
