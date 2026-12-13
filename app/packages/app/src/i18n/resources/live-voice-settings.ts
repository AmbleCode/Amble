import type { SupportedLocale } from "../locales";

// Settings > Voice: live speech-to-speech calls and wake phrases.
const en = {
  title: "Live voice calls",
  info: "A call goes straight to a speech provider’s own model. Your microphone audio and any photo you send go to that provider, which bills your account. A live call cannot run tools.",
  enabled: "Use live voice for calls",
  enabledHint: "Off until you turn it on. Needs a key for the provider on this computer.",
  ready: "Ready",
  noKey: "No key",
  keySaved: "Key saved on this computer",
  addKey: "Add its key in this computer’s config file or environment",
  wakeTitle: "Wake phrases",
  wakeEnabled: "Listen for a wake phrase",
  wakeHint:
    "Only while Amble is open and in front. The connected computer transcribes what it hears.",
  phrases: "Phrases",
  phrasesHint: "Add a phrase for a Bot from its call screen.",
};

const ar: typeof en = {
  title: "المكالمات الصوتية المباشرة",
  info: "تنتقل المكالمة مباشرةً إلى نموذج مزوّد الكلام نفسه. يُرسَل صوت الميكروفون وأي صورة ترسلها إلى ذلك المزوّد، وهو يحاسب حسابك. لا يمكن للمكالمة المباشرة تشغيل الأدوات.",
  enabled: "استخدام الصوت المباشر في المكالمات",
  enabledHint: "متوقف إلى أن تشغّله. يحتاج إلى مفتاح المزوّد على هذا الكمبيوتر.",
  ready: "جاهز",
  noKey: "لا يوجد مفتاح",
  keySaved: "المفتاح محفوظ على هذا الكمبيوتر",
  addKey: "أضف مفتاحه في ملف إعدادات هذا الكمبيوتر أو متغيرات البيئة",
  wakeTitle: "عبارات التنبيه",
  wakeEnabled: "الاستماع لعبارة تنبيه",
  wakeHint: "فقط أثناء فتح Amble في الواجهة. يحوّل الكمبيوتر المتصل ما يسمعه إلى نص.",
  phrases: "العبارات",
  phrasesHint: "أضف عبارة لأحد البوتات من شاشة مكالمته.",
};

const es: typeof en = {
  title: "Llamadas de voz en directo",
  info: "La llamada va directamente al modelo de voz del proveedor. El audio del micrófono y las fotos que envíes llegan a ese proveedor, que lo cobra en tu cuenta. Una llamada en directo no puede usar herramientas.",
  enabled: "Usar voz en directo en las llamadas",
  enabledHint:
    "Desactivado hasta que lo actives. Necesita una clave del proveedor en este ordenador.",
  ready: "Listo",
  noKey: "Sin clave",
  keySaved: "Clave guardada en este ordenador",
  addKey: "Añade su clave en el archivo de configuración o el entorno de este ordenador",
  wakeTitle: "Frases de activación",
  wakeEnabled: "Escuchar una frase de activación",
  wakeHint:
    "Solo mientras Amble está abierto y en primer plano. El ordenador conectado transcribe lo que oye.",
  phrases: "Frases",
  phrasesHint: "Añade una frase para un Bot desde su pantalla de llamada.",
};

const fr: typeof en = {
  title: "Appels vocaux en direct",
  info: "L’appel va directement au modèle vocal du fournisseur. Le son du micro et les photos envoyées lui sont transmis, et il les facture sur votre compte. Un appel en direct ne peut pas utiliser d’outils.",
  enabled: "Utiliser la voix en direct pour les appels",
  enabledHint:
    "Désactivé tant que vous ne l’activez pas. Nécessite une clé du fournisseur sur cet ordinateur.",
  ready: "Prêt",
  noKey: "Aucune clé",
  keySaved: "Clé enregistrée sur cet ordinateur",
  addKey: "Ajoutez sa clé dans le fichier de configuration ou l’environnement de cet ordinateur",
  wakeTitle: "Phrases d’activation",
  wakeEnabled: "Écouter une phrase d’activation",
  wakeHint:
    "Uniquement lorsque Amble est ouvert au premier plan. L’ordinateur connecté transcrit ce qu’il entend.",
  phrases: "Phrases",
  phrasesHint: "Ajoutez une phrase pour un Bot depuis son écran d’appel.",
};

const ja: typeof en = {
  title: "ライブ音声通話",
  info: "通話は音声プロバイダーのモデルに直接つながります。マイクの音声と送った写真はそのプロバイダーに送られ、料金はあなたのアカウントに請求されます。ライブ通話ではツールを実行できません。",
  enabled: "通話でライブ音声を使う",
  enabledHint: "オンにするまでオフです。このコンピューターにプロバイダーのキーが必要です。",
  ready: "利用可能",
  noKey: "キーなし",
  keySaved: "このコンピューターにキーを保存済み",
  addKey: "このコンピューターの設定ファイルか環境変数にキーを追加してください",
  wakeTitle: "ウェイクフレーズ",
  wakeEnabled: "ウェイクフレーズを聞き取る",
  wakeHint:
    "Amble を前面で開いている間だけ聞き取ります。聞こえた内容は接続中のコンピューターが文字に起こします。",
  phrases: "フレーズ",
  phrasesHint: "Bot の通話画面からフレーズを追加します。",
};

