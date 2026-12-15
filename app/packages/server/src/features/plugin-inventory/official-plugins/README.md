# Official plugins

Amble Design and Video Editor live in their own repositories and are listed in the Plugins list as
`amble/<id>` at a pinned commit. This feature moves a computer that installed one as a release
download (`<home>/addons/<id>-<version>-<8 hex>`) onto that commit.

- The move is offered as an ordinary plugin update, so apps without new code can apply it. The
  preview reads only the bundled list: nothing is downloaded until the person applies it, and
  trusted automatic updates never apply it. Installing `amble/<id>` again applies it too.
- It is offered only for this installer's own release folder, when the listed version is not older
  than the installed one. Any other installation is left alone. A placeholder commit offers nothing.
- `PluginService` clones the commit, checks the manifest id and requirements, runs the manifest's
  build and activates the copy before removing the download. Plugin settings and the on/off choice
  stay. A failure leaves the download installed and running.

`move.test.ts` covers this against a local Git repository standing in for the plugin's.
