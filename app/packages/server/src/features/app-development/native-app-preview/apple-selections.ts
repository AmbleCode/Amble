import { createHash } from "node:crypto";
import {
  listIosSharedSchemes,
  type IosSelectionFileGateway,
  type IosSchemeSelection,
} from "./ios-selection.js";
import { inspectXcodeSchemePlatform } from "./xcode-project-metadata.js";
import { isTablet, type IosDestination } from "./ios-destinations.js";
import type { NativeProjectTarget } from "./types.js";

export interface ApplePreviewSelection {
  id: string;
  target: NativeProjectTarget;
  scheme: IosSchemeSelection;
  destination: IosDestination | null;
  simulatorPlatform: "ios" | "watchos";
  companion?: IosDestination;
  carPlay?: true;
}

function selection(
  target: NativeProjectTarget,
  scheme: IosSchemeSelection,
  destination: IosDestination | null,
  simulatorPlatform: "ios" | "watchos",
  companion?: IosDestination,
): ApplePreviewSelection {
  const binding = `${target.projectPath}\0${scheme.scheme}\0${destination?.id ?? "unavailable"}`;
  const id = `${simulatorPlatform}_${createHash("sha256")
    .update(
      binding + (simulatorPlatform === "watchos" ? `\0${companion?.id ?? "unavailable"}` : ""),
    )
    .digest("hex")
    .slice(0, 24)}`;
  return { id, target, scheme, destination, simulatorPlatform, companion };
}

export async function listApplePreviewSelections(input: {
  projectRoot: string;
  targets: NativeProjectTarget[];
  gateway: IosSelectionFileGateway;
  includeWatchos: boolean;
  includeCarPlay?: boolean;
  destinations: IosDestination[];
  watchDestinations: IosDestination[];
}): Promise<ApplePreviewSelection[]> {
  const found: Array<{ target: NativeProjectTarget; scheme: IosSchemeSelection }> = [];
  for (const target of input.targets) {
    const schemes = await listIosSharedSchemes(input.gateway, {
      projectRoot: input.projectRoot,
      projectPath: target.projectPath,
      configuration: "Debug",
    });
    for (const scheme of schemes) found.push({ target, scheme });
  }
  // iPads are listed after iPhones and are the first to go when the 32-entry list runs short.
  const phones = input.destinations.filter((item) => !isTablet(item.deviceType));
  const perScheme = Math.max(phones.length, Math.floor(32 / Math.max(1, found.length)));
  const selections: ApplePreviewSelection[] = [];
  for (const { target, scheme } of found) {
    const family = input.includeWatchos
      ? await inspectXcodeSchemePlatform(input.gateway, input.projectRoot, scheme)
      : undefined;
    const simulatorPlatform = family === "watchos" ? "watchos" : "ios";
    const choices =
      simulatorPlatform === "watchos"
        ? input.watchDestinations
        : input.destinations.slice(0, perScheme);
    const companion = simulatorPlatform === "watchos" ? phones[0] : undefined;
    for (const destination of choices.length ? choices : [null]) {
      if (selections.length >= 32) throw new Error("NATIVE_IOS_SELECTION_AMBIGUOUS");
      selections.push(selection(target, scheme, destination, simulatorPlatform, companion));
    }
  }
  // One CarPlay entry per iPhone scheme, on the newest phone, while the list has room.
  if (input.includeCarPlay && phones[0]) {
    for (const { target, scheme, simulatorPlatform } of selections.slice()) {
      if (simulatorPlatform !== "ios" || selections.length >= 32) continue;
      const entry = selection(target, scheme, phones[0], "ios");
      const id = `${entry.id}_carplay`;
      if (!selections.some((existing) => existing.id === id))
        selections.push({ ...entry, id, carPlay: true });
    }
  }
  return selections;
}
