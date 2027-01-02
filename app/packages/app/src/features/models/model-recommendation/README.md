# Model recommendation

Answers which local model this computer can actually run, and what to use when none fits.
The host measures its own memory and CPU, applies the conservative PRD §11 budget, and
returns the best approved Granite 4.2 artifact that fits or a configured remote fallback.

`index.ts` exposes `ModelRecommendationSection` and the `model.ts` controller. `model.ts`
owns the async state (`idle`/`loading`/`ready`/`error`), cancels stale responses with a
generation guard and closes late responses. The surface is composed into the existing
**Local Models** sheet (`features/models/local-models/sheet.tsx`) rather than adding a screen.

The host advertises `server_info.features.localModelRecommendation`; older hosts and test
clients that omit `recommendLocalModel` render nothing. The section starts a request when the
sheet mounts and, while it stays open, re-requests once the host's cached result expires
(`expiresAt`). `recommendationRefreshDelay` returns that delay only for a ready result, so a
diagnostic result never auto-retries into a loop. Closing the sheet disposes the controller
and its timer. It never downloads a model or changes configuration: the recommended artifact
is guidance, and the existing discovery/add path still owns installation and saving.

When the host sends `graphics`, a second block names its largest card and lists the models that
fit and those that are larger, labelled as an estimate, or says the graphics memory is unknown.

A fit whose `installedModelId` is set shows the matched saved model. When no local model
fits, the section names the configured remote provider and, if `onOpenProviders` is supplied,
offers the existing provider setup.

`client.recommendLocalModel` is the additive host handoff, matching the existing
`discoverModelServers` seam. Tests cover the state machine and the real shared controls
(local fit, remote fallback, host failure) through the browser project.
