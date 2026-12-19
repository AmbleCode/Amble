/**
 * Short action labels shared by the Bots owner approvals, connection catalogue and computer
 * rules controls added in v0.2.2. The screen strings used to be English literals, so every locale
 * fell back to English.
 */
export const botsActionsResources = {
  en: {
    approve: "Approve",
    decline: "Decline",
    approved: "Approved",
    apps: "Apps",
    setUpInTools: "Set up in Connections",
    tryAgain: "Try again",
    turnOff: "Turn off",
    turningOff: "Turning off…",
    allow: "Allow",
    allowedWithoutAsking: "Allowed without asking",
    deleteSpecialistTitle: "Delete specialist?",
    deleteSpecialistMessage:
      "This removes this specialist, its local task draft and its schedules. Existing Amble conversations remain in History.",
    deleteSpecialistConfirm: "Delete specialist",
    deleteSpecialistFailed:
      "Could not revoke existing chat access or delete this specialist's schedules. Reconnect the linked computers and try again. DOTS_GRANT_FAILED",
    spaceNotLinked:
      "Not linked to a computer, so this Bot's chats can't open its pages yet. Open this Space's settings and choose Link Space. ({{code}})",
    spaceElsewhere:
      "Linked to a different computer from this Bot's, so this Bot's chats can't open its pages. ({{code}})",
    spaceWaiting: "Waiting for your approval",
    spaceRequested: "Requested in Bot settings. Approving applies it once.",
  },
  ar: {
    approve: "موافقة",
    decline: "رفض",
    approved: "تمت الموافقة",
    apps: "التطبيقات",
    setUpInTools: "الإعداد في الاتصالات",
    tryAgain: "المحاولة مرة أخرى",
    turnOff: "إيقاف",
    turningOff: "جارٍ الإيقاف…",
    allow: "السماح",
    allowedWithoutAsking: "مسموح دون سؤال",
    deleteSpecialistTitle: "حذف الأخصائي؟",
    deleteSpecialistMessage:
      "يؤدي هذا إلى حذف الأخصائي ومسودة المهمة المحلية وجداوله الزمنية. تبقى محادثات Amble الحالية في السجل.",
    deleteSpecialistConfirm: "حذف الأخصائي",
    deleteSpecialistFailed:
      "تعذر إلغاء وصول المحادثات الحالية أو حذف جداول هذا الأخصائي. أعد توصيل الحواسيب المرتبطة ثم حاول مرة أخرى. DOTS_GRANT_FAILED",
    spaceNotLinked:
      "هذه المساحة غير مرتبطة بأي كمبيوتر، لذا لا يمكن لمحادثات هذا Bot فتح صفحاتها بعد. افتح إعدادات المساحة واختر ربط المساحة. ({{code}})",
    spaceElsewhere:
      "هذه المساحة مرتبطة بكمبيوتر غير كمبيوتر هذا Bot، لذا لا يمكن لمحادثاته فتح صفحاتها. ({{code}})",
    spaceWaiting: "في انتظار موافقتك",
    spaceRequested: "طُلب من إعدادات Bot. تؤدي الموافقة إلى تطبيقه مرة واحدة.",
  },
  es: {
    approve: "Aprobar",
    decline: "Rechazar",
    approved: "Aprobado",
    apps: "Aplicaciones",
    setUpInTools: "Configurar en Conexiones",
    tryAgain: "Reintentar",
    turnOff: "Desactivar",
    turningOff: "Desactivando…",
    allow: "Permitir",
    allowedWithoutAsking: "Permitido sin preguntar",
    deleteSpecialistTitle: "¿Eliminar especialista?",
    deleteSpecialistMessage:
      "Esto elimina este especialista, su borrador de tarea local y sus programaciones. Las conversaciones existentes de Amble permanecen en el Historial.",
    deleteSpecialistConfirm: "Eliminar especialista",
    deleteSpecialistFailed:
      "No se pudo revocar el acceso a los chats existentes ni eliminar las programaciones de este especialista. Vuelve a conectar los ordenadores vinculados e inténtalo de nuevo. DOTS_GRANT_FAILED",
    spaceNotLinked:
      "No está vinculado a ningún ordenador, así que los chats de este Bot aún no pueden abrir sus páginas. Abre los ajustes de este Space y elige vincularlo. ({{code}})",
    spaceElsewhere:
      "Está vinculado a un ordenador distinto del de este Bot, así que sus chats no pueden abrir sus páginas. ({{code}})",
    spaceWaiting: "Esperando tu aprobación",
    spaceRequested: "Solicitado en los ajustes del Bot. Al aprobarlo se aplica una vez.",
  },
  fr: {
    approve: "Approuver",
    decline: "Refuser",
    approved: "Approuvé",
    apps: "Applications",
    setUpInTools: "Configurer dans Connexions",
    tryAgain: "Réessayer",
    turnOff: "Désactiver",
    turningOff: "Désactivation…",
    allow: "Autoriser",
    allowedWithoutAsking: "Autorisé sans demander",
    deleteSpecialistTitle: "Supprimer le spécialiste ?",
    deleteSpecialistMessage:
      "Cela supprime ce spécialiste, son brouillon de tâche local et ses planifications. Les conversations Amble existantes restent dans l’historique.",
    deleteSpecialistConfirm: "Supprimer le spécialiste",
    deleteSpecialistFailed:
      "Impossible de révoquer l’accès aux conversations existantes ou de supprimer les planifications de ce spécialiste. Reconnectez les ordinateurs liés et réessayez. DOTS_GRANT_FAILED",
    spaceNotLinked:
      "Cet espace n’est lié à aucun ordinateur : les discussions de ce Bot ne peuvent pas encore ouvrir ses pages. Ouvrez les réglages de l’espace et liez-le. ({{code}})",
    spaceElsewhere:
      "Cet espace est lié à un autre ordinateur que celui de ce Bot : ses discussions ne peuvent pas ouvrir ses pages. ({{code}})",
    spaceWaiting: "En attente de votre approbation",
    spaceRequested: "Demandé dans les réglages du Bot. L’approbation l’applique une seule fois.",
  },
  ja: {
    approve: "承認",
    decline: "拒否",
    approved: "承認済み",
    apps: "アプリ",
    setUpInTools: "接続で設定",
    tryAgain: "再試行",
    turnOff: "オフにする",
    turningOff: "オフにしています…",
    allow: "許可",
    allowedWithoutAsking: "確認なしで許可",
    deleteSpecialistTitle: "スペシャリストを削除しますか？",
    deleteSpecialistMessage:
      "このスペシャリスト、ローカルのタスク下書き、スケジュールを削除します。既存の Amble の会話は履歴に残ります。",
    deleteSpecialistConfirm: "スペシャリストを削除",
    deleteSpecialistFailed:
      "既存のチャットアクセスを取り消せなかったか、このスペシャリストのスケジュールを削除できませんでした。リンクされたコンピューターを再接続して、もう一度お試しください。DOTS_GRANT_FAILED",
    spaceNotLinked:
      "どのコンピューターにもリンクされていないため、このBotのチャットはまだページを開けません。このスペースの設定を開いてリンクしてください。（{{code}}）",
    spaceElsewhere:
      "このBotとは別のコンピューターにリンクされているため、このBotのチャットはページを開けません。（{{code}}）",
    spaceWaiting: "承認待ち",
    spaceRequested: "Bot の設定からのリクエストです。承認すると一度だけ適用されます。",
  },
  ko: {
    approve: "승인",
    decline: "거부",
    approved: "승인됨",
    apps: "앱",
    setUpInTools: "연결에서 설정",
    tryAgain: "다시 시도",
    turnOff: "끄기",
    turningOff: "끄는 중…",
    allow: "허용",
    allowedWithoutAsking: "묻지 않고 허용",
    deleteSpecialistTitle: "전문가를 삭제할까요?",
    deleteSpecialistMessage:
      "이 전문가, 로컬 작업 초안 및 일정을 삭제합니다. 기존 Amble 대화는 기록에 남습니다.",
    deleteSpecialistConfirm: "전문가 삭제",
    deleteSpecialistFailed:
      "기존 채팅 액세스를 취소하거나 이 전문가의 일정을 삭제하지 못했습니다. 연결된 컴퓨터를 다시 연결한 후 다시 시도하세요. DOTS_GRANT_FAILED",
    spaceNotLinked:
      "연결된 컴퓨터가 없어 이 Bot의 채팅에서 아직 페이지를 열 수 없습니다. 이 스페이스의 설정을 열고 연결하세요. ({{code}})",
    spaceElsewhere:
      "이 Bot과 다른 컴퓨터에 연결되어 있어 이 Bot의 채팅에서 페이지를 열 수 없습니다. ({{code}})",
    spaceWaiting: "승인 대기 중",
    spaceRequested: "Bot 설정에서 요청했습니다. 승인하면 한 번 적용됩니다.",
  },
  "pt-BR": {
    approve: "Aprovar",
    decline: "Recusar",
    approved: "Aprovado",
    apps: "Aplicativos",
    setUpInTools: "Configurar em Conexões",
    tryAgain: "Tentar novamente",
    turnOff: "Desativar",
    turningOff: "Desativando…",
    allow: "Permitir",
    allowedWithoutAsking: "Permitido sem perguntar",
    deleteSpecialistTitle: "Excluir especialista?",
    deleteSpecialistMessage:
      "Isto remove este especialista, o rascunho de tarefa local e as programações. As conversas existentes do Amble permanecem no Histórico.",
    deleteSpecialistConfirm: "Excluir especialista",
    deleteSpecialistFailed:
      "Não foi possível revogar o acesso aos chats existentes nem excluir as programações deste especialista. Reconecte os computadores vinculados e tente novamente. DOTS_GRANT_FAILED",
    spaceNotLinked:
      "Não está vinculado a um computador, então as conversas deste Bot ainda não podem abrir as páginas. Abra as configurações deste Space e vincule-o. ({{code}})",
    spaceElsewhere:
      "Está vinculado a um computador diferente do deste Bot, então as conversas dele não podem abrir as páginas. ({{code}})",
    spaceWaiting: "Aguardando sua aprovação",
    spaceRequested: "Solicitado nas configurações do Bot. A aprovação aplica uma única vez.",
  },
  ru: {
    approve: "Одобрить",
    decline: "Отклонить",
    approved: "Одобрено",
    apps: "Приложения",
    setUpInTools: "Настроить в Подключениях",
    tryAgain: "Повторить",
    turnOff: "Отключить",
    turningOff: "Отключение…",
    allow: "Разрешить",
    allowedWithoutAsking: "Разрешено без запроса",
    deleteSpecialistTitle: "Удалить специалиста?",
    deleteSpecialistMessage:
      "Это удалит специалиста, локальный черновик задачи и его расписания. Существующие беседы Amble останутся в истории.",
    deleteSpecialistConfirm: "Удалить специалиста",
    deleteSpecialistFailed:
      "Не удалось отозвать доступ к существующим чатам или удалить расписания этого специалиста. Подключите связанные компьютеры заново и повторите попытку. DOTS_GRANT_FAILED",
    spaceNotLinked:
      "Пространство не привязано к компьютеру, поэтому чаты этого Bot пока не могут открывать его страницы. Откройте настройки пространства и привяжите его. ({{code}})",
    spaceElsewhere:
      "Пространство привязано не к тому компьютеру, на котором работает этот Bot, поэтому его чаты не могут открывать страницы. ({{code}})",
    spaceWaiting: "Ожидает вашего одобрения",
    spaceRequested: "Запрошено в настройках Bot. После одобрения применяется один раз.",
  },
  uk: {
    approve: "Схвалити",
    decline: "Відхилити",
    approved: "Схвалено",
    apps: "Застосунки",
    setUpInTools: "Налаштувати в Підключеннях",
    tryAgain: "Спробувати знову",
    turnOff: "Вимкнути",
    turningOff: "Вимикання…",
    allow: "Дозволити",
    allowedWithoutAsking: "Дозволено без запиту",
    deleteSpecialistTitle: "Видалити спеціаліста?",
    deleteSpecialistMessage:
      "Це видалить спеціаліста, локальний чернетковий варіант завдання та його розклади. Наявні розмови Amble залишаться в історії.",
    deleteSpecialistConfirm: "Видалити спеціаліста",
    deleteSpecialistFailed:
      "Не вдалося скасувати доступ до наявних чатів або видалити розклади цього спеціаліста. Повторно підключіть пов’язані комп'ютери та спробуйте ще раз. DOTS_GRANT_FAILED",
    spaceNotLinked:
      "Простір не прив’язано до комп’ютера, тому чати цього Bot поки не можуть відкривати його сторінки. Відкрийте налаштування простору та прив’яжіть його. ({{code}})",
    spaceElsewhere:
      "Простір прив’язано не до того комп’ютера, на якому працює цей Bot, тому його чати не можуть відкривати сторінки. ({{code}})",
    spaceWaiting: "Очікує вашого схвалення",
    spaceRequested: "Запитано в налаштуваннях Bot. Після схвалення застосовується один раз.",
  },
  "zh-CN": {
    approve: "批准",
    decline: "拒绝",
    approved: "已批准",
    apps: "应用",
    setUpInTools: "在连接中设置",
    tryAgain: "重试",
    turnOff: "关闭",
    turningOff: "正在关闭…",
    allow: "允许",
    allowedWithoutAsking: "无需询问即允许",
    deleteSpecialistTitle: "删除专家？",
    deleteSpecialistMessage:
      "这将删除此专家、其本地任务草稿及其时间表。现有的 Amble 对话仍保留在历史记录中。",
    deleteSpecialistConfirm: "删除专家",
    deleteSpecialistFailed:
      "无法撤销现有聊天访问权限或删除此专家的时间表。请重新连接已关联的电脑后重试。DOTS_GRANT_FAILED",
    spaceNotLinked:
      "未关联到任何电脑，因此此 Bot 的聊天还无法打开其中的页面。请打开该空间的设置并进行关联。（{{code}}）",
    spaceElsewhere:
      "该空间关联的电脑与此 Bot 所在的电脑不同，因此此 Bot 的聊天无法打开其中的页面。（{{code}}）",
    spaceWaiting: "等待你的批准",
    spaceRequested: "来自 Bot 设置的请求。批准后仅应用一次。",
  },
};
