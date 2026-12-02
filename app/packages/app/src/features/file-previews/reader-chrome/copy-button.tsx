import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { copyOutcomeKey, type CopyDeps } from "./copy";
import { iconForeground, iconMuted, ReaderIcon } from "./icons";
import { ReaderLiveRegion } from "./live-region";
import { readerText, type ReaderChromeStringKey } from "./strings";
import { useCopyAction } from "./use-copy-action";

/**
 * Copies text the owner builds on press (so large documents are not assembled until
 * asked). The icon shows the real outcome and a live region announces it.
 */
export function ReaderCopyButton({
  getText,
  label,
  disabled,
  deps,
  testID,
}: {
  getText: () => string;
  /** Overrides the default "Copy", for example "Copy slide text". */
  label?: string;
  disabled?: boolean;
  deps?: CopyDeps;
  testID?: string;
}) {
  const { t } = useTranslation();
  const { copy, outcome, pending } = useCopyAction(deps, getText);
  const onPress = useCallback(() => void copy(getText()), [copy, getText]);
  const message = outcome ? readerText(t, copyOutcomeKey(outcome) as ReaderChromeStringKey) : "";
  const succeeded = outcome?.status === "copied" || outcome?.status === "truncated";
  const failed = outcome?.status === "failed" || outcome?.status === "empty";
  let icon = <ReaderIcon.Copy size={16} uniProps={iconMuted} />;
  if (succeeded) icon = <ReaderIcon.Check size={16} uniProps={iconForeground} />;
  else if (failed) icon = <ReaderIcon.Close size={16} uniProps={iconForeground} />;
  return (
    <>
      <ToolbarButton
        label={label ?? readerText(t, "readerChrome.copy.action")}
        tooltip={message || undefined}
        disabled={disabled || pending}
        onPress={onPress}
        testID={testID}
      >
        {icon}
      </ToolbarButton>
      <ReaderLiveRegion message={message} />
    </>
  );
}
