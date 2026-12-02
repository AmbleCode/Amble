import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { GIT_TOOLS_COPY } from "./text";
const keys = new Map<string, string>(
  Object.entries(GIT_TOOLS_COPY).map(([key, value]) => [value, key]),
);
const repositoryKeys = new Map([
  ["Recent", "recent"],
  ["Ahead", "ahead"],
  ["Open commit", "openCommit"],
]);
export function useGitToolsCopy() {
  const { t } = useTranslation();
  return useCallback(
    (english: string, values?: Record<string, string | number>) => {
      const key = keys.get(english);
      if (key) return t(`panels.repository.gitTools.${key}`, { defaultValue: english, ...values });
      if (english === "Compare versions") return t("panels.file.editor.compareVersions", values);
      const repositoryKey = repositoryKeys.get(english);
      if (repositoryKey) return t(`panels.repository.${repositoryKey}`, values);
      const diagnostic = english.match(/^([A-Z_]+): (.*)$/u);
      const reasonKey = diagnostic ? keys.get(diagnostic[2]) : undefined;
      return reasonKey && diagnostic
        ? `${diagnostic[1]}: ${t(`panels.repository.gitTools.${reasonKey}`, { defaultValue: diagnostic[2], ...values })}`
        : english;
    },
    [t],
  );
}
