import type { SupportedLocale } from "../locales";

// The owner's switches over what agents may do, on the selected computer's Permissions page.
// Each warning says what agents can then do; it is shown before a protection is turned off.
const en = {
  title: "Security",
  info: "What agents on this computer may do to other agents and their settings. A rule that is on limits agents further.",
  items: {
    limitHelperFreedom: {
      title: "Helpers get no more freedom than their creator",
      hint: "An agent can’t start or change a helper, here or on another computer, so that it asks for fewer approvals than the agent does.",
      warning:
        "Agents will be able to start or change helpers that act with fewer approvals than they do, here or on another computer. An agent still can’t give itself more freedom.",
    },
    manageOwnAgentsOnly: {
      title: "Agents change only their own helpers",
      hint: "An agent can change the settings of itself and of agents it started, not of your other chats.",
      warning:
        "Any agent will be able to rename and reconfigure your other chats, and move them to another account or provider.",
    },
    approveOwnAgentsOnly: {
      title: "Agents answer only their own helpers’ requests",
      hint: "An agent can answer permission requests only from agents it started, and can’t approve more freedom than it has.",
      warning:
        "Any agent will be able to approve other agents’ requests, including plans and permissions that last.",
    },
    protectOwnerSchedules: {
      title: "Protect your schedules",
      hint: "An agent can’t edit, resume or run a schedule that would act with fewer approvals than the agent does.",
      warning:
        "Agents will be able to change, resume and run your schedules, including ones that run without asking.",
    },
    protectInternalLabels: {
      title: "Protect Amble’s own labels",
      hint: "Agents can’t write the labels Amble uses to track schedules, account switching and who started whom.",
      warning:
        "Agents will be able to write Amble’s internal labels, which can change how chats are grouped, limited or switched. Labels for who started whom stay protected while a helper setting above is on.",
    },
  },
  confirm: {
    title: "Turn off this protection?",
    action: "Turn off",
  },
  status: {
    loading: "Loading this computer’s settings…",
    failed: "Could not read this computer’s settings. Reconnect and try again.",
    saveFailed: "Could not save. The previous setting is still in effect.",
  },
  retry: "Try again",
};

type Copy = typeof en;

const ar: Copy = {
  title: "الأمان",
  info: "ما يُسمح للوكلاء على هذا الكمبيوتر بفعله تجاه الوكلاء الآخرين وإعداداتهم. كل قاعدة مفعّلة تقيّد الوكلاء أكثر.",
  items: {
    limitHelperFreedom: {
      title: "المساعدون لا يحصلون على حرية أكبر من منشئهم",
      hint: "لا يمكن للوكيل أن يبدأ مساعدًا أو يغيّره، هنا أو على كمبيوتر آخر، بحيث يطلب موافقات أقل من الوكيل نفسه.",
      warning:
        "سيتمكّن الوكلاء من بدء مساعدين أو تغييرهم ليعملوا بموافقات أقل منهم، هنا أو على كمبيوتر آخر. ولا يزال الوكيل غير قادر على منح نفسه حرية أكبر.",
    },
    manageOwnAgentsOnly: {
      title: "الوكلاء يغيّرون مساعديهم فقط",
      hint: "يمكن للوكيل تغيير إعداداته وإعدادات الوكلاء الذين بدأهم، لا محادثاتك الأخرى.",
      warning:
        "سيتمكّن أي وكيل من إعادة تسمية محادثاتك الأخرى وإعادة ضبطها ونقلها إلى حساب أو مزوّد آخر.",
    },
    approveOwnAgentsOnly: {
      title: "الوكلاء يردّون على طلبات مساعديهم فقط",
      hint: "يمكن للوكيل الرد على طلبات الإذن من الوكلاء الذين بدأهم فقط، ولا يمكنه الموافقة على حرية أكبر مما لديه.",
      warning:
        "سيتمكّن أي وكيل من الموافقة على طلبات الوكلاء الآخرين، بما فيها الخطط والأذونات الدائمة.",
    },
    protectOwnerSchedules: {
      title: "حماية جداولك",
      hint: "لا يمكن للوكيل تعديل جدول أو استئنافه أو تشغيله إذا كان سيعمل بموافقات أقل من الوكيل نفسه.",
      warning: "سيتمكّن الوكلاء من تغيير جداولك واستئنافها وتشغيلها، بما فيها التي تعمل دون سؤال.",
    },
    protectInternalLabels: {
      title: "حماية تسميات Amble",
      hint: "لا يمكن للوكلاء كتابة التسميات التي يستخدمها Amble لتتبّع الجداول وتبديل الحسابات ومن بدأ مَن.",
      warning:
        "سيتمكّن الوكلاء من كتابة تسميات Amble الداخلية، ما قد يغيّر طريقة تجميع المحادثات أو تقييدها أو تبديلها. تبقى تسميات من بدأ مَن محمية ما دام أحد إعدادَي المساعدين أعلاه مفعّلًا.",
    },
  },
  confirm: {
    title: "إيقاف هذه الحماية؟",
    action: "إيقاف",
  },
  status: {
    loading: "جارٍ تحميل إعدادات هذا الكمبيوتر…",
    failed: "تعذّرت قراءة إعدادات هذا الكمبيوتر. أعد الاتصال وحاول مجددًا.",
    saveFailed: "تعذّر الحفظ. لا يزال الإعداد السابق ساريًا.",
  },
  retry: "حاول مجددًا",
};

