/** Moving a Bot's chat to another Bot, for every supported locale. */
export const botsMoveChatResources = {
  en: {
    action: "Move chat to another Bot",
    title: "Move chat",
    search: "Search your Bots",
    explain:
      "The Bot you choose gets everything said so far and answers with its own instructions, model and memory. This chat is then archived. {{from}} keeps its memory and routines.",
    none: "Create another Bot first.",
    noticeTitle: "Moving this chat to {{to}}",
    noticeSend: "Send a message to finish. Earlier messages go along as context for {{to}}.",
    noticeKeeps: "Until then nothing changes. Files and {{from}}'s memory don't move.",
    stay: "Keep it with {{from}}",
    busy: "Wait for this reply to finish, then move the chat.",
    "source-offline": "This chat's computer is offline. Nothing changed.",
    refused: "This chat couldn't be handed over. Nothing changed.",
    missingHistory:
      "The earlier messages are not attached, so this was not sent. Move the chat again.",
  },
  ar: {
    action: "نقل المحادثة إلى بوت آخر",
    title: "نقل المحادثة",
    search: "ابحث في البوتات",
    explain:
      "يحصل البوت الذي تختاره على كل ما قيل حتى الآن ويرد بتعليماته ونموذجه وذاكرته. ثم تُؤرشف هذه المحادثة. يحتفظ {{from}} بذاكرته وإجراءاته الروتينية.",
    none: "أنشئ بوتًا آخر أولًا.",
    noticeTitle: "جارٍ نقل هذه المحادثة إلى {{to}}",
    noticeSend: "أرسل رسالة لإتمام النقل. تنتقل الرسائل السابقة كسياق إلى {{to}}.",
    noticeKeeps: "لا يتغير شيء حتى ذلك الحين. لا تنتقل الملفات ولا ذاكرة {{from}}.",
    stay: "إبقاؤها مع {{from}}",
    busy: "انتظر حتى ينتهي هذا الرد، ثم انقل المحادثة.",
    "source-offline": "جهاز هذه المحادثة غير متصل. لم يتغير شيء.",
    refused: "تعذّر تسليم هذه المحادثة. لم يتغير شيء.",
    missingHistory: "الرسائل السابقة غير مرفقة، لذا لم يُرسل هذا. انقل المحادثة مرة أخرى.",
  },
  es: {
    action: "Mover el chat a otro Bot",
    title: "Mover chat",
    search: "Buscar en tus Bots",
    explain:
      "El Bot que elijas recibe todo lo dicho hasta ahora y responde con sus propias instrucciones, modelo y memoria. Después este chat se archiva. {{from}} conserva su memoria y sus rutinas.",
    none: "Crea otro Bot primero.",
    noticeTitle: "Moviendo este chat a {{to}}",
    noticeSend:
      "Envía un mensaje para terminar. Los mensajes anteriores van como contexto para {{to}}.",
    noticeKeeps:
      "Hasta entonces no cambia nada. Los archivos y la memoria de {{from}} no se mueven.",
    stay: "Dejarlo con {{from}}",
    busy: "Espera a que termine esta respuesta y luego mueve el chat.",
    "source-offline": "El ordenador de este chat está sin conexión. No ha cambiado nada.",
    refused: "No se pudo entregar este chat. No ha cambiado nada.",
    missingHistory:
      "Los mensajes anteriores no están adjuntos, así que no se ha enviado. Vuelve a mover el chat.",
  },
  fr: {
    action: "Déplacer la discussion vers un autre Bot",
    title: "Déplacer la discussion",
    search: "Rechercher vos Bots",
    explain:
      "Le Bot choisi reçoit tout ce qui a été dit et répond avec ses propres instructions, son modèle et sa mémoire. Cette discussion est ensuite archivée. {{from}} garde sa mémoire et ses routines.",
    none: "Créez d’abord un autre Bot.",
    noticeTitle: "Déplacement de cette discussion vers {{to}}",
    noticeSend:
      "Envoyez un message pour terminer. Les messages précédents servent de contexte à {{to}}.",
    noticeKeeps:
      "D’ici là, rien ne change. Les fichiers et la mémoire de {{from}} ne sont pas déplacés.",
    stay: "La laisser avec {{from}}",
    busy: "Attendez la fin de cette réponse, puis déplacez la discussion.",
    "source-offline": "L’ordinateur de cette discussion est hors ligne. Rien n’a changé.",
    refused: "Impossible de transmettre cette discussion. Rien n’a changé.",
    missingHistory:
      "Les messages précédents ne sont pas joints, l’envoi n’a donc pas eu lieu. Déplacez à nouveau la discussion.",
  },
  ja: {
    action: "チャットを別の Bot に移動",
    title: "チャットを移動",
    search: "Bot を検索",
    explain:
      "選んだ Bot はこれまでの会話をすべて受け取り、自分の指示、モデル、記憶で応答します。その後このチャットはアーカイブされます。記憶とルーティンは {{from}} に残ります。",
    none: "先に別の Bot を作成してください。",
    noticeTitle: "このチャットを {{to}} に移動中",
    noticeSend:
      "メッセージを送ると完了します。これまでのメッセージは {{to}} への文脈として引き継がれます。",
    noticeKeeps: "それまでは何も変わりません。ファイルと {{from}} の記憶は移動しません。",
    stay: "{{from}} に残す",
    busy: "この返信が終わってから移動してください。",
    "source-offline": "このチャットのコンピュータはオフラインです。何も変更されていません。",
    refused: "このチャットを引き継げませんでした。何も変更されていません。",
    missingHistory:
      "以前のメッセージが添付されていないため、送信されませんでした。もう一度移動してください。",
  },
  ko: {
    action: "채팅을 다른 Bot으로 옮기기",
    title: "채팅 옮기기",
    search: "Bot 검색",
    explain:
      "선택한 Bot이 지금까지의 모든 대화를 받아 자신의 지침, 모델, 기억으로 답합니다. 그 후 이 채팅은 보관됩니다. {{from}}의 기억과 루틴은 그대로 남습니다.",
    none: "먼저 다른 Bot을 만드세요.",
    noticeTitle: "이 채팅을 {{to}}(으)로 옮기는 중",
    noticeSend: "메시지를 보내면 완료됩니다. 이전 메시지는 {{to}}에게 맥락으로 전달됩니다.",
    noticeKeeps: "그전까지는 아무것도 바뀌지 않습니다. 파일과 {{from}}의 기억은 옮겨지지 않습니다.",
    stay: "{{from}}에 두기",
    busy: "답변이 끝난 뒤 채팅을 옮기세요.",
    "source-offline": "이 채팅의 컴퓨터가 오프라인입니다. 변경된 것은 없습니다.",
    refused: "이 채팅을 넘기지 못했습니다. 변경된 것은 없습니다.",
    missingHistory: "이전 메시지가 첨부되지 않아 보내지 않았습니다. 채팅을 다시 옮기세요.",
  },
  "pt-BR": {
    action: "Mover o chat para outro Bot",
    title: "Mover chat",
    search: "Buscar seus Bots",
    explain:
      "O Bot escolhido recebe tudo o que foi dito e responde com as próprias instruções, modelo e memória. Depois este chat é arquivado. {{from}} mantém a memória e as rotinas.",
    none: "Crie outro Bot primeiro.",
    noticeTitle: "Movendo este chat para {{to}}",
    noticeSend:
      "Envie uma mensagem para concluir. As mensagens anteriores vão como contexto para {{to}}.",
    noticeKeeps: "Até lá nada muda. Arquivos e a memória de {{from}} não são movidos.",
    stay: "Manter com {{from}}",
    busy: "Aguarde esta resposta terminar e depois mova o chat.",
    "source-offline": "O computador deste chat está offline. Nada mudou.",
    refused: "Não foi possível repassar este chat. Nada mudou.",
    missingHistory:
      "As mensagens anteriores não estão anexadas, então isto não foi enviado. Mova o chat novamente.",
  },
  ru: {
    action: "Переместить чат другому боту",
    title: "Переместить чат",
    search: "Поиск по ботам",
    explain:
      "Выбранный бот получит всё сказанное и будет отвечать по своим инструкциям, со своей моделью и памятью. Затем этот чат архивируется. Память и рутины {{from}} остаются у него.",
    none: "Сначала создайте ещё одного бота.",
    noticeTitle: "Чат перемещается к {{to}}",
    noticeSend:
      "Отправьте сообщение, чтобы завершить. Прежние сообщения передаются {{to}} как контекст.",
    noticeKeeps: "До этого ничего не меняется. Файлы и память {{from}} не переносятся.",
    stay: "Оставить у {{from}}",
    busy: "Дождитесь конца ответа, затем переместите чат.",
    "source-offline": "Компьютер этого чата не в сети. Ничего не изменилось.",
    refused: "Не удалось передать этот чат. Ничего не изменилось.",
    missingHistory:
      "Прежние сообщения не прикреплены, поэтому сообщение не отправлено. Переместите чат снова.",
  },
  uk: {
    action: "Перемістити чат іншому боту",
    title: "Перемістити чат",
    search: "Пошук ботів",
    explain:
      "Вибраний бот отримає все сказане й відповідатиме за власними інструкціями, зі своєю моделлю та пам’яттю. Потім цей чат буде заархівовано. Пам’ять і рутини {{from}} залишаються в нього.",
    none: "Спочатку створіть ще одного бота.",
    noticeTitle: "Чат переміщується до {{to}}",
    noticeSend:
      "Надішліть повідомлення, щоб завершити. Попередні повідомлення передаються {{to}} як контекст.",
    noticeKeeps: "До того нічого не змінюється. Файли й пам’ять {{from}} не переносяться.",
    stay: "Залишити в {{from}}",
    busy: "Дочекайтеся завершення відповіді, потім перемістіть чат.",
    "source-offline": "Комп’ютер цього чату не в мережі. Нічого не змінено.",
    refused: "Не вдалося передати цей чат. Нічого не змінено.",
    missingHistory:
      "Попередні повідомлення не прикріплені, тому не надіслано. Перемістіть чат знову.",
  },
  "zh-CN": {
    action: "将聊天移给其他 Bot",
    title: "移动聊天",
    search: "搜索你的 Bot",
    explain:
      "所选 Bot 会获得目前的全部对话内容，并使用它自己的指令、模型和记忆回复。随后此聊天会归档。{{from}} 保留自己的记忆和例行任务。",
    none: "请先创建另一个 Bot。",
    noticeTitle: "正在将此聊天移给 {{to}}",
    noticeSend: "发送一条消息即可完成。之前的消息会作为上下文交给 {{to}}。",
    noticeKeeps: "在此之前不会有任何改变。文件和 {{from}} 的记忆不会移动。",
    stay: "继续留在 {{from}}",
    busy: "请等本次回复完成后再移动聊天。",
    "source-offline": "此聊天所在的电脑已离线。未做任何更改。",
    refused: "无法移交此聊天。未做任何更改。",
    missingHistory: "之前的消息未附上，因此未发送。请重新移动聊天。",
  },
};
