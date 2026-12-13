import { useCallback, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { ChevronDown } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  Combobox,
  ComboboxItem,
  type ComboboxOption,
  type ComboboxProps,
} from "@/components/ui/combobox";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DotMascot } from "../mascot";

/** One Bot in the list. `group` is the project it belongs to, when it belongs to one. */
export interface SelectorBot {
  id: string;
  name: string;
  group: string | null;
}

/** More Bots than this and the list gets a search field. */
export const SELECTOR_SEARCH_THRESHOLD = 8;
const CLEAR_ID = "__no-bot__";

const Chevron = withUnistyles(ChevronDown, (theme) => ({ color: theme.colors.foregroundMuted }));
const chevron = <Chevron size={14} />;
const avatar = (id: string) => <DotMascot identity={id} small />;

/**
 * The Bot a message on the Bots home is for. Nothing is chosen until the person chooses: the button
 * says "Choose a Bot", and once a Bot is chosen it shows that Bot's pet and name. The list opens as a
 * popover on a desktop window and as a sheet on a phone, with search once there are more than a few
 * Bots, arrow keys, Escape to close and focus back on the button. With no Bots it says so and offers
 * New bot instead.
 */
export function BotSelector({
  bots,
  selectedId,
  onSelect,
  onNewBot,
}: {
  bots: readonly SelectorBot[];
  selectedId: string | null;
  onSelect(id: string | null): void;
  onNewBot?(): void;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const anchorRef = useRef<View>(null);
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  const expanded = useMemo(() => ({ expanded: open }), [open]);
  const selected = bots.find((bot) => bot.id === selectedId) ?? null;
  const unnamed = t("Unnamed bot");
  const nameOf = useCallback((bot: SelectorBot) => bot.name.trim() || unnamed, [unnamed]);
  const options = useMemo<ComboboxOption[]>(() => {
    const list = bots.map((bot) => ({
      id: bot.id,
      label: nameOf(bot),
      description: bot.group ?? undefined,
      searchText: bot.group ?? "",
    }));
    // A way back to no Bot, offered only once one is chosen.
    return selected
      ? [
          { id: CLEAR_ID, label: t("botsHome.chooseNoBot", { defaultValue: "Choose no Bot" }) },
          ...list,
        ]
      : list;
  }, [bots, nameOf, selected, t]);
  const choose = useCallback(
    (id: string) => {
      onSelect(id === CLEAR_ID ? null : id);
      setOpen(false);
    },
    [onSelect],
  );
  const renderOption = useCallback<NonNullable<ComboboxProps["renderOption"]>>(
    ({ option, selected: isSelected, active, onPress }) => (
      <ComboboxItem
        label={option.label}
        description={option.description}
        selected={isSelected}
        active={active}
        onPress={onPress}
        leadingSlot={option.id === CLEAR_ID ? undefined : avatar(option.id)}
        testID={`bot-selector-option-${option.id}`}
      />
    ),
    [],
  );
  if (bots.length === 0) {
    return (
      <View style={styles.empty} testID="bot-selector-empty">
        <Text style={styles.emptyText} numberOfLines={1}>
          {t("botsHome.noBots", { defaultValue: "No Bots yet" })}
        </Text>
        {onNewBot ? (
          <Button
            size="sm"
            variant="outline"
            style={compact ? styles.touch : undefined}
            onPress={onNewBot}
            testID="bot-selector-new"
          >
            {t("bots.newBot", { defaultValue: "New bot" })}
          </Button>
        ) : null}
      </View>
    );
  }
  const fullName = selected ? nameOf(selected) : null;
  const chooseLabel = t("botsHome.chooseBot", { defaultValue: "Choose a Bot" });
  const label = fullName ?? chooseLabel;
  const button = (
    <Button
      size="sm"
      variant="ghost"
      onPress={toggle}
      leftIcon={selected ? avatar(selected.id) : undefined}
      trailing={chevron}
      numberOfLines={1}
      style={styles.trigger}
      accessibilityLabel={
        fullName
          ? t("botsHome.selectedBot", { name: fullName, defaultValue: "Bot: {{name}}" })
          : chooseLabel
      }
      accessibilityState={expanded}
      testID="bot-selector"
    >
      {label}
    </Button>
  );
  return (
    <View ref={anchorRef} collapsable={false} style={styles.anchor}>
      {fullName ? (
        <Tooltip delayDuration={300} enabledOnDesktop enabledOnMobile={false}>
          <TooltipTrigger asChild>{button}</TooltipTrigger>
          <TooltipContent side="top">
            <Text style={styles.tooltip}>{fullName}</Text>
          </TooltipContent>
        </Tooltip>
      ) : (
        button
      )}
      <Combobox
        options={options}
        value={selectedId ?? ""}
        onSelect={choose}
        renderOption={renderOption}
        searchable={bots.length > SELECTOR_SEARCH_THRESHOLD}
        searchPlaceholder={t("botsHome.searchBots", { defaultValue: "Search Bots" })}
        title={chooseLabel}
        open={open}
        onOpenChange={setOpen}
        anchorRef={anchorRef}
        desktopPlacement="bottom-start"
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  touch: { minHeight: 44 },
  anchor: { flexShrink: 1, minWidth: 0 },
  trigger: { maxWidth: 220 },
  tooltip: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.base },
  empty: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2], flexShrink: 1 },
  emptyText: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
}));
