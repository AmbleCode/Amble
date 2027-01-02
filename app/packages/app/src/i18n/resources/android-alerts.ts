// Android's two alert switches (Settings > Notifications), in every supported locale.
export const androidAlertsResources = {
  en: {
    title: "Android",
    background: {
      label: "Background alerts",
      hint: "Stays connected to your computer and alerts you without push notifications. Android shows a notification while this is on, and it uses more battery.",
      oldHost: "Update Amble on your computer to get background alerts from it.",
    },
    live: {
      label: "Live status",
      hint: "Shows running chats as an Android Live Update.",
      unsupported: "Needs Android 16 or later.",
      blocked: "Live Updates are turned off for Amble in Android's notification settings.",
    },
  },
  ar: {
    title: "Android",
    background: {
      label: "التنبيهات في الخلفية",
      hint: "يبقى متصلاً بحاسوبك وينبهك دون إشعارات الدفع. يعرض Android إشعارًا أثناء تشغيل هذا الخيار، ويستهلك بطارية أكثر.",
      oldHost: "حدّث Amble على حاسوبك لتصلك منه التنبيهات في الخلفية.",
    },
    live: {
      label: "الحالة المباشرة",
      hint: "يعرض المحادثات الجارية كتحديث مباشر في Android.",
      unsupported: "يتطلب Android 16 أو أحدث.",
      blocked: "التحديثات المباشرة متوقفة لتطبيق Amble في إعدادات إشعارات Android.",
    },
  },
  es: {
    title: "Android",
    background: {
      label: "Alertas en segundo plano",
      hint: "Sigue conectado a tu ordenador y te avisa sin notificaciones push. Android muestra una notificación mientras está activado y consume más batería.",
      oldHost: "Actualiza Amble en tu ordenador para recibir sus alertas en segundo plano.",
    },
    live: {
      label: "Estado en directo",
      hint: "Muestra los chats en curso como una actualización en directo de Android.",
      unsupported: "Requiere Android 16 o posterior.",
      blocked:
        "Las actualizaciones en directo están desactivadas para Amble en los ajustes de notificaciones de Android.",
    },
  },
  fr: {
    title: "Android",
    background: {
      label: "Alertes en arrière-plan",
      hint: "Reste connecté à votre ordinateur et vous alerte sans notifications push. Android affiche une notification tant que l'option est activée, et la batterie est davantage sollicitée.",
      oldHost:
        "Mettez à jour Amble sur votre ordinateur pour en recevoir les alertes en arrière-plan.",
    },
    live: {
      label: "État en direct",
      hint: "Affiche les discussions en cours comme une mise à jour en direct d'Android.",
      unsupported: "Nécessite Android 16 ou une version ultérieure.",
      blocked:
        "Les mises à jour en direct sont désactivées pour Amble dans les réglages de notification d'Android.",
    },
  },
  ja: {
    title: "Android",
    background: {
      label: "バックグラウンド通知",
      hint: "コンピューターとの接続を保ち、プッシュ通知なしで知らせます。オンの間は Android に通知が表示され、バッテリー消費が増えます。",
      oldHost: "バックグラウンド通知を受け取るには、コンピューターの Amble を更新してください。",
    },
    live: {
      label: "ライブステータス",
      hint: "実行中のチャットを Android のライブアップデートとして表示します。",
      unsupported: "Android 16 以降が必要です。",
      blocked: "Android の通知設定で Amble のライブアップデートがオフになっています。",
    },
  },
  ko: {
    title: "Android",
    background: {
      label: "백그라운드 알림",
      hint: "컴퓨터와 연결을 유지하며 푸시 알림 없이 알려 줍니다. 켜져 있는 동안 Android에 알림이 표시되고 배터리를 더 사용합니다.",
      oldHost: "백그라운드 알림을 받으려면 컴퓨터의 Amble을 업데이트하세요.",
    },
    live: {
      label: "실시간 상태",
      hint: "실행 중인 채팅을 Android 실시간 업데이트로 표시합니다.",
      unsupported: "Android 16 이상이 필요합니다.",
      blocked: "Android 알림 설정에서 Amble의 실시간 업데이트가 꺼져 있습니다.",
    },
  },
  "pt-BR": {
    title: "Android",
    background: {
      label: "Alertas em segundo plano",
      hint: "Fica conectado ao seu computador e avisa sem notificações push. O Android mostra uma notificação enquanto isto está ligado, e o consumo de bateria aumenta.",
      oldHost: "Atualize o Amble no seu computador para receber os alertas dele em segundo plano.",
    },
    live: {
      label: "Status ao vivo",
      hint: "Mostra as conversas em andamento como uma Atualização ao vivo do Android.",
      unsupported: "Requer Android 16 ou posterior.",
      blocked:
        "As Atualizações ao vivo estão desligadas para o Amble nas configurações de notificação do Android.",
    },
  },
  ru: {
    title: "Android",
    background: {
      label: "Фоновые оповещения",
      hint: "Поддерживает связь с компьютером и оповещает без push-уведомлений. Пока функция включена, Android показывает уведомление, а расход батареи выше.",
      oldHost: "Обновите Amble на компьютере, чтобы получать от него фоновые оповещения.",
    },
    live: {
      label: "Статус в реальном времени",
      hint: "Показывает идущие чаты как Live-обновление Android.",
      unsupported: "Требуется Android 16 или новее.",
      blocked: "Live-обновления для Amble выключены в настройках уведомлений Android.",
    },
  },
  uk: {
    title: "Android",
    background: {
      label: "Фонові сповіщення",
      hint: "Підтримує зв’язок із комп’ютером і сповіщає без push-повідомлень. Поки функцію ввімкнено, Android показує сповіщення, а витрата заряду більша.",
      oldHost: "Оновіть Amble на комп’ютері, щоб отримувати від нього фонові сповіщення.",
    },
    live: {
      label: "Стан наживо",
      hint: "Показує активні чати як Live-оновлення Android.",
      unsupported: "Потрібен Android 16 або новіший.",
      blocked: "Live-оновлення для Amble вимкнено в налаштуваннях сповіщень Android.",
    },
  },
  "zh-CN": {
    title: "Android",
    background: {
      label: "后台提醒",
      hint: "保持与电脑的连接，无需推送通知即可提醒你。开启期间 Android 会显示一条通知，耗电也会增加。",
      oldHost: "请更新电脑上的 Amble，以接收它的后台提醒。",
    },
    live: {
      label: "实时状态",
      hint: "将正在运行的聊天显示为 Android 实时更新。",
      unsupported: "需要 Android 16 或更高版本。",
      blocked: "Android 通知设置中已关闭 Amble 的实时更新。",
    },
  },
};
