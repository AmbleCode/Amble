/** @vitest-environment jsdom */
import { afterEach, expect, test } from "vitest";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { parseWorkspacePairDragData, useWorkspacePairStore } from "./workspace-pair-store";

afterEach(async () => {
  useWorkspacePairStore.getState().closeBeside();
  useWorkspacePairStore.getState().resize(0.5);
  await AsyncStorage.removeItem("workspace-pair-state");
});

test("restores existing saved pairs at half width and retains resized proportions after reopening", async () => {
  const secondary = { serverId: "host-b", workspaceId: "workspace-b" };
  await AsyncStorage.setItem(
    "workspace-pair-state",
    JSON.stringify({
      version: 1,
      state: { secondary, secondarySide: "left" },
    }),
  );
  await useWorkspacePairStore.persist.rehydrate();
  expect(useWorkspacePairStore.getState()).toMatchObject({ secondary, leftFraction: 0.5 });
  useWorkspacePairStore.getState().resize(0.65);
  useWorkspacePairStore.getState().closeBeside();
  useWorkspacePairStore.getState().openBeside(secondary, "right");
  await useWorkspacePairStore.persist.rehydrate();
  expect(useWorkspacePairStore.getState()).toMatchObject({ secondary, leftFraction: 0.65 });
});

test("an invalid saved width does not discard the beside workspace", async () => {
  const secondary = { serverId: "host-b", workspaceId: "workspace-b" };
  await AsyncStorage.setItem(
    "workspace-pair-state",
    JSON.stringify({
      version: 1,
      state: { secondary, secondarySide: "right", leftFraction: "bad" },
    }),
  );
  await useWorkspacePairStore.persist.rehydrate();
  expect(useWorkspacePairStore.getState()).toMatchObject({ secondary, leftFraction: 0.5 });
});

test("opens another host-qualified workspace beside without replacing the primary route", async () => {
  const selection = { serverId: "host-b", workspaceId: "workspace-b" };
  useWorkspacePairStore.getState().openBeside(selection, "left");
  expect(useWorkspacePairStore.getState()).toMatchObject({
    secondary: selection,
    secondarySide: "left",
    focusedSide: "secondary",
  });
  useWorkspacePairStore.getState().focus("primary");
  expect(useWorkspacePairStore.getState().secondary).toEqual(selection);
  useWorkspacePairStore.getState().closeBeside();
  expect(useWorkspacePairStore.getState()).toMatchObject({
    secondary: null,
    focusedSide: "primary",
  });
});

test("accepts only bounded workspace identities from a drag", () => {
  expect(parseWorkspacePairDragData('{"serverId":"host","workspaceId":"workspace"}')).toEqual({
    serverId: "host",
    workspaceId: "workspace",
  });
  expect(
    parseWorkspacePairDragData('{"serverId":"host","workspaceId":"workspace","admin":true}'),
  ).toBeNull();
  expect(parseWorkspacePairDragData("not json")).toBeNull();
  expect(parseWorkspacePairDragData("x".repeat(1201))).toBeNull();
});
