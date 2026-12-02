/** Host setting `chordsBotsOnOwnComputer`: absent or unreadable counts as on (isolation preferred). */
export interface IsolateChordsBotsConfigSource {
  get(): { chordsBotsOnOwnComputer?: boolean };
}

export function readIsolateChordsBots(source: IsolateChordsBotsConfigSource): boolean {
  try {
    return source.get().chordsBotsOnOwnComputer !== false;
  } catch {
    return true;
  }
}

/** Shaped for `createSongBotPlacementService({ readIsolationPreference })`. */
export function createIsolationPreferenceReader(
  source: IsolateChordsBotsConfigSource,
): () => Promise<boolean> {
  return async () => readIsolateChordsBots(source);
}
