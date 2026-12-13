import type { ReactElement } from "react";

/** Selecting text to ask about it needs the web page's selection; native shows the document as is. */
export function QuoteAndAskSelection({
  children,
}: {
  serverId: string;
  workspaceId: string;
  path: string;
  children: ReactElement;
}) {
  return children;
}
