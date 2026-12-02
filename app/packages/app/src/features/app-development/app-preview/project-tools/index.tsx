import { ProjectToolsEntry } from "@/features/app-development/project-tools";
import { useRemoteAppOpener } from "../targets/open";

/** Compose the existing specific-app viewer independently of development scripts. */
export function WorkspaceProjectTools(props: {
  serverId: string;
  workspaceId: string;
  active?: boolean;
}) {
  const open = useRemoteAppOpener(props.serverId, props.workspaceId);
  return <ProjectToolsEntry {...props} onOpenNative={open} />;
}
