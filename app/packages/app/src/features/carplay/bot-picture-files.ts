/** Writing CarPlay pictures needs the phone's image tools; other platforms draw none. */
export async function renderCarPlayPictureFile(
  _botId: string,
  _sourceUri: string,
  _key: string,
): Promise<string | null> {
  return null;
}
