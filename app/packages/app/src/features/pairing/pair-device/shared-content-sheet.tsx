import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import AppWindow from "lucide-react-native/icons/app-window";
import ArrowUpRight from "lucide-react-native/icons/arrow-up-right";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Clock from "lucide-react-native/icons/clock";
import Copy from "lucide-react-native/icons/copy";
import Film from "lucide-react-native/icons/film";
import Globe2 from "lucide-react-native/icons/earth";
import Link2 from "lucide-react-native/icons/link-2";
import Monitor from "lucide-react-native/icons/monitor";
import Package from "lucide-react-native/icons/package";
import QrCode from "lucide-react-native/icons/qr-code";
import type { LucideIcon } from "lucide-react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { bySizing } from "@/components/ui/control-geometry";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { mutedIconColorMapping } from "@/components/ui/icon-color";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PressHighlight } from "@/components/ui/press-highlight";
import { FormTextInput } from "@/components/ui/form-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { PairingLinkQr } from "./invitation-qr";
import type { SharedContentRow, SharedDevice, SharedTarget } from "./shared-content-model";

type SheetState =
  | { status: "idle" | "loading" | "error" }
  | {
      status: "ready";
      target: SharedTarget | null;
      rows?: SharedContentRow[];
      remotePreview?: boolean;
      itemsPending?: boolean;
      itemsFailed?: boolean;
    };

interface SharedContentSheetProps {
  visible: boolean;
  onClose(): void;
  onRetry(): void;
  slow?: boolean;
  context: string;
  state: SheetState;
  label: string;
  busy: boolean;
  unknown: boolean;
  status: string;
  invitation: { title: string; recipient?: string; shareLink: string; expiresAt?: number } | null;
  streamSources: readonly { id: string; displayLabel?: string }[];
  streamChoice: string;
  onLabel(label: string): void;
  onCreate(): void;
  onCopy(): void;
  onResetInvitation(): void;
  onOpenSettings(): void;
  onStreamChoice(id: string): void;
  onSelect(id: string): void;
  onRevoke?(device: SharedDevice): void;
}

function targetIcon(target: SharedTarget) {
  if (target.item?.kind === "video") return Film;
  if (target.item || target.publishedBuild || target.missing) return Package;
  return AppWindow;
}

const Glyph = withUnistyles(function GlyphView({
  icon: Icon,
  size = 16,
  color,
}: {
  icon: LucideIcon;
  size?: number;
  color?: string;
}) {
  return <Icon size={size} color={color} strokeWidth={1.5} />;
}, mutedIconColorMapping);

function Hint({ children }: { children: ReactNode }) {
  return <Text style={styles.hint}>{children}</Text>;
}

function TargetRow({
  row,
  selected,
  busy,
  onSelect,
}: {
  row: SharedContentRow;
  selected: boolean;
  busy: boolean;
  onSelect(id: string): void;
}) {
  const { t } = useTranslation();
  const { target, devices } = row;
  const title = target.missing ? t("sharedContent.unavailable") : target.title;
  const meta = target.missing
    ? t("sharedContent.itemUnavailable")
    : target.item?.kind === "video"
      ? t("sharedContent.videoScope")
      : target.item
        ? t("sharedContent.watchOnly")
        : target.publishedBuild
          ? t("sharedContent.buildScope")
          : t("sharedContent.appScope");
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ selected, disabled: busy }}
      disabled={busy}
      testID={target.missing ? "shared-content-unavailable" : undefined}
      onPress={() => onSelect(target.scriptName)}
      highlightStyle={styles.pressed}
      style={[styles.targetRow, selected && styles.selected]}
    >
      <Glyph icon={targetIcon(target)} />
      <View style={styles.fill}>
        <Text style={styles.text} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.hint} numberOfLines={1}>
          {meta}
        </Text>
      </View>
      {devices.length > 0 ? (
        <Hint>{t("sharedContent.deviceCount", { count: devices.length })}</Hint>
      ) : null}
      <Glyph icon={ChevronRight} size={14} />
    </PressHighlight>
  );
}

