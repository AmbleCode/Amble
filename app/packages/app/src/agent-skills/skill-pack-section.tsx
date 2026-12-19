import { useRouter, type Href } from "expo-router";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { useToast } from "@/contexts/toast-context";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";
import { confirmDialog } from "@/utils/confirm-dialog";
import { useSkillLibrary } from "./use-skill-library";

function matchesSearch(search: string, title: string, hint: string): boolean {
  const term = search.trim().toLowerCase();
  if (!term) return true;
  const haystack = `${title} ${hint} skills hermes library`.toLowerCase();
  return term.split(/\s+/).every((token) => haystack.includes(token));
}

/**
 * The "Amble Skills" install row on the Add-ons page. One click adds every shipped skill that
 * does not conflict with a skill the person already has. Once all are added, the row leads to the
 * skill library, where each can be removed or read.
 */
export function SkillPackSection({ serverId, search = "" }: { serverId: string; search?: string }) {
  const { t } = useTranslation();
  const toast = useToast();
  const router = useRouter();
  const { available, query, total, installedCount, isInstallingAll, installAll } =
    useSkillLibrary(serverId);
  const title = t("skillLibrary.pack.title");
  const hint = t("skillLibrary.pack.hint");

  const install = useCallback(async () => {
    const confirmed = await confirmDialog({
      title: t("skillLibrary.pack.confirmTitle"),
      message:
        total > 0
          ? t("skillLibrary.pack.confirmMessage", { count: total })
          : t("skillLibrary.pack.hint"),
      confirmLabel: t("skillLibrary.pack.install"),
    });
    if (!confirmed) return;
    try {
      const result = await installAll();
      const lines = [t("skillLibrary.pack.added", { count: result.added })];
      if (result.conflicts.length > 0) {
        lines.push(t("skillLibrary.pack.skipped", { count: result.conflicts.length }));
      }
      toast.show(lines.join(" "), { variant: "success" });
    } catch {
      toast.error(t("skillLibrary.pack.failed"));
    }
  }, [installAll, t, toast, total]);

  const manage = useCallback(() => {
    router.push(buildSettingsHostSectionRoute(serverId, "skills") as Href);
  }, [router, serverId]);

  if (!available) return null;
  if (!matchesSearch(search, title, hint)) return null;
  const loading = query.isLoading;
  const fullyInstalled = total > 0 && installedCount >= total;
  let actionLabel = t("skillLibrary.pack.install");
  if (isInstallingAll) actionLabel = t("skillLibrary.pack.installing");
  else if (fullyInstalled) actionLabel = t("skillLibrary.pack.manage");
  let hintText = hint;
  if (total > 0) {
    hintText = `${hint}\n${t("skillLibrary.pack.progress", { installed: installedCount, total })}`;
  } else if (loading) {
    hintText = `${hint}\n${t("skillLibrary.pack.loading")}`;
  }
  return (
    <SettingsSection title={title} testID="skill-pack-section">
      <SettingsCard testID="skill-pack-card">
        <SettingsRow
          label={t("skillLibrary.pack.rowTitle")}
          hint={hintText}
          testID="skill-pack-row"
        >
          <Button
            variant={fullyInstalled ? "outline" : "default"}
            onPress={fullyInstalled ? manage : install}
            loading={isInstallingAll}
            disabled={isInstallingAll || loading}
            accessibilityLabel={fullyInstalled ? t("skillLibrary.pack.manage") : actionLabel}
            testID={fullyInstalled ? "skill-pack-manage" : "skill-pack-install"}
          >
            {actionLabel}
          </Button>
        </SettingsRow>
      </SettingsCard>
    </SettingsSection>
  );
}
