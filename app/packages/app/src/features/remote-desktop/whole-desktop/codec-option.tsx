import { useTranslation } from "react-i18next";
import { DropdownMenuItem, DropdownMenuLabel } from "@/components/ui/dropdown-menu";

/**
 * Off by default. Asks the host for AV1 when it offers it and this device can decode it; the
 * choice is read when the next connection is made, so the hint says so.
 */
export function DesktopCodecOption({
  preferModernCodecs,
  setPreferModernCodecs,
}: {
  preferModernCodecs: boolean;
  setPreferModernCodecs(value: boolean): void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <DropdownMenuItem
        selected={preferModernCodecs}
        onSelect={() => setPreferModernCodecs(!preferModernCodecs)}
      >
        {t("desktopCodec.preferAv1")}
      </DropdownMenuItem>
      <DropdownMenuLabel>{t("desktopCodec.hint")}</DropdownMenuLabel>
    </>
  );
}
