/** Settings > AI & agents > Orchestration: how replies from other agents reach a working agent. */
export const agentReplyDeliveryResources = {
  en: {
    label: "Subagent replies",
    descriptions: {
      steer: "Steer: join the running turn, or wait if the agent can't.",
      interrupt:
        "Interrupt: stop the turn and start again with the reply. Waits if a permission request is open.",
      queue: "Queue: wait until the turn ends.",
    },
    saveError: "Could not save. Try again.",
  },
  ar: {
    label: "ردود الوكلاء الفرعيين",
    descriptions: {
      steer: "التوجيه: ينضم إلى الدور الجاري، أو ينتظر إذا لم يدعم الوكيل ذلك.",
      interrupt: "المقاطعة: توقف الدور وتبدأ من جديد بالرد. تنتظر إذا كان هناك طلب إذن مفتوح.",
      queue: "الانتظار: حتى ينتهي الدور.",
    },
    saveError: "تعذّر الحفظ. أعد المحاولة.",
  },
  es: {
    label: "Respuestas de subagentes",
    descriptions: {
      steer: "Dirigir: se une al turno en curso, o espera si el agente no puede.",
      interrupt:
        "Interrumpir: detiene el turno y empieza otro con la respuesta. Espera si hay una solicitud de permiso abierta.",
      queue: "Poner en cola: espera a que termine el turno.",
    },
    saveError: "No se pudo guardar. Inténtalo de nuevo.",
  },
  fr: {
    label: "Réponses des sous-agents",
    descriptions: {
      steer: "Orienter : rejoint le tour en cours, ou attend si l'agent ne le permet pas.",
      interrupt:
        "Interrompre : arrête le tour et recommence avec la réponse. Attend si une demande d'autorisation est ouverte.",
      queue: "Mettre en file : attend la fin du tour.",
    },
    saveError: "Enregistrement impossible. Réessayez.",
  },
  ja: {
    label: "サブエージェントの返信",
    descriptions: {
      steer: "ステア：実行中のターンに加えます。非対応の場合は待ちます。",
      interrupt: "割り込み：ターンを止め、返信で再開します。許可リクエストがある間は待ちます。",
      queue: "キュー：ターンの終了を待ちます。",
    },
    saveError: "保存できませんでした。もう一度お試しください。",
  },
  ko: {
    label: "하위 에이전트 답장",
    descriptions: {
      steer: "조정: 실행 중인 턴에 합류합니다. 지원하지 않으면 기다립니다.",
      interrupt: "중단: 턴을 멈추고 답장으로 다시 시작합니다. 권한 요청이 열려 있으면 기다립니다.",
      queue: "대기열: 턴이 끝날 때까지 기다립니다.",
    },
    saveError: "저장하지 못했습니다. 다시 시도하세요.",
  },
  "pt-BR": {
    label: "Respostas de subagentes",
    descriptions: {
      steer: "Direcionar: entra no turno em andamento ou espera se o agente não puder.",
      interrupt:
        "Interromper: para o turno e recomeça com a resposta. Espera se houver um pedido de permissão aberto.",
      queue: "Enfileirar: espera o turno terminar.",
    },
    saveError: "Não foi possível salvar. Tente novamente.",
  },
  ru: {
    label: "Ответы субагентов",
    descriptions: {
      steer: "Направить: добавить в текущий ход или ждать, если агент так не умеет.",
      interrupt:
        "Прервать: остановить ход и начать заново с ответом. Ждёт, пока открыт запрос разрешения.",
      queue: "В очередь: ждать конца хода.",
    },
    saveError: "Не удалось сохранить. Повторите попытку.",
  },
  uk: {
    label: "Відповіді субагентів",
    descriptions: {
      steer: "Спрямувати: додати до поточного ходу або чекати, якщо агент цього не вміє.",
      interrupt:
        "Перервати: зупинити хід і почати знову з відповіддю. Чекає, поки відкрито запит дозволу.",
      queue: "У чергу: чекати кінця ходу.",
    },
    saveError: "Не вдалося зберегти. Спробуйте ще раз.",
  },
  "zh-CN": {
    label: "子智能体回复",
    descriptions: {
      steer: "引导：加入正在运行的轮次；不支持时则等待。",
      interrupt: "打断：停止当前轮次，用回复重新开始。有待处理的权限请求时会等待。",
      queue: "排队：等当前轮次结束。",
    },
    saveError: "无法保存，请重试。",
  },
} as const;
