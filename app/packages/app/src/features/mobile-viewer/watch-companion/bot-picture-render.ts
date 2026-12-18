/** Only an iPhone has a watch; other platforms never draw watch pictures. */
export async function renderWatchPicture(_uri: string, _pixels: number): Promise<string | null> {
  return null;
}
