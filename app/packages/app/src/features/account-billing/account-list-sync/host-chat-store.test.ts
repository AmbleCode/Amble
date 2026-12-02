import AsyncStorage from "@react-native-async-storage/async-storage";
import { expect, test } from "vitest";
import { useHostChatSyncStore } from "./host-chat-store";
import { hostChatChangeKey } from "./host-chat-sync";

test("an unsent close survives rehydration with its exact host, workspace and change id", async () => {
  await useHostChatSyncStore.persist.rehydrate();
  const change = {
    workspaceKey: "host:workspace",
    agentId: "a",
    visible: false,
    changeId: "offline-close",
  };
  const pending = { [hostChatChangeKey(change)]: change };
  useHostChatSyncStore.getState().savePending(pending);
  await Promise.resolve();
  const saved = await AsyncStorage.getItem("host-chat-visibility-pending");
  expect(saved).not.toBeNull();
  useHostChatSyncStore.getState().savePending({});
  await Promise.resolve();
  await AsyncStorage.setItem("host-chat-visibility-pending", saved!);
  await useHostChatSyncStore.persist.rehydrate();
  expect(useHostChatSyncStore.getState().pending).toEqual(pending);
});
