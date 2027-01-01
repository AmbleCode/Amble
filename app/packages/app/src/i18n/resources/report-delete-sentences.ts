import type { SupportedLocale } from "../locales";

/** The Reports inbox day headings and delete pass their English sentence as the key. */
export const reportDeleteSentenceResources: Record<SupportedLocale, Record<string, string>> = {
  en: {
    Today: "Today",
    Yesterday: "Yesterday",
    "Delete this report?": "Delete this report?",
    "Delete report": "Delete report",
    "That report could not be deleted.": "That report could not be deleted.",
  },
  ar: {
    Today: "اليوم",
    Yesterday: "أمس",
    "Delete this report?": "هل تريد حذف هذا التقرير؟",
    "Delete report": "حذف التقرير",
    "That report could not be deleted.": "تعذر حذف هذا التقرير.",
  },
  es: {
    Today: "Hoy",
    Yesterday: "Ayer",
    "Delete this report?": "¿Eliminar este informe?",
    "Delete report": "Eliminar informe",
    "That report could not be deleted.": "No se pudo eliminar ese informe.",
  },
  fr: {
    Today: "Aujourd’hui",
    Yesterday: "Hier",
    "Delete this report?": "Supprimer ce rapport ?",
    "Delete report": "Supprimer le rapport",
    "That report could not be deleted.": "Impossible de supprimer ce rapport.",
  },
  ja: {
    Today: "今日",
    Yesterday: "昨日",
    "Delete this report?": "このレポートを削除しますか？",
    "Delete report": "レポートを削除",
    "That report could not be deleted.": "そのレポートを削除できませんでした。",
  },
  ko: {
    Today: "오늘",
    Yesterday: "어제",
    "Delete this report?": "이 보고서를 삭제할까요?",
    "Delete report": "보고서 삭제",
    "That report could not be deleted.": "해당 보고서를 삭제할 수 없습니다.",
  },
  "pt-BR": {
    Today: "Hoje",
    Yesterday: "Ontem",
    "Delete this report?": "Excluir este relatório?",
    "Delete report": "Excluir relatório",
    "That report could not be deleted.": "Não foi possível excluir esse relatório.",
  },
  ru: {
    Today: "Сегодня",
    Yesterday: "Вчера",
    "Delete this report?": "Удалить этот отчёт?",
    "Delete report": "Удалить отчёт",
    "That report could not be deleted.": "Не удалось удалить этот отчёт.",
  },
  uk: {
    Today: "Сьогодні",
    Yesterday: "Учора",
    "Delete this report?": "Видалити цей звіт?",
    "Delete report": "Видалити звіт",
    "That report could not be deleted.": "Не вдалося видалити цей звіт.",
  },
  "zh-CN": {
    Today: "今天",
    Yesterday: "昨天",
    "Delete this report?": "删除此报告？",
    "Delete report": "删除报告",
    "That report could not be deleted.": "无法删除该报告。",
  },
};
