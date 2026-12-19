// Per-agent notification controls, in every supported locale.
export const agentNotificationsResources = {
  en: {
    scope: "This agent on this device. Activity stays visible in Amble.",
    olderHost:
      "Update Amble on this computer to mute push notifications by agent. Your saved choice applies to local alerts only.",
    globalOff: "All activity alerts are off in Settings. Resuming this agent keeps that setting.",
    soundDefault: "Device default",
  },
  ar: {
    scope: "هذا الوكيل على هذا الجهاز. يبقى النشاط مرئيًا في Amble.",
    olderHost:
      "حدّث Amble على هذا الكمبيوتر لكتم إشعارات الدفع حسب الوكيل. ينطبق اختيارك المحفوظ على التنبيهات المحلية فقط.",
    globalOff: "جميع تنبيهات النشاط متوقفة في الإعدادات. استئناف هذا الوكيل يُبقي هذا الإعداد.",
    soundDefault: "افتراضي الجهاز",
  },
  es: {
    scope: "Este agente en este dispositivo. La actividad sigue visible en Amble.",
    olderHost:
      "Actualiza Amble en este equipo para silenciar las notificaciones push por agente. Tu elección guardada solo se aplica a las alertas locales.",
    globalOff:
      "Todas las alertas de actividad están desactivadas en Ajustes. Reanudar este agente mantiene ese ajuste.",
    soundDefault: "Predeterminado del dispositivo",
  },
  fr: {
    scope: "Cet agent sur cet appareil. L'activité reste visible dans Amble.",
    olderHost:
      "Mettez à jour Amble sur cet ordinateur pour couper les notifications push par agent. Votre choix enregistré ne s'applique qu'aux alertes locales.",
    globalOff:
      "Toutes les alertes d'activité sont désactivées dans Réglages. Reprendre cet agent conserve ce réglage.",
    soundDefault: "Par défaut de l'appareil",
  },
  ja: {
    scope: "このデバイス上のこのエージェントです。アクティビティは Amble に表示されたままです。",
    olderHost:
      "このコンピューターの Amble を更新すると、エージェントごとにプッシュ通知をミュートできます。保存した選択はローカル通知にのみ適用されます。",
    globalOff:
      "設定ですべてのアクティビティ通知がオフです。このエージェントを再開してもその設定は維持されます。",
    soundDefault: "デバイスのデフォルト",
  },
  ko: {
    scope: "이 기기의 이 에이전트입니다. 활동은 Amble에 계속 표시됩니다.",
    olderHost:
      "이 컴퓨터의 Amble을 업데이트하면 에이전트별로 푸시 알림을 음소거할 수 있습니다. 저장된 선택은 로컬 알림에만 적용됩니다.",
    globalOff:
      "설정에서 모든 활동 알림이 꺼져 있습니다. 이 에이전트를 다시 켜도 이 설정은 유지됩니다.",
    soundDefault: "기기 기본값",
  },
  "pt-BR": {
    scope: "Este agente neste dispositivo. A atividade continua visível no Amble.",
    olderHost:
      "Atualize o Amble neste computador para silenciar notificações push por agente. Sua escolha salva se aplica apenas aos alertas locais.",
    globalOff:
      "Todos os alertas de atividade estão desligados em Configurações. Retomar este agente mantém essa configuração.",
    soundDefault: "Padrão do dispositivo",
  },
  ru: {
    scope: "Этот агент на этом устройстве. Активность остаётся видимой в Amble.",
    olderHost:
      "Обновите Amble на этом компьютере, чтобы отключать push-уведомления для отдельных агентов. Сохранённый выбор применяется только к локальным оповещениям.",
    globalOff:
      "Все оповещения об активности отключены в настройках. Возобновление этого агента сохранит эту настройку.",
    soundDefault: "По умолчанию устройства",
  },
  uk: {
    scope: "Цей агент на цьому пристрої. Активність залишається видимою в Amble.",
    olderHost:
      "Оновіть Amble на цьому комп’ютері, щоб вимикати push-сповіщення для окремих агентів. Збережений вибір застосовується лише до локальних оповіщень.",
    globalOff:
      "Усі сповіщення про активність вимкнено в налаштуваннях. Відновлення цього агента збереже це налаштування.",
    soundDefault: "Типово для пристрою",
  },
  "zh-CN": {
    scope: "此设备上的此智能体。活动仍会在 Amble 中显示。",
    olderHost: "更新此电脑上的 Amble 即可按智能体静音推送通知。你保存的选择仅适用于本地提醒。",
    globalOff: "所有活动提醒已在设置中关闭。恢复此智能体不会改变该设置。",
    soundDefault: "设备默认",
  },
} as const;
