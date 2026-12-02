import type { MutableRefObject, ReactNode, RefObject } from "react";
import type { View } from "react-native";
import type { GestureType } from "react-native-gesture-handler";
import type { DraggableListDragHandleProps } from "@/components/draggable-list.types";
import type { ProjectDropPlacement } from "./project-group-drop";
import type { ProjectDragItem } from "./project-group-drag-feedback";

export interface ProjectGroupDragSurfaceProps {
  children: ReactNode;
  onDrop(sourceId: string, targetId: string, placement: ProjectDropPlacement): void;
  enabled?: boolean;
  simultaneousGestureRef?: MutableRefObject<GestureType | undefined>;
  nativeViewportRef?: RefObject<View | null>;
  onNativeDragBegin?: (scrollOffset: number) => void;
  onNativeScrollBy?: (delta: number) => boolean;
}

export interface ProjectGroupDragCellProps extends ProjectDragItem {
  children(dragHandleProps: DraggableListDragHandleProps): ReactNode;
}