const es: Copy = {
  title: "Seguridad",
  info: "Lo que los agentes de este equipo pueden hacer con otros agentes y sus ajustes. Cada regla activada limita más a los agentes.",
  items: {
    limitHelperFreedom: {
      title: "Los ayudantes no tienen más libertad que quien los crea",
      hint: "Un agente no puede iniciar ni cambiar un ayudante, aquí o en otro equipo, para que pida menos aprobaciones que él.",
      warning:
        "Los agentes podrán iniciar o cambiar ayudantes que actúen con menos aprobaciones que ellos, aquí o en otro equipo. Un agente sigue sin poder darse más libertad a sí mismo.",
    },
    manageOwnAgentsOnly: {
      title: "Los agentes cambian solo a sus propios ayudantes",
      hint: "Un agente puede cambiar sus ajustes y los de los agentes que inició, no los de tus otros chats.",
      warning:
        "Cualquier agente podrá renombrar y reconfigurar tus otros chats, y moverlos a otra cuenta o proveedor.",
    },
    approveOwnAgentsOnly: {
      title: "Los agentes responden solo a sus propios ayudantes",
      hint: "Un agente solo puede responder permisos de los agentes que inició, y no puede aprobar más libertad de la que tiene.",
      warning:
        "Cualquier agente podrá aprobar solicitudes de otros agentes, incluidos planes y permisos duraderos.",
    },
    protectOwnerSchedules: {
      title: "Proteger tus programaciones",
      hint: "Un agente no puede editar, reanudar ni ejecutar una programación que actúe con menos aprobaciones que él.",
      warning:
        "Los agentes podrán cambiar, reanudar y ejecutar tus programaciones, incluidas las que se ejecutan sin preguntar.",
    },
    protectInternalLabels: {
      title: "Proteger las etiquetas de Amble",
      hint: "Los agentes no pueden escribir las etiquetas que Amble usa para programaciones, cambio de cuenta y quién inició a quién.",
      warning:
        "Los agentes podrán escribir etiquetas internas de Amble, lo que puede cambiar cómo se agrupan, limitan o cambian los chats. Las de quién inició a quién siguen protegidas mientras haya activo un ajuste de ayudantes de arriba.",
    },
  },
  confirm: {
    title: "¿Desactivar esta protección?",
    action: "Desactivar",
  },
  status: {
    loading: "Cargando los ajustes de este equipo…",
    failed:
      "No se pudieron leer los ajustes de este equipo. Vuelve a conectar e inténtalo de nuevo.",
    saveFailed: "No se pudo guardar. Sigue vigente el ajuste anterior.",
  },
  retry: "Reintentar",
};

