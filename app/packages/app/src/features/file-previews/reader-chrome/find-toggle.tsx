import { useTranslation } from "react-i18next";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { iconMuted, ReaderIcon } from "./icons";
import { readerText } from "./strings";

/** The toolbar's Find button. Selected while the find bar is open. */
export function ReaderFindToggle({
  open,
  onToggle,
  testID,
}: {
  open: boolean;
  onToggle: () => void;
  testID?: string;
}) {
  const { t } = useTranslation();
  return (
    <ToolbarButton
      label={readerText(t, "readerChrome.find.open")}
      selected={open}
      onPress={onToggle}
      testID={testID ?? "reader-find-toggle"}
    >
      <ReaderIcon.Search size={16} uniProps={iconMuted} />
    </ToolbarButton>
  );
}
