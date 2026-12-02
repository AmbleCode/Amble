import { createHash } from "node:crypto";
import {
  WEAR_PROFILES,
  isWearSelection,
  type InstalledWearImage,
  type WearAvdImage,
} from "./wear-metadata.js";
import type { AndroidSelection, AndroidSelectionFilesystem } from "./android-selection.js";
import type {
  NativePreviewRequirement,
  NativePreviewTarget,
} from "@getpaseo/protocol/native-preview-control";
import type { NativeWorkspaceDriver } from "./workspace-host.js";

export interface WearPreviewChoice {
  id: string;
  selection: AndroidSelection;
  image?: WearAvdImage;
  label: string;
}
export async function inspectWearChoices(input: {
  root: string;
  selections: AndroidSelection[];
  filesystem: AndroidSelectionFilesystem;
  images: InstalledWearImage[];
}): Promise<{ phone: AndroidSelection[]; watches: WearPreviewChoice[] }> {
  const phone: AndroidSelection[] = [];
  const watches: WearPreviewChoice[] = [];
  const watchModules = new Map<string, boolean>();
  for (const selection of input.selections) {
    let watch = watchModules.get(selection.modulePath);
    if (watch === undefined) {
      watch = await isWearSelection(input.filesystem, input.root, selection);
      watchModules.set(selection.modulePath, watch);
    }
    if (!watch) {
      phone.push(selection);
      continue;
    }
    const installed = input.images[0];
    for (const profile of WEAR_PROFILES) {
      if (phone.length + watches.length >= 32) throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
      const id = `wearos_${createHash("sha256")
        .update(
          JSON.stringify([
            selection.projectPath,
            selection.modulePath,
            selection.variantName,
            selection.applicationId,
            installed?.platformId ?? "unavailable",
            installed?.abi ?? "unavailable",
            profile.id,
          ]),
        )
        .digest("hex")
        .slice(0, 24)}`;
      watches.push({
        id,
        selection,
        label:
          `Wear OS · ${selection.modulePath.replaceAll("\\", "/")} · ${selection.variantName} · ${profile.label}${installed ? ` · ${installed.platformId}` : ""}`.slice(
            0,
            256,
          ),
        ...(installed ? { image: { ...installed, deviceProfile: profile.id } } : {}),
      });
    }
  }
  if (phone.length + watches.length > 32) throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
  return { phone, watches };
}

export function wearTarget(choice: WearPreviewChoice): NativePreviewTarget {
  return {
    id: choice.id,
    platform: "wearos",
    label: choice.label,
    viewOnly: true,
    variants: [choice.selection.variantName],
    schemes: [],
  };
}
export function wearRequirements(
  common: NativePreviewRequirement[],
  available: boolean,
): NativePreviewRequirement[] {
  return [
    ...common
      .filter((item) => item.id !== "android-target")
      .map((item) =>
        Object.assign({}, item, { id: `wear-${item.id}`, platform: "wearos" as const }),
      ),
    {
      id: "wear-system-image",
      platform: "wearos",
      label: "Wear OS system image",
      status: available ? "ready" : "missing",
      detail: available
        ? "An installed Wear OS image matches this computer's CPU. Build and emulator compatibility still need validation."
        : "Install a matching Wear OS system image in Android Studio SDK Manager, then refresh. A phone image cannot run this preview.",
    },
  ];
}
export function wearViewOnly(
  running: Awaited<ReturnType<NativeWorkspaceDriver["launch"]>>,
): Awaited<ReturnType<NativeWorkspaceDriver["launch"]>> {
  return {
    ...running,
    viewOnly: true,
    input: async () => {
      throw new Error("NATIVE_TARGET_DENIED");
    },
  };
}