const fr: Copy = {
  title: "Sécurité",
  info: "Ce que les agents de cet ordinateur peuvent faire aux autres agents et à leurs réglages. Chaque règle activée limite davantage les agents.",
  items: {
    limitHelperFreedom: {
      title: "Les assistants n’ont pas plus de liberté que leur créateur",
      hint: "Un agent ne peut pas lancer ni modifier un assistant, ici ou sur un autre ordinateur, pour qu’il demande moins d’approbations que lui.",
      warning:
        "Les agents pourront lancer ou modifier des assistants qui agissent avec moins d’approbations qu’eux, ici ou sur un autre ordinateur. Un agent ne peut toujours pas s’accorder plus de liberté.",
    },
    manageOwnAgentsOnly: {
      title: "Les agents ne modifient que leurs assistants",
      hint: "Un agent peut modifier ses réglages et ceux des agents qu’il a lancés, pas ceux de vos autres discussions.",
      warning:
        "Tout agent pourra renommer et reconfigurer vos autres discussions, et les déplacer vers un autre compte ou fournisseur.",
    },
    approveOwnAgentsOnly: {
      title: "Les agents ne répondent qu’à leurs assistants",
      hint: "Un agent ne répond qu’aux demandes d’autorisation des agents qu’il a lancés, et ne peut pas accorder plus de liberté qu’il n’en a.",
      warning:
        "Tout agent pourra approuver les demandes des autres agents, y compris les plans et les autorisations durables.",
    },
    protectOwnerSchedules: {
      title: "Protéger vos planifications",
      hint: "Un agent ne peut pas modifier, reprendre ni exécuter une planification qui agirait avec moins d’approbations que lui.",
      warning:
        "Les agents pourront modifier, reprendre et exécuter vos planifications, y compris celles qui s’exécutent sans demander.",
    },
    protectInternalLabels: {
      title: "Protéger les étiquettes d’Amble",
      hint: "Les agents ne peuvent pas écrire les étiquettes qu’Amble utilise pour les planifications, le changement de compte et qui a lancé qui.",
      warning:
        "Les agents pourront écrire les étiquettes internes d’Amble, ce qui peut changer le regroupement, les limites ou le basculement des discussions. Celles indiquant qui a lancé qui restent protégées tant qu’un réglage d’assistants ci-dessus est actif.",
    },
  },
  confirm: {
    title: "Désactiver cette protection ?",
    action: "Désactiver",
  },
  status: {
    loading: "Chargement des réglages de cet ordinateur…",
    failed: "Impossible de lire les réglages de cet ordinateur. Reconnectez-vous et réessayez.",
    saveFailed: "Enregistrement impossible. Le réglage précédent reste en vigueur.",
  },
  retry: "Réessayer",
};

const ja: Copy = {
  title: "セキュリティ",
  info: "このコンピュータのエージェントが、他のエージェントやその設定に対してできることです。有効にしたルールは、エージェントをさらに制限します。",
  items: {
    limitHelperFreedom: {
      title: "ヘルパーに作成元以上の自由を与えない",
      hint: "エージェントは、このコンピュータでも他のコンピュータでも、自分より少ない承認で動くヘルパーを開始・変更できません。",
      warning:
        "エージェントは、このコンピュータでも他のコンピュータでも、自分より少ない承認で動くヘルパーを開始・変更できるようになります。エージェントが自分自身の自由を広げることは引き続きできません。",
    },
    manageOwnAgentsOnly: {
      title: "エージェントは自分のヘルパーだけを変更する",
      hint: "エージェントが設定を変更できるのは自分自身と自分が開始したエージェントだけで、他のチャットは変更できません。",
      warning:
        "どのエージェントでも、他のチャットの名前や設定を変更し、別のアカウントやプロバイダーに移せるようになります。",
    },
    approveOwnAgentsOnly: {
      title: "エージェントは自分のヘルパーの要求にだけ応答する",
      hint: "応答できるのは自分が開始したエージェントの許可要求だけで、自分以上の自由は承認できません。",
      warning:
        "どのエージェントでも、プランや継続的な許可を含め、他のエージェントの要求を承認できるようになります。",
    },
    protectOwnerSchedules: {
      title: "スケジュールを保護する",
      hint: "エージェントは、自分より少ない承認で動くことになるスケジュールを編集・再開・実行できません。",
      warning:
        "エージェントは、確認なしで実行されるものを含め、あなたのスケジュールを変更・再開・実行できるようになります。",
    },
    protectInternalLabels: {
      title: "Amble のラベルを保護する",
      hint: "エージェントは、Amble がスケジュール、アカウント切り替え、開始元の追跡に使うラベルを書き込めません。",
      warning:
        "エージェントが Amble の内部ラベルを書き込めるようになり、チャットのまとめ方、制限、切り替えが変わる可能性があります。上のヘルパー設定が有効な間は、開始元を示すラベルは保護されます。",
    },
  },
  confirm: {
    title: "この保護をオフにしますか？",
    action: "オフにする",
  },
  status: {
    loading: "このコンピュータの設定を読み込み中…",
    failed: "このコンピュータの設定を読み取れませんでした。再接続して再試行してください。",
    saveFailed: "保存できませんでした。以前の設定が引き続き有効です。",
  },
  retry: "再試行",
};

