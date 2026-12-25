// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { PluginClientContext } from "@amble/plugin/client";
import { issueAttachments } from "./shared/issues";

export default function contribute(client: PluginClientContext) {
  client.addAttachmentSource(issueAttachments);
  return () => {};
}
