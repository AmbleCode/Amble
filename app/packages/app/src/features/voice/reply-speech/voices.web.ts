import { useEffect, useState } from "react";
import type { DeviceVoice } from "./voices";

export type { DeviceVoice } from "./voices";

function readLocalVoices(): DeviceVoice[] {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
  // Only on-device voices: a network voice would send reply text to a third party.
  return window.speechSynthesis
    .getVoices()
    .filter((voice) => voice.localService)
    .map((voice) => ({ id: voice.voiceURI, label: voice.name, language: voice.lang }));
}

/** Installed on-device voices. The browser loads them lazily, so the list updates when ready. */
export function useDeviceVoices(): DeviceVoice[] {
  const [voices, setVoices] = useState<DeviceVoice[]>(readLocalVoices);
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;
    const update = () => setVoices(readLocalVoices());
    update();
    synth.addEventListener("voiceschanged", update);
    return () => synth.removeEventListener("voiceschanged", update);
  }, []);
  return voices;
}
