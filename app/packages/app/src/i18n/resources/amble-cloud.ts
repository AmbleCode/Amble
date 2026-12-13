/** Account navigation and the Amble Cloud subscription states. */
// Untranslated: every locale falls back to the English copy until translated.
export const byocEnglish = {
  title: "Bring your own cloud",
  notRequired: "Amble Cloud is not required",
  intro:
    "Run Amble on a Linux server you control. Your repositories and agent sign-ins stay on that server, and you reach it from your other devices through the relay.",
  stepInstall: "1. Install Amble on the server",
  stepInstallHint: "Needs Node.js 20 or newer.",
  stepStart: "2. Start the host",
  stepStartHint:
    "Starts the host and connects it to the relay. No inbound port is opened.",
  stepApprove: "3. Approve this computer",
  stepApproveHint:
    "Run on the server. Review the full-host access it asks for before you approve.",
  stepConnect: "4. Connect it here",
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
    includedOverlap:
      "Your separate Cloud add-on stops renewing and stays active until {{date}}.",
    activeLabel: "Amble Cloud is active",
    activeHint:
      "Renews {{date}}. Cloud computers and their data are kept if you cancel.",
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
    signInRequired:
      "سجّل الدخول إلى حساب Amble لإضافة Amble Cloud. فهو يتبع الحساب لا هذا الكمبيوتر.",
    purchaseUnavailable: "تعذّرت إضافة Amble Cloud الآن",
    purchaseUnavailableHint:
      "تعذّر الوصول إلى الفوترة. لم يتم خصم أي مبلغ. حاول لاحقًا.",
    awaitingPayment:
      "أكمل الدفع في نافذة الدفع. سيُفعَّل Amble Cloud هنا بعد تأكيد الدفع.",
    includedLabel: "مضمّن في Amble Pro",
    includedHint: "تتضمن خطتك Amble Cloud بالفعل، فلا حاجة إلى الشراء.",
    includedOverlap:
      "يتوقف تجديد إضافة Cloud المنفصلة وتبقى فعّالة حتى {{date}}.",
    activeLabel: "Amble Cloud فعّال",
    activeHint:
      "يتجدد في {{date}}. تُحفظ أجهزتك السحابية وبياناتها إذا ألغيت الاشتراك.",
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
    includedHint:
      "Tu plan ya incluye Amble Cloud, así que no hay nada que comprar.",
    includedOverlap:
      "Tu complemento de Cloud independiente deja de renovarse y sigue activo hasta el {{date}}.",
    activeLabel: "Amble Cloud está activo",
    activeHint:
      "Se renueva el {{date}}. Los equipos en la nube y sus datos se conservan si cancelas.",
    activeHintNoDate:
      "Los equipos en la nube y sus datos se conservan si cancelas.",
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
    includedHint:
      "Votre offre inclut déjà Amble Cloud : il n’y a rien à acheter.",
    includedOverlap:
      "Votre module Cloud séparé ne se renouvelle plus et reste actif jusqu’au {{date}}.",
    activeLabel: "Amble Cloud est actif",
    activeHint:
      "Se renouvelle le {{date}}. Vos ordinateurs cloud et leurs données sont conservés si vous annulez.",
    activeHintNoDate:
      "Vos ordinateurs cloud et leurs données sont conservés si vous annulez.",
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
    includedHint:
      "ご利用のプランにはすでにAmble Cloudが含まれているため、購入は不要です。",
    includedOverlap:
      "別途のCloudアドオンは更新されなくなり、{{date}}まで有効です。",
    activeLabel: "Amble Cloudは有効です",
    activeHint:
      "{{date}}に更新されます。解約してもクラウドコンピューターとそのデータは保持されます。",
    activeHintNoDate:
      "解約してもクラウドコンピューターとそのデータは保持されます。",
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
    webAccessHint:
      "이 컴퓨터에서 설정 > 컴퓨터 > 권한을 열고 웹 액세스를 켠 다음 다시 확인하세요.",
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
    includedHint:
      "요금제에 이미 Amble Cloud가 포함되어 있어 따로 구매할 필요가 없습니다.",
    includedOverlap:
      "별도의 Cloud 추가 기능은 더 이상 갱신되지 않으며 {{date}}까지 유지됩니다.",
    activeLabel: "Amble Cloud 사용 중",
    activeHint:
      "{{date}}에 갱신됩니다. 구독을 취소해도 클라우드 컴퓨터와 데이터는 보존됩니다.",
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
    includedHint:
      "Seu plano já inclui o Amble Cloud, então não há nada para comprar.",
    includedOverlap:
      "Seu complemento Cloud separado deixa de renovar e continua ativo até {{date}}.",
    activeLabel: "O Amble Cloud está ativo",
    activeHint:
      "Renova em {{date}}. Os computadores na nuvem e seus dados são mantidos se você cancelar.",
    activeHintNoDate:
      "Os computadores na nuvem e seus dados são mantidos se você cancelar.",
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
    includedHint:
      "Ваш тариф уже включает Amble Cloud, покупать ничего не нужно.",
    includedOverlap:
      "Отдельное дополнение Cloud больше не продлевается и действует до {{date}}.",
    activeLabel: "Amble Cloud активен",
    activeHint:
      "Продлевается {{date}}. Облачные компьютеры и их данные сохраняются, если вы отмените подписку.",
    activeHintNoDate:
      "Облачные компьютеры и их данные сохраняются, если вы отмените подписку.",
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
    includedHint:
      "Ваш тариф уже містить Amble Cloud, тож купувати нічого не потрібно.",
    includedOverlap:
      "Окреме доповнення Cloud більше не поновлюється й діє до {{date}}.",
    activeLabel: "Amble Cloud активний",
    activeHint:
      "Поновлюється {{date}}. Хмарні комп’ютери та їхні дані зберігаються, якщо ви скасуєте підписку.",
    activeHintNoDate:
      "Хмарні комп’ютери та їхні дані зберігаються, якщо ви скасуєте підписку.",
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
    webAccessHint:
      "在这台电脑上打开“设置 > 电脑 > 权限”，开启网页访问后再次检查。",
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
    signInRequired:
      "请登录 Amble 账户以添加 Amble Cloud。它属于账户，而不是这台电脑。",
    purchaseUnavailable: "目前无法添加 Amble Cloud",
    purchaseUnavailableHint: "无法连接到计费服务。未产生任何扣款。请稍后再试。",
    awaitingPayment:
      "请在结账窗口中完成付款。付款确认后，Amble Cloud 会在此处启用。",
    includedLabel: "已包含在 Amble Pro 中",
    includedHint: "您的套餐已包含 Amble Cloud，无需另行购买。",
    includedOverlap:
      "您单独的 Cloud 附加服务将不再续订，并在 {{date}} 前保持有效。",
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
  de: {
    executionLocation: "Amble Cloud: {{name}}",
    title: "Amble Cloud",
    upgradeRequired: "Upgrade zur Nutzung von Amble Cloud",
    upgradeRequiredHint:
      "Gehostete Amble Cloud-Computer sind in Amble Pro und höher enthalten. Sie können unten weiterhin Ihre eigene Cloud einrichten.",
    webAccessRequired: "Webzugriff ist erforderlich für Amble Cloud",
    webAccessHint:
      "Öffnen Sie auf diesem Computer „Einstellungen“ > „Computer“ > „Berechtigungen“, aktivieren Sie den Webzugriff und prüfen Sie die Einstellungen erneut.",
    checkWebAccess: "Überprüfen Sie den Webzugriff",
    byoc: {
      title: "Bringen Sie Ihre eigene Cloud mit",
      notRequired: "Amble Cloud ist nicht erforderlich",
      intro:
        "Führen Sie Amble auf einem von Ihnen kontrollierten Linux-Server aus. Ihre Repositorys und Agentenanmeldungen bleiben auf diesem Server und Sie erreichen ihn von Ihren anderen Geräten über das Relay.",
      stepInstall: "1. Installieren Sie Amble auf dem Server",
      stepInstallHint: "Benötigt Node.js 20 oder neuer.",
      stepStart: "2. Starten Sie den Host",
      stepStartHint:
        "Startet den Host und verbindet ihn mit dem Relay. Es ist kein Eingangsport geöffnet.",
      stepApprove: "3. Genehmigen Sie diesen Computer",
      stepApproveHint:
        "Auf dem Server ausführen. Überprüfen Sie den angeforderten vollständigen Host-Zugriff, bevor Sie ihn genehmigen.",
      stepConnect: "4. Schließen Sie es hier an",
      stepConnectHint: "Fügen Sie den vom Server gedruckten Kopplungslink ein.",
      connect: "Verbinden Sie einen Server",
      copy: "Kopieren",
    },
    instances: "Cloud-Instanzen",
    subscription: "Cloud-Abonnement",
    allowance:
      "100 Betriebsstunden und 10 GiB Speicher pro bezahlter Laufzeit, wobei ausgehende Daten fair gemessen werden (Zuschuss wird bei der Messung des Versands bekannt gegeben).",
    includedInPro: "Im Lieferumfang von Amble Pro und höher enthalten.",
    planName: "Amble Cloud",
    upgradeToPro: "Upgrade auf Amble Pro",
    opening: "Öffnung…",
    manage: "Abonnement verwalten",
    subscriptionLoading: "Überprüfen von Amble Cloud…",
    signInRequired:
      "Melden Sie sich bei Ihrem Amble-Konto an, um gehostetes Amble Cloud zu verwenden. Es gehört zum Konto, nicht zu diesem Computer.",
    purchaseUnavailable: "Amble Cloud kann derzeit nicht hinzugefügt werden",
    purchaseUnavailableHint:
      "Die Abrechnung konnte nicht erreicht werden. Es wurde nichts berechnet. Versuchen Sie es später noch einmal.",
    awaitingPayment:
      "Schließen Sie die Zahlung im Kassenfenster ab. Amble Cloud wird hier aktiviert, sobald die Zahlung bestätigt wurde.",
    includedLabel: "In Amble Pro enthalten",
    includedHint:
      "Ihr Plan beinhaltet Amble Cloud, es gibt also nichts zu kaufen.",
    includedOverlap:
      "Ihr separates Cloud-Add-on wird nicht mehr erneuert und bleibt bis zum {{date}} aktiv.",
    activeLabel: "Amble Cloud ist aktiv",
    activeHint:
      "Erneuert {{date}}. Cloud-Rechner und deren Daten bleiben bei einer Kündigung erhalten.",
    activeHintNoDate:
      "Cloud-Rechner und deren Daten bleiben bei einer Kündigung erhalten.",
    endingLabel: "Amble Cloud endet {{date}}",
    endingHint:
      "Bis dahin behalten Sie den Zugriff. Danach bleiben Ihre Cloud-Computer und Daten erhalten, das Erstellen oder Starten eines solchen ist jedoch erforderlich Amble Cloud.",
    botsLabel: "Bots in der Cloud",
    botsHint:
      "Bots wurde von einem Chat auf diesem Computer gestartet und läuft hier, während er läuft. Ein angehaltener Computer führt keine geplante Arbeit aus.",
  },
  id: {
    executionLocation: "Amble Cloud: {{name}}",
    title: "Amble Cloud",
    upgradeRequired: "Tingkatkan untuk menggunakan Amble Cloud",
    upgradeRequiredHint:
      "Komputer Amble Cloud yang dihosting disertakan dengan Amble Pro dan yang lebih baru. Anda masih dapat mengatur cloud Anda sendiri di bawah.",
    webAccessRequired: "Akses Web diperlukan untuk Amble Cloud",
    webAccessHint:
      "Di komputer ini, buka Pengaturan > Komputer > Izin dan nyalakan Akses Web, lalu periksa lagi.",
    checkWebAccess: "Periksa Akses Web",
    byoc: {
      title: "Bawalah cloud Anda sendiri",
      notRequired: "Amble Cloud tidak diperlukan",
      intro:
        "Jalankan Amble pada server Linux yang Anda kendalikan. Repositori dan proses masuk agen Anda tetap berada di server tersebut, dan Anda menjangkaunya dari perangkat Anda yang lain melalui relai.",
      stepInstall: "1. Instal Amble di server",
      stepInstallHint: "Membutuhkan Node.js 20 atau lebih baru.",
      stepStart: "2. Mulai hostnya",
      stepStartHint:
        "Memulai host dan menghubungkannya ke relai. Tidak ada port masuk yang dibuka.",
      stepApprove: "3. Setujui komputer ini",
      stepApproveHint:
        "Jalankan di server. Tinjau akses host penuh yang diminta sebelum Anda menyetujuinya.",
      stepConnect: "4. Hubungkan di sini",
      stepConnectHint: "Tempel tautan pemasangan yang dicetak server.",
      connect: "Hubungkan server",
      copy: "Salin",
    },
    instances: "Contoh awan",
    subscription: "Berlangganan awan",
    allowance:
      "100 jam berjalan dan penyimpanan 10 GiB per jangka waktu berbayar, dengan data keluar diukur secara wajar (penyisihan diumumkan saat pengukuran dikirimkan).",
    includedInPro: "Disertakan dengan Amble Pro dan yang lebih baru.",
    planName: "Amble Cloud",
    upgradeToPro: "Tingkatkan ke Amble Pro",
    opening: "Pembukaan…",
    manage: "Kelola langganan",
    subscriptionLoading: "Memeriksa Amble Cloud…",
    signInRequired:
      "Masuk ke akun Amble Anda untuk menggunakan Amble Cloud yang dihosting. Itu milik akun, bukan komputer ini.",
    purchaseUnavailable: "Amble Cloud tidak dapat ditambahkan saat ini",
    purchaseUnavailableHint:
      "Penagihan tidak dapat dihubungi. Tidak ada yang dikenakan biaya. Coba lagi nanti.",
    awaitingPayment:
      "Selesaikan pembayaran di jendela checkout. Amble Cloud menyala di sini setelah pembayaran dikonfirmasi.",
    includedLabel: "Termasuk dalam Amble Pro",
    includedHint:
      "Paket Anda mencakup Amble Cloud, jadi tidak ada yang perlu dibeli.",
    includedOverlap:
      "Add-on Cloud terpisah Anda berhenti diperbarui dan tetap aktif hingga {{date}}.",
    activeLabel: "Amble Cloud aktif",
    activeHint:
      "Memperbarui {{date}}. Komputer cloud dan datanya disimpan jika Anda membatalkan.",
    activeHintNoDate:
      "Komputer cloud dan datanya disimpan jika Anda membatalkan.",
    endingLabel: "Amble Cloud berakhir {{date}}",
    endingHint:
      "Anda tetap memiliki akses sampai saat itu. Setelah itu komputer dan data cloud Anda disimpan, tetapi membuat atau memulainya memerlukan Amble Cloud.",
    botsLabel: "Bots di Awan",
    botsHint:
      "Bots dimulai dari obrolan di komputer ini yang dijalankan di sini saat sedang berjalan. Komputer yang berhenti tidak menjalankan pekerjaan terjadwal.",
  },
  it: {
    executionLocation: "Amble Cloud: {{name}}",
    title: "Amble Cloud",
    upgradeRequired: "Aggiorna per utilizzare Amble Cloud",
    upgradeRequiredHint:
      "I computer ospitati Amble Cloud sono inclusi con Amble Pro e versioni successive. Puoi comunque configurare il tuo cloud qui sotto.",
    webAccessRequired: "È richiesto l'accesso Web per Amble Cloud",
    webAccessHint:
      "Su questo computer, apri Impostazioni > Computer > Autorizzazioni e attiva Accesso Web, quindi controlla di nuovo.",
    checkWebAccess: "Controlla l'accesso al Web",
    byoc: {
      title: "Porta la tua nuvola",
      notRequired: "Amble Cloud non è obbligatorio",
      intro:
        "Esegui Amble su un server Linux che controlli. I tuoi repository e gli accessi agli agenti rimangono su quel server e puoi raggiungerlo dagli altri dispositivi tramite il relè.",
      stepInstall: "1. Installare Amble sul server",
      stepInstallHint: "Richiede Node.js 20 o versione successiva.",
      stepStart: "2. Avviare l'host",
      stepStartHint:
        "Avvia l'host e lo collega al relè. Nessuna porta in entrata è aperta.",
      stepApprove: "3. Approva questo computer",
      stepApproveHint:
        "Esegui sul server. Controlla l'accesso completo dell'host richiesto prima di approvare.",
      stepConnect: "4. Collegalo qui",
      stepConnectHint:
        "Incolla il collegamento di accoppiamento stampato dal server.",
      connect: "Connetti un server",
      copy: "Copia",
    },
    instances: "Istanze cloud",
    subscription: "Abbonamento al cloud",
    allowance:
      "100 ore di funzionamento e 10 GiB di spazio di archiviazione per periodo pagato, con dati in uscita misurati in modo equo (indennità annunciata durante la misurazione delle navi).",
    includedInPro: "Incluso con Amble Pro e versioni successive.",
    planName: "Amble Cloud",
    upgradeToPro: "Passa a Amble Pro",
    opening: "Apertura…",
    manage: "Gestisci l'abbonamento",
    subscriptionLoading: "Controllo Amble Cloud...",
    signInRequired:
      "Accedi al tuo account Amble per utilizzare l'hosting Amble Cloud. Appartiene all'account, non a questo computer.",
    purchaseUnavailable:
      "Amble Cloud non può essere aggiunto in questo momento",
    purchaseUnavailableHint:
      "Impossibile raggiungere la fatturazione. Non è stato addebitato nulla. Riprova più tardi.",
    awaitingPayment:
      "Completa il pagamento nella finestra di pagamento. Amble Cloud si attiva qui una volta confermato il pagamento.",
    includedLabel: "Incluso in Amble Pro",
    includedHint:
      "Il tuo piano include Amble Cloud, quindi non c'è nulla da acquistare.",
    includedOverlap:
      "Il tuo componente aggiuntivo Cloud separato interrompe il rinnovo e rimane attivo fino al {{date}}.",
    activeLabel: "Amble Cloud è attivo",
    activeHint:
      "Rinnova {{date}}. I computer cloud e i relativi dati vengono conservati in caso di annullamento.",
    activeHintNoDate:
      "I computer cloud e i relativi dati vengono conservati in caso di annullamento.",
    endingLabel: "Amble Cloud termina {{date}}",
    endingHint:
      "Mantieni l'accesso fino ad allora. Successivamente i tuoi computer e dati cloud vengono conservati, ma è necessario crearne o avviarne uno Amble Cloud.",
    botsLabel: "Bots su Cloud",
    botsHint:
      "Bots è iniziato da una chat su questo computer eseguita qui mentre è in esecuzione. Un computer arrestato non esegue il lavoro pianificato.",
  },
  pl: {
    executionLocation: "Amble Cloud: {{name}}",
    title: "Amble Cloud",
    upgradeRequired: "Uaktualnij, aby używać Amble Cloud",
    upgradeRequiredHint:
      "Hostowane komputery Amble Cloud są dołączone do wersji Amble Pro i nowszych. Nadal możesz skonfigurować własną chmurę poniżej.",
    webAccessRequired: "Dostęp do Internetu jest wymagany do Amble Cloud",
    webAccessHint:
      "Na tym komputerze otwórz Ustawienia > Komputer > Uprawnienia i włącz Dostęp do Internetu, a następnie sprawdź ponownie.",
    checkWebAccess: "Sprawdź dostęp do Internetu",
    byoc: {
      title: "Przynieś własną chmurę",
      notRequired: "Amble Cloud nie jest wymagane",
      intro:
        "Uruchom Amble na serwerze Linux, który kontrolujesz. Twoje repozytoria i logowania agentów pozostają na tym serwerze, a dostęp do nich można uzyskać z innych urządzeń za pośrednictwem przekaźnika.",
      stepInstall: "1. Zainstaluj Amble na serwerze",
      stepInstallHint: "Potrzebuje Node.js 20 lub nowszego.",
      stepStart: "2. Uruchom hosta",
      stepStartHint:
        "Uruchamia hosta i łączy go z przekaźnikiem. Żaden port wejściowy nie jest otwarty.",
      stepApprove: "3. Zatwierdź ten komputer",
      stepApproveHint:
        "Uruchom na serwerze. Przed zatwierdzeniem przejrzyj żądany dostęp pełnego hosta.",
      stepConnect: "4. Podłącz go tutaj",
      stepConnectHint: "Wklej link parujący wydrukowany na serwerze.",
      connect: "Podłącz serwer",
      copy: "Kopiuj",
    },
    instances: "Instancje w chmurze",
    subscription: "Subskrypcja w chmurze",
    allowance:
      "100 godzin pracy i 10 GiB przestrzeni dyskowej na płatny okres, z rzetelnym pomiarem danych wychodzących (limit ogłaszany podczas pomiaru statków).",
    includedInPro: "Dołączone do wersji Amble Pro i nowszych.",
    planName: "Amble Cloud",
    upgradeToPro: "Uaktualnij do wersji Amble Pro",
    opening: "Otwór…",
    manage: "Zarządzaj subskrypcją",
    subscriptionLoading: "Sprawdzanie Amble Cloud…",
    signInRequired:
      "Zaloguj się na swoje konto Amble, aby korzystać z hosta Amble Cloud. Należy do konta, a nie do tego komputera.",
    purchaseUnavailable: "Amble Cloud nie można teraz dodać",
    purchaseUnavailableHint:
      "Nie można było uzyskać płatności. Nic nie zostało naliczone. Spróbuj ponownie później.",
    awaitingPayment:
      "Zakończ płatność w oknie kasy. Amble Cloud włącza się tutaj po potwierdzeniu płatności.",
    includedLabel: "Zawarte w Amble Pro",
    includedHint:
      "Twój plan obejmuje Amble Cloud, więc nie ma nic do kupienia.",
    includedOverlap:
      "Twój oddzielny dodatek do chmury przestaje się odnawiać i pozostaje aktywny do {{date}}.",
    activeLabel: "Amble Cloud jest aktywne",
    activeHint:
      "Odnawia {{date}}. Komputery w chmurze i ich dane zostaną zachowane, jeśli anulujesz subskrypcję.",
    activeHintNoDate:
      "Komputery w chmurze i ich dane zostaną zachowane, jeśli anulujesz subskrypcję.",
    endingLabel: "Amble Cloud kończy się {{date}}",
    endingHint:
      "Do tego czasu zachowujesz dostęp. Następnie Twoje komputery i dane w chmurze zostaną zachowane, ale ich utworzenie lub uruchomienie wymaga Amble Cloud.",
    botsLabel: "Bots w chmurze",
    botsHint:
      "Bots rozpoczęło się od czatu na tym komputerze, uruchomionego tutaj, gdy jest on uruchomiony. Zatrzymany komputer nie wykonuje zaplanowanej pracy.",
  },
  tr: {
    executionLocation: "Amble Cloud: {{name}}",
    title: "Amble Cloud",
    upgradeRequired: "Amble Cloud kullanmak için yükseltin",
    upgradeRequiredHint:
      "Barındırılan Amble Cloud bilgisayarlar, Amble Pro ve üzeri sürümlere dahildir. Yine de aşağıda kendi bulutunuzu kurabilirsiniz.",
    webAccessRequired: "Amble Cloud için Web Erişimi gereklidir",
    webAccessHint:
      "Bu bilgisayarda Ayarlar > Bilgisayar > İzinler'i açın ve Web Erişimi'ni açın, ardından tekrar kontrol edin.",
    checkWebAccess: "Web Erişimini Kontrol Edin",
    byoc: {
      title: "Kendi bulutunuzu getirin",
      notRequired: "Amble Cloud gerekli değil",
      intro:
        "Kontrol ettiğiniz bir Linux sunucuda Amble çalıştırın. Depolarınız ve aracı oturum açma işlemleriniz bu sunucuda kalır ve siz de geçiş aracılığıyla diğer cihazlarınızdan bu sunucuya ulaşırsınız.",
      stepInstall: "1. Sunucuya Amble yükleyin",
      stepInstallHint: "Node.js 20 veya daha yenisine ihtiyaç var.",
      stepStart: "2. Ana bilgisayarı başlatın",
      stepStartHint:
        "Ana bilgisayarı başlatır ve röleye bağlar. Hiçbir gelen bağlantı noktası açılmadı.",
      stepApprove: "3. Bu bilgisayarı onaylayın",
      stepApproveHint:
        "Sunucuda çalıştırın. Onaylamadan önce istediği tam ana bilgisayar erişimini inceleyin.",
      stepConnect: "4. Buraya bağlayın",
      stepConnectHint:
        "Sunucunun yazdırdığı eşleştirme bağlantısını yapıştırın.",
      connect: "Bir sunucuya bağlanın",
      copy: "Kopyala",
    },
    instances: "Bulut örnekleri",
    subscription: "Bulut aboneliği",
    allowance:
      "Giden veriler adil bir şekilde ölçülerek, ücretli dönem başına 100 çalışma saati ve 10 GiB depolama alanı (gemiler ölçülürken duyurulur).",
    includedInPro: "Amble Pro ve üzeri sürümlere dahildir.",
    planName: "Amble Cloud",
    upgradeToPro: "Amble Pro'ya yükseltin",
    opening: "Açılıyor…",
    manage: "Aboneliği yönet",
    subscriptionLoading: "Amble Cloud kontrol ediliyor…",
    signInRequired:
      "Barındırılan Amble Cloud'ı kullanmak için Amble hesabınızda oturum açın. Bu bilgisayara değil, hesaba ait.",
    purchaseUnavailable: "Amble Cloud şu anda eklenemiyor",
    purchaseUnavailableHint:
      "Faturalandırmaya ulaşılamadı. Hiçbir şey tahsil edilmedi. Daha sonra tekrar deneyin.",
    awaitingPayment:
      "Ödeme penceresinde ödemeyi tamamlayın. Ödeme onaylandıktan sonra Amble Cloud burada açılır.",
    includedLabel: "Amble Pro'ya dahil",
    includedHint:
      "Planınız Amble Cloud içeriyor, dolayısıyla satın alınacak hiçbir şey yok.",
    includedOverlap:
      "Ayrı Bulut eklentiniz yenilenmeyi durdurur ve {{date}} tarihine kadar etkin kalır.",
    activeLabel: "Amble Cloud aktif",
    activeHint:
      "{{date}} yenilenir. İptal etmeniz durumunda bulut bilgisayarlar ve verileri saklanır.",
    activeHintNoDate:
      "İptal etmeniz durumunda bulut bilgisayarlar ve verileri saklanır.",
    endingLabel: "Amble Cloud biter {{date}}",
    endingHint:
      "O zamana kadar erişiminiz devam eder. Daha sonra bulut bilgisayarlarınız ve verileriniz tutulur, ancak bir tane oluşturmak veya başlatmak için Amble Cloud gerekir.",
    botsLabel: "Bots Bulutta",
    botsHint:
      "Bots bu bilgisayar çalışırken burada çalıştırılan bir sohbetten başladı. Durdurulan bir bilgisayar zamanlanmış çalışmayı çalıştırmaz.",
  },
  "zh-TW": {
    executionLocation: "Amble Cloud：{{name}}",
    title: "Amble Cloud",
    upgradeRequired: "升級即可使用Amble Cloud",
    upgradeRequiredHint:
      "託管 Amble Cloud 電腦包含在 Amble Pro 及更高版本中。您仍然可以在下面設定自己的雲端。",
    webAccessRequired: "Amble Cloud 需要 Web 訪問",
    webAccessHint:
      "在此電腦上，開啟“設定”>“電腦”>“權限”並開啟“Web 存取”，然後再次檢查。",
    checkWebAccess: "檢查網路存取",
    byoc: {
      title: "自帶雲",
      notRequired: "Amble Cloud 並非必需的",
      intro:
        "在您控制的 Linux 伺服器上執行 Amble。您的儲存庫和代理登入保留在該伺服器上，您可以透過中繼從其他裝置存取它。",
      stepInstall: "1. 在伺服器上安裝Amble",
      stepInstallHint: "需要 Node.js 20 或更新版本。",
      stepStart: "2.啟動主機",
      stepStartHint: "啟動主機並將其連接到繼電器。沒有開啟入站連接埠。",
      stepApprove: "3. 批准這台計算機",
      stepApproveHint:
        "在伺服器上運行。在批准之前，請查看其要求的完整主機存取權限。",
      stepConnect: "4.在這裡連接",
      stepConnectHint: "貼上伺服器列印的配對連結。",
      connect: "連接伺服器",
      copy: "拷貝",
    },
    instances: "雲端實例",
    subscription: "雲端訂閱",
    allowance:
      "每個付費期限 100 個運行小時和 10 GiB 儲存空間，公平計量出站資料（計量出貨時公佈津貼）。",
    includedInPro: "包含在 Amble Pro 及更高版本中。",
    planName: "Amble Cloud",
    upgradeToPro: "升級到 Amble 專業版",
    opening: "開幕…",
    manage: "管理訂閱",
    subscriptionLoading: "正在檢查 Amble Cloud...",
    signInRequired:
      "登入您的 Amble 帳戶以使用託管 Amble Cloud。它屬於該帳戶，而不屬於這台電腦。",
    purchaseUnavailable: "目前無法新增 Amble Cloud",
    purchaseUnavailableHint: "無法聯絡帳單。沒有收取任何費用。稍後再試。",
    awaitingPayment: "在結帳窗口完成付款。付款確認後，Amble Cloud 在此開啟。",
    includedLabel: "包含在 Amble Pro 中",
    includedHint: "您的計劃包括 Amble Cloud，因此無需購買任何東西。",
    includedOverlap:
      "您的單獨雲端附加元件將停止更新並保持活動狀態直至 {{date}}。",
    activeLabel: "Amble Cloud 處於活動狀態",
    activeHint: "更新{{date}}。如果您取消，雲端計算機及其資料將被保留。",
    activeHintNoDate: "如果您取消，雲端計算機及其資料將被保留。",
    endingLabel: "Amble Cloud結束{{date}}",
    endingHint:
      "在此之前您可以保留存取權限。之後您的雲端電腦和資料將被保留，但創建或啟動需要Amble Cloud。",
    botsLabel: "Bots 在雲端",
    botsHint:
      "Bots 從此電腦上的聊天開始，在其運行時在此處運行。已停止的計算機不會運行計劃的工作。",
  },
} as const;
