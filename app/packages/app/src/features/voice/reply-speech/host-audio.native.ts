import { Buffer } from "buffer";
import { createAudioPlayer, setAudioModeAsync } from "expo-audio";
import { File, Paths } from "expo-file-system";
import { playFile } from "@/audio/file-playback";

let nextFileId = 0;

const EXTENSIONS: Record<string, string> = {
  "audio/wav": "wav",
  "audio/mpeg": "mp3",
  "audio/aac": "aac",
  "audio/ogg": "ogg",
  "audio/flac": "flac",
};

/** Plays base64 audio through expo-audio from a temporary file. */
export async function playAudioBase64(
  base64: string,
  mimeType: string | null,
  signal: AbortSignal,
): Promise<void> {
  if (signal.aborted) throw new Error("Playback stopped");
  await setAudioModeAsync({
    playsInSilentMode: true,
    allowsRecording: false,
    interruptionMode: "duckOthers",
    interruptionModeAndroid: "duckOthers",
  });
  if (signal.aborted) throw new Error("Playback stopped");
  const extension = EXTENSIONS[mimeType ?? "audio/wav"] ?? "wav";
  const file = new File(Paths.cache, `amble-read-aloud-${Date.now()}-${nextFileId++}.${extension}`);
  try {
    file.write(Uint8Array.from(Buffer.from(base64, "base64")));
    const player = createAudioPlayer(file.uri, { updateInterval: 100 });
    await playFile(player, signal);
  } finally {
    if (file.exists) file.delete();
  }
}
