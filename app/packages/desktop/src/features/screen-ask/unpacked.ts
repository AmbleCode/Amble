/**
 * The packaged app turns off Electron's extra `file://` privileges, and without them a window
 * cannot load a page from inside app.asar (ERR_FILE_NOT_FOUND). Pages this feature shows are
 * therefore unpacked (`asarUnpack` in electron-builder.yml) and loaded from the real files.
 */
export function unpackedPath(packed: string): string {
  return packed.replace(/([\\/])app\.asar(?=[\\/])/, "$1app.asar.unpacked");
}
