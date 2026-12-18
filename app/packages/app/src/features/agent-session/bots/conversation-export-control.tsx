import { useMemo, useSyncExternalStore } from "react";
import { Text, View, type StyleProp, type ViewStyle } from "react-native";
import { FilePlus2, X } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { SelectField } from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useStableEvent } from "@/hooks/use-stable-event";
import { buttonGlyph } from "./kit/components/icon";
import type { DotChat } from "./model";
import type { BotsConversationExportModel } from "./conversation-export";
import { styles } from "./styles";

const ExportIcon = buttonGlyph(FilePlus2);

function exportLabel(
  text: string,
  compact: boolean,
  showLabel?: boolean,
  hideLabel?: boolean,
): string | undefined {
  if (showLabel) return text;
  if (compact || hideLabel) return undefined;
  return text;
}

export function BotsConversationExportControl({
  model,
  chat,
  computerName,
  active,
  part,
  manageSpaces,
  selectSpace,
  openLibrary,
  showLabel,
  hideLabel,
  size = "sm",
  style,
  dialogOnly = false,
  renderDialog = true,
  onBeforeOpen,
}: {
  model: BotsConversationExportModel;
  chat: DotChat;
  computerName: string;
  active: boolean;
  part: "action" | "notice";
  manageSpaces(): void;
  selectSpace(id: string): void;
  openLibrary(): void;
  /** Force the text label, for a menu row. */
  showLabel?: boolean;
  /** Hide the text label where the header has no room for it. */
  hideLabel?: boolean;
  /** Control size; menu rows use `md` to line up with the rest of the sheet's actions. */
  size?: "sm" | "md";
  /** Button style override; menu rows remove the button's own horizontal padding. */
  style?: StyleProp<ViewStyle>;
  /** Render only the sheet, for an always-mounted dialog host. */
  dialogOnly?: boolean;
  /** Leave the sheet to a separate dialog host when this is a menu button. */
  renderDialog?: boolean;
  /** Runs as a menu button opens the sheet, so the menu can close first. */
  onBeforeOpen?: () => void;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const retainedActive = useRetainedPanelActive();
  const interactive = active && retainedActive;
  const isInteractive = useStableEvent(() => interactive);
  const state = useSyncExternalStore(model.subscribe, model.getState);
  const { form, destinations, reason, canPrepare, canOpenSpace } = model.view(chat, state);
  const handlers = useMemo(
    () => ({
      open: () => {
        if (interactive) {
          onBeforeOpen?.();
          model.open(chat);
        }
      },
      close: () => model.closeForm(chat),
      select: (id: string) => model.select(chat, id),
      prepare: () => {
        if (interactive) void model.prepare(chat, isInteractive);
      },
      dismiss: () => model.dismiss(chat),
      checkedReviews: () => {
        if (interactive) model.resetAfterReview(chat);
      },
      openSpace: () => {
        if (interactive) void model.openSpace(chat, selectSpace, isInteractive);
      },
      manage: () => {
        if (interactive) {
          model.closeForm(chat);
          manageSpaces();
        }
      },
      library: () => {
        if (interactive) {
          model.closeForm(chat);
          openLibrary();
        }
      },
    }),
    [model, chat, selectSpace, manageSpaces, openLibrary, interactive, isInteractive, onBeforeOpen],
  );
  const header = useMemo(() => ({ title: t("Save to Space") }), [t]);
  const options = useMemo(
    () =>
      destinations.map((space) => ({
        id: space.id,
        value: space.id,
        label: space.isDefault
          ? t("{{space}} · Default", { space: space.name || t("Unnamed Space") })
          : space.name || t("Unnamed Space"),
      })),
    [destinations, t],
  );
  const display = useMemo(
    () => ({ label: form?.selected?.name || t("Choose a Space") }),
    [form?.selected?.name, t],
  );
  let unavailable = "";
  if (reason === "offline") unavailable = t("{{computer}} is offline", { computer: computerName });
  else if (reason === "unsupported")
    unavailable = t(
      "{{computer}} does not support Bots pages. Update this computer before preparing a review.",
      { computer: computerName },
    );
  else if (reason === "no-spaces")
    unavailable = t("No allowed Space is linked to {{computer}}", { computer: computerName });
  else if (reason === "destination-changed" || reason === "target-changed")
    unavailable = t(
      "The conversation or Space changed. Choose an available destination. DOTS_CONTEXT_TARGET_CHANGED",
    );
  const receipt =
    form && form.phase !== "idle" && form.phase !== "pending" ? (
      <View style={styles.section}>
        {form.phase === "ready" && (
          <>
            <Text style={styles.text} accessibilityLiveRegion="polite">
              {t("Page proposal ready in {{space}}", {
                space: form.selected?.name || t("Unnamed Space"),
              })}
            </Text>
            <Text style={styles.muted}>{t("Approve it under Review proposed pages.")}</Text>
          </>
        )}
        {!!form.error && (
          <Text accessibilityRole="alert" style={styles.error}>
            {t(form.error)}
          </Text>
        )}
        {form.phase === "uncertain" && (
          <Text style={styles.muted}>
            {t("Check Review proposed pages before preparing another export.")}
          </Text>
        )}
        {!!unavailable && <Text style={styles.muted}>{unavailable}</Text>}
        {reason === "offline" && (
          <View style={styles.section}>
            <Text style={styles.muted}>
              {t("Reconnect {{computer}} in Library, then return here.", {
                computer: computerName,
              })}
            </Text>
            <Button size="sm" variant="outline" onPress={handlers.library} disabled={!interactive}>
              {t("Open Library")}
            </Button>
          </View>
        )}
        <View style={styles.row}>
          <Button
            size="sm"
            variant="outline"
            onPress={handlers.openSpace}
            disabled={!canOpenSpace || !interactive}
          >
            {t(form.openingSpace ? "Opening…" : "Open Space")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            leftIcon={X}
            accessibilityLabel={t("Dismiss page proposal notice")}
            onPress={handlers.dismiss}
            disabled={form.openingSpace || !interactive}
          />
          {!canOpenSpace && (
            <Button size="sm" variant="ghost" onPress={handlers.manage}>
              {t("Manage Spaces")}
            </Button>
          )}
        </View>
        {form.phase === "uncertain" && form.open && (
          <Button
            size="sm"
            variant="outline"
            onPress={handlers.checkedReviews}
            disabled={!interactive || form.openingSpace}
          >
            {t("I checked proposed pages")}
          </Button>
        )}
      </View>
    ) : null;
  const footer = useMemo(
    () =>
      !form || form.phase === "idle" || form.phase === "pending" ? (
        <Button variant="default" disabled={!canPrepare || !interactive} onPress={handlers.prepare}>
          {t(form?.phase === "pending" ? "Preparing…" : "Prepare page review")}
        </Button>
      ) : undefined,
    [form, canPrepare, interactive, handlers, t],
  );
  // The action and its notice share a Screen-owned model; neither owns the attempt lifetime.
  if (part === "notice") {
    if (form?.open || form?.noticeHidden) return null;
    if (form?.phase !== "pending") return receipt;
    return (
      <Text style={styles.muted} accessibilityLiveRegion="polite">
        {t("Preparing page review…")}
      </Text>
    );
  }
  const label = exportLabel(t("Save to Space"), compact, showLabel, hideLabel);
  const dialog = (
    <AdaptiveModalSheet
      visible={interactive && !!form?.open}
      onClose={handlers.close}
      header={header}
      footer={footer}
    >
      {receipt || (
        <View style={styles.section}>
          <Text style={styles.muted}>{t("Prepare a page for review in")}</Text>
          {!!destinations.length && (
            <SelectField
              label={t("Space")}
              placeholder={t("Choose a Space")}
              emptyText={t("No allowed Spaces")}
              value={form?.selected?.id ?? ""}
              selectedDisplay={display}
              options={options}
              onChange={handlers.select}
              disabled={form?.phase === "pending"}
            />
          )}
          {!!unavailable && (
            <Text accessibilityRole="alert" style={styles.muted}>
              {unavailable}
            </Text>
          )}
          {reason === "offline" && (
            <View style={styles.section}>
              <Text style={styles.muted}>
                {t("Reconnect {{computer}} in Library, then return here.", {
                  computer: computerName,
                })}
              </Text>
              <Button variant="outline" onPress={handlers.library} disabled={!interactive}>
                {t("Open Library")}
              </Button>
            </View>
          )}
          {reason === "no-spaces" || reason === "destination-changed" ? (
            <Button variant="outline" onPress={handlers.manage}>
              {t("Manage Spaces")}
            </Button>
          ) : null}
        </View>
      )}
    </AdaptiveModalSheet>
  );
  if (dialogOnly) return dialog;
  return (
    <>
      <Button
        size={size}
        variant="ghost"
        style={style}
        leftIcon={ExportIcon}
        accessibilityLabel={t("Save to Space")}
        accessibilityHint={t("Prepares a page proposal for review")}
        disabled={!interactive}
        onPress={handlers.open}
      >
        {label}
      </Button>
      {renderDialog ? dialog : null}
    </>
  );
}
