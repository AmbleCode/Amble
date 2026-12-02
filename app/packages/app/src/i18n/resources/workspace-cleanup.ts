/**
 * Cleanup labels for host-owned workspaces (ADR-0318). A Bot run and a schedule
 * run each created their workspace; the label names why it exists, not who may
 * remove it. Bot stays "Bot" in every language.
 */
export const workspaceCleanupResources = {
  en: {
    reasonBotRun: "Bot run",
    reasonAutomationRun: "Schedule run",
  },
  ar: {
    reasonBotRun: "تشغيل Bot",
    reasonAutomationRun: "تشغيل مجدول",
  },
  es: {
    reasonBotRun: "Ejecución de Bot",
    reasonAutomationRun: "Ejecución programada",
  },
  fr: {
    reasonBotRun: "Exécution de Bot",
    reasonAutomationRun: "Exécution planifiée",
  },
  ja: {
    reasonBotRun: "Bot の実行",
    reasonAutomationRun: "スケジュール実行",
  },
  ko: {
    reasonBotRun: "Bot 실행",
    reasonAutomationRun: "일정 실행",
  },
  "pt-BR": {
    reasonBotRun: "Execução do Bot",
    reasonAutomationRun: "Execução agendada",
  },
  ru: {
    reasonBotRun: "Запуск Bot",
    reasonAutomationRun: "Запуск по расписанию",
  },
  uk: {
    reasonBotRun: "Запуск Bot",
    reasonAutomationRun: "Запуск за розкладом",
  },
  "zh-CN": {
    reasonBotRun: "Bot 运行",
    reasonAutomationRun: "计划运行",
  },
} as const;
