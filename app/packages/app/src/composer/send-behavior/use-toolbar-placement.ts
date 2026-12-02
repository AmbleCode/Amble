import { useRef } from "react";
import type { View } from "react-native";
import type { SendBehaviorPlacement } from "./layout";

export function useSendBehaviorToolbarPlacement(_enabled: boolean) {
  const barRef = useRef<View>(null);
  const leftRef = useRef<View>(null);
  const rightRef = useRef<View>(null);
  const editorRef = useRef<View>(null);
  const candidateRef = useRef<View>(null);
  const menuRef = useRef<View>(null);
  const legacyRef = useRef<View>(null);
  return {
    visible: false,
    right: 0,
    placement: "legacy" as SendBehaviorPlacement,
    barRef,
    leftRef,
    rightRef,
    editorRef,
    candidateRef,
    menuRef,
    legacyRef,
  };
}
