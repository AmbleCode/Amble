import { useEffect, useState } from "react";
import type { WorkspaceCleanupAvailability, WorkspaceCleanupBridge } from "./contracts";
import { WorkspaceCleanupModel } from "./model";

export interface UseWorkspaceCleanupModelOptions {
  bridge: WorkspaceCleanupBridge | null;
  projectId?: string;
  availability: WorkspaceCleanupAvailability;
  active?: boolean;
}

export function useWorkspaceCleanupModel(
  options: UseWorkspaceCleanupModelOptions,
): WorkspaceCleanupModel {
  const [model] = useState(() => new WorkspaceCleanupModel(options));
  useEffect(() => () => model.close(), [model]);
  useEffect(() => {
    model.setScope({
      bridge: options.bridge,
      ...(options.projectId ? { projectId: options.projectId } : {}),
    });
  }, [model, options.bridge, options.projectId]);
  useEffect(() => {
    model.setAvailability(options.availability);
  }, [model, options.availability]);
  useEffect(() => {
    model.setActive(options.active ?? true);
  }, [model, options.active]);
  return model;
}
