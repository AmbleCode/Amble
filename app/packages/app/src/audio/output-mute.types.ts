// Copied from Paseo (getpaseo/paseo, Apache-2.0), packages/app/src/audio/output-mute.types.ts.
export interface OutputMuteLease {
  /**
   * Releases this mute lease. Idempotent. Resolves once the host has processed
   * the unmute or the bounded settle cap elapses, so capture teardown never
   * stalls if OS audio hangs.
   */
  release(): Promise<void>;
}

export interface OutputMute {
  readonly isSupported: boolean;
  /** Acquires a mute lease without blocking microphone startup on OS audio commands. */
  acquire(): OutputMuteLease;
}
