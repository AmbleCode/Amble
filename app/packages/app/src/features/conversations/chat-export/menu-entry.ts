import { i18n } from "@/i18n/i18next";

/** The "Export Chat…" row of an agent tab's menu, on desktop and phone. */
export function chatExportMenuEntry(agentId: string, menuTestIDBase: string) {
  return {
    kind: "item" as const,
    key: "export-chat",
    label: i18n.t("chatExport.action"),
    icon: "external-link" as const,
    testID: `${menuTestIDBase}-export-chat`,
    onSelect: () => {
      // Loaded on press: the menu model stays free of the host client and file system.
      void import("./export-chat").then(({ exportChat }) => exportChat(agentId));
    },
  };
}
