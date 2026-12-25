// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { WorkspaceTabTarget } from "@/workspace-tabs/model";

export interface WorkspaceTabDescriptor {
  key: string;
  tabId: string;
  kind: WorkspaceTabTarget["kind"];
  target: WorkspaceTabTarget;
  state?: import("@amble/protocol/agent-types").JsonValue;
}
