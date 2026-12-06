// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import React from "react";
import { useTranslation } from "react-i18next";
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
  const { t } = useTranslation();
  return (
    <ActivityIndicator
      size={size}
      color={color}
      style={style}
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel ?? t("common.loading")}
    />
  );
}
