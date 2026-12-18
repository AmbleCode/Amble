/**
 * The page a phone draws a picture in: the same `<img>` as on the web, under a policy that allows
 * nothing but the picture itself. The web view showing it has JavaScript off.
 */
export function svgPictureDocument(uri: string): string {
  return (
    '<!doctype html><html><head><meta charset="utf-8">' +
    "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; style-src 'unsafe-inline'\">" +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    "<style>html,body{margin:0;height:100%;background:transparent}" +
    "img{display:block;width:100%;height:100%;object-fit:contain}</style>" +
    `</head><body><img alt="" src="${uri.replace(/"/g, "%22")}"></body></html>`
  );
}

export function allowsPictureNavigation(url: string): boolean {
  return url === "about:blank";
}
