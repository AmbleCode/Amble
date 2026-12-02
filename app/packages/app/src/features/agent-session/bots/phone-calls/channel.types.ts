/** The app's side of the values the Call a Bot intent and the system call share. */
export interface BotCallChannel {
  request(): unknown;
  clearRequest(): void;
  setBots(bots: { id: string; name: string }[]): void;
  audioReady(callId: string): boolean;
  systemEnded(callId: string): boolean;
  voiceStarted(callId: string): void;
  voiceEnded(callId: string): void;
  watch(listener: () => void): () => void;
}
