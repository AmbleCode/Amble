import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { Switch } from "@/components/ui/switch";
import { getElectronHost } from "@/desktop/electron/host";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { settingsStyles } from "@/styles/settings";
import { confirmDialog } from "@/utils/confirm-dialog";
import { formatGrants, parseGrants, type BrowserAccessPolicy } from "./model";

type OwnerRequest = (input?: BrowserAccessPolicy) => Promise<BrowserAccessPolicy>;
type RenderRows = (rows: ReactNode) => ReactNode;

/**
 * Which agents may use the browser tools. Only the host owner, over local IPC, reads or changes it:
 * a paired client or an agent has no route to it, so it renders nothing there.
 */
export function BrowserAgentAccessSettingsSection({
  serverId,
  renderRows,
}: {
  serverId: string;
  renderRows?: RenderRows;
}) {
  const isLocal = useIsLocalDaemon(serverId);
  const request = isLocal ? getElectronHost()?.remoteOwner?.browserAccess : undefined;
  if (!request) return renderRows?.(null) ?? null;
  return <LocalSettings key={serverId} request={request} renderRows={renderRows} />;
}

function LocalSettings({
  request,
  renderRows,
}: {
  request: OwnerRequest;
  renderRows?: RenderRows;
}) {
  const { t } = useTranslation();
  const [policy, setPolicy] = useState<BrowserAccessPolicy | null>(null);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState<"loading" | "ready" | "saved" | "failed" | "invalid">(
    "loading",
  );
  const [invalidLines, setInvalidLines] = useState<string[]>([]);
  const busy = useRef(false);

  const apply = useCallback(
    async (input?: BrowserAccessPolicy) => {
      if (busy.current) return;
      busy.current = true;
      try {
        const next = await request(input);
        setPolicy(next);
        setDraft(formatGrants(next.grants));
        setStatus(input ? "saved" : "ready");
      } catch {
        setStatus("failed");
      } finally {
        busy.current = false;
      }
    },
    [request],
  );

  useEffect(() => {
    void apply();
  }, [apply]);

  const changeMode = useCallback(
    (listed: boolean) => {
      if (!policy) return;
      if (listed) {
        void apply({ mode: "listed", grants: policy.grants });
        return;
      }
      void confirmDialog({
        title: t("browserAgentAccess.confirmTitle"),
        message: t("browserAgentAccess.confirmMessage"),
        confirmLabel: t("browserAgentAccess.confirmAction"),
        cancelLabel: t("common.actions.cancel"),
        destructive: true,
      }).then((confirmed) => {
        if (confirmed) void apply({ mode: "all", grants: policy.grants });
        return undefined;
      });
    },
    [apply, policy, t],
  );

  const save = useCallback(() => {
    const parsed = parseGrants(draft);
    if (parsed.invalid.length > 0) {
      setInvalidLines(parsed.invalid);
      setStatus("invalid");
      return;
    }
    setInvalidLines([]);
    void apply({ mode: "listed", grants: parsed.grants });
  }, [apply, draft]);

  const listed = policy?.mode === "listed";
  const message =
    status === "invalid"
      ? t("browserAgentAccess.invalid", { lines: invalidLines.join(", ") })
      : status === "ready"
        ? ""
        : t(`browserAgentAccess.status.${status}`);
  const rows = (
    <View testID="browser-agent-access-settings">
      <View style={settingsStyles.row}>
        <View style={settingsStyles.rowContent}>
          <Text style={settingsStyles.rowTitle}>{t("browserAgentAccess.label")}</Text>
          <Text
            style={
              status === "failed" || status === "invalid"
                ? settingsStyles.rowError
                : settingsStyles.rowHint
            }
            accessibilityRole={status === "failed" || status === "invalid" ? "alert" : "text"}
          >
            {listed ? t("browserAgentAccess.hintListed") : t("browserAgentAccess.hintAll")}{" "}
            {message}
          </Text>
        </View>
        <Switch
          value={listed}
          onValueChange={changeMode}
          disabled={policy === null}
          accessibilityLabel={t("browserAgentAccess.label")}
          testID="browser-agent-access-toggle"
        />
      </View>
      {listed ? (
        <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
          <View style={settingsStyles.rowContent}>
            <Text style={settingsStyles.rowHint}>{t("browserAgentAccess.listHelp")}</Text>
            <FormTextInput
              initialValue={draft}
              onChangeText={setDraft}
              multiline
              placeholder={t("browserAgentAccess.placeholder")}
              accessibilityLabel={t("browserAgentAccess.listLabel")}
              testID="browser-agent-access-list"
            />
          </View>
          <Button variant="outline" size="sm" onPress={save} testID="browser-agent-access-save">
            {t("common.actions.save")}
          </Button>
        </View>
      ) : null}
    </View>
  );
  return renderRows?.(rows) ?? rows;
}
