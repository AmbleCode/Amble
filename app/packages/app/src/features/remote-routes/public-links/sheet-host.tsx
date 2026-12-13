import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { PublicLinkControls } from "./settings";
import { closePublicLinkSheet, usePublicLinkTarget } from "./target";

/** Hosts the public link sheet outside the menus that open it, which close on selection. */
export function PublicLinkSheetHost() {
  const { t } = useTranslation();
  const target = usePublicLinkTarget((state) => state.target);
  const header = useMemo<SheetHeader>(
    () => ({ title: target?.scriptName ?? t("publicLinks.sectionTitle") }),
    [target?.scriptName, t],
  );
  if (!target) return null;
  return (
    <AdaptiveModalSheet
      header={header}
      visible
      onClose={closePublicLinkSheet}
      testID="public-link-sheet"
    >
      <PublicLinkControls {...target} />
    </AdaptiveModalSheet>
  );
}
