// The notice for a Send now whose answer was lost and whose queue could not settle it, in every
// supported locale.
export const queueReceiptResources = {
  en: {
    unconfirmed: "Couldn't confirm the message was sent. Check the chat before sending it again.",
  },
  ar: {
    unconfirmed: "تعذر التأكد من إرسال الرسالة. تحقق من المحادثة قبل إرسالها مرة أخرى.",
  },
  es: {
    unconfirmed:
      "No se pudo confirmar que el mensaje se envió. Revisa el chat antes de enviarlo de nuevo.",
  },
  fr: {
    unconfirmed:
      "Impossible de confirmer l’envoi du message. Vérifiez la conversation avant de le renvoyer.",
  },
  ja: {
    unconfirmed:
      "メッセージが送信されたか確認できませんでした。再送する前にチャットを確認してください。",
  },
  ko: {
    unconfirmed: "메시지가 전송되었는지 확인할 수 없습니다. 다시 보내기 전에 채팅을 확인하세요.",
  },
  "pt-BR": {
    unconfirmed:
      "Não foi possível confirmar que a mensagem foi enviada. Confira o chat antes de enviar de novo.",
  },
  ru: {
    unconfirmed:
      "Не удалось подтвердить, что сообщение отправлено. Проверьте чат, прежде чем отправлять снова.",
  },
  uk: {
    unconfirmed:
      "Не вдалося підтвердити, що повідомлення надіслано. Перевірте чат, перш ніж надсилати знову.",
  },
  "zh-CN": {
    unconfirmed: "无法确认消息是否已发送。再次发送前请先查看聊天。",
  },
} as const;