const ko: typeof en = {
  title: "실시간 음성 통화",
  info: "통화가 음성 제공업체의 모델로 바로 연결됩니다. 마이크 음성과 보낸 사진은 해당 업체로 전송되며 요금은 내 계정에 청구됩니다. 실시간 통화에서는 도구를 실행할 수 없습니다.",
  enabled: "통화에 실시간 음성 사용",
  enabledHint: "켜기 전까지 꺼져 있습니다. 이 컴퓨터에 제공업체 키가 필요합니다.",
  ready: "준비됨",
  noKey: "키 없음",
  keySaved: "이 컴퓨터에 키가 저장됨",
  addKey: "이 컴퓨터의 설정 파일이나 환경 변수에 키를 추가하세요",
  wakeTitle: "호출 문구",
  wakeEnabled: "호출 문구 듣기",
  wakeHint:
    "Amble이 열려 있고 화면 앞에 있을 때만 듣습니다. 들은 내용은 연결된 컴퓨터가 받아씁니다.",
  phrases: "문구",
  phrasesHint: "Bot의 통화 화면에서 문구를 추가하세요.",
};

const ptBR: typeof en = {
  title: "Chamadas de voz ao vivo",
  info: "A chamada vai direto ao modelo de voz do provedor. O áudio do microfone e as fotos enviadas vão para esse provedor, que cobra na sua conta. Uma chamada ao vivo não executa ferramentas.",
  enabled: "Usar voz ao vivo nas chamadas",
  enabledHint: "Desativado até você ativar. Precisa de uma chave do provedor neste computador.",
  ready: "Pronto",
  noKey: "Sem chave",
  keySaved: "Chave salva neste computador",
  addKey: "Adicione a chave no arquivo de configuração ou no ambiente deste computador",
  wakeTitle: "Frases de ativação",
  wakeEnabled: "Ouvir uma frase de ativação",
  wakeHint:
    "Só enquanto o Amble está aberto e em primeiro plano. O computador conectado transcreve o que ouve.",
  phrases: "Frases",
  phrasesHint: "Adicione uma frase para um Bot na tela de chamada dele.",
};

const ru: typeof en = {
  title: "Живые голосовые звонки",
  info: "Звонок идёт напрямую в голосовую модель провайдера. Звук с микрофона и отправленные фото получает этот провайдер и списывает оплату с вашего аккаунта. В живом звонке нельзя запускать инструменты.",
  enabled: "Использовать живой голос в звонках",
  enabledHint: "Выключено, пока вы не включите. Нужен ключ провайдера на этом компьютере.",
  ready: "Готово",
  noKey: "Нет ключа",
  keySaved: "Ключ сохранён на этом компьютере",
  addKey: "Добавьте ключ в файл настроек или переменные среды этого компьютера",
  wakeTitle: "Фразы активации",
  wakeEnabled: "Слушать фразу активации",
  wakeHint:
    "Только пока Amble открыт и на переднем плане. Услышанное распознаёт подключённый компьютер.",
  phrases: "Фразы",
  phrasesHint: "Добавьте фразу для бота на экране звонка.",
};

const uk: typeof en = {
  title: "Живі голосові дзвінки",
  info: "Дзвінок іде прямо в голосову модель провайдера. Звук мікрофона й надіслані фото отримує цей провайдер і списує оплату з вашого облікового запису. У живому дзвінку не можна запускати інструменти.",
  enabled: "Використовувати живий голос у дзвінках",
  enabledHint: "Вимкнено, доки ви не ввімкнете. Потрібен ключ провайдера на цьому комп’ютері.",
  ready: "Готово",
  noKey: "Немає ключа",
  keySaved: "Ключ збережено на цьому комп’ютері",
  addKey: "Додайте ключ у файл налаштувань або змінні середовища цього комп’ютера",
  wakeTitle: "Фрази активації",
  wakeEnabled: "Слухати фразу активації",
  wakeHint: "Лише поки Amble відкрито на передньому плані. Почуте розпізнає підключений комп’ютер.",
  phrases: "Фрази",
  phrasesHint: "Додайте фразу для бота на екрані дзвінка.",
};

const zhCN: typeof en = {
  title: "实时语音通话",
  info: "通话直接连接语音提供商自己的模型。麦克风音频和你发送的照片会传给该提供商，费用记在你的账户上。实时通话无法运行工具。",
  enabled: "通话使用实时语音",
  enabledHint: "默认关闭。需要在这台电脑上配置该提供商的密钥。",
  ready: "就绪",
  noKey: "无密钥",
  keySaved: "密钥已保存在这台电脑上",
  addKey: "请在这台电脑的配置文件或环境变量中添加密钥",
  wakeTitle: "唤醒词",
  wakeEnabled: "监听唤醒词",
  wakeHint: "仅在 Amble 打开并位于前台时监听。听到的内容由已连接的电脑转写。",
  phrases: "唤醒词",
  phrasesHint: "在机器人的通话界面为它添加唤醒词。",
};

export const liveVoiceSettingsResources: Record<SupportedLocale, typeof en> = {
  ar,
  en,
  es,
  fr,
  ja,
  ko,
  "pt-BR": ptBR,
  ru,
  uk,
  "zh-CN": zhCN,
};
