import { useCallback, useMemo, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import Trash2 from "lucide-react-native/icons/trash";
import Upload from "lucide-react-native/icons/upload";
import { withUnistyles } from "react-native-unistyles";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import {
  AMBLE_PLATFORM_ICONS,
  asStoredHostIcon,
  isAmblePlatformIcon,
  storedUploadedIcon,
  uploadedIconDataUrl,
  type AmblePlatformIcon,
} from "@/features/host-presence/hosts/icons/index";
import { HostIconGlyph } from "@/hosts/host-icon-glyph";
import type { HostColor, HostIcon } from "@/hosts/appearance";
import type { UploadedHostIcon } from "@/hosts/icon-image";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import type { HostProfile } from "@/types/host-connection";
import { useHostIconUpload } from "./use-host-icon-upload";

type IconChange = (icon: HostIcon | null) => void | Promise<void>;

const ThemedUpload = withUnistyles(Upload);
const ThemedTrash = withUnistyles(Trash2);
const mutedColorMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

function PlatformMenuItem({
  platform,
  color,
  selected,
  onChange,
}: {
  platform: AmblePlatformIcon;
  color: HostColor;
  selected: boolean;
  onChange: IconChange;
}) {
  const { t } = useTranslation();
  const handleSelect = useCallback(
    () => onChange(asStoredHostIcon(platform)),
    [platform, onChange],
  );
  const leading = useMemo(
    () => (
      <HostIconGlyph
        icon={asStoredHostIcon(platform) ?? undefined}
        color={color}
        size={ICON_SIZE.sm}
      />
    ),
    [platform, color],
  );
  return (
    <DropdownMenuItem selected={selected} leading={leading} onSelect={handleSelect}>
      {t(`settings.host.appearance.icon.options.${platform}`)}
    </DropdownMenuItem>
  );
}

/** The saved image as the chosen option, with replace and remove; or the upload action. */
function UploadMenuItems({
  dataUrl,
  upload,
  onChange,
}: {
  dataUrl: string | null;
  upload: () => void;
  onChange: IconChange;
}) {
  const { t } = useTranslation();
  // Removing the image goes back to Auto, which stores nothing.
  const handleRemove = useCallback(() => onChange(null), [onChange]);
  const preview = useMemo(
    () => <HostIconGlyph icon={asStoredHostIcon(dataUrl) ?? undefined} size={ICON_SIZE.sm} />,
    [dataUrl],
  );
  const uploadIcon = useMemo(
    () => <ThemedUpload size={ICON_SIZE.sm} uniProps={mutedColorMapping} />,
    [],
  );
  const removeIcon = useMemo(
    () => <ThemedTrash size={ICON_SIZE.sm} uniProps={mutedColorMapping} />,
    [],
  );
  return (
    <>
      {dataUrl ? (
        <DropdownMenuItem selected leading={preview}>
          {t("settings.host.appearance.icon.uploaded")}
        </DropdownMenuItem>
      ) : null}
      <DropdownMenuItem
        leading={uploadIcon}
        description={t("settings.host.appearance.icon.uploadHint")}
        onSelect={upload}
      >
        {dataUrl
          ? t("settings.host.appearance.icon.replace")
          : t("settings.host.appearance.icon.upload")}
      </DropdownMenuItem>
      {dataUrl ? (
        <DropdownMenuItem leading={removeIcon} onSelect={handleRemove}>
          {t("settings.host.appearance.icon.remove")}
        </DropdownMenuItem>
      ) : null}
    </>
  );
}

export interface HostIconChoices {
  /** Replaces the row's label while one of Amble's choices is saved or an upload runs. */
  label: string | null;
  /** An OS mark or an uploaded image is saved, so neither Auto nor a computer type is. */
  chosen: boolean;
  uploading: boolean;
  accessibilityState: { busy: boolean; disabled: boolean };
  /** Menu items appended to the Icon menu. */
  items: ReactElement;
}

/**
 * Amble's choices inside the Icon menu: an operating-system mark, or an uploaded image.
 * Both are stored in the host's loose `appearance.icon` string. The caller must be keyed by
 * computer so a pending upload is discarded when the computer changes.
 */
export function useHostIconChoices(host: HostProfile, onChange: IconChange): HostIconChoices {
  const { t } = useTranslation();
  const handleUpload = useCallback(
    (icon: UploadedHostIcon) => onChange(asStoredHostIcon(storedUploadedIcon(icon))),
    [onChange],
  );
  const { upload, uploading } = useHostIconUpload(handleUpload);
  const stored = host.appearance.icon;
  const platform = isAmblePlatformIcon(stored) ? stored : null;
  const dataUrl = uploadedIconDataUrl(stored);
  let label: string | null = null;
  if (uploading) label = t("settings.host.appearance.icon.uploading");
  else if (platform) label = t(`settings.host.appearance.icon.options.${platform}`);
  else if (dataUrl) label = t("settings.host.appearance.icon.uploaded");
  const accessibilityState = useMemo(() => ({ busy: uploading, disabled: uploading }), [uploading]);
  const items = (
    <>
      <DropdownMenuSeparator />
      {AMBLE_PLATFORM_ICONS.map((option) => (
        <PlatformMenuItem
          key={option}
          platform={option}
          color={host.appearance.color}
          selected={option === platform}
          onChange={onChange}
        />
      ))}
      <DropdownMenuSeparator />
      <UploadMenuItems dataUrl={dataUrl} upload={upload} onChange={onChange} />
    </>
  );
  return {
    label,
    chosen: platform !== null || dataUrl !== null,
    uploading,
    accessibilityState,
    items,
  };
}
