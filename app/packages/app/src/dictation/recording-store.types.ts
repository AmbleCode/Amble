export interface StoredRecording {
  id: string;
  /** The computer it was recorded for. It is never sent to any other. */
  serverId: string;
  chatKey: string;
  createdAt: number;
}

/** Where this device writes unfinished recordings. */
export interface RecordingBackend {
  list(): Promise<StoredRecording[]>;
  read(id: string): Promise<string[]>;
  /** Appends segment `seq` (base64 PCM), creating the recording with the first one. */
  append(recording: StoredRecording, seq: number, segment: string): Promise<void>;
  remove(id: string): Promise<void>;
}
