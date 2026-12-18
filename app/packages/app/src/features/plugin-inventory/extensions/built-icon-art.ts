import context from "./assets/amble-context.png";
import terminal from "./assets/terminal-appearance.png";
import githubPanel from "./assets/github-panel.png";
import marimo from "./assets/research-marimo.png";
import teams from "./assets/amble-teams.png";
import video from "./assets/video-editor.png";
import design from "./assets/amble-design.png";
import notebooks from "./assets/amble-notebooks.png";
import craftAnything from "./assets/craft-anything.png";
import organization from "./assets/amble-organization.png";
import codeSafety from "./assets/code-safety.png";
import computerHealth from "./assets/computer-health.png";

import replyCosts from "./assets/reply-costs.png";
import gitHistory from "./assets/git-history.png";
import vscodium from "./assets/vscodium.png";

const icons: Record<string, number> = {
  "amble-teams": teams,
  "amble-context": context,
  "terminal-appearance": terminal,
  "github-panel": githubPanel,
  "research-marimo": marimo,
  "video-editor": video,
  "amble-design": design,
  "amble-notebooks": notebooks,
  "craft-anything": craftAnything,
  "amble-organization": organization,
  "code-safety": codeSafety,
  "computer-health": computerHealth,

  "reply-costs": replyCosts,
  "git-history": gitHistory,
  "vscodium-ide": vscodium,
};

/** The product artwork bundled for an add-on, or undefined for a package without any. */
export function builtExtensionIconSource(id: string): number | undefined {
  return Object.hasOwn(icons, id) ? icons[id] : undefined;
}