const ko: Copy = {
  title: "보안",
  info: "이 컴퓨터의 에이전트가 다른 에이전트와 그 설정에 대해 할 수 있는 일입니다. 켜 둔 규칙은 에이전트를 더 제한합니다.",
  items: {
    limitHelperFreedom: {
      title: "도우미는 만든 에이전트보다 더 많은 자유를 갖지 않음",
      hint: "에이전트는 이 컴퓨터나 다른 컴퓨터에서 자신보다 적은 승인을 요청하는 도우미를 시작하거나 변경할 수 없습니다.",
      warning:
        "에이전트가 이 컴퓨터나 다른 컴퓨터에서 자신보다 적은 승인으로 동작하는 도우미를 시작하거나 변경할 수 있게 됩니다. 에이전트가 자신의 자유를 늘리는 것은 여전히 할 수 없습니다.",
    },
    manageOwnAgentsOnly: {
      title: "에이전트는 자신의 도우미만 변경",
      hint: "에이전트는 자신과 자신이 시작한 에이전트의 설정만 변경할 수 있고 다른 채팅은 변경할 수 없습니다.",
      warning:
        "어떤 에이전트든 다른 채팅의 이름과 설정을 바꾸고 다른 계정이나 제공업체로 옮길 수 있게 됩니다.",
    },
    approveOwnAgentsOnly: {
      title: "에이전트는 자신의 도우미 요청에만 응답",
      hint: "자신이 시작한 에이전트의 권한 요청에만 응답할 수 있으며, 자신보다 많은 자유는 승인할 수 없습니다.",
      warning:
        "어떤 에이전트든 계획과 지속 권한을 포함해 다른 에이전트의 요청을 승인할 수 있게 됩니다.",
    },
    protectOwnerSchedules: {
      title: "내 예약 보호",
      hint: "에이전트는 자신보다 적은 승인으로 동작하게 될 예약을 편집, 재개 또는 실행할 수 없습니다.",
      warning:
        "에이전트가 묻지 않고 실행되는 것을 포함해 내 예약을 변경, 재개, 실행할 수 있게 됩니다.",
    },
    protectInternalLabels: {
      title: "Amble 라벨 보호",
      hint: "에이전트는 Amble이 예약, 계정 전환, 누가 누구를 시작했는지 추적하는 데 쓰는 라벨을 쓸 수 없습니다.",
      warning:
        "에이전트가 Amble 내부 라벨을 쓸 수 있게 되어 채팅의 묶음, 제한, 전환 방식이 바뀔 수 있습니다. 위의 도우미 설정이 켜져 있는 동안에는 시작 관계 라벨은 보호됩니다.",
    },
  },
  confirm: {
    title: "이 보호를 끌까요?",
    action: "끄기",
  },
  status: {
    loading: "이 컴퓨터의 설정을 불러오는 중…",
    failed: "이 컴퓨터의 설정을 읽지 못했습니다. 다시 연결한 후 시도하세요.",
    saveFailed: "저장하지 못했습니다. 이전 설정이 계속 적용됩니다.",
  },
  retry: "다시 시도",
};

