import type { MouseEvent, ReactNode } from "react";
import { ContextMenu, useContextMenu } from "@/components/ui/context-menu";
import { useStableEvent } from "@/hooks/use-stable-event";
import { AssistantFileLinkActionsMenu } from "./actions-menu";
import { AssistantExternalLinkActionsMenu } from "./external-actions-menu";
import { useAssistantFileLinkResolverContext } from "./provider";
import { classifyForResolution, type AssistantFileLinkSource } from "./resolver";
import { useFileLink } from "./use-file-link";

function useLinkMenu(source: AssistantFileLinkSource) {
  const link = useFileLink(source);
  const { configRef } = useAssistantFileLinkResolverContext();
  const config = configRef.current;
  const resolution = classifyForResolution(source, config);
  const externalUrl =
    resolution.kind === "resolved" && resolution.value.kind === "external"
      ? resolution.value.url
      : null;
  return { ...link, externalUrl, openUrlInApp: config.openUrlInApp };
}

function LinkActions({
  source,
  link,
}: {
  source: AssistantFileLinkSource;
  link: ReturnType<typeof useLinkMenu>;
}) {
  if (link.canResolveFile)
    return <AssistantFileLinkActionsMenu source={source} target={link.target} open={link.open} />;
  if (link.externalUrl)
    return (
      <AssistantExternalLinkActionsMenu
        url={link.externalUrl}
        openUrlInApp={link.openUrlInApp}
        onOpen={link.onPress}
      />
    );
  return null;
}

export function AssistantFileLinkMenu({
  source,
  children,
}: {
  source: AssistantFileLinkSource;
  children: (props: {
    onContextMenu: (event: MouseEvent) => void;
    onHoverIn: () => void;
    tooltipPath: string | null;
  }) => ReactNode;
}) {
  return (
    <ContextMenu>
      <MenuBody source={source}>{children}</MenuBody>
    </ContextMenu>
  );
}

function MenuBody({ source, children }: Parameters<typeof AssistantFileLinkMenu>[0]) {
  const link = useLinkMenu(source);
  const menu = useContextMenu();
  const onContextMenu = useStableEvent((event: MouseEvent) => {
    if (!link.canResolveFile && !link.externalUrl) return;
    event.preventDefault();
    event.stopPropagation();
    link.onHoverIn();
    menu.setAnchorRect({ x: event.pageX, y: event.pageY, width: 0, height: 0 });
    menu.setOpen(true);
  });
  return (
    <>
      {children({ onContextMenu, onHoverIn: link.onHoverIn, tooltipPath: link.tooltipPath })}
      {menu.open ? <LinkActions source={source} link={link} /> : null}
    </>
  );
}
