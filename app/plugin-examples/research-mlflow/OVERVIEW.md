# MLflow experiments

Browse an existing MLflow tracking server from Amble's (formerly Amble's) **Experiments** workspace
panel. Select an experiment, compare up to four runs' parameters and latest
metrics, and inspect paginated metric history. The panel and its Command Center
action use the selected computer and workspace. Training, agents and app previews
keep their existing lifecycles.

Requires an Amble host and client with foundation runtime 0.11.2 and private plugin
storage. This optional directory plugin targets Windows, macOS and Linux hosts
and portable React Native clients. Desktop and compact browser fixtures are
tested; physical mobile devices and paired remote sessions remain unverified.
No Python installation or MLflow package is needed by the plugin.

Configure an HTTPS tracking-server origin, or loopback HTTP for a server on the
selected host. Optional bearer authentication is saved only in that host's private
plugin data. Connections and credentials are not written into project files.
Requests go from that host to the configured origin. Redirects are blocked.
Generic plugin RPC retains Amble's Owner permission; Developer and app-only access
do not grant this workflow. Plugins are trusted, unsandboxed code.

Refresh is manual. Pages contain at most 50 experiments, 25 runs or 100 metric
points; each run is limited to 200 parameters and 200 latest metrics. A response
or combined comparison over 2 MiB is rejected. Metric history is not downsampled.
Only origin-root servers and optional bearer authentication are supported; URL
subpaths, basic authentication and browser login flows are unsupported.

This plugin reads tracking metadata. It does not launch training, log or change
runs, download artifacts, or embed the MLflow website. A live MLflow installation
and paired-device acceptance are still required before production distribution.