const ptBR: Copy = {
  title: "Segurança",
  info: "O que os agentes deste computador podem fazer com outros agentes e seus ajustes. Cada regra ativada limita mais os agentes.",
  items: {
    limitHelperFreedom: {
      title: "Ajudantes não têm mais liberdade que quem os criou",
      hint: "Um agente não pode iniciar nem alterar um ajudante, aqui ou em outro computador, para pedir menos aprovações que ele.",
      warning:
        "Os agentes poderão iniciar ou alterar ajudantes que agem com menos aprovações que eles, aqui ou em outro computador. Um agente continua sem poder dar mais liberdade a si mesmo.",
    },
    manageOwnAgentsOnly: {
      title: "Agentes alteram só os próprios ajudantes",
      hint: "Um agente pode alterar os ajustes dele e dos agentes que iniciou, não os das suas outras conversas.",
      warning:
        "Qualquer agente poderá renomear e reconfigurar suas outras conversas e movê-las para outra conta ou provedor.",
    },
    approveOwnAgentsOnly: {
      title: "Agentes respondem só aos próprios ajudantes",
      hint: "Um agente só responde pedidos de permissão de agentes que iniciou, e não pode aprovar mais liberdade do que tem.",
      warning:
        "Qualquer agente poderá aprovar pedidos de outros agentes, incluindo planos e permissões duradouras.",
    },
    protectOwnerSchedules: {
      title: "Proteger seus agendamentos",
      hint: "Um agente não pode editar, retomar nem executar um agendamento que agiria com menos aprovações que ele.",
      warning:
        "Os agentes poderão alterar, retomar e executar seus agendamentos, inclusive os que rodam sem perguntar.",
    },
    protectInternalLabels: {
      title: "Proteger os rótulos do Amble",
      hint: "Agentes não podem gravar os rótulos que o Amble usa para agendamentos, troca de conta e quem iniciou quem.",
      warning:
        "Os agentes poderão gravar rótulos internos do Amble, o que pode mudar como as conversas são agrupadas, limitadas ou trocadas. Os de quem iniciou quem continuam protegidos enquanto um ajuste de ajudantes acima estiver ativo.",
    },
  },
  confirm: {
    title: "Desativar esta proteção?",
    action: "Desativar",
  },
  status: {
    loading: "Carregando os ajustes deste computador…",
    failed: "Não foi possível ler os ajustes deste computador. Reconecte e tente de novo.",
    saveFailed: "Não foi possível salvar. O ajuste anterior continua valendo.",
  },
  retry: "Tentar de novo",
};

const ru: Copy = {
  title: "Безопасность",
  info: "Что агентам на этом компьютере разрешено делать с другими агентами и их настройками. Каждое включённое правило ограничивает агентов сильнее.",
  items: {
    limitHelperFreedom: {
      title: "Помощники не получают больше свободы, чем их создатель",
      hint: "Агент не может запустить или изменить помощника, здесь или на другом компьютере, так, чтобы тот запрашивал меньше подтверждений, чем сам агент.",
      warning:
        "Агенты смогут запускать или изменять помощников, действующих с меньшим числом подтверждений, здесь или на другом компьютере. Дать больше свободы самому себе агент по-прежнему не может.",
    },
    manageOwnAgentsOnly: {
      title: "Агенты меняют только своих помощников",
      hint: "Агент может менять настройки себя и запущенных им агентов, но не других ваших чатов.",
      warning:
        "Любой агент сможет переименовывать и перенастраивать другие ваши чаты и переносить их на другой аккаунт или провайдера.",
    },
    approveOwnAgentsOnly: {
      title: "Агенты отвечают только на запросы своих помощников",
      hint: "Агент отвечает на запросы разрешений только от запущенных им агентов и не может одобрить больше свободы, чем есть у него.",
      warning:
        "Любой агент сможет одобрять запросы других агентов, включая планы и постоянные разрешения.",
    },
    protectOwnerSchedules: {
      title: "Защита ваших расписаний",
      hint: "Агент не может изменить, возобновить или запустить расписание, которое действовало бы с меньшим числом подтверждений, чем он сам.",
      warning:
        "Агенты смогут изменять, возобновлять и запускать ваши расписания, включая работающие без запросов.",
    },
    protectInternalLabels: {
      title: "Защита служебных меток Amble",
      hint: "Агенты не могут записывать метки, по которым Amble отслеживает расписания, смену аккаунтов и кто кого запустил.",
      warning:
        "Агенты смогут записывать служебные метки Amble, что может изменить группировку, ограничения и переключение чатов. Метки о том, кто кого запустил, остаются защищены, пока включена настройка о помощниках выше.",
    },
  },
  confirm: {
    title: "Выключить эту защиту?",
    action: "Выключить",
  },
  status: {
    loading: "Загрузка настроек этого компьютера…",
    failed: "Не удалось прочитать настройки этого компьютера. Переподключитесь и повторите.",
    saveFailed: "Не удалось сохранить. Действует прежняя настройка.",
  },
  retry: "Повторить",
};

