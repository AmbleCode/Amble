/** Only the checked, locally bundled script may run; document bytes never enter HTML. */
export function createEditorHtml(script: string, scriptHash: string, session: string): string {
  if (!/^[a-zA-Z0-9-]{16,100}$/u.test(session) || !/^[a-zA-Z0-9+/]{43}=$/u.test(scriptHash))
    throw new Error("SONG_EDITOR_CONFIGURATION_INVALID");
  if (/<\/script/iu.test(script)) throw new Error("SONG_EDITOR_SCRIPT_INVALID");
  const csp = `default-src 'none'; script-src 'sha256-${scriptHash}'; style-src 'unsafe-inline'; img-src 'none'; font-src 'none'; connect-src 'none'; media-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"></head><body><div id="song-editor" data-session="${session}"></div><script>${script}</script></body></html>`;
}
export function allowEditorNavigation(url: string): boolean {
  return url === "about:blank";
}
