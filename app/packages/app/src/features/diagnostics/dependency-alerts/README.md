# Dependency alerts

Public entry: `index.ts`. GitHub > Repository views > Dependency alerts composes
the existing repository workspace, native controls and unsent conversation draft
owner. Opening this destination performs no network request. Refresh reads the
current github.com origin through the host's already signed-in GitHub CLI.

Each failure has its own code and recovery text: GitHub CLI missing, not signed
in, token scope, repository access, alerts disabled, archived, rate limit,
network, unsupported origin and no reply from the host. The panel strings are in
`i18n/resources/dependency-alerts.ts` for every supported language.

The host owns Owner/project admission and final delivery. The optional
`dependencyAlerts` capability leaves old hosts explicitly unavailable. Developer
and App-only clients do not receive dependency findings. Nothing requests tokens,
signs in, dismisses findings, posts a PR or starts a provider automatically.

The bounded manual snapshot contains up to 50 most recently updated open alerts,
sorted by GitHub severity within that subset. A 51st item marks the list partial.
No open alerts is a GitHub observation, not a security assessment. Reachability
is unassessed. Package, manifest, vulnerable range, first patched version and
upstream status are retained; advisory text remains untrusted data.

Prepare reads again and creates an editable repair draft. Add to conversation
reads once more and requires the exact repository/alert metadata to remain open
and unchanged. The draft destination and authority are captured before the
validation read. Scope/client/authority or destination changes invalidate pending
reads and asynchronous draft hydration. Existing draft text and attachments are appended
through `attachAgentNote`; sending remains explicit. Switching alert selection
retains edits within the mounted workspace, including retained hidden panels.

The integration follows GitHub's documented Dependabot REST endpoint and existing
Amble CLI process/authentication owners; no third-party source or dependency was
imported. GitHub Enterprise, background polling, AI exploitability assertions,
automatic fixes/dismissals and full repository security coverage are unsupported.

Evidence: `output/dependency-alerts/` at the repository root. Themed renderer tests use a
controlled transport; they are not live GitHub or installed-device acceptance.
