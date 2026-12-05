import { beforeEach, expect, test, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async () => null,
    setItem: async () => {},
    removeItem: async () => {},
  },
}));

import { useAccountHostAnnouncementStore } from "./host-join-announcements";

beforeEach(() => useAccountHostAnnouncementStore.setState({ announcedByAccount: {} }));

test("announce records each identity once per account", () => {
  const { announce } = useAccountHostAnnouncementStore.getState();
  announce("user-a", '["srv_1","key"]');
  announce("user-a", '["srv_1","key"]');
  announce("user-a", '["srv_2","key"]');
  announce("user-b", '["srv_1","key"]');
  expect(useAccountHostAnnouncementStore.getState().announcedByAccount).toEqual({
    "user-a": ['["srv_1","key"]', '["srv_2","key"]'],
    "user-b": ['["srv_1","key"]'],
  });
});

test("clearAccount drops only that account's announcements", () => {
  const { announce, clearAccount } = useAccountHostAnnouncementStore.getState();
  announce("user-a", "a");
  announce("user-b", "b");
  clearAccount("user-a");
  expect(useAccountHostAnnouncementStore.getState().announcedByAccount).toEqual({
    "user-b": ["b"],
  });
});
