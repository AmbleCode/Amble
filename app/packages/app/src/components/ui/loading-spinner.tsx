// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import React from "react";
import { ActivityIndicator, type ActivityIndicatorProps } from "react-native";

interface LoadingSpinnerProps {
  color: string;
  size?: ActivityIndicatorProps["size"];
  style?: ActivityIndicatorProps["style"];
  accessibilityLabel?: string;
}

export function LoadingSpinner({
  color,
  size = "small",
  style,
  accessibilityLabel,
}: LoadingSpinnerProps) {
  return (
    <ActivityIndicator
      size={size}
      color={color}
      style={style}
      accessibilityLabel={accessibilityLabel}
    />
  );
}
