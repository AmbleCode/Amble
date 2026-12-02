import { useCallback, useEffect, useState } from "react";
import { NativePreviewSheet } from "./native-preview-sheet";

interface NativePreviewSheetInput {
  isRouteFocused: boolean;
  platform: string;
  serverId: string;
  workspaceId: string;
  projectId: string | undefined;
}

interface NativePreviewContext {
  serverId: string;
  workspaceId: string;
  projectId: string;
}

export function useNativePreviewSheet(input: NativePreviewSheetInput) {
  const [visible, setVisible] = useState(false);
  const [context, setContext] = useState<NativePreviewContext | null>(null);
  const open = useCallback(() => {
    if (input.platform === "web" || !input.projectId) return false;
    setContext({
      serverId: input.serverId,
      workspaceId: input.workspaceId,
      projectId: input.projectId,
    });
    setVisible(true);
    return true;
  }, [input.platform, input.projectId, input.serverId, input.workspaceId]);
  const close = useCallback(() => {
    setVisible(false);
    setContext(null);
  }, []);
  useEffect(() => {
    if (
      !input.isRouteFocused ||
      (context &&
        (context.serverId !== input.serverId ||
          context.workspaceId !== input.workspaceId ||
          context.projectId !== input.projectId))
    )
      close();
  }, [close, context, input.isRouteFocused, input.projectId, input.serverId, input.workspaceId]);
  const ownsCurrentContext =
    context?.serverId === input.serverId &&
    context.workspaceId === input.workspaceId &&
    context.projectId === input.projectId;
  const content = input.projectId ? (
    <NativePreviewSheet
      visible={input.isRouteFocused && visible && ownsCurrentContext}
      onClose={close}
      serverId={input.serverId}
      workspaceId={input.workspaceId}
      projectId={input.projectId}
    />
  ) : null;
  return { open, content };
}