const uk: Copy = {
  title: "Безпека",
  info: "Що агентам на цьому комп’ютері дозволено робити з іншими агентами та їхніми налаштуваннями. Кожне ввімкнене правило обмежує агентів сильніше.",
  items: {
    limitHelperFreedom: {
      title: "Помічники не мають більше свободи, ніж їхній творець",
      hint: "Агент не може запустити чи змінити помічника, тут або на іншому комп’ютері, так, щоб той просив менше підтверджень, ніж сам агент.",
      warning:
        "Агенти зможуть запускати або змінювати помічників, які діють з меншою кількістю підтверджень, тут або на іншому комп’ютері. Дати більше свободи самому собі агент і надалі не може.",
    },
    manageOwnAgentsOnly: {
      title: "Агенти змінюють лише своїх помічників",
      hint: "Агент може змінювати налаштування себе та запущених ним агентів, але не інших ваших чатів.",
      warning:
        "Будь-який агент зможе перейменовувати й переналаштовувати інші ваші чати та переносити їх на інший обліковий запис чи провайдера.",
    },
    approveOwnAgentsOnly: {
      title: "Агенти відповідають лише на запити своїх помічників",
      hint: "Агент відповідає на запити дозволів лише від запущених ним агентів і не може схвалити більше свободи, ніж має сам.",
      warning:
        "Будь-який агент зможе схвалювати запити інших агентів, зокрема плани та постійні дозволи.",
    },
    protectOwnerSchedules: {
      title: "Захист ваших розкладів",
      hint: "Агент не може редагувати, відновлювати чи запускати розклад, який діяв би з меншою кількістю підтверджень, ніж він сам.",
      warning:
        "Агенти зможуть змінювати, відновлювати й запускати ваші розклади, зокрема ті, що працюють без запитів.",
    },
    protectInternalLabels: {
      title: "Захист службових міток Amble",
      hint: "Агенти не можуть записувати мітки, за якими Amble відстежує розклади, зміну облікових записів і хто кого запустив.",
      warning:
        "Агенти зможуть записувати службові мітки Amble, що може змінити групування, обмеження та перемикання чатів. Мітки про те, хто кого запустив, захищені, доки ввімкнено налаштування про помічників вище.",
    },
  },
  confirm: {
    title: "Вимкнути цей захист?",
    action: "Вимкнути",
  },
  status: {
    loading: "Завантаження налаштувань цього комп’ютера…",
    failed: "Не вдалося прочитати налаштування цього комп’ютера. Підключіться знову й повторіть.",
    saveFailed: "Не вдалося зберегти. Діє попереднє налаштування.",
  },
  retry: "Повторити",
};

const zhCN: Copy = {
  title: "安全",
  info: "此电脑上的智能体可以对其他智能体及其设置做什么。开启的规则会对智能体施加更多限制。",
  items: {
    limitHelperFreedom: {
      title: "助手的自由度不超过创建者",
      hint: "智能体无法在本机或其他电脑上启动或修改一个所需批准比自己更少的助手。",
      warning:
        "智能体将能够在本机或其他电脑上启动或修改所需批准比自己更少的助手。智能体仍然无法为自己扩大自由度。",
    },
    manageOwnAgentsOnly: {
      title: "智能体只能修改自己的助手",
      hint: "智能体只能修改自身及其启动的智能体的设置，不能修改你的其他对话。",
      warning: "任何智能体都能重命名和重新配置你的其他对话，并将它们移到其他账户或提供方。",
    },
    approveOwnAgentsOnly: {
      title: "智能体只能回应自己助手的请求",
      hint: "智能体只能回应其启动的智能体的权限请求，且不能批准超出自身的自由度。",
      warning: "任何智能体都能批准其他智能体的请求，包括计划和长期权限。",
    },
    protectOwnerSchedules: {
      title: "保护你的定时任务",
      hint: "智能体无法编辑、恢复或运行所需批准比自己更少的定时任务。",
      warning: "智能体将能够修改、恢复和运行你的定时任务，包括无需询问即可运行的任务。",
    },
    protectInternalLabels: {
      title: "保护 Amble 的标签",
      hint: "智能体无法写入 Amble 用于跟踪定时任务、账户切换和启动关系的标签。",
      warning:
        "智能体将能够写入 Amble 的内部标签，这可能改变对话的分组、限制或切换方式。只要上方任一助手设置开启，启动关系标签仍受保护。",
    },
  },
  confirm: {
    title: "关闭此保护？",
    action: "关闭",
  },
  status: {
    loading: "正在加载此电脑的设置…",
    failed: "无法读取此电脑的设置。请重新连接后重试。",
    saveFailed: "无法保存。仍沿用之前的设置。",
  },
  retry: "重试",
};

export const agentProtectionsResources: Record<SupportedLocale, Copy> = {
  en,
  ar,
  es,
  fr,
  ja,
  ko,
  "pt-BR": ptBR,
  ru,
  uk,
  "zh-CN": zhCN,
};
