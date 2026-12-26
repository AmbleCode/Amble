// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BrowserAutomationBrowserIdSchema } from "@getpaseo/protocol/browser-automation/rpc-schemas";
import type { BrowserDevicePreset } from "@getpaseo/protocol/browser-automation/device-presets";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import {
  applyBrowserPatch,
  applyPreviewSizeChoice,
  BrowserIndexStateSchema,
  type BrowserIndexState,
  type BrowserRecord,
  type BrowserRecordPatch,
  type BrowserRoutingMode,
  type BrowserViewport,
  createBrowserRecord,
  createFixedBrowserViewport,
  normalizeBrowserIndexState,
  normalizeBrowserUrl,
  type PreviewSizeScope,
  removeBrowserFromIndex,
  resolveBrowserRoutingMode,
  sanitizeBrowsersForPersist,
  trimNonEmpty,
} from "./state";

export {
  createFixedBrowserViewport,
  previewSizeKey,
  rememberedPreviewSize,
  resolveBrowserRoutingMode,
  RESPONSIVE_BROWSER_VIEWPORT,
  type PreviewSizeScope,
  type RememberedPreviewSize,
  type BrowserRecord,
  type BrowserRoutingMode,
  type BrowserViewport,
} from "./state";

interface BrowserStoreState extends BrowserIndexState {
  createBrowser: (input?: {
    initialUrl?: string;
    profileId?: string;
    createdByAgentId?: string;
    routingMode?: BrowserRoutingMode;
    profileSlug?: string;
  }) => string;
  updateBrowser: (browserId: string, patch: BrowserRecordPatch) => void;
  restorePrivateBrowser: (input: { browserId: string; url: string; partition: string }) => void;
  /** A manual size ends device emulation, so the page never keeps a phone identity at desktop size. */
  setBrowserViewport: (browserId: string, viewport: BrowserViewport) => void;
  /** Sets the preset's size and records it as the emulated device; null clears emulation only. */
  setBrowserDevice: (browserId: string, device: BrowserDevicePreset | null) => void;
  /** Records a person's choice only; automation resizes use setBrowserViewport alone. */
  rememberPreviewSize: (
    scope: PreviewSizeScope,
    choice: { viewport: BrowserViewport; presetId?: string | null },
  ) => void;
  setBrowserRoutingMode: (browserId: string, routingMode: BrowserRoutingMode) => void;
  removeBrowser: (browserId: string) => void;
}

function createBrowserId(): string {
  let browserId: string;
  if (typeof globalThis.crypto?.randomUUID === "function") {
    browserId = globalThis.crypto.randomUUID();
  } else {
    const randomSuffix = Math.random().toString(16).slice(2) || "0";
    browserId = `${Date.now()}-${randomSuffix}`;
  }
  return BrowserAutomationBrowserIdSchema.parse(browserId);
}

export const useBrowserStore = create<BrowserStoreState>()(
  persist(
    (set) => ({
      browsersById: {},
      previewSizesByKey: {},
      createBrowser: (input) => {
        const browserId = createBrowserId();
        const record = createBrowserRecord({
          browserId,
          initialUrl: input?.initialUrl,
          routingMode: input?.routingMode,
          profileSlug: input?.profileSlug,
          now: Date.now(),
        });
        if (input?.profileId) record.profileId = input.profileId;
        if (input?.createdByAgentId) record.createdByAgentId = input.createdByAgentId;

        set((state) => ({
          browsersById: {
            ...state.browsersById,
            [browserId]: record,
          },
        }));

        return browserId;
      },
      updateBrowser: (browserId, patch) => {
        set((state) => applyBrowserPatch(state, browserId, patch));
      },
      restorePrivateBrowser: ({ browserId, url, partition }) => {
        BrowserAutomationBrowserIdSchema.parse(browserId);
        set((state) => ({
          browsersById: {
            ...state.browsersById,
            [browserId]: {
              ...createBrowserRecord({ browserId, initialUrl: url, now: Date.now() }),
              profilePartition: partition,
            },
          },
        }));
      },
      setBrowserViewport: (browserId, viewport) => {
        set((state) =>
          applyBrowserPatch(state, browserId, { viewport, deviceEmulationId: undefined }),
        );
      },
      setBrowserDevice: (browserId, device) => {
        set((state) =>
          applyBrowserPatch(
            state,
            browserId,
            device
              ? {
                  viewport: createFixedBrowserViewport(device.width, device.height),
                  deviceEmulationId: device.id,
                }
              : { deviceEmulationId: undefined },
          ),
        );
      },
      rememberPreviewSize: (scope, choice) => {
        set((state) => applyPreviewSizeChoice(state, scope, choice));
      },
      setBrowserRoutingMode: (browserId, routingMode) => {
        set((state) => applyBrowserPatch(state, browserId, { routingMode }));
      },
      removeBrowser: (browserId) => {
        set((state) => removeBrowserFromIndex(state, browserId));
      },
    }),
    {
      name: "workspace-browser-store",
      storage: createValidatedPersistStorage(AsyncStorage, BrowserIndexStateSchema),
      partialize: (state) => sanitizeBrowsersForPersist(state),
      merge: (persistedState, currentState) => ({
        ...currentState,
        // The first browser action can load this module and create a tab in the
        // same turn, before AsyncStorage returns the previously saved tabs.
        browsersById: {
          ...normalizeBrowserIndexState(persistedState).browsersById,
          ...currentState.browsersById,
        },
        // The saved preview sizes come back with their tabs; one chosen before they load wins.
        previewSizesByKey: {
          ...normalizeBrowserIndexState(persistedState).previewSizesByKey,
          ...currentState.previewSizesByKey,
        },
      }),
    },
  ),
);

export function getBrowserRecord(browserId: string): BrowserRecord | null {
  const normalizedBrowserId = trimNonEmpty(browserId);
  if (!normalizedBrowserId) {
    return null;
  }
  return useBrowserStore.getState().browsersById[normalizedBrowserId] ?? null;
}

export function createWorkspaceBrowser(input?: {
  initialUrl?: string;
  profileId?: string;
  createdByAgentId?: string;
  routingMode?: BrowserRoutingMode;
  profileSlug?: string;
}): {
  browserId: string;
  url: string;
} {
  const browserId = useBrowserStore.getState().createBrowser(input);
  const record = getBrowserRecord(browserId);
  return {
    browserId,
    url: record?.url ?? normalizeBrowserUrl(input?.initialUrl),
  };
}

export function normalizeWorkspaceBrowserUrl(value: string | null | undefined): string {
  return normalizeBrowserUrl(value);
}

export function waitForBrowserHydration(): Promise<void> {
  if (useBrowserStore.persist.hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    const unsubscribe = useBrowserStore.persist.onFinishHydration(() => {
      unsubscribe();
      resolve();
    });
  });
}

function subscribeToBrowserHydration(onChange: () => void): () => void {
  return useBrowserStore.persist.onFinishHydration(onChange);
}

export function useBrowserHydrated(): boolean {
  return useSyncExternalStore(subscribeToBrowserHydration, useBrowserStore.persist.hasHydrated);
}
