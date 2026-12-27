# Third-party notices

## paseo-kit

CPU, memory and disk use (here and in `app/packages/app/src/features/diagnostics/computer-stats/`) is adapted from `plugins/host-monitor` in https://github.com/a31521424/paseo-kit
(commit d3a502c33e8842ffc2650418427996bc4bdd5ca5). Licensed under the Apache License, Version 2.0;
the full text is in the repository `LICENSES/Apache-2.0.txt`.

Changes by Amble Contributors: removed the network readout, added macOS memory from `vm_stat`, read
the home disk outside Linux, and rebuilt it as a built-in Amble feature.

The upstream NOTICE reads:

> paseo-kit
> Copyright (c) 2026-present banbxio
>
> Portions of this software are licensed as follows:
>
> - Third-party components used by paseo-kit remain licensed under the
>   licenses provided by their respective copyright holders. See the
>   "Dependencies" section of README.md.
> - Except for those third-party components, paseo-kit is licensed under the
>   Apache License, Version 2.0, found in the LICENSE file. This matches the
>   license of Paseo (https://github.com/getpaseo/paseo).
>
> paseo-kit is an independent project and is not affiliated with or endorsed by
> the Paseo authors.