function TargetGroup({
  title,
  rows,
  selected,
  busy,
  onSelect,
}: {
  title: string;
  rows: SharedContentRow[];
  selected: string | undefined;
  busy: boolean;
  onSelect(id: string): void;
}) {
  if (!rows.length) return null;
  return (
    <View style={styles.group}>
      <Text style={styles.heading}>{title}</Text>
      <View style={styles.card}>
        {rows.map((row, index) => (
          <View key={row.target.scriptName} style={index > 0 && styles.divider}>
            <TargetRow
              row={row}
              selected={selected === row.target.scriptName}
              busy={busy}
              onSelect={onSelect}
            />
          </View>
        ))}
      </View>
    </View>
  );
}

function ExpiringInvitation({
  invitation,
  onCopy,
  onReset,
  busy,
  relayUnavailable,
}: {
  invitation: NonNullable<SharedContentSheetProps["invitation"]>;
  onCopy(): void;
  onReset(): void;
  busy: boolean;
  relayUnavailable: boolean;
}) {
  const { t } = useTranslation();
  const [showQr, setShowQr] = useState(false);
  const [now, setNow] = useState(Date.now);
  const seconds = Math.max(0, Math.ceil(((invitation.expiresAt ?? now) - now) / 1000));
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <View style={styles.group}>
      <View style={styles.actionRow}>
        <Text style={[styles.heading, styles.fill]}>
          {t("sharedContent.invitationFor", { name: invitation.recipient ?? invitation.title })}
        </Text>
        <Button variant="ghost" size="sm" disabled={busy} onPress={onReset}>
          {t("sharedContent.another")}
        </Button>
      </View>
      <View style={styles.linkCard}>
        <View style={styles.inline}>
          <Glyph icon={Clock} size={14} />
          <Hint>
            {seconds ? t("sharedContent.linkRemaining", { time }) : t("sharedContent.expired")}
          </Hint>
        </View>
        {seconds ? (
          <>
            <View style={styles.actionRow}>
              <FormTextInput
                key={invitation.shareLink}
                initialValue={invitation.shareLink}
                style={[styles.input, styles.linkInput]}
                readOnly
                selectTextOnFocus
                accessibilityLabel={t("phoneAudit.share.appLinkLabel")}
                testID="workspace-share-app-link"
              />
              <Button
                variant="default"
                shape="round"
                leftIcon={Copy}
                disabled={busy}
                onPress={onCopy}
                testID="workspace-share-app-copy"
              >
                {t(relayUnavailable ? "phoneAudit.share.copyLink" : "sharedContent.copyRelay")}
              </Button>
            </View>
            <Button
              variant="ghost"
              leftIcon={QrCode}
              onPress={() => setShowQr((open) => !open)}
              style={styles.qrAction}
            >
              {t(showQr ? "sharedContent.hideQr" : "sharedContent.showQr")}
            </Button>
            {showQr ? (
              <PairingLinkQr
                link={invitation.shareLink}
                testID="workspace-share-app-qr"
                accessibilityLabel={t("sharedContent.showQr")}
              />
            ) : null}
          </>
        ) : null}
      </View>
    </View>
  );
}

