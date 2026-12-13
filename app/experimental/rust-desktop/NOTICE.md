# Amble Experimental desktop notices

The GPUI host, JavaScript adapters, platform overrides and build configuration in packages are adapted from [Paseo](https://github.com/getpaseo/paseo/tree/f65f2670bf0a906601958828715d15746fc71492/packages/app/gpui), commit f65f2670bf0a906601958828715d15746fc71492, under [Apache License 2.0](../../../LICENSES/Apache-2.0.txt).

Copyright (c) 2025-present Mohamed Boudra

Modified by Amble Contributors. Changes include Amble naming and IDs in app.json, desktop.json, package.json and both lockfiles, native services, session storage, platform resolution, feature availability and test-only build wiring. The original source paths under packages are retained here. Native module and protocol identifiers are preserved for compatibility.

The Linux packaging step in package-linux.mjs is adapted from scripts/gpui.mjs in the same revision.

The enriched Markdown desktop bridge and React Native configuration come from [the same revision](https://github.com/getpaseo/paseo/tree/f65f2670bf0a906601958828715d15746fc71492/packages/react-native-enriched-markdown). See the [MIT licence](packages/react-native-enriched-markdown/LICENSE), copyright (c) 2025 Software Mansion. Amble selects the existing plain code fallback where grammar sources are absent.

Third-party components retain their respective licences. The [GPUI crate](https://github.com/getpaseo/gpui-fast/blob/a6a037feeb46f8d7d7fd8f608699b6f3ae585f85/crates/gpui/Cargo.toml) declares Apache-2.0. Dependency and binary redistribution review remains outstanding. This experiment has no distribution target.
