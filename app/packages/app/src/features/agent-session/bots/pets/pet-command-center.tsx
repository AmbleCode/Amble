import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useCommandCenterActions } from "@/command-center/provider";
import type { CommandCenterContribution } from "@/command-center/contributions";
import { isWeb } from "@/constants/platform";
import { usePetPrefsStore } from "./pet-prefs-store";
import { customChoiceId } from "./custom-pets";
import { OFFERED_PETS, petChoiceId } from "./petdex";
import { useCustomPets } from "./use-pet";

const GROUP = "pets";
const BASE_KEYWORDS = ["pet", "pets", "mascot", "companion", "avatar", "icon"] as const;

/**
 * Adds the pet picker to the command center (Cmd/Ctrl+K):
 * type "pet" or a name to adopt one for the selected bot, or to show or hide the floating pet.
 * Registered only on web and desktop and only while a bot is selected, because a pet belongs to
 * a bot and the floating pet draws only there.
 */
export function PetCommandCenter({
  dot,
  setMascot,
}: {
  dot: { id: string; mascot?: string } | undefined;
  setMascot(dotId: string, mascot: string | undefined): void;
}) {
  const { t } = useTranslation();
  const floating = usePetPrefsStore((s) => s.floating);
  const setFloating = usePetPrefsStore((s) => s.setFloating);
  const mine = useCustomPets();
  const dotId = dot?.id;
  const current = dot?.mascot;
  const actions = useMemo<readonly CommandCenterContribution[]>(() => {
    if (!dotId) return [];
    const pet = t("Pet");
    const list: CommandCenterContribution[] = [
      {
        id: "pets-toggle",
        group: "actions",
        groupRank: 0,
        rank: 20,
        keywords: [...BASE_KEYWORDS, "show", "hide", "floating"],
        visibility: "query",
        run: () => setFloating(!floating),
        presentation: { kind: "action", title: floating ? t("Hide pet") : t("Show pet") },
      },
      {
        id: "pets-builtin",
        group: GROUP,
        groupRank: 5,
        rank: 0,
        keywords: [...BASE_KEYWORDS, "default", "ball"],
        visibility: "query",
        run: () => setMascot(dotId, undefined),
        presentation: {
          kind: "choice",
          path: [pet, t("Default ball")],
          selected: !current?.startsWith("pet:") && !current?.startsWith("ball:"),
        },
      },
    ];
    OFFERED_PETS.forEach((entry, index) => {
      const choice = petChoiceId(entry.slug);
      list.push({
        id: choice,
        group: GROUP,
        groupRank: 5,
        rank: index + 1,
        keywords: [...BASE_KEYWORDS, entry.displayName, entry.slug, entry.creator],
        visibility: "query",
        run: () => {
          setMascot(dotId, choice);
          setFloating(true);
        },
        presentation: {
          kind: "choice",
          path: [pet, entry.displayName],
          selected: current === choice,
        },
      });
    });
    mine.forEach((entry, index) => {
      const choice = customChoiceId(entry.slug);
      list.push({
        id: choice,
        group: GROUP,
        groupRank: 5,
        // Imported pets come first: they are the person's own.
        rank: -mine.length + index,
        keywords: [...BASE_KEYWORDS, entry.displayName, "imported", "mine", "my"],
        visibility: "query",
        run: () => {
          setMascot(dotId, choice);
          setFloating(true);
        },
        presentation: {
          kind: "choice",
          path: [pet, entry.displayName],
          selected: current === choice,
        },
      });
    });
    return list;
  }, [current, dotId, floating, mine, setFloating, setMascot, t]);
  useCommandCenterActions({ sourceId: "bot-pets", enabled: isWeb && Boolean(dotId), actions });
  return null;
}
