import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import type { WorkspaceShareSummary } from "@getpaseo/protocol/workspace-share";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { useToast } from "@/contexts/toast-context";
import { settingsStyles } from "@/styles/settings";
import { confirmDialog } from "@/utils/confirm-dialog";
import { formatShareTime, shareErrorCode, shareForChat, shareReason } from "./model";
import { sharedChatStyles as styles } from "./styles";
import { sharesChanged, useOwnerShares } from "./use-owner-shares";

export interface InviteSheetProps {
  serverId: string;
  agentId: string;
  onClose: () => void;
}

type OwnerClient = ReturnType<typeof useOwnerShares>["client"];

interface Inspection {
  code: string | null;
  /** The chat's permission mode now, named in the warning. */
  mode: string | null;
  lanOnly: boolean;
}

/** Asks the computer about the chat again whenever `revision` changes. */
function useInspection(
  client: OwnerClient,
  agentId: string,
  revision: string,
  onError: (code: string) => void,
): Inspection | null {
  const [inspection, setInspection] = useState<Inspection | null>(null);
  useEffect(() => {
    if (!client) return;
    let current = true;
    void client.inspectWorkspaceShare(agentId).then(
      (result) => {
        if (current)
          setInspection({
            code: result.code,
            mode: result.mode ?? null,
            lanOnly: result.reachable.lan && !result.reachable.relay,
          });
        return undefined;
      },
      (error: unknown) => {
        if (current) onError(shareErrorCode(error));
      },
    );
    return () => {
      current = false;
    };
  }, [agentId, client, onError, revision]);
  return inspection;
}

/** The Owner's actions on this chat's share. */
function useShareActions(
  client: OwnerClient,
  serverId: string,
  agentId: string,
  share: WorkspaceShareSummary | null,
) {
  const { t } = useTranslation();
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // A failed action asks the computer again, so a changed chat is described afresh.
  const [attempt, setAttempt] = useState(0);
  const live = share !== null && share.state !== "ended";
  const inspection = useInspection(
    client,
    agentId,
    `${live}:${share?.state ?? ""}:${attempt}`,
    setFailure,
  );

  const act = useCallback(
    async (work: () => Promise<void>) => {
      setBusy(true);
      setFailure(null);
      try {
        await work();
      } catch (error) {
        setFailure(shareErrorCode(error));
        setAttempt((value) => value + 1);
      } finally {
        setBusy(false);
        sharesChanged(serverId);
      }
    },
    [serverId],
  );

  const create = useCallback(
    () =>
      void (async () => {
        // Every link is confirmed against the warning first; the computer requires it too.
        const mode = inspection?.mode;
        const parts = [
          t("sharedChat.warning"),
          ...(mode ? [t("sharedChat.currentMode", { mode })] : []),
          t("sharedChat.warningAfter"),
        ];
        const accepted = await confirmDialog({
          title: t("sharedChat.confirmTitle"),
          message: parts.join("\n\n"),
          confirmLabel: t("sharedChat.confirm"),
          cancelLabel: t("sharedChat.cancel"),
          destructive: true,
        });
        if (!accepted) return;
        await act(async () => {
          const created = await client!.createWorkspaceShare(agentId, true);
          setLink(created.invitation);
        });
      })(),
    [act, agentId, client, inspection, t],
  );
  const stop = useCallback(
    (target: WorkspaceShareSummary) =>
      void act(async () => {
        await client!.revokeWorkspaceShare(target.id);
        setLink(null);
      }),
    [act, client],
  );
  const renew = useCallback(
    (target: WorkspaceShareSummary) =>
      void act(async () => {
        await client!.renewWorkspaceShare(target.id);
      }),
    [act, client],
  );

  return { ready: Boolean(client), inspection, link, busy, failure, create, stop, renew };
}

/** What creating a link lets other people do, said before every link. */
function Warning({ mode }: { mode: string | null }) {
  const { t } = useTranslation();
  return (
    <View style={[settingsStyles.card, styles.card]} testID="shared-chat-warning">
      <Text style={styles.label}>{t("sharedChat.warningTitle")}</Text>
      <Text style={styles.error} accessibilityRole="alert">
        {t("sharedChat.warning")}
      </Text>
      {mode ? (
        <Text style={styles.label} testID="shared-chat-mode">
          {t("sharedChat.currentMode", { mode })}
        </Text>
      ) : null}
      <Text style={styles.body}>{t("sharedChat.warningAfter")}</Text>
      <Text style={styles.body}>{t("sharedChat.approvals")}</Text>
    </View>
  );
}

