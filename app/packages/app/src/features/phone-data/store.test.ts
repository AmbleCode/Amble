import { beforeEach, describe, expect, it, vi } from "vitest";
import { sharingFor, usePhoneDataStore } from "./store";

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
    state.setSuspended("mac", true);
    expect(sharingFor("mac").calendar).toBe("off");
    state.setSuspended("mac", false);
    expect(sharingFor("mac").calendar).toBe("read");
  });

  it("forgets everything shared with a computer that removed the add-on", () => {
    const state = usePhoneDataStore.getState();
    state.setSharing("mac", { placeRules: true });
    state.addRule({ id: "r", placeId: "p", event: "arrive", message: "m", serverId: "mac" });
    state.note({ at: 1, serverId: "mac", op: "location.current", ok: true });
    state.forgetComputer("mac");
    const after = usePhoneDataStore.getState();
    expect(after).toMatchObject({ sharing: {}, rules: [], activity: [] });
  });
});
