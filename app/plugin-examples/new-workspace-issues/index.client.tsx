// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { PluginClientContext } from "@amble/plugin/client";
import { IssueField } from "./client/issue-field";

export default function contribute(client: PluginClientContext) {
  client.addNewWorkspaceItem({ id: "issue", Component: IssueField });
  return () => {};
}