/** Shown once, right after the link is created. */
function LinkCard({ link, lanOnly }: { link: string; lanOnly: boolean }) {
  const { t } = useTranslation();
  const toast = useToast();
  const copy = useCallback(async () => {
    try {
      await Clipboard.setStringAsync(link);
      toast.copied(t("sharedChat.copied"));
    } catch {
      toast.error(t("sharedChat.failed", { code: "WORKSPACE_SHARE_UNAVAILABLE" }));
    }
  }, [link, t, toast]);
  return (
    <View style={[settingsStyles.card, styles.card]}>
      <Text style={styles.label}>{t("sharedChat.link")}</Text>
      <Text selectable style={styles.code} numberOfLines={4} testID="shared-chat-invitation">
        {link}
      </Text>
      <Text style={styles.body}>{t("sharedChat.linkHint")}</Text>
      {lanOnly ? <Text style={styles.body}>{t("sharedChat.lanOnly")}</Text> : null}
      <Button onPress={copy} style={styles.fullWidth} testID="shared-chat-copy">
        {t("sharedChat.copy")}
      </Button>
    </View>
  );
}

/** Why sharing is unavailable or the last action failed. */
function ShareProblem({ code }: { code: string | null }) {
  const { t } = useTranslation();
  if (!code) return null;
  const reason = shareReason(code);
  return (
    <Text style={styles.error} accessibilityRole="alert" testID="shared-chat-error">
      {t(`sharedChat.${reason.key}`, { code: reason.code })}
    </Text>
  );
}

function CreateButton({
  busy,
  disabled,
  onPress,
}: {
  busy: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Button
      disabled={disabled}
      loading={busy}
      onPress={onPress}
      style={styles.fullWidth}
      testID="shared-chat-create"
    >
      {busy ? t("sharedChat.creating") : t("sharedChat.create")}
    </Button>
  );
}

/** The latest failure, else why this chat can't be shared while it isn't. */
function problemCode(
  failure: string | null,
  inspection: Inspection | null,
  live: boolean,
): string | null {
  if (failure) return failure;
  return live ? null : (inspection?.code ?? null);
}

/**
 * Mounted only while open, so the link shown once is dropped from memory when it closes.
 * Opening it creates nothing: a link exists only after the explicit, confirmed Create action.
 */
export function InviteSheet({ serverId, agentId, onClose }: InviteSheetProps) {
  const { t, i18n } = useTranslation();
  const { client, shares, now, error: listError } = useOwnerShares(serverId);
  const share = shareForChat(shares, agentId, now);
  const live = share !== null && share.state !== "ended";
  const actions = useShareActions(client, serverId, agentId, share);
  const { inspection, link, busy, ready } = actions;

  const header = useMemo(() => ({ title: t("sharedChat.title") }), [t]);
  const footer = useMemo(
    () => (
      <View style={styles.footer}>
        <Button variant="outline" onPress={onClose} testID="shared-chat-done">
          {t("sharedChat.done")}
        </Button>
      </View>
    ),
    [onClose, t],
  );
  const problem = problemCode(actions.failure ?? listError, inspection, live);
  const blocked = busy || !ready || inspection === null || inspection.code !== null;

  return (
    <AdaptiveModalSheet
      visible
      onClose={onClose}
      header={header}
      desktopMaxWidth={520}
      testID="shared-chat-invite-sheet"
      footer={footer}
    >
      <View style={styles.content}>
        <Text style={styles.body}>{t("sharedChat.can")}</Text>
        <Text style={styles.body}>{t("sharedChat.cannot")}</Text>
        <Warning mode={inspection?.mode ?? null} />
        <Text style={styles.body}>{t("sharedChat.timing")}</Text>
        <ShareProblem code={problem} />
        {link && live ? <LinkCard link={link} lanOnly={inspection?.lanOnly ?? false} /> : null}
        {share ? (
          <ShareCard
            share={share}
            locale={i18n.language}
            disabled={busy || !ready}
            onStop={actions.stop}
            onRenew={actions.renew}
          />
        ) : null}
        {!live ? <CreateButton busy={busy} disabled={blocked} onPress={actions.create} /> : null}
      </View>
    </AdaptiveModalSheet>
  );
}

function ShareCard({
  share,
  locale,
  disabled,
  onStop,
  onRenew,
}: {
  share: WorkspaceShareSummary;
  locale: string;
  disabled: boolean;
  onStop: (share: WorkspaceShareSummary) => void;
  onRenew: (share: WorkspaceShareSummary) => void;
}) {
  const { t } = useTranslation();
  const stop = useCallback(() => onStop(share), [onStop, share]);
  const renew = useCallback(() => onRenew(share), [onRenew, share]);
  const live = share.state !== "ended";
  const time = formatShareTime(share.expiresAt, locale);
  let status = t("sharedChat.nobody", { time });
  if (share.participants.length > 0)
    status = t("sharedChat.here", { names: share.participants.join(", "), time });
  if (!live) status = t("sharedChat.ended");
  return (
    <View style={[settingsStyles.card, styles.card]} testID="shared-chat-status">
      <Text style={styles.body}>{status}</Text>
      {live ? (
        <View style={styles.actions}>
          <Button
            size="sm"
            variant="outline"
            disabled={disabled}
            onPress={renew}
            testID="shared-chat-renew"
          >
            {t("sharedChat.renew")}
          </Button>
          <Button
            size="sm"
            variant="destructive"
            disabled={disabled}
            onPress={stop}
            testID="shared-chat-stop"
          >
            {t("sharedChat.stop")}
          </Button>
        </View>
      ) : null}
    </View>
  );
}
