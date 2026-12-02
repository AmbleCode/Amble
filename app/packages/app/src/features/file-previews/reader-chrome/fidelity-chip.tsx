import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { isNative } from "@/constants/platform";
import { fidelityDescriptor, type ReaderFidelityKind } from "./fidelity";
import { ReaderIcon, iconMuted } from "./icons";
import { readerText } from "./strings";

const infoIcon = <ReaderIcon.Info size={14} uniProps={iconMuted} />;

/**
 * The quiet "what you are looking at" chip. Selecting it expands the notice below the
 * toolbar; the owner keeps the `expanded` state so the disclosure is retained with the reader.
 */
export function ReaderFidelityChip({
  kind,
  expanded,
  onToggle,
  hasDetails = true,
  testID,
}: {
  kind: ReaderFidelityKind;
  expanded: boolean;
  onToggle: () => void;
  /** False when the owner has no further limitations to disclose; the chip is then a label. */
  hasDetails?: boolean;
  testID?: string;
}) {
  const { t } = useTranslation();
  const label = readerText(t, fidelityDescriptor(kind).labelKey);
  const state = useMemo(() => ({ expanded }), [expanded]);
  return (
    <Button
      variant="ghost"
      size={isNative ? "md" : "sm"}
      leftIcon={hasDetails ? infoIcon : null}
      onPress={onToggle}
      disabled={!hasDetails}
      accessibilityLabel={readerText(t, "readerChrome.fidelity.details", { label })}
      accessibilityState={state}
      testID={testID}
    >
      {label}
    </Button>
  );
}

/** The expanded disclosure. The owner supplies the decoder-specific limitations verbatim. */
export function ReaderFidelityNotice({
  kind,
  details,
  testID,
}: {
  kind: ReaderFidelityKind;
  details: string | readonly string[];
  testID?: string;
}) {
  const { t } = useTranslation();
  const descriptor = fidelityDescriptor(kind);
  const lines = typeof details === "string" ? [details] : details;
  return (
    <Alert
      size="sm"
      variant={descriptor.tone}
      title={readerText(t, descriptor.labelKey)}
      description={lines.join(" ")}
      testID={testID}
    />
  );
}
