# Extension icons

The nine built product icons are local 128×128 PNGs derived from the existing
Lucide icon system. `scripts/built-extension-delivery/icons.mjs` records each
glyph and regenerates the catalog and identical package `assets/icon.png` copies
using the installed Sharp dependency. `ICONS-LICENSE.txt` retains Lucide's full
license, including inherited Feather attribution, and travels in each package.
The inventory checks dimensions, package inclusion and byte equality. The prepared
`vscodium-ide` activation plugin reuses `vscodium.png` byte-for-byte as
`vscodium-ide.png`. Teams'
published preview.3 retains its themed mark; VSCodium retains its official art.

## VSCodium

The official stable `codium_cnl.svg` is copied unchanged from VSCodium release
`1.135.06055`:

https://github.com/VSCodium/vscodium/blob/5a73682ca091082675b10c9dc3f348c1d824d94f/icons/stable/codium_cnl.svg

`LICENSE.txt` retains that commit's upstream MIT license and copyright notices.
`vscodium.png` is a transparent 128×128 rasterization using the repository's existing
Sharp dependency. Colors and shape are preserved. Its XMP rights metadata also
contains the full license so attribution travels with the bundled image.

The PNG is a static local React Native Image asset. The catalog does not fetch
the image from the network, tint it, or load images from community metadata.
