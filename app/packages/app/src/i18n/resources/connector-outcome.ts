// The row for a connected-app call that failed but may already have run, in every supported locale.
export const connectorOutcomeResources = {
  en: {
    unknown: "Outcome unknown",
    unknownDetail:
      "No answer came back, so this may already have happened in the app. Check there before trying again.",
  },
  ar: {
    unknown: "النتيجة غير معروفة",
    unknownDetail:
      "لم يصل أي رد، لذا ربما حدث هذا بالفعل في التطبيق. تحقق هناك قبل المحاولة مرة أخرى.",
  },
  es: {
    unknown: "Resultado desconocido",
    unknownDetail:
      "No llegó ninguna respuesta, así que puede que ya haya ocurrido en la app. Compruébalo allí antes de volver a intentarlo.",
  },
  fr: {
    unknown: "Résultat inconnu",
    unknownDetail:
      "Aucune réponse n’est revenue, donc c’est peut-être déjà fait dans l’app. Vérifiez-y avant de réessayer.",
  },
  ja: {
    unknown: "結果は不明",
    unknownDetail:
      "応答が返らなかったため、アプリ内ではすでに実行された可能性があります。再試行する前にアプリで確認してください。",
  },
  ko: {
    unknown: "결과를 알 수 없음",
    unknownDetail:
      "응답이 돌아오지 않아 앱에서 이미 처리되었을 수 있습니다. 다시 시도하기 전에 앱에서 확인하세요.",
  },
  "pt-BR": {
    unknown: "Resultado desconhecido",
    unknownDetail:
      "Nenhuma resposta voltou, então isso pode já ter acontecido no app. Confira lá antes de tentar de novo.",
  },
  ru: {
    unknown: "Результат неизвестен",
    unknownDetail:
      "Ответ не пришёл, поэтому это могло уже произойти в приложении. Проверьте там, прежде чем повторять.",
  },
  uk: {
    unknown: "Результат невідомий",
    unknownDetail:
      "Відповіді не надійшло, тож це могло вже статися в застосунку. Перевірте там, перш ніж повторювати.",
  },
  "zh-CN": {
    unknown: "结果未知",
    unknownDetail: "没有收到回复，所以这件事可能已经在应用中发生。重试前请先到应用里确认。",
  },
} as const;
