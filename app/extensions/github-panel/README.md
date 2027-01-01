# GitHub panel

An optional Amble add-on that shows the GitHub panel and Git tools in the workspace
Explorer. Installing and enabling it turns on the Explorer's GitHub tab: a worktree's
edited files, branches, history with a branch graph, commit checkout, compare, blame, conflict versions and the existing
Git tools maintenance action.

The plugin is an activation marker only. The panel implementation ships in the Amble
client under `packages/app/src/git/repository-panel`, and the host's existing Git,
forge and permission owners are unchanged. This package holds no data, credentials or
permissions. Moving the panel source into the plugin needs a host panel contribution
API that does not exist yet; see
[the workspace simplification record](../../../docs/implementation/workspace-simplification-20261031.md).

## Install

1. In Amble, open Settings > Plugins and enable plugins on the selected computer.
2. Install the `github-panel` package. Plugins run trusted, unsandboxed code, so
   review the source first.
3. Enable the plugin. The Explorer then offers the GitHub tab, and closing the tab
   hides it without disabling the plugin.

You can also choose **Install GitHub plugin** from the panel's recovery state; it uses
the same directory-install and trust gates.

Without the plugin the Explorer has no GitHub tab. Existing Git, GitHub and
permission behavior is unchanged.

## Package

`app/extensions/github-panel` is the source of the published add-on package
`github-panel-0.1.0-preview.1.zip`. It is not bundled with the installer.

## License

Apache-2.0. See [LICENSE](LICENSE). The icon is derived from the Lucide icon set; see
[assets/ICONS-LICENSE.txt](assets/ICONS-LICENSE.txt).
