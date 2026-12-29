/** Settings > AI & agents > Orchestration: how replies from other agents reach a working agent. */
export const agentReplyDeliveryResources = {
  en: {
    label: "Subagent replies",
    alwaysSteer: "Always steer",
    steering: "Joining the current turn",
    descriptions: {
      "always-steer":
        "Always steer: join the running turn and keep trying until it can. Agents that can't steer wait until the turn ends.",
      steer: "Steer: join the running turn, or wait if the agent can't.",
      interrupt:
        "Interrupt: stop the turn and start again with the reply. Waits if a permission request is open.",
      queue: "Queue: wait until the turn ends.",
    },
    saveError: "Could not save. Try again.",
  },
  ar: {
    label: "ردود الوكلاء الفرعيين",
    alwaysSteer: "التوجيه دائمًا",
    steering: "ينضم إلى الدور الحالي",
    descriptions: {
      "always-steer":
        "التوجيه دائمًا: ينضم إلى الدور الجاري ويواصل المحاولة حتى ينجح. الوكلاء الذين لا يدعمون التوجيه ينتظرون حتى ينتهي الدور.",
      steer: "التوجيه: ينضم إلى الدور الجاري، أو ينتظر إذا لم يدعم الوكيل ذلك.",
      interrupt: "المقاطعة: توقف الدور وتبدأ من جديد بالرد. تنتظر إذا كان هناك طلب إذن مفتوح.",
      queue: "الانتظار: حتى ينتهي الدور.",
    },
    saveError: "تعذّر الحفظ. أعد المحاولة.",
  },
  es: {
    label: "Respuestas de subagentes",
    alwaysSteer: "Dirigir siempre",
    steering: "Uniéndose al turno actual",
    descriptions: {
      "always-steer":
        "Dirigir siempre: se une al turno en curso y lo sigue intentando hasta lograrlo. Los agentes que no pueden esperan a que termine el turno.",
      steer: "Dirigir: se une al turno en curso, o espera si el agente no puede.",
      interrupt:
        "Interrumpir: detiene el turno y empieza otro con la respuesta. Espera si hay una solicitud de permiso abierta.",
      queue: "Poner en cola: espera a que termine el turno.",
    },
    saveError: "No se pudo guardar. Inténtalo de nuevo.",
  },
  fr: {
    label: "Réponses des sous-agents",
    alwaysSteer: "Toujours orienter",
    steering: "Rejoint le tour en cours",
    descriptions: {
      "always-steer":
        "Toujours orienter : rejoint le tour en cours et réessaie jusqu'à y parvenir. Les agents qui ne le permettent pas attendent la fin du tour.",
      steer: "Orienter : rejoint le tour en cours, ou attend si l'agent ne le permet pas.",
      interrupt:
        "Interrompre : arrête le tour et recommence avec la réponse. Attend si une demande d'autorisation est ouverte.",
      queue: "Mettre en file : attend la fin du tour.",
    },
    saveError: "Enregistrement impossible. Réessayez.",
  },
  ja: {
    label: "サブエージェントの返信",
    alwaysSteer: "常にステア",
    steering: "現在のターンに参加中",
    descriptions: {
      "always-steer":
        "常にステア：実行中のターンに加え、できるまで再試行します。非対応のエージェントはターンの終了を待ちます。",
      steer: "ステア：実行中のターンに加えます。非対応の場合は待ちます。",
      interrupt: "割り込み：ターンを止め、返信で再開します。許可リクエストがある間は待ちます。",
      queue: "キュー：ターンの終了を待ちます。",
    },
    saveError: "保存できませんでした。もう一度お試しください。",
  },
  ko: {
    label: "하위 에이전트 답장",
    alwaysSteer: "항상 조정",
    steering: "현재 턴에 합류하는 중",
    descriptions: {
      "always-steer":
        "항상 조정: 실행 중인 턴에 합류하며, 될 때까지 다시 시도합니다. 지원하지 않는 에이전트는 턴이 끝날 때까지 기다립니다.",
      steer: "조정: 실행 중인 턴에 합류합니다. 지원하지 않으면 기다립니다.",
      interrupt: "중단: 턴을 멈추고 답장으로 다시 시작합니다. 권한 요청이 열려 있으면 기다립니다.",
      queue: "대기열: 턴이 끝날 때까지 기다립니다.",
    },
    saveError: "저장하지 못했습니다. 다시 시도하세요.",
  },
  "pt-BR": {
    label: "Respostas de subagentes",
    alwaysSteer: "Sempre direcionar",
    steering: "Entrando no turno atual",
    descriptions: {
      "always-steer":
        "Sempre direcionar: entra no turno em andamento e continua tentando até conseguir. Agentes sem suporte esperam o turno terminar.",
      steer: "Direcionar: entra no turno em andamento ou espera se o agente não puder.",
      interrupt:
        "Interromper: para o turno e recomeça com a resposta. Espera se houver um pedido de permissão aberto.",
      queue: "Enfileirar: espera o turno terminar.",
    },
    saveError: "Não foi possível salvar. Tente novamente.",
  },
  ru: {
    label: "Ответы субагентов",
    alwaysSteer: "Всегда направлять",
    steering: "Присоединяется к текущему ходу",
    descriptions: {
      "always-steer":
        "Всегда направлять: добавить в текущий ход и повторять, пока не получится. Агенты без такой возможности ждут конца хода.",
      steer: "Направить: добавить в текущий ход или ждать, если агент так не умеет.",
      interrupt:
        "Прервать: остановить ход и начать заново с ответом. Ждёт, пока открыт запрос разрешения.",
      queue: "В очередь: ждать конца хода.",
    },
    saveError: "Не удалось сохранить. Повторите попытку.",
  },
  uk: {
    label: "Відповіді субагентів",
    alwaysSteer: "Завжди спрямовувати",
    steering: "Приєднується до поточного ходу",
    descriptions: {
      "always-steer":
        "Завжди спрямовувати: додати до поточного ходу й повторювати, доки не вийде. Агенти без такої можливості чекають кінця ходу.",
      steer: "Спрямувати: додати до поточного ходу або чекати, якщо агент цього не вміє.",
      interrupt:
        "Перервати: зупинити хід і почати знову з відповіддю. Чекає, поки відкрито запит дозволу.",
      queue: "У чергу: чекати кінця ходу.",
    },
    saveError: "Не вдалося зберегти. Спробуйте ще раз.",
  },
  "zh-CN": {
    label: "子智能体回复",
    alwaysSteer: "始终引导",
    steering: "正在加入当前轮次",
    descriptions: {
      "always-steer":
        "始终引导：加入正在运行的轮次，并持续尝试直到成功。不支持引导的智能体会等到轮次结束。",
      steer: "引导：加入正在运行的轮次；不支持时则等待。",
      interrupt: "打断：停止当前轮次，用回复重新开始。有待处理的权限请求时会等待。",
      queue: "排队：等当前轮次结束。",
    },
    saveError: "无法保存，请重试。",
  },
} as const;
