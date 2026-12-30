# Source and license scope

The contribution structure and native browser fixture follow Lyre's inherited
Paseo plugin examples. Their upstream copyright and Apache-2.0 text are retained
in `LICENSE-PASEO.txt`:

Copyright (c) 2025-present Mohamed Boudra.

The MLflow adapter, workspace connection service and research workflow were
written for Amble and are licensed under the Apache License 2.0 (see `LICENSE`),
Copyright (c) 2026 Lyre LLC, a Texas limited liability company.

MLflow remains an independently managed service. This directory includes no
MLflow source code, Python distribution, frontend bundle, fonts, images, datasets
or other MLflow assets. The adapter implements the public REST protocol described
in the [official API reference](https://mlflow.org/docs/latest/api_reference/rest-api.html).
MLflow's upstream root license is Apache-2.0; the pinned source/license evidence is
in `docs/research/research-tools-upstream-20261016.json` at the repository root.

React, React Native, TanStack Query, Zod and Lyre's SDK are provided by the host.
This plugin adds no production dependency or bundled third-party implementation.
Host distribution notices retain their owners. Any later standalone publication
needs its own complete package, license and dependency review.
