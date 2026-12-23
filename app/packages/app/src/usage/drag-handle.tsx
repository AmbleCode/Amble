import GripVertical from "lucide-react-native/icons/grip-vertical";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { DraggableListHandle } from "@/components/draggable-list";
import { extraMutedIconColorMapping } from "@/components/ui/icon-button-chrome";
import { useRevealsWithoutHover } from "@/hooks/hover-reveal";

const ThemedGripVertical = withUnistyles(GripVertical);
const DRAG_GRIP_SIZE = 14;

/**
 * Drags a card or a provider. It hangs in the left padding, so the logo, name and body share one
 * rail and revealing it on hover moves nothing.
 */
export function UsageDragHandle({
  name,
  visible,
  testID,
}: {
  name: string;
  visible: boolean;
  testID: string;
}) {
  const { t } = useTranslation();
  return (
    <DraggableListHandle
      accessibilityLabel={t("providerUsage.reorderCard", { source: name })}
      style={visible ? styles.dragHandle : styles.dragHandleHidden}
      testID={testID}
    >
      <ThemedGripVertical size={DRAG_GRIP_SIZE} uniProps={extraMutedIconColorMapping} />
    </DraggableListHandle>
  );
}

/**
 * Hover and focus tracking for the target around a handle: the handle shows while the pointer is
 * over the target or keyboard focus is inside it, and always where there is no hover.
 */
export function useDragHandleReveal(dragging: boolean) {
  const revealsWithoutHover = useRevealsWithoutHover();
  const [isHovered, setIsHovered] = useState(false);
  const onPointerEnter = useCallback(() => setIsHovered(true), []);
  const onPointerLeave = useCallback(() => setIsHovered(false), []);
  // Focus events bubble from the target's controls, so tabbing onto the handle reveals it.
  const [hasFocus, setHasFocus] = useState(false);
  const onFocus = useCallback(() => setHasFocus(true), []);
  const onBlur = useCallback(() => setHasFocus(false), []);
  const handleVisible = isHovered || hasFocus || dragging || revealsWithoutHover;
  const arrangement = useMemo(() => ({ handleVisible }), [handleVisible]);
  return { arrangement, onPointerEnter, onPointerLeave, onFocus, onBlur };
}

// The handle fills the left padding beside the header.
function dragHandleSlot(spacing: { 4: number }) {
  return {
    position: "absolute",
    left: 0,
    width: spacing[4],
    top: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  } as const;
}

const styles = StyleSheet.create((theme) => ({
  dragHandle: dragHandleSlot(theme.spacing),
  dragHandleHidden: { ...dragHandleSlot(theme.spacing), opacity: 0 },
}));
