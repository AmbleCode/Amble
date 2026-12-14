/** Account navigation and the Amble Cloud subscription states. */
// Untranslated: every locale falls back to the English copy until translated.
export const byocEnglish = {
  title: "Bring your own cloud",
  notRequired: "No cloud subscription required.",
  intro:
    "Run Amble on a Linux server you control. Your repositories and agent sign-ins stay on that server, and you reach it from your other devices through the relay.",
  stepInstall: "Install Amble on the server",
  stepInstallHint: "Needs Node.js 20 or newer.",
  stepStart: "Start the host",
  stepStartHint: "Starts the host and connects it to the relay. No inbound port is opened.",
  stepApprove: "Approve this computer",
  stepApproveHint: "Run this command on the server.",
  reviewBefore: "Review the",
  fullHostAccess: "full-host access",
  reviewAfter: "it asks for before you approve.",
  stepConnect: "Connect it here",
  stepConnectHint: "Paste the pairing link the server printed.",
  connect: "Connect a server",
  copy: "Copy",
};

export const ambleCloudResources = {
  en: {
    executionLocation: "Amble Cloud: {{name}}",
    title: "Amble Cloud",
    upgradeRequired: "Upgrade to use Amble Cloud",
    upgradeRequiredHint:
      "Hosted Amble Cloud computers are included with Amble Pro and above. You can still set up your own cloud below.",
    webAccessRequired: "Web Access is required for Amble Cloud",
    webAccessHint:
      "On this computer, open Settings > Computer > Permissions and turn on Web Access, then check again.",
    checkWebAccess: "Check Web Access",
    byoc: byocEnglish,
    instances: "Cloud instances",
    subscription: "Cloud subscription",
    allowance:
      "100 running hours and 10 GiB of storage per paid term, with outbound data metered fairly (allowance announced when metering ships).",
    includedInPro: "Included with Amble Pro and above.",
    planName: "Amble Cloud",
    upgradeToPro: "Upgrade to Amble Pro",
    opening: "Opening…",
    manage: "Manage subscription",
    subscriptionLoading: "Checking Amble Cloud…",
    signInRequired:
      "Sign in to your Amble account to use hosted Amble Cloud. It belongs to the account, not this computer.",
    purchaseUnavailable: "Amble Cloud can't be added right now",
    purchaseUnavailableHint:
      "Billing could not be reached. Nothing has been charged. Try again later.",
    awaitingPayment:
      "Finish payment in the checkout window. Amble Cloud turns on here once the payment is confirmed.",
    includedLabel: "Included in Amble Pro",
    includedHint: "Your plan includes Amble Cloud, so there is nothing to buy.",
    includedOverlap: "Your separate Cloud add-on stops renewing and stays active until {{date}}.",
    activeLabel: "Amble Cloud is active",
    activeHint: "Renews {{date}}. Cloud computers and their data are kept if you cancel.",
    activeHintNoDate: "Cloud computers and their data are kept if you cancel.",
    endingLabel: "Amble Cloud ends {{date}}",
    endingHint:
      "You keep access until then. Afterwards your cloud computers and data are kept, but creating or starting one needs Amble Cloud.",
    botsLabel: "Bots on Cloud",
    botsHint:
      "Bots started from a chat on this computer run here while it is running. A stopped computer does not run scheduled work.",
  },
  ar: {
    executionLocation: "Amble Cloud: {{name}}",
    title: "Amble Cloud",
    webAccessRequired: "يتطلب Amble Cloud الوصول إلى الويب",
    webAccessHint:
      "على هذا الكمبيوتر، افتح الإعدادات > الكمبيوتر > الأذونات وفعّل الوصول إلى الويب، ثم تحقق مجددًا.",
    checkWebAccess: "التحقق من الوصول إلى الويب",
    instances: "الأجهزة السحابية",
    subscription: "الاشتراك السحابي",
    allowance:
      "100 ساعة تشغيل و10 غيغابايت تخزين لكل فترة دفع (نافذة متحركة مدتها 31 يومًا)، مع قياس البيانات الصادرة بإنصاف وسيُعلن عن الحصة عند بدء القياس.",
    includedInPro: "مضمّن مع Amble Pro وما فوقه.",
    planName: "Amble Cloud",
    upgradeToPro: "الترقية إلى Amble Pro",
    opening: "جارٍ الفتح…",
    manage: "إدارة الاشتراك",
    subscriptionLoading: "جارٍ التحقق من Amble Cloud…",
    signInRequired: "سجّل الدخول إلى حساب Amble لإضافة Amble Cloud. فهو يتبع الحساب لا هذا الكمبيوتر.",
    purchaseUnavailable: "تعذّرت إضافة Amble Cloud الآن",
    purchaseUnavailableHint: "تعذّر الوصول إلى الفوترة. لم يتم خصم أي مبلغ. حاول لاحقًا.",
    awaitingPayment: "أكمل الدفع في نافذة الدفع. سيُفعَّل Amble Cloud هنا بعد تأكيد الدفع.",
    includedLabel: "مضمّن في Amble Pro",
    includedHint: "تتضمن خطتك Amble Cloud بالفعل، فلا حاجة إلى الشراء.",
    includedOverlap: "يتوقف تجديد إضافة Cloud المنفصلة وتبقى فعّالة حتى {{date}}.",
    activeLabel: "Amble Cloud فعّال",
    activeHint: "يتجدد في {{date}}. تُحفظ أجهزتك السحابية وبياناتها إذا ألغيت الاشتراك.",
    activeHintNoDate: "تُحفظ أجهزتك السحابية وبياناتها إذا ألغيت الاشتراك.",
    endingLabel: "ينتهي Amble Cloud في {{date}}",
    endingHint:
      "يبقى وصولك حتى ذلك الحين. بعده تُحفظ أجهزتك السحابية وبياناتها، لكن إنشاء جهاز أو تشغيله يتطلب Amble Cloud.",
    botsLabel: "الروبوتات على السحابة",
    botsHint:
      "تعمل الروبوتات التي تبدأ من محادثة على هذا الكمبيوتر هنا ما دام يعمل. لا ينفّذ الكمبيوتر المتوقف أي عمل مجدول.",
  },
  es: {
    executionLocation: "Amble Cloud: {{name}}",
    byoc: byocEnglish,
    title: "Amble Cloud",
    webAccessRequired: "Amble Cloud requiere acceso web",
    webAccessHint:
      "En este equipo, abre Ajustes > Equipo > Permisos y activa el acceso web. Después, vuelve a comprobar.",
    checkWebAccess: "Comprobar acceso web",
    instances: "Instancias en la nube",
    subscription: "Suscripción a la nube",
    allowance:
      "100 horas de ejecución por periodo de pago (ventana móvil de 31 días) y 10 GiB de almacenamiento; los datos salientes se miden de forma justa (la cuota se anunciará cuando llegue la medición).",
    includedInPro: "Incluido con Amble Pro y planes superiores.",
    planName: "Amble Cloud",
    upgradeToPro: "Mejorar a Amble Pro",
    opening: "Abriendo…",
    manage: "Gestionar suscripción",
    subscriptionLoading: "Comprobando Amble Cloud…",
    signInRequired:
      "Inicia sesión en tu cuenta de Amble para añadir Amble Cloud. Pertenece a la cuenta, no a este equipo.",
    purchaseUnavailable: "Ahora no se puede añadir Amble Cloud",
    purchaseUnavailableHint:
      "No se pudo contactar con la facturación. No se ha cobrado nada. Inténtalo más tarde.",
    awaitingPayment:
      "Completa el pago en la ventana de pago. Amble Cloud se activará aquí cuando se confirme.",
    includedLabel: "Incluido en Amble Pro",
    includedHint: "Tu plan ya incluye Amble Cloud, así que no hay nada que comprar.",
    includedOverlap:
      "Tu complemento de Cloud independiente deja de renovarse y sigue activo hasta el {{date}}.",
    activeLabel: "Amble Cloud está activo",
    activeHint:
      "Se renueva el {{date}}. Los equipos en la nube y sus datos se conservan si cancelas.",
    activeHintNoDate: "Los equipos en la nube y sus datos se conservan si cancelas.",
    endingLabel: "Amble Cloud termina el {{date}}",
    endingHint:
      "Mantienes el acceso hasta entonces. Después se conservan tus equipos en la nube y sus datos, pero crear o iniciar uno requiere Amble Cloud.",
    botsLabel: "Bots en la nube",
    botsHint:
      "Los bots iniciados desde un chat en este equipo se ejecutan aquí mientras esté en marcha. Un equipo detenido no ejecuta tareas programadas.",
  },
  fr: {
    executionLocation: "Amble Cloud : {{name}}",
    byoc: byocEnglish,
    title: "Amble Cloud",
    webAccessRequired: "Amble Cloud nécessite l’accès web",
    webAccessHint:
      "Sur cet ordinateur, ouvrez Paramètres > Ordinateur > Autorisations et activez l’accès web, puis vérifiez à nouveau.",
    checkWebAccess: "Vérifier l’accès web",
    instances: "Instances cloud",
    subscription: "Abonnement cloud",
    allowance:
      "100 heures d’exécution et 10 Gio de stockage par période payée (fenêtre glissante de 31 jours) ; les données sortantes sont mesurées équitablement, le quota sera annoncé à l’arrivée de la mesure.",
    includedInPro: "Inclus avec Amble Pro et les offres supérieures.",
    planName: "Amble Cloud",
    upgradeToPro: "Passer à Amble Pro",
    opening: "Ouverture…",
    manage: "Gérer l’abonnement",
    subscriptionLoading: "Vérification de Amble Cloud…",
    signInRequired:
      "Connectez-vous à votre compte Amble pour ajouter Amble Cloud. Il appartient au compte, pas à cet ordinateur.",
    purchaseUnavailable: "Amble Cloud ne peut pas être ajouté pour le moment",
    purchaseUnavailableHint:
      "La facturation est injoignable. Rien n’a été débité. Réessayez plus tard.",
    awaitingPayment:
      "Terminez le paiement dans la fenêtre de paiement. Amble Cloud s’activera ici une fois le paiement confirmé.",
    includedLabel: "Inclus dans Amble Pro",
    includedHint: "Votre offre inclut déjà Amble Cloud : il n’y a rien à acheter.",
    includedOverlap:
      "Votre module Cloud séparé ne se renouvelle plus et reste actif jusqu’au {{date}}.",
    activeLabel: "Amble Cloud est actif",
    activeHint:
      "Se renouvelle le {{date}}. Vos ordinateurs cloud et leurs données sont conservés si vous annulez.",
    activeHintNoDate: "Vos ordinateurs cloud et leurs données sont conservés si vous annulez.",
    endingLabel: "Amble Cloud se termine le {{date}}",
    endingHint:
      "Vous gardez l’accès jusque-là. Ensuite, vos ordinateurs cloud et leurs données sont conservés, mais en créer ou en démarrer un nécessite Amble Cloud.",
    botsLabel: "Bots dans le cloud",
    botsHint:
      "Les bots lancés depuis une conversation sur cet ordinateur s'exécutent ici tant qu'il est en marche. Un ordinateur arrêté n'exécute pas les tâches planifiées.",
  },
  ja: {
    executionLocation: "Amble Cloud: {{name}}",
    byoc: byocEnglish,
    title: "Amble Cloud",
    webAccessRequired: "Amble Cloud には Web アクセスが必要です",
    webAccessHint:
      "このコンピューターで「設定 > コンピューター > 権限」を開いて Web アクセスを有効にし、もう一度確認してください。",
    checkWebAccess: "Web アクセスを確認",
    instances: "クラウドインスタンス",
    subscription: "クラウドのサブスクリプション",
    allowance:
      "支払い期間ごとに100時間の実行時間（直近31日間のローリング集計）と10 GiBのストレージが含まれます。送信データは公平に計測され、上限は計測開始時にお知らせします。",
    includedInPro: "Amble Pro 以上に含まれます。",
    planName: "Amble Cloud",
    upgradeToPro: "Amble Proにアップグレード",
    opening: "開いています…",
    manage: "サブスクリプションを管理",
    subscriptionLoading: "Amble Cloudを確認しています…",
    signInRequired:
      "Amble Cloudを追加するには、Ambleアカウントにサインインしてください。このパソコンではなくアカウントに紐づきます。",
    purchaseUnavailable: "現在Amble Cloudを追加できません",
    purchaseUnavailableHint:
      "課金サービスに接続できませんでした。請求はされていません。後でもう一度お試しください。",
    awaitingPayment:
      "お支払い画面で支払いを完了してください。確認が取れるとここでAmble Cloudが有効になります。",
    includedLabel: "Amble Proに含まれています",
    includedHint: "ご利用のプランにはすでにAmble Cloudが含まれているため、購入は不要です。",
    includedOverlap: "別途のCloudアドオンは更新されなくなり、{{date}}まで有効です。",
    activeLabel: "Amble Cloudは有効です",
    activeHint:
      "{{date}}に更新されます。解約してもクラウドコンピューターとそのデータは保持されます。",
    activeHintNoDate: "解約してもクラウドコンピューターとそのデータは保持されます。",
    endingLabel: "Amble Cloudは{{date}}に終了します",
    endingHint:
      "それまでは利用できます。その後もクラウドコンピューターとデータは保持されますが、作成や起動にはAmble Cloudが必要です。",
    botsLabel: "クラウド上のボット",
    botsHint:
      "このコンピューターのチャットから開始したボットは、稼働中のあいだここで実行されます。停止中のコンピューターではスケジュールされた作業は実行されません。",
  },
  ko: {
    executionLocation: "Amble Cloud: {{name}}",
    byoc: byocEnglish,
    title: "Amble Cloud",
    webAccessRequired: "Amble Cloud를 사용하려면 웹 액세스가 필요합니다",
    webAccessHint: "이 컴퓨터에서 설정 > 컴퓨터 > 권한을 열고 웹 액세스를 켠 다음 다시 확인하세요.",
    checkWebAccess: "웹 액세스 확인",
    instances: "클라우드 인스턴스",
    subscription: "클라우드 구독",
    allowance:
      "결제 기간당 실행 100시간(최근 31일 기준)과 저장 공간 10GiB가 포함됩니다. 외부 전송 데이터는 공정하게 측정되며, 제공량은 측정이 시작될 때 안내됩니다.",
    includedInPro: "Amble Pro 이상에 포함되어 있습니다.",
    planName: "Amble Cloud",
    upgradeToPro: "Amble Pro로 업그레이드",
    opening: "여는 중…",
    manage: "구독 관리",
    subscriptionLoading: "Amble Cloud 확인 중…",
    signInRequired:
      "Amble Cloud를 추가하려면 Amble 계정에 로그인하세요. 이 컴퓨터가 아닌 계정에 연결됩니다.",
    purchaseUnavailable: "지금은 Amble Cloud를 추가할 수 없습니다",
    purchaseUnavailableHint:
      "결제 서비스에 연결하지 못했습니다. 요금이 청구되지 않았습니다. 나중에 다시 시도하세요.",
    awaitingPayment:
      "결제 창에서 결제를 완료하세요. 결제가 확인되면 여기에서 Amble Cloud가 켜집니다.",
    includedLabel: "Amble Pro에 포함됨",
    includedHint: "요금제에 이미 Amble Cloud가 포함되어 있어 따로 구매할 필요가 없습니다.",
    includedOverlap: "별도의 Cloud 추가 기능은 더 이상 갱신되지 않으며 {{date}}까지 유지됩니다.",
    activeLabel: "Amble Cloud 사용 중",
    activeHint: "{{date}}에 갱신됩니다. 구독을 취소해도 클라우드 컴퓨터와 데이터는 보존됩니다.",
    activeHintNoDate: "구독을 취소해도 클라우드 컴퓨터와 데이터는 보존됩니다.",
    endingLabel: "Amble Cloud가 {{date}}에 종료됩니다",
    endingHint:
      "그때까지 이용할 수 있습니다. 이후에도 클라우드 컴퓨터와 데이터는 보존되지만 만들거나 시작하려면 Amble Cloud가 필요합니다.",
    botsLabel: "클라우드의 봇",
    botsHint:
      "이 컴퓨터의 채팅에서 시작한 봇은 컴퓨터가 실행 중인 동안 여기서 실행됩니다. 중지된 컴퓨터에서는 예약된 작업이 실행되지 않습니다.",
  },
  "pt-BR": {
    executionLocation: "Amble Cloud: {{name}}",
    byoc: byocEnglish,
    title: "Amble Cloud",
    webAccessRequired: "O Amble Cloud requer acesso à web",
    webAccessHint:
      "Neste computador, abra Configurações > Computador > Permissões e ative o acesso à web. Depois, verifique novamente.",
    checkWebAccess: "Verificar acesso à web",
    instances: "Instâncias na nuvem",
    subscription: "Assinatura da nuvem",
    allowance:
      "100 horas de execução por período pago (janela móvel de 31 dias) e 10 GiB de armazenamento; os dados de saída são medidos de forma justa (a franquia será anunciada quando a medição estiver disponível).",
    includedInPro: "Incluído no Amble Pro e em planos superiores.",
    planName: "Amble Cloud",
    upgradeToPro: "Fazer upgrade para o Amble Pro",
    opening: "Abrindo…",
    manage: "Gerenciar assinatura",
    subscriptionLoading: "Verificando o Amble Cloud…",
    signInRequired:
      "Entre na sua conta Amble para adicionar o Amble Cloud. Ele pertence à conta, não a este computador.",
    purchaseUnavailable: "Não é possível adicionar o Amble Cloud agora",
    purchaseUnavailableHint:
      "Não foi possível acessar a cobrança. Nada foi cobrado. Tente novamente mais tarde.",
    awaitingPayment:
      "Conclua o pagamento na janela de pagamento. O Amble Cloud será ativado aqui quando o pagamento for confirmado.",
    includedLabel: "Incluído no Amble Pro",
    includedHint: "Seu plano já inclui o Amble Cloud, então não há nada para comprar.",
    includedOverlap:
      "Seu complemento Cloud separado deixa de renovar e continua ativo até {{date}}.",
    activeLabel: "O Amble Cloud está ativo",
    activeHint:
      "Renova em {{date}}. Os computadores na nuvem e seus dados são mantidos se você cancelar.",
    activeHintNoDate: "Os computadores na nuvem e seus dados são mantidos se você cancelar.",
    endingLabel: "O Amble Cloud termina em {{date}}",
    endingHint:
      "Você mantém o acesso até lá. Depois, seus computadores na nuvem e dados são mantidos, mas criar ou iniciar um exige o Amble Cloud.",
    botsLabel: "Bots na nuvem",
    botsHint:
      "Bots iniciados a partir de um chat neste computador são executados aqui enquanto ele estiver ligado. Um computador parado não executa tarefas agendadas.",
  },
  ru: {
    executionLocation: "Amble Cloud: {{name}}",
    byoc: byocEnglish,
    title: "Amble Cloud",
    webAccessRequired: "Для Amble Cloud необходим веб-доступ",
    webAccessHint:
      "На этом компьютере откройте Настройки > Компьютер > Разрешения и включите веб-доступ, затем проверьте снова.",
    checkWebAccess: "Проверить веб-доступ",
    instances: "Облачные экземпляры",
    subscription: "Облачная подписка",
    allowance:
      "100 часов работы и 10 ГиБ хранилища за оплаченный период (скользящее окно в 31 день); исходящие данные измеряются честно, лимит объявим, когда появится учёт.",
    includedInPro: "Входит в Amble Pro и выше.",
    planName: "Amble Cloud",
    upgradeToPro: "Перейти на Amble Pro",
    opening: "Открываем…",
    manage: "Управление подпиской",
    subscriptionLoading: "Проверяем Amble Cloud…",
    signInRequired:
      "Войдите в аккаунт Amble, чтобы добавить Amble Cloud. Он привязан к аккаунту, а не к этому компьютеру.",
    purchaseUnavailable: "Сейчас Amble Cloud добавить нельзя",
    purchaseUnavailableHint:
      "Не удалось связаться с биллингом. Ничего не списано. Повторите попытку позже.",
    awaitingPayment:
      "Завершите оплату в окне оплаты. Amble Cloud включится здесь после подтверждения платежа.",
    includedLabel: "Входит в Amble Pro",
    includedHint: "Ваш тариф уже включает Amble Cloud, покупать ничего не нужно.",
    includedOverlap: "Отдельное дополнение Cloud больше не продлевается и действует до {{date}}.",
    activeLabel: "Amble Cloud активен",
    activeHint:
      "Продлевается {{date}}. Облачные компьютеры и их данные сохраняются, если вы отмените подписку.",
    activeHintNoDate: "Облачные компьютеры и их данные сохраняются, если вы отмените подписку.",
    endingLabel: "Amble Cloud заканчивается {{date}}",
    endingHint:
      "Доступ сохраняется до этой даты. Затем облачные компьютеры и данные сохраняются, но для создания или запуска нужен Amble Cloud.",
    botsLabel: "Боты в облаке",
    botsHint:
      "Боты, запущенные из чата на этом компьютере, работают здесь, пока он запущен. Остановленный компьютер не выполняет запланированные задачи.",
  },
  uk: {
    executionLocation: "Amble Cloud: {{name}}",
    byoc: byocEnglish,
    title: "Amble Cloud",
    webAccessRequired: "Для Amble Cloud потрібен вебдоступ",
    webAccessHint:
      "На цьому комп’ютері відкрийте Налаштування > Комп’ютер > Дозволи й увімкніть вебдоступ, а потім перевірте знову.",
    checkWebAccess: "Перевірити вебдоступ",
    instances: "Хмарні екземпляри",
    subscription: "Хмарна підписка",
    allowance:
      "100 годин роботи й 10 ГіБ сховища за оплачений період (ковзне вікно в 31 день); вихідні дані вимірюються чесно, ліміт оголосимо, коли з’явиться облік.",
    includedInPro: "Входить до Amble Pro і вище.",
    planName: "Amble Cloud",
    upgradeToPro: "Перейти на Amble Pro",
    opening: "Відкриваємо…",
    manage: "Керувати підпискою",
    subscriptionLoading: "Перевіряємо Amble Cloud…",
    signInRequired:
      "Увійдіть в обліковий запис Amble, щоб додати Amble Cloud. Він прив’язаний до облікового запису, а не до цього комп’ютера.",
    purchaseUnavailable: "Зараз додати Amble Cloud неможливо",
    purchaseUnavailableHint:
      "Не вдалося зв’язатися з білінгом. Нічого не списано. Спробуйте пізніше.",
    awaitingPayment:
      "Завершіть оплату у вікні оплати. Amble Cloud увімкнеться тут після підтвердження платежу.",
    includedLabel: "Входить до Amble Pro",
    includedHint: "Ваш тариф уже містить Amble Cloud, тож купувати нічого не потрібно.",
    includedOverlap: "Окреме доповнення Cloud більше не поновлюється й діє до {{date}}.",
    activeLabel: "Amble Cloud активний",
    activeHint:
      "Поновлюється {{date}}. Хмарні комп’ютери та їхні дані зберігаються, якщо ви скасуєте підписку.",
    activeHintNoDate: "Хмарні комп’ютери та їхні дані зберігаються, якщо ви скасуєте підписку.",
    endingLabel: "Amble Cloud закінчується {{date}}",
    endingHint:
      "Доступ зберігається до цієї дати. Потім хмарні комп’ютери та дані зберігаються, але для створення або запуску потрібен Amble Cloud.",
    botsLabel: "Боти в хмарі",
    botsHint:
      "Боти, запущені з чату на цьому комп'ютері, працюють тут, поки він запущений. Зупинений комп'ютер не виконує запланованих завдань.",
  },
  "zh-CN": {
    executionLocation: "Amble Cloud：{{name}}",
    byoc: byocEnglish,
    title: "Amble Cloud",
    webAccessRequired: "Amble Cloud 需要开启网页访问",
    webAccessHint: "在这台电脑上打开“设置 > 电脑 > 权限”，开启网页访问后再次检查。",
    checkWebAccess: "检查网页访问",
    instances: "云实例",
    subscription: "云订阅",
    allowance:
      "每个付费周期包含 100 小时运行时间（按最近 31 天滚动计算）和 10 GiB 存储空间。出站流量将公平计量，额度将在计量上线时公布。",
    includedInPro: "包含在 Amble Pro 及更高套餐中。",
    planName: "Amble Cloud",
    upgradeToPro: "升级到 Amble Pro",
    opening: "正在打开…",
    manage: "管理订阅",
    subscriptionLoading: "正在检查 Amble Cloud…",
    signInRequired: "请登录 Amble 账户以添加 Amble Cloud。它属于账户，而不是这台电脑。",
    purchaseUnavailable: "目前无法添加 Amble Cloud",
    purchaseUnavailableHint: "无法连接到计费服务。未产生任何扣款。请稍后再试。",
    awaitingPayment: "请在结账窗口中完成付款。付款确认后，Amble Cloud 会在此处启用。",
    includedLabel: "已包含在 Amble Pro 中",
    includedHint: "您的套餐已包含 Amble Cloud，无需另行购买。",
    includedOverlap: "您单独的 Cloud 附加服务将不再续订，并在 {{date}} 前保持有效。",
    activeLabel: "Amble Cloud 已启用",
    activeHint: "将于 {{date}} 续订。取消后，云电脑及其数据会保留。",
    activeHintNoDate: "取消后，云电脑及其数据会保留。",
    endingLabel: "Amble Cloud 将于 {{date}} 结束",
    endingHint:
      "在此之前您仍可使用。之后云电脑及其数据会保留，但创建或启动云电脑需要 Amble Cloud。",
    botsLabel: "云端机器人",
    botsHint:
      "从这台电脑的聊天中启动的机器人会在其运行期间在此运行。已停止的电脑不会执行计划任务。",
  },
} as const;
