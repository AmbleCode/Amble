import { beforeEach, describe, expect, it, vi } from "vitest";
import { askScreenActive, sharingFor, usePhoneDataStore } from "./store";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));

describe("phone data choices and the add-on", () => {
  beforeEach(() => {
    usePhoneDataStore.setState({
      sharing: {},
      suspended: {},
      rules: [],
      activity: [],
    });
  });

  it("shares nothing with a computer whose add-on is not running, and restores it after", () => {
    const state = usePhoneDataStore.getState();
    state.setSharing("mac", { calendar: "read" });
    state.setSharing("mac", { askAboutScreen: true });
    state.setSuspended("mac", true);
    expect(sharingFor("mac").calendar).toBe("off");
    expect(askScreenActive()).toBe(false);
    state.setSuspended("mac", false);
    expect(sharingFor("mac").calendar).toBe("read");
    expect(askScreenActive()).toBe(true);
  });

  it("allows screen alone and stops when the granting computer is removed", () => {
    const state = usePhoneDataStore.getState();
    state.setSharing("mac", { askAboutScreen: true });
    expect(askScreenActive()).toBe(true);
    state.setSharing("pc", { calendar: "read" });
    state.forgetComputer("mac");
    expect(askScreenActive()).toBe(false);
  });

  it("forgets everything shared with a computer that removed the add-on", () => {
    const state = usePhoneDataStore.getState();
    state.setSharing("mac", { placeRules: true });
    state.addRule({ id: "r", placeId: "p", event: "arrive", message: "m", serverId: "mac" });
    state.note({ at: 1, serverId: "mac", op: "location.current", ok: true });
    state.setSharing("mac", { askAboutScreen: true });
    state.forgetComputer("mac");
    const after = usePhoneDataStore.getState();
    expect(after).toMatchObject({ sharing: {}, rules: [], activity: [] });
  });
});