function InvitationForm({ props, onCancel }: { props: SharedContentSheetProps; onCancel(): void }) {
  const { t } = useTranslation();
  const options = props.streamSources;
  const activeStream = options.find((entry) => entry.id === props.streamChoice);
  const relayUnavailable = props.state.status === "ready" && props.state.remotePreview === false;
  return (
    <View style={styles.group}>
      <Text style={styles.heading}>{t("sharedContent.newInvitation")}</Text>
      <View style={styles.fields}>
        <View style={styles.field}>
          <Text style={styles.heading}>{t("sharedContent.recipient")}</Text>
          <FormTextInput
            initialValue={props.label}
            style={styles.input}
            onChangeText={props.onLabel}
            editable={!props.busy}
            maxLength={80}
            placeholder={t("phoneAudit.share.placeholderApp")}
            accessibilityLabel={t("phoneAudit.share.nameAppA11y")}
            testID="workspace-share-app-label"
          />
        </View>
        {options.length > 0 ? (
          <View style={styles.field}>
            <Text style={styles.heading}>{t("sharedContent.stream")}</Text>
            <DropdownMenu>
              <DropdownMenuTrigger
                style={styles.streamTrigger}
                disabled={props.busy}
                accessibilityLabel={t("sharedContent.stream")}
              >
                <Text style={[styles.text, styles.fill]} numberOfLines={1}>
                  {activeStream
                    ? activeStream.displayLabel || t("sharedContent.stream")
                    : t("sharedContent.noStream")}
                </Text>
                <Glyph icon={ChevronDown} size={14} />
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={() => props.onStreamChoice("")}>
                  {t("sharedContent.noStream")}
                </DropdownMenuItem>
                {options.map((source) => (
                  <DropdownMenuItem
                    key={source.id}
                    onSelect={() => props.onStreamChoice(source.id)}
                  >
                    {source.displayLabel || source.id}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </View>
        ) : null}
      </View>
      {activeStream ? <Hint>{t("sharedContent.streamControl")}</Hint> : null}
      <View style={styles.actionRow}>
        <View style={[styles.inline, styles.lifetime]} testID="workspace-share-app-lifetime">
          <Glyph icon={Clock} size={14} />
          <Hint>{t("sharedContent.lifetime")}</Hint>
        </View>
        <View style={styles.formActions}>
          <Button
            variant="ghost"
            testID="workspace-share-app-cancel"
            onPress={onCancel}
            disabled={props.busy}
          >
            {t("common.actions.cancel")}
          </Button>
          <Button
            variant="default"
            shape="round"
            leftIcon={Link2}
            testID="workspace-share-app-create"
            disabled={props.busy || props.unknown || !props.label.trim()}
            loading={props.busy}
            onPress={props.onCreate}
          >
            {t(relayUnavailable ? "phoneAudit.share.createFirst" : "sharedContent.createRelay")}
          </Button>
        </View>
      </View>
    </View>
  );
}

function ItemDetail({
  row,
  props,
  onCancel,
}: {
  row: SharedContentRow;
  props: SharedContentSheetProps;
  onCancel(): void;
}) {
  const { t } = useTranslation();
  const [composing, setComposing] = useState(true);
  const { target, devices } = row;
  const unavailable = target.available === false;
  const seconds = target.item?.durationSeconds;
  const duration = seconds
    ? `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`
    : null;
  const scope = target.missing
    ? t("sharedContent.itemUnavailable")
    : target.item
      ? [
          t(target.item.kind === "video" ? "sharedContent.export" : "sharedContent.item"),
          duration,
          t("sharedContent.watchOnly"),
        ]
          .filter(Boolean)
          .join(" · ")
      : t("phoneAudit.share.badgeApp");
  return (
    <View style={styles.detail}>
      <View style={styles.inline} testID="workspace-share-app-target">
        <View style={styles.detailIcon}>
          <Glyph icon={targetIcon(target)} size={20} />
        </View>
        <View style={styles.fill}>
          <Text style={styles.detailTitle}>
            {target.missing ? t("sharedContent.unavailable") : target.title}
          </Text>
          <Hint>{scope}</Hint>
        </View>
      </View>
      <View style={styles.group}>
        <Text style={styles.heading}>{t("sharedContent.pairedDevices")}</Text>
        {devices.length > 0 ? (
          <View style={styles.card}>
            {devices.map((device, index) => (
              <View key={device.id} style={[styles.targetRow, index > 0 && styles.divider]}>
                <Glyph icon={Monitor} />
                <Text style={[styles.text, styles.fill]}>{device.label}</Text>
                {props.onRevoke ? (
                  <Button
                    variant="outline"
                    shape="round"
                    disabled={props.busy}
                    onPress={() => props.onRevoke?.(device)}
                  >
                    {t("sharedContent.revoke")}
                  </Button>
                ) : null}
              </View>
            ))}
          </View>
        ) : (
          <Hint>{t("sharedContent.noDevices")}</Hint>
        )}
      </View>
      {target.needsViewerSelection ? (
        <Hint>{t("sharedContent.selectViewerApp")}</Hint>
      ) : unavailable ? (
        <Hint>{t("sharedContent.invitesUnavailable")}</Hint>
      ) : props.invitation ? (
        <ExpiringInvitation
          key={props.invitation.shareLink}
          invitation={props.invitation}
          busy={props.busy}
          relayUnavailable={props.state.status === "ready" && props.state.remotePreview === false}
          onCopy={props.onCopy}
          onReset={props.onResetInvitation}
        />
      ) : composing ? (
        <InvitationForm
          props={props}
          onCancel={() => {
            setComposing(false);
            onCancel();
          }}
        />
      ) : (
        <View style={styles.formActions}>
          <Button variant="default" onPress={() => setComposing(true)}>
            {t("sharedContent.newInvitation")}
          </Button>
        </View>
      )}
      {props.status ? (
        <Text
          accessibilityLiveRegion="polite"
          testID="workspace-share-app-status"
          style={styles.hint}
        >
          {props.status}
        </Text>
      ) : null}
    </View>
  );
}

function SharedContentInventory({
  state,
  compact,
  selected,
  onSelect,
  onRetry,
  slow,
  busy,
}: {
  onRetry(): void;
  slow?: boolean;
  state: SheetState;
  compact: boolean;
  selected?: string;
  onSelect(id: string): void;
  busy: boolean;
}) {
  const { t } = useTranslation();
  const rows = state.status === "ready" ? (state.rows ?? []) : [];
  const current = compact ? undefined : selected;
  return (
    <View style={[styles.inventory, compact && styles.compactInventory]}>
      <TargetGroup
        title={t("sharedContent.sharedNow")}
        rows={rows.filter((entry) => entry.devices.length > 0)}
        selected={current}
        busy={busy}
        onSelect={onSelect}
      />
      <TargetGroup
        title={t("sharedContent.available")}
        rows={rows.filter((entry) => entry.devices.length === 0)}
        selected={current}
        busy={busy}
        onSelect={onSelect}
      />
      {!rows.length || (state.status === "ready" && state.itemsPending) ? (
        <Hint>
          {t(
            state.status === "error"
              ? "sharedContent.loadError"
              : state.status === "ready" && !state.itemsPending
                ? "sharedContent.empty"
                : "sharedContent.loading",
          )}
        </Hint>
      ) : null}
      {slow ? (
        <Text style={styles.hint} accessibilityLiveRegion="polite">
          {t("phoneAudit.share.slowLoading")}
        </Text>
      ) : null}
      {state.status === "ready" && state.itemsFailed ? (
        <Hint>{t("sharedContent.itemsError")}</Hint>
      ) : null}
      {slow || state.status === "error" || (state.status === "ready" && state.itemsFailed) ? (
        <Button variant="outline" size="sm" onPress={onRetry} testID="workspace-share-app-retry">
          {t("common.actions.retry")}
        </Button>
      ) : null}
    </View>
  );
}

function SharedContentFooter({
  compact,
  relayUnavailable,
  onOpenSettings,
}: Pick<SharedContentSheetProps, "onOpenSettings"> & {
  compact: boolean;
  relayUnavailable: boolean;
}) {
  const { t } = useTranslation();
  return (
    <View style={[styles.footer, compact && styles.footerCompact]}>
      <View style={[styles.inline, !compact && styles.fill]}>
        <Glyph icon={Globe2} />
        <Hint>
          {relayUnavailable ? t("sharedContent.relayPlan") : t("sharedContent.relayLimits")}
        </Hint>
      </View>
      <Button
        variant="ghost"
        leftIcon={ArrowUpRight}
        onPress={onOpenSettings}
        testID="workspace-share-app-manage"
      >
        {t("phoneAudit.share.manage")}
      </Button>
    </View>
  );
}

export function SharedContentSheet(props: SharedContentSheetProps) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const [compactItem, setCompactItem] = useState<string | null>(null);
  const { state, onOpenSettings } = props;
  const rows = state.status === "ready" ? (state.rows ?? []) : [];
  const selected = state.status === "ready" ? state.target?.scriptName : undefined;
  const row = rows.find((entry) => entry.target.scriptName === (compact ? compactItem : selected));
  const detail = compact && row != null;
  const back = () => setCompactItem(null);
  const select = (id: string) => {
    if (id !== selected) props.onSelect(id);
    setCompactItem(id);
  };
  const close = () => {
    back();
    props.onClose();
  };
  const header = {
    title: t("sharedContent.title"),
    ...(detail ? { back: { onPress: back, accessibilityLabel: t("common.actions.back") } } : {}),
    ...(props.context
      ? {
          subtitle: (
            <View style={styles.inline}>
              <Glyph icon={Monitor} size={14} />
              <Text numberOfLines={1} style={[styles.hint, styles.fill]}>
                {props.context}
              </Text>
            </View>
          ),
        }
      : {}),
  };
  const relayUnavailable = state.status === "ready" && state.remotePreview === false;
  const footer = useMemo(
    () => (
      <SharedContentFooter
        compact={compact}
        relayUnavailable={relayUnavailable}
        onOpenSettings={onOpenSettings}
      />
    ),
    [compact, onOpenSettings, relayUnavailable],
  );
  return (
    <AdaptiveModalSheet
      header={header}
      visible={props.visible}
      onClose={close}
      webOverlay
      desktopMaxWidth={904}
      contentStyle={styles.content}
      testID="workspace-share-app-sheet"
      footer={footer}
    >
      <View style={[styles.columns, compact && styles.compactColumns]}>
        {!detail ? (
          <SharedContentInventory
            state={state}
            compact={compact}
            selected={selected}
            onSelect={select}
            onRetry={props.onRetry}
            slow={props.slow}
            busy={props.busy}
          />
        ) : null}
        {row ? (
          <ItemDetail
            key={row.target.scriptName}
            row={row}
            props={props}
            onCancel={compact ? back : () => undefined}
          />
        ) : !compact && rows.length > 0 ? (
          <View style={styles.detail}>
            <Hint>{t("sharedContent.selectItem")}</Hint>
          </View>
        ) : null}
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  content: { padding: 0 },
  columns: { flexDirection: "row", minHeight: 410 },
  compactColumns: { flexDirection: "column", minHeight: 0 },
  inventory: {
    flexBasis: "40%",
    padding: theme.spacing[6],
    gap: theme.spacing[6],
    backgroundColor: theme.colors.surface1,
    borderEndWidth: 1,
    borderColor: theme.colors.border,
  },
  compactInventory: {
    flexBasis: "auto",
    backgroundColor: theme.colors.surface0,
    borderEndWidth: 0,
  },
  detail: { flex: 1, minWidth: 0, padding: theme.spacing[6], gap: theme.spacing[6] },
  detailIcon: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface2,
  },
  detailTitle: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
  group: { gap: theme.spacing[2] },
  card: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.xl,
    overflow: "hidden",
  },
  divider: { borderTopWidth: 1, borderColor: theme.colors.border },
  targetRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 60,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    gap: theme.spacing[2],
  },
  selected: { backgroundColor: theme.colors.accentTint },
  pressed: { backgroundColor: theme.colors.interactionHighlight },
  fill: { flex: 1, minWidth: 0 },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
  inline: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  actionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  fields: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[3] },
  field: { flexGrow: 1, flexBasis: 160, gap: theme.spacing[1] },
  input: {
    minHeight: bySizing({ touch: 44, pointer: 32 }),
    paddingHorizontal: theme.spacing[2],
    color: theme.colors.foreground,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    borderColor: theme.colors.border,
    fontSize: theme.fontSize.base,
  },
  streamTrigger: {
    minHeight: bySizing({ touch: 44, pointer: 32 }),
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    borderColor: theme.colors.border,
  },
  // The minimum width moves the buttons below on a phone; native layout otherwise
  // keeps them on this line and squeezes the text into a few letters' width.
  lifetime: { flexGrow: 1, flexShrink: 1, minWidth: 220 },
  linkInput: { flexGrow: 1, flexBasis: 160, minWidth: 0 },
  linkCard: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    backgroundColor: theme.colors.surface1,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.xl,
  },
  qrAction: { alignSelf: "flex-start" },
  formActions: {
    marginStart: "auto",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[1],
  },
  footer: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  footerCompact: { flexDirection: "column", alignItems: "flex-start" },
}));
