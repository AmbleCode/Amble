import type { ReactNode } from "react";

export interface SideChatSelectionTarget {
  key: string;
  onSelect: (selectedText: string) => void;
}

export function SideChatSelectionSurface({
  children,
}: {
  enabled?: boolean;
  resolveTarget?: (key: string) => SideChatSelectionTarget | undefined;
  children: ReactNode;
}) {
  return children;
}
