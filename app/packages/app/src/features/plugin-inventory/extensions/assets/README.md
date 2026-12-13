# Extension icons

The Amble plugin icons are original SVG artwork. Their sources are kept privately in
`scripts/built-extension-delivery/icons/`, rasterized to 128x128 PNGs by
`scripts/built-extension-delivery/icons.mjs` with Sharp. The generator writes
identical package `assets/icon.png` and catalogue copies using fixed PNG
compression settings. Each package carries `assets/ICONS-LICENSE.txt`: original
Amble artwork, Copyright 2026 Amble Contributors, Apache-2.0. The catalog checker
verifies dimensions, package inclusion and byte equality. VSCodium keeps its official
artwork and is excluded from generated icon output.

`amble-context.png` is the same tile style for Amble Context, which is not a built delivery
product, so the catalog checker does not cover it.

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
