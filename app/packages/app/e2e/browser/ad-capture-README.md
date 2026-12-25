# Advertisement capture tooling

These opt-in Playwright files retain the original plates and driven takes from
the current build. Run from `app/packages/app` after the normal E2E dependency
preparation:

```sh
AMBLE_AD_CAPTURE=1 E2E_WORKERS=1 npx playwright test --project=browser \
  e2e/browser/ad-anywhere-capture.spec.ts \
  e2e/browser/ad-anywhere-flows.spec.ts \
  e2e/browser/ad-share-flow.spec.ts
```

Without `AMBLE_AD_CAPTURE=1`, all advertisement takes skip before their fixtures
run. Output defaults to the repository's ignored `output/amble-ad-anywhere` with
`captures` and `flows` subdirectories. `AMBLE_AD_OUTPUT_DIR` accepts an absolute
path or a path relative to the repository, independent of the command's working
directory. Choose a fresh output directory for each accepted take; old output
files are not deleted automatically.

The primary daemon and seeded agents are disposable harness fixtures. Computer
names, agent results and share invitations are synthetic. The Share app bridge
returns a fixture target/code/offer for presentation; it does not create or redeem
a real invitation. An orchestration take selects modes/computers and types a task
without dispatching it. Local-model and desktop plates display the isolated
host's actual response, which may be unavailable or empty. None of these captures
establish installed desktop, physical-device, model quality or release acceptance.

The external-host Library probe additionally requires
`AMBLE_AD_PROBE_EXTERNAL_HOST=1`, `AMBLE_AD_PROBE_SERVER_ID` and
`AMBLE_AD_PROBE_PORT`. `AMBLE_AD_PROBE_LABEL` is optional. It connects only to the
explicitly selected loopback endpoint and takes a Library screenshot. Prepare a
disposable demo host and its permitted harness origins separately, using the
host's existing configuration owner. The probe never edits a host configuration,
grants access or starts a provider. Keep personal projects, credentials and account
details out of that host's visible Library.

| Retained capability                                                                       | Current owner and evidence                                                          |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Desktop and compact Share app, models, desktop chooser, Activity and Orchestrate plates   | `ad-anywhere-capture.spec.ts`; opt-in browser harness                               |
| Request typing and streamed mock reply; local/cross-computer mode and task typing         | `ad-anywhere-flows.spec.ts`; isolated daemons and mock agents                       |
| Share invitation rendering/copy, delegation controls and Activity conversation navigation | `ad-share-flow.spec.ts`; synthetic invitation, isolated fixtures                    |
| Separately prepared demo-host Library screenshot                                          | Same probe, explicit host variables and second opt-in; CORS preparation is external |
| Mouse/touch indicator, synchronized real input, frame/event timeline                      | `ad-recorder.ts`; lifecycle/backpressure regressions and synthetic Chromium smoke   |

The recorder owns its CDP session. Every take stops it from `finally`, including
failed workflows. Pending storage is bounded to eight frames and a conservative
32 MiB decoded-byte estimate; excess frames are acknowledged and counted as dropped. Stop removes
the frame listener, detaches CDP and drains writes before saving metadata. Failed
frame writes and CDP commands reject the take after cleanup; saved frame indexes
contain only completed writes. `events.json` labels the evidence as synthetic
browser harness data, records drops/failures, and refers to the Playwright result
for the workflow verdict. Dropped frames require visual review before editorial use.

The isolated lifecycle tests do not start the app or any host:

```sh
node --import tsx --test e2e/browser/ad-recorder.node-test.ts
npx playwright test --config e2e/browser/ad-recorder.playwright.config.ts
```

Integration verification: six lifecycle/storage/path regressions passed. The
standalone Chromium smoke passed mouse and touch input on a synthetic page,
recording 113 and 112 frames respectively with zero drops. With no app global
setup, all 16 advertisement takes skipped by default; enabling captures still
skipped the external probe before fixtures without its separate opt-in. Targeted
lint, formatting and app type checking passed. The full Amble capture workflows
were not rerun, and no installed or personal host was used.
