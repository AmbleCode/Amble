import * as FileSystem from "expo-file-system/legacy";
import * as Linking from "expo-linking";
import { useCallback, useEffect, useState } from "react";
import type { SharedImage } from "@/features/mobile-viewer/share-in/model";
import { phoneDataBuilt } from "./build";
import { parseAskScreenLink } from "./links";
import { usePhoneDataStore } from "./store";

/** The folder the "Ask about my screen" action writes its screenshot to. */
const FOLDER = "AskScreen/";

export interface ScreenRequest {
  kind: "screen";
  image: SharedImage;
}

// The address that opened Amble is reported for the whole run; a handled one must not come back.
let handled = "";

/** A screenshot to start a chat about, while the person has this turned on. */
export function useAskScreenRequest(): [ScreenRequest | null, () => void] {
  const [request, setRequest] = useState<ScreenRequest | null>(null);
  useEffect(() => {
    if (!phoneDataBuilt()) return;
    let active = true;
    const receive = async (url: string | null) => {
      const parsed = url ? parseAskScreenLink(url) : null;
      if (!parsed || url === handled) return;
      handled = url!;
      if (!usePhoneDataStore.persist.hasHydrated()) await usePhoneDataStore.persist.rehydrate();
      if (!active || !usePhoneDataStore.getState().askAboutScreen) return;
      const uri = `${FileSystem.cacheDirectory}${FOLDER}${parsed.fileName}`;
      if (!(await FileSystem.getInfoAsync(uri)).exists) return;
      if (active) setRequest({ kind: "screen", image: { uri, ...parsed } });
    };
    const onError = (error: unknown) => console.warn("[PhoneData] Screenshot not opened", error);
    void Linking.getInitialURL().then(receive).catch(onError);
    const subscription = Linking.addEventListener("url", (event) => {
      void receive(event.url).catch(onError);
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  const clear = useCallback(() => setRequest(null), []);
  return [request, clear];
}
