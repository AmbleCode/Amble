/** Producer-only rewrite. Known absolute Expo asset literals become runtime root expressions. */
export function rewriteStudioJavaScriptAssetRoots(source: string): string {
  return source.replace(
    /(["'])(\/(?:(?:assets|_expo|fonts)\/[A-Za-z0-9_./@()~ -]*|archive-preview\/(?:decoder\.js|libarchive\.wasm)))\1/gu,
    (_match, _quote: string, asset: string) =>
      `(globalThis.__AMBLE_STUDIO_RESOURCE_ROOT__+${JSON.stringify(asset)})`,
  );
}

/** CSS uses paths relative to its own packaged file, resolved by the producer. */
export function rewriteStudioCssAssetRoots(source: string, cssPath: string): string {
  const depth = cssPath.split("/").length - 1;
  return source.replace(
    /(["'(])\/(assets|_expo|fonts)\//gu,
    (_match, quote: string, directory: string) => `${quote}${"../".repeat(depth)}${directory}/`,
  );
}
