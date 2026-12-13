import type { SupportedLocale } from "../locales";

// Strings for the read-only chat history tab and its attachment pill. Owned by
// features/conversations/chat-history-source; the core catalogs carry none of them.
const en = {
  open: "Open chat history attachment",
  title: "Chat history",
  snapshot:
    "The original conversation is no longer available. Showing the copy saved with this message.",
  unavailable: "This chat history is no longer available.",
};

type Copy = typeof en;

export const chatHistoryResources: Record<SupportedLocale, Copy> = {
  en,
  ar: {
    open: "فتح سجل الدردشة",
    title: "سجل الدردشة",
    snapshot: "المحادثة الأصلية لم تعد متاحة. يتم عرض النسخة المحفوظة مع هذه الرسالة.",
    unavailable: "سجل الدردشة هذا لم يعد متاحًا.",
  },
  es: {
    open: "Abrir historial del chat",
    title: "Historial del chat",
    snapshot:
      "La conversación original ya no está disponible. Se muestra la copia guardada con este mensaje.",
    unavailable: "Este historial del chat ya no está disponible.",
  },
  fr: {
    open: "Ouvrir l’historique du chat",
    title: "Historique du chat",
    snapshot:
      "La conversation d’origine n’est plus disponible. Affichage de la copie enregistrée avec ce message.",
    unavailable: "Cet historique du chat n’est plus disponible.",
  },
  ja: {
    open: "チャット履歴を開く",
    title: "チャット履歴",
    snapshot:
      "元の会話は利用できなくなりました。このメッセージと一緒に保存されたコピーを表示しています。",
    unavailable: "このチャット履歴は利用できなくなりました。",
  },
  ko: {
    open: "채팅 기록 열기",
    title: "채팅 기록",
    snapshot: "원래 대화를 더 이상 사용할 수 없습니다. 이 메시지와 함께 저장된 사본을 표시합니다.",
    unavailable: "이 채팅 기록을 더 이상 사용할 수 없습니다.",
  },
  "pt-BR": {
    open: "Abrir histórico do chat",
    title: "Histórico do chat",
    snapshot:
      "A conversa original não está mais disponível. Mostrando a cópia salva com esta mensagem.",
    unavailable: "Este histórico do chat não está mais disponível.",
  },
  ru: {
    open: "Открыть историю чата",
    title: "История чата",
    snapshot: "Исходный разговор больше недоступен. Показана копия, сохранённая с этим сообщением.",
    unavailable: "Эта история чата больше недоступна.",
  },
  "zh-CN": {
    open: "打开聊天记录",
    title: "聊天记录",
    snapshot: "原始对话已不可用。正在显示随此消息保存的副本。",
    unavailable: "此聊天记录已不可用。",
  },
  uk: {
    open: "Відкрити історію чату",
    title: "Історія чату",
    snapshot:
      "Оригінальна розмова більше недоступна. Показано копію, збережену разом із цим повідомленням.",
    unavailable: "Ця історія чату більше недоступна.",
  },
};
