import type { SupportedLocale } from "../locales";

// The owner's switches over what agents may do, on the selected computer's Permissions page.
// Each warning says what agents can then do; it is shown before a protection is turned off.
const en = {
  title: "Security",
  info: "What agents on this computer may do to other agents and their settings. All are on unless you turn them off.",
  items: {
    limitHelperFreedom: {
      title: "Helpers get no more freedom than their creator",
      hint: "An agent can’t start or change a helper, here or on another computer, so that it asks for fewer approvals than the agent does.",
      warning:
        "Agents will be able to start helpers on connected computers, or on other providers, that act with fewer approvals than they do. Amble’s other approval checks stay on.",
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
  info: "ما يُسمح للوكلاء على هذا الكمبيوتر بفعله تجاه الوكلاء الآخرين وإعداداتهم. جميعها مفعّلة ما لم توقفها.",
  items: {
    limitHelperFreedom: {
      title: "المساعدون لا يحصلون على حرية أكبر من منشئهم",
      hint: "لا يمكن للوكيل أن يبدأ مساعدًا أو يغيّره، هنا أو على كمبيوتر آخر، بحيث يطلب موافقات أقل من الوكيل نفسه.",
      warning:
        "سيتمكّن الوكلاء من بدء مساعدين على أجهزة متصلة أو على مزوّدين آخرين يعملون بموافقات أقل منهم. تبقى فحوص الموافقة الأخرى في Amble مفعّلة.",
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
      warning:
        "سيتمكّن الوكلاء من تغيير جداولك واستئنافها وتشغيلها، بما فيها التي تعمل دون سؤال.",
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
  info: "Lo que los agentes de este equipo pueden hacer con otros agentes y sus ajustes. Todo está activado mientras no lo desactives.",
  items: {
    limitHelperFreedom: {
      title: "Los ayudantes no tienen más libertad que quien los crea",
      hint: "Un agente no puede iniciar ni cambiar un ayudante, aquí o en otro equipo, para que pida menos aprobaciones que él.",
      warning:
        "Los agentes podrán iniciar ayudantes en equipos conectados u otros proveedores que actúen con menos aprobaciones que ellos. Las demás comprobaciones de aprobación de Amble siguen activas.",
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
  info: "Ce que les agents de cet ordinateur peuvent faire aux autres agents et à leurs réglages. Tout est activé tant que vous ne le désactivez pas.",
  items: {
    limitHelperFreedom: {
      title: "Les assistants n’ont pas plus de liberté que leur créateur",
      hint: "Un agent ne peut pas lancer ni modifier un assistant, ici ou sur un autre ordinateur, pour qu’il demande moins d’approbations que lui.",
      warning:
        "Les agents pourront lancer, sur des ordinateurs connectés ou chez d’autres fournisseurs, des assistants qui agissent avec moins d’approbations qu’eux. Les autres contrôles d’approbation d’Amble restent actifs.",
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
    failed:
      "Impossible de lire les réglages de cet ordinateur. Reconnectez-vous et réessayez.",
    saveFailed:
      "Enregistrement impossible. Le réglage précédent reste en vigueur.",
  },
  retry: "Réessayer",
};

const ja: Copy = {
  title: "セキュリティ",
  info: "このコンピュータのエージェントが、他のエージェントやその設定に対してできることです。オフにしない限りすべて有効です。",
  items: {
    limitHelperFreedom: {
      title: "ヘルパーに作成元以上の自由を与えない",
      hint: "エージェントは、このコンピュータでも他のコンピュータでも、自分より少ない承認で動くヘルパーを開始・変更できません。",
      warning:
        "エージェントは、接続中のコンピュータや別のプロバイダーで、自分より少ない承認で動くヘルパーを開始できるようになります。Amble の他の承認チェックは有効なままです。",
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
    failed:
      "このコンピュータの設定を読み取れませんでした。再接続して再試行してください。",
    saveFailed: "保存できませんでした。以前の設定が引き続き有効です。",
  },
  retry: "再試行",
};

const ko: Copy = {
  title: "보안",
  info: "이 컴퓨터의 에이전트가 다른 에이전트와 그 설정에 대해 할 수 있는 일입니다. 끄지 않으면 모두 켜져 있습니다.",
  items: {
    limitHelperFreedom: {
      title: "도우미는 만든 에이전트보다 더 많은 자유를 갖지 않음",
      hint: "에이전트는 이 컴퓨터나 다른 컴퓨터에서 자신보다 적은 승인을 요청하는 도우미를 시작하거나 변경할 수 없습니다.",
      warning:
        "에이전트가 연결된 컴퓨터나 다른 제공업체에서 자신보다 적은 승인으로 동작하는 도우미를 시작할 수 있게 됩니다. Amble의 다른 승인 검사는 계속 켜져 있습니다.",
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
  info: "O que os agentes deste computador podem fazer com outros agentes e seus ajustes. Tudo fica ativado até você desativar.",
  items: {
    limitHelperFreedom: {
      title: "Ajudantes não têm mais liberdade que quem os criou",
      hint: "Um agente não pode iniciar nem alterar um ajudante, aqui ou em outro computador, para pedir menos aprovações que ele.",
      warning:
        "Os agentes poderão iniciar, em computadores conectados ou em outros provedores, ajudantes que agem com menos aprovações que eles. As outras verificações de aprovação do Amble continuam ativas.",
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
    failed:
      "Não foi possível ler os ajustes deste computador. Reconecte e tente de novo.",
    saveFailed: "Não foi possível salvar. O ajuste anterior continua valendo.",
  },
  retry: "Tentar de novo",
};

const ru: Copy = {
  title: "Безопасность",
  info: "Что агентам на этом компьютере разрешено делать с другими агентами и их настройками. Всё включено, пока вы не выключите.",
  items: {
    limitHelperFreedom: {
      title: "Помощники не получают больше свободы, чем их создатель",
      hint: "Агент не может запустить или изменить помощника, здесь или на другом компьютере, так, чтобы тот запрашивал меньше подтверждений, чем сам агент.",
      warning:
        "Агенты смогут запускать на подключённых компьютерах или у других провайдеров помощников, действующих с меньшим числом подтверждений. Остальные проверки подтверждений Amble останутся включены.",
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
    failed:
      "Не удалось прочитать настройки этого компьютера. Переподключитесь и повторите.",
    saveFailed: "Не удалось сохранить. Действует прежняя настройка.",
  },
  retry: "Повторить",
};

const uk: Copy = {
  title: "Безпека",
  info: "Що агентам на цьому комп’ютері дозволено робити з іншими агентами та їхніми налаштуваннями. Усе ввімкнено, доки ви не вимкнете.",
  items: {
    limitHelperFreedom: {
      title: "Помічники не мають більше свободи, ніж їхній творець",
      hint: "Агент не може запустити чи змінити помічника, тут або на іншому комп’ютері, так, щоб той просив менше підтверджень, ніж сам агент.",
      warning:
        "Агенти зможуть запускати на під’єднаних комп’ютерах або в інших провайдерів помічників, які діють з меншою кількістю підтверджень. Інші перевірки підтверджень Amble залишаться ввімкненими.",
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
    failed:
      "Не вдалося прочитати налаштування цього комп’ютера. Підключіться знову й повторіть.",
    saveFailed: "Не вдалося зберегти. Діє попереднє налаштування.",
  },
  retry: "Повторити",
};

const zhCN: Copy = {
  title: "安全",
  info: "此电脑上的智能体可以对其他智能体及其设置做什么。除非你关闭，否则全部开启。",
  items: {
    limitHelperFreedom: {
      title: "助手的自由度不超过创建者",
      hint: "智能体无法在本机或其他电脑上启动或修改一个所需批准比自己更少的助手。",
      warning:
        "智能体将能够在已连接的电脑或其他提供方上启动所需批准比自己更少的助手。Amble 的其他批准检查仍然有效。",
    },
    manageOwnAgentsOnly: {
      title: "智能体只能修改自己的助手",
      hint: "智能体只能修改自身及其启动的智能体的设置，不能修改你的其他对话。",
      warning:
        "任何智能体都能重命名和重新配置你的其他对话，并将它们移到其他账户或提供方。",
    },
    approveOwnAgentsOnly: {
      title: "智能体只能回应自己助手的请求",
      hint: "智能体只能回应其启动的智能体的权限请求，且不能批准超出自身的自由度。",
      warning: "任何智能体都能批准其他智能体的请求，包括计划和长期权限。",
    },
    protectOwnerSchedules: {
      title: "保护你的定时任务",
      hint: "智能体无法编辑、恢复或运行所需批准比自己更少的定时任务。",
      warning:
        "智能体将能够修改、恢复和运行你的定时任务，包括无需询问即可运行的任务。",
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
  de: {
    title: "Sicherheit",
    info: "Was Agenten auf diesem Computer möglicherweise mit anderen Agenten und deren Einstellungen tun. Alle sind eingeschaltet, es sei denn, Sie schalten sie aus.",
    items: {
      limitHelperFreedom: {
        title: "Helfer erhalten nicht mehr Freiheit als ihr Schöpfer",
        hint: "Ein Agent kann einen Helfer weder hier noch auf einem anderen Computer starten oder ändern, sodass er weniger Genehmigungen einholt als der Agent.",
        warning:
          "Agenten können Helfer auf angeschlossenen Computern oder bei anderen Anbietern starten, die mit weniger Genehmigungen arbeiten als sie. Die anderen Genehmigungsprüfungen von Amble bleiben bestehen.",
      },
      manageOwnAgentsOnly: {
        title: "Agenten ändern nur ihre eigenen Helfer",
        hint: "Ein Agent kann die Einstellungen für sich selbst und die von ihm gestarteten Agenten ändern, nicht jedoch für Ihre anderen Chats.",
        warning:
          "Jeder Agent kann Ihre anderen Chats umbenennen, neu konfigurieren und auf ein anderes Konto oder einen anderen Anbieter verschieben.",
      },
      approveOwnAgentsOnly: {
        title: "Agenten beantworten nur die Anfragen ihrer eigenen Helfer",
        hint: "Ein Agent kann nur Berechtigungsanfragen von Agenten beantworten, die er gestartet hat, und kann nicht mehr Freiheiten genehmigen, als er hat.",
        warning:
          "Jeder Agent kann die Anfragen anderer Agenten genehmigen, einschließlich dauerhafter Pläne und Berechtigungen.",
      },
      protectOwnerSchedules: {
        title: "Schützen Sie Ihre Zeitpläne",
        hint: "Ein Agent kann keinen Zeitplan bearbeiten, fortsetzen oder ausführen, der mit weniger Genehmigungen auskommen würde als der Agent.",
        warning:
          "Agenten können Ihre Zeitpläne ändern, fortsetzen und ausführen, auch solche, die ohne Aufforderung ausgeführt werden.",
      },
      protectInternalLabels: {
        title: "Schützen Sie die eigenen Etiketten von Amble.",
        hint: "Agenten können die Etiketten, die Amble verwendet, um Zeitpläne, Kontowechsel und wer wen gestartet hat, nicht schreiben.",
        warning:
          "Agenten können die internen Labels von Amble schreiben, die die Art und Weise ändern können, wie Chats gruppiert, eingeschränkt oder umgeschaltet werden. Beschriftungen dafür, wer wen gestartet hat, bleiben geschützt, solange eine Hilfseinstellung oben aktiviert ist.",
      },
    },
    confirm: {
      title: "Diesen Schutz ausschalten?",
      action: "Ausschalten",
    },
    status: {
      loading: "Die Einstellungen dieses Computers werden geladen…",
      failed:
        "Die Einstellungen dieses Computers konnten nicht gelesen werden. Stellen Sie die Verbindung wieder her und versuchen Sie es erneut.",
      saveFailed:
        "Konnte nicht gespeichert werden. Die vorherige Einstellung ist weiterhin wirksam.",
    },
    retry: "Erneut versuchen",
  },
  id: {
    title: "Keamanan",
    info: "Apa yang mungkin dilakukan agen di komputer ini terhadap agen lain dan pengaturannya. Semua aktif kecuali Anda mematikannya.",
    items: {
      limitHelperFreedom: {
        title: "Pembantu tidak mendapatkan kebebasan lebih dari penciptanya",
        hint: "Agen tidak dapat memulai atau mengubah helper, di sini atau di komputer lain, sehingga permintaan persetujuannya lebih sedikit dibandingkan yang diminta agen.",
        warning:
          "Agen akan dapat memulai pembantu pada komputer yang terhubung, atau pada penyedia lain, yang bertindak dengan persetujuan lebih sedikit dibandingkan yang mereka lakukan. Pemeriksaan persetujuan lainnya Amble tetap berjalan.",
      },
      manageOwnAgentsOnly: {
        title: "Agen hanya mengubah pembantunya sendiri",
        hint: "Agen dapat mengubah pengaturan dirinya dan agen yang memulainya, bukan pengaturan obrolan Anda yang lain.",
        warning:
          "Agen mana pun akan dapat mengganti nama dan mengkonfigurasi ulang obrolan Anda yang lain, dan memindahkannya ke akun atau penyedia lain.",
      },
      approveOwnAgentsOnly: {
        title: "Agen hanya menjawab permintaan pembantu mereka sendiri",
        hint: "Agen hanya dapat menjawab permintaan izin dari agen yang memulainya, dan tidak dapat menyetujui kebebasan lebih dari yang dimilikinya.",
        warning:
          "Agen mana pun akan dapat menyetujui permintaan agen lain, termasuk rencana dan izin yang berlaku.",
      },
      protectOwnerSchedules: {
        title: "Lindungi jadwal Anda",
        hint: "Agen tidak dapat mengedit, melanjutkan, atau menjalankan jadwal yang akan berlaku dengan persetujuan lebih sedikit dibandingkan yang dilakukan agen.",
        warning:
          "Agen akan dapat mengubah, melanjutkan, dan menjalankan jadwal Anda, termasuk jadwal yang berjalan tanpa diminta.",
      },
      protectInternalLabels: {
        title: "Lindungi label Amble sendiri",
        hint: "Agen tidak dapat menulis label yang Amble gunakan untuk melacak jadwal, peralihan akun, dan siapa yang memulai siapa.",
        warning:
          "Agen akan dapat menulis label internal Amble, yang dapat mengubah cara obrolan dikelompokkan, dibatasi, atau dialihkan. Label untuk siapa yang memulai dan siapa yang tetap terlindungi selama pengaturan pembantu di atas aktif.",
      },
    },
    confirm: {
      title: "Matikan perlindungan ini?",
      action: "Matikan",
    },
    status: {
      loading: "Memuat pengaturan komputer ini…",
      failed:
        "Tidak dapat membaca pengaturan komputer ini. Hubungkan kembali dan coba lagi.",
      saveFailed: "Tidak dapat menyimpan. Pengaturan sebelumnya masih berlaku.",
    },
    retry: "Coba lagi",
  },
  it: {
    title: "Sicurezza",
    info: "Cosa possono fare gli agenti su questo computer ad altri agenti e le relative impostazioni. Sono tutti accesi a meno che non li spegni.",
    items: {
      limitHelperFreedom: {
        title: "Gli aiutanti non ottengono più libertà del loro creatore",
        hint: "Un agente non può avviare o modificare un helper, qui o su un altro computer, quindi richiede meno approvazioni rispetto all'agente.",
        warning:
          "Gli agenti potranno avviare helper su computer connessi o su altri provider che agiscono con meno approvazioni di loro. Gli altri controlli di approvazione di Amble rimangono attivi.",
      },
      manageOwnAgentsOnly: {
        title: "Gli agenti cambiano solo i propri aiutanti",
        hint: "Un agente può modificare le impostazioni proprie e degli agenti che ha avviato, non delle altre chat.",
        warning:
          "Qualsiasi agente sarà in grado di rinominare e riconfigurare le altre tue chat e spostarle su un altro account o provider.",
      },
      approveOwnAgentsOnly: {
        title: "Gli agenti rispondono solo alle richieste dei propri aiutanti",
        hint: "Un agente può rispondere alle richieste di autorizzazione solo dagli agenti che ha avviato e non può approvare più libertà di quella di cui dispone.",
        warning:
          "Qualsiasi agente sarà in grado di approvare le richieste di altri agenti, inclusi piani e autorizzazioni che durano.",
      },
      protectOwnerSchedules: {
        title: "Proteggi i tuoi programmi",
        hint: "Un agente non può modificare, riprendere o eseguire una pianificazione che agirebbe con meno approvazioni rispetto all'agente.",
        warning:
          "Gli agenti saranno in grado di modificare, riprendere ed eseguire i tuoi programmi, compresi quelli che vengono eseguiti senza chiedere.",
      },
      protectInternalLabels: {
        title: "Proteggi le etichette di Amble.",
        hint: "Gli agenti non possono scrivere le etichette che Amble utilizza per tenere traccia delle pianificazioni, del cambio di account e di chi ha avviato chi.",
        warning:
          "Gli agenti potranno scrivere le etichette interne di Amble, che possono modificare il modo in cui le chat vengono raggruppate, limitate o scambiate. Le etichette per chi ha avviato chi rimane protetto mentre è attiva un'impostazione di supporto sopra.",
      },
    },
    confirm: {
      title: "Disattivare questa protezione?",
      action: "Disattiva",
    },
    status: {
      loading: "Caricamento delle impostazioni di questo computer…",
      failed:
        "Impossibile leggere le impostazioni di questo computer. Riconnettiti e riprova.",
      saveFailed:
        "Impossibile salvare. L'impostazione precedente è ancora in vigore.",
    },
    retry: "Riprova",
  },
  pl: {
    title: "Bezpieczeństwo",
    info: "Co agenci na tym komputerze mogą zrobić z innymi agentami i ich ustawieniami. Wszystkie są włączone, chyba że je wyłączysz.",
    items: {
      limitHelperFreedom: {
        title: "Pomocnicy nie mają większej wolności niż ich twórca",
        hint: "Agent nie może uruchomić ani zmienić pomocnika ani tutaj, ani na innym komputerze, dlatego prosi o mniejszą liczbę zatwierdzeń niż agent.",
        warning:
          "Agenci będą mogli uruchamiać pomocników na podłączonych komputerach lub u innych dostawców, którzy działają z mniejszą liczbą zatwierdzeń niż oni. Inne kontrole zatwierdzające Amble pozostają włączone.",
      },
      manageOwnAgentsOnly: {
        title: "Agenci zmieniają tylko swoich pomocników",
        hint: "Agent może zmienić ustawienia siebie i agentów, których uruchomił, a nie innych Twoich czatów.",
        warning:
          "Każdy agent będzie mógł zmienić nazwę i konfigurację innych czatów oraz przenieść je na inne konto lub dostawcę.",
      },
      approveOwnAgentsOnly: {
        title: "Agenci odpowiadają tylko na prośby swoich pomocników",
        hint: "Agent może odpowiadać na prośby o uprawnienia tylko od agentów, których uruchomił i nie może zatwierdzać większej swobody, niż ma.",
        warning:
          "Każdy agent będzie mógł zatwierdzać żądania innych agentów, w tym plany i uprawnienia, które będą obowiązywać przez dłuższy czas.",
      },
      protectOwnerSchedules: {
        title: "Chroń swoje harmonogramy",
        hint: "Agent nie może edytować, wznawiać ani uruchamiać harmonogramu, który wymagałby mniejszej liczby zatwierdzeń niż agent.",
        warning:
          "Agenci będą mogli zmieniać, wznawiać i uruchamiać Twoje harmonogramy, w tym te, które działają bez pytania.",
      },
      protectInternalLabels: {
        title: "Chroń własne etykiety Amble.",
        hint: "Agenci nie mogą zapisywać etykiet, których Amble używa do śledzenia harmonogramów, przełączania kont i tego, kto zaczął kogo.",
        warning:
          "Agenci będą mogli pisać wewnętrzne etykiety Amble, które mogą zmieniać sposób grupowania, ograniczania lub przełączania czatów. Etykiety określające, kto zaczął, kogo są chronione, gdy powyższe ustawienie pomocnika jest włączone.",
      },
    },
    confirm: {
      title: "Wyłączyć tę ochronę?",
      action: "Wyłącz",
    },
    status: {
      loading: "Ładowanie ustawień tego komputera…",
      failed:
        "Nie można odczytać ustawień tego komputera. Połącz się ponownie i spróbuj ponownie.",
      saveFailed:
        "Nie udało się zapisać. Poprzednie ustawienie nadal obowiązuje.",
    },
    retry: "Spróbuj ponownie",
  },
  tr: {
    title: "Güvenlik",
    info: "Bu bilgisayardaki aracıların diğer aracılara ve ayarlarına yapabilecekleri. Siz kapatmadığınız sürece hepsi açıktır.",
    items: {
      limitHelperFreedom: {
        title:
          "Yardımcılar yaratıcılarından daha fazla özgürlüğe sahip değiller",
        hint: "Bir aracı, burada veya başka bir bilgisayarda bir yardımcıyı başlatamaz veya değiştiremez; dolayısıyla, aracının istediğinden daha az onay ister.",
        warning:
          "Aracılar, bağlı bilgisayarlarda veya kendilerinden daha az onayla hareket eden diğer sağlayıcılarda yardımcıları başlatabilecektir. Amble'nin diğer onay kontrolleri devam ediyor.",
      },
      manageOwnAgentsOnly: {
        title: "Temsilciler yalnızca kendi yardımcılarını değiştirir",
        hint: "Bir temsilci, diğer sohbetlerinizin değil, kendisinin ve başlattığı temsilcilerin ayarlarını değiştirebilir.",
        warning:
          "Herhangi bir temsilci diğer sohbetlerinizi yeniden adlandırabilir, yeniden yapılandırabilir ve bunları başka bir hesaba veya sağlayıcıya taşıyabilir.",
      },
      approveOwnAgentsOnly: {
        title:
          "Temsilciler yalnızca kendi yardımcılarının isteklerine yanıt verir",
        hint: "Bir temsilci yalnızca kendi başlattığı aracılardan gelen izin isteklerine yanıt verebilir ve sahip olduğundan daha fazla özgürlüğü onaylayamaz.",
        warning:
          "Herhangi bir temsilci, kalıcı planlar ve izinler dahil olmak üzere diğer temsilcilerin isteklerini onaylayabilecektir.",
      },
      protectOwnerSchedules: {
        title: "Programlarınızı koruyun",
        hint: "Bir temsilci, aracının yaptığından daha az onayla hareket edecek bir zamanlamayı düzenleyemez, devam ettiremez veya çalıştıramaz.",
        warning:
          "Temsilciler, sormadan çalıştırılanlar da dahil olmak üzere programlarınızı değiştirebilir, devam ettirebilir ve çalıştırabilir.",
      },
      protectInternalLabels: {
        title: "Amble'nin kendi etiketlerini koruyun",
        hint: "Temsilciler Amble'in programları, hesap değiştirmeyi ve kimin kimi başlattığını takip etmek için kullandığı etiketleri yazamaz.",
        warning:
          "Temsilciler, Amble'in dahili etiketlerini yazabilecek ve bu da sohbetlerin nasıl gruplandırılacağını, sınırlandırılacağını veya değiştirileceğini değiştirebilecek. Yukarıdaki yardımcı ayar açıkken kimin başlattığını kimin korunacağını gösteren etiketler.",
      },
    },
    confirm: {
      title: "Bu koruma kapatılsın mı?",
      action: "Kapat",
    },
    status: {
      loading: "Bu bilgisayarın ayarları yükleniyor…",
      failed:
        "Bu bilgisayarın ayarları okunamadı. Yeniden bağlanın ve tekrar deneyin.",
      saveFailed: "Kaydedilemedi. Önceki ayar hâlâ geçerlidir.",
    },
    retry: "Yeniden Dene",
  },
  "zh-TW": {
    title: "安全",
    info: "此電腦上的代理程式可能會對其他代理程式及其設定執行哪些操作。除非您將其關閉，否則所有這些都處於開啟狀態。",
    items: {
      limitHelperFreedom: {
        title: "幫助者並不比他們的創造者獲得更多的自由",
        hint: "代理無法在此處或另一台電腦上啟動或更改助手，因此它需要的批准比代理少。",
        warning:
          "代理將能夠在連接的電腦或其他提供者上啟動助手，這些助手的批准次數比他們少。 Amble 的其他核准檢查仍然有效。",
      },
      manageOwnAgentsOnly: {
        title: "代理只改變自己的助手",
        hint: "代理可以更改其自身及其啟動的代理的設置，但不能更改其他聊天的設置。",
        warning:
          "任何代理程式都可以重新命名和重新配置您的其他聊天，並將它們移至另一個帳戶或提供者。",
      },
      approveOwnAgentsOnly: {
        title: "代理人只回答自己助手的請求",
        hint: "代理只能回答其啟動的代理的權限請求，並且不能批准比它擁有的更多的自由。",
        warning: "任何代理人都可以批准其他代理人的請求，包括持續的計劃和權限。",
      },
      protectOwnerSchedules: {
        title: "保護您的日程安排",
        hint: "客服人員無法編輯、恢復或運行需要比客服人員更少的批准才能執行操作的計劃。",
        warning:
          "客服人員將能夠更改、恢復和運行您的日程安排，包括無需詢問即可運行的日程安排。",
      },
      protectInternalLabels: {
        title: "保護Amble自己的標籤",
        hint: "代理無法編寫標籤 Amble 用於追蹤日程安排、帳戶切換以及誰啟動了誰。",
        warning:
          "代理將能夠編寫 Amble 的內部標籤，這可以改變聊天的分組、限製或切換方式。當上面的輔助設定打開時，誰啟動誰的標籤將受到保護。",
      },
    },
    confirm: {
      title: "關閉這個保護嗎？",
      action: "關閉",
    },
    status: {
      loading: "正在載入這台計算機的設定...",
      failed: "無法讀取這台計算機的設定。重新連線並重試。",
      saveFailed: "無法保存。之前的設定仍然有效。",
    },
    retry: "再試一次",
  },
};
