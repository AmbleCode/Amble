// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { PluginClientContext } from "@amble/plugin/client";
import { RichMarkdownPanel } from "./client/rich-markdown";

export default function contribute(client: PluginClientContext) {
  client.addFilePanel({
    id: "rich-markdown",
    title: "Rich Markdown",
    icon: "FileType",
    files: { extensions: ["md", "markdown"] },
    Component: RichMarkdownPanel,
  });
  return () => {};
}
