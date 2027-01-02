// Modified by Amble Contributors. See app/MODIFICATIONS.md.
/** Amble Connector address and credentials, in the hosted provider dialog. */
const en = {
  address: "Public address",
  addressHint:
    "Your own HTTPS address or tunnel to this computer. Forward only /api/external-bots and /.well-known/oauth-*.",
  tunnelTarget: "Point your tunnel at {{url}}",
  save: "Save address",
  turnOn: "Turn on connector",
  turnOff: "Turn off connector",
  pair: "Pair {{name}}",
  pairHint: "Add the connector URL in the vendor app. Copy this now; it is shown once.",
  bearer: "Bearer token: {{value}}",
  consentKey: "OAuth consent key: {{value}}",
  hide: "Hide credentials",
  oauthOnly:
    "In ChatGPT, choose OAuth and enter this consent key. ChatGPT does not accept a token.",
  own: "My own",
  internet:
    "This puts the Connector on the internet. Anyone with the address can see your enabled Bots' names on its sign-in page. Using a Bot still needs its token or consent key.",
  tailscaleNeeds: "Needs Tailscale installed and signed in, with Funnel allowed.",
  cloudflareOff: "Cloudflare is not available yet.",
  localOnly:
    "Turn this on from the computer that runs Amble. A connected device cannot publish its ports.",
  notReady: "Not ready: {{reason}}",
  connecting: "Connecting…",
  tunnelFailed: "Tunnel failed: {{reason}}",
};

const ar: typeof en = {
  address: "العنوان العام",
  addressHint:
    "عنوان HTTPS أو نفق خاص بك يصل إلى هذا الكمبيوتر. مرّر فقط /api/external-bots و /.well-known/oauth-*.",
  tunnelTarget: "وجّه النفق إلى {{url}}",
  save: "حفظ العنوان",
  turnOn: "تشغيل الموصل",
  turnOff: "إيقاف الموصل",
  pair: "إقران {{name}}",
  pairHint: "أضف عنوان URL للموصل في تطبيق المزوّد. انسخ هذا الآن، فهو يظهر مرة واحدة.",
  bearer: "رمز Bearer: ‏{{value}}",
  consentKey: "مفتاح موافقة OAuth: ‏{{value}}",
  hide: "إخفاء بيانات الاعتماد",
  oauthOnly: "في ChatGPT، اختر OAuth وأدخل مفتاح الموافقة هذا. لا يقبل ChatGPT رمزًا.",
  own: "خاص بي",
  internet:
    "يؤدي هذا إلى إتاحة الموصل على الإنترنت. يمكن لأي شخص يعرف العنوان رؤية أسماء Bots المفعّلة في صفحة تسجيل الدخول. ويظل استخدام Bot يتطلب رمزه أو مفتاح موافقته.",
  tailscaleNeeds: "يتطلب تثبيت Tailscale وتسجيل الدخول والسماح بـ Funnel.",
  cloudflareOff: "Cloudflare غير متاح بعد.",
  localOnly:
    "شغّل هذا من الكمبيوتر الذي يعمل عليه Amble. لا يمكن لجهاز متصل نشر منافذ ذلك الكمبيوتر.",
  notReady: "غير جاهز: {{reason}}",
  connecting: "جارٍ الاتصال…",
  tunnelFailed: "فشل النفق: {{reason}}",
};

const es: typeof en = {
  address: "Dirección pública",
  addressHint:
    "Tu propia dirección HTTPS o túnel hacia este equipo. Reenvía solo /api/external-bots y /.well-known/oauth-*.",
  tunnelTarget: "Apunta tu túnel a {{url}}",
  save: "Guardar dirección",
  turnOn: "Activar conector",
  turnOff: "Desactivar conector",
  pair: "Vincular {{name}}",
  pairHint:
    "Añade la URL del conector en la app del proveedor. Cópialo ahora; solo se muestra una vez.",
  bearer: "Token Bearer: {{value}}",
  consentKey: "Clave de consentimiento OAuth: {{value}}",
  hide: "Ocultar credenciales",
  oauthOnly:
    "En ChatGPT, elige OAuth e introduce esta clave de consentimiento. ChatGPT no acepta un token.",
  own: "Propia",
  internet:
    "Esto publica el conector en internet. Cualquiera que tenga la dirección puede ver los nombres de tus Bots activados en su página de inicio de sesión. Para usar un Bot sigue haciendo falta su token o su clave de consentimiento.",
  tailscaleNeeds: "Requiere Tailscale instalado, con sesión iniciada y Funnel permitido.",
  cloudflareOff: "Cloudflare aún no está disponible.",
  localOnly:
    "Actívalo desde el equipo que ejecuta Amble. Un dispositivo conectado no puede publicar los puertos de ese equipo.",
  notReady: "No está listo: {{reason}}",
  connecting: "Conectando…",
  tunnelFailed: "Falló el túnel: {{reason}}",
};

const fr: typeof en = {
  address: "Adresse publique",
  addressHint:
    "Votre propre adresse HTTPS ou tunnel vers cet ordinateur. Transférez uniquement /api/external-bots et /.well-known/oauth-*.",
  tunnelTarget: "Dirigez votre tunnel vers {{url}}",
  save: "Enregistrer l’adresse",
  turnOn: "Activer le connecteur",
  turnOff: "Désactiver le connecteur",
  pair: "Associer {{name}}",
  pairHint:
    "Ajoutez l’URL du connecteur dans l’application du fournisseur. Copiez ceci maintenant : il ne s’affiche qu’une fois.",
  bearer: "Jeton Bearer : {{value}}",
  consentKey: "Clé de consentement OAuth : {{value}}",
  hide: "Masquer les identifiants",
  oauthOnly:
    "Dans ChatGPT, choisissez OAuth et saisissez cette clé de consentement. ChatGPT n’accepte pas de jeton.",
  own: "La mienne",
  internet:
    "Le connecteur devient accessible sur internet. Toute personne ayant l’adresse peut voir les noms de vos Bots activés sur sa page de connexion. Utiliser un Bot demande toujours son jeton ou sa clé de consentement.",
  tailscaleNeeds: "Nécessite Tailscale installé et connecté, avec Funnel autorisé.",
  cloudflareOff: "Cloudflare n’est pas encore disponible.",
  localOnly:
    "Activez-le depuis l’ordinateur qui exécute Amble. Un appareil connecté ne peut pas publier les ports de cet ordinateur.",
  notReady: "Pas prêt : {{reason}}",
  connecting: "Connexion…",
  tunnelFailed: "Échec du tunnel : {{reason}}",
};

const ja: typeof en = {
  address: "公開アドレス",
  addressHint:
    "このコンピューターにつながる自分の HTTPS アドレスまたはトンネルです。/api/external-bots と /.well-known/oauth-* のみを転送してください。",
  tunnelTarget: "トンネルの転送先: {{url}}",
  save: "アドレスを保存",
  turnOn: "コネクタをオンにする",
  turnOff: "コネクタをオフにする",
  pair: "{{name}} をペアリング",
  pairHint:
    "ベンダーのアプリにコネクタ URL を追加してください。表示は一度だけなので、今コピーしてください。",
  bearer: "Bearer トークン: {{value}}",
  consentKey: "OAuth 同意キー: {{value}}",
  hide: "認証情報を隠す",
  oauthOnly:
    "ChatGPT では OAuth を選び、この同意キーを入力してください。ChatGPT はトークンを受け付けません。",
  own: "独自",
  internet:
    "コネクタがインターネットに公開されます。アドレスを知っている人は誰でも、サインインページで有効な Bot の名前を見られます。Bot の利用には引き続きそのトークンか同意キーが必要です。",
  tailscaleNeeds: "Tailscale のインストールとサインイン、Funnel の許可が必要です。",
  cloudflareOff: "Cloudflare はまだ利用できません。",
  localOnly:
    "Amble を実行しているコンピューターでオンにしてください。接続した端末からはそのポートを公開できません。",
  notReady: "準備できていません: {{reason}}",
  connecting: "接続中…",
  tunnelFailed: "トンネルに失敗しました: {{reason}}",
};

const ko: typeof en = {
  address: "공개 주소",
  addressHint:
    "이 컴퓨터로 연결되는 본인의 HTTPS 주소 또는 터널입니다. /api/external-bots와 /.well-known/oauth-*만 전달하세요.",
  tunnelTarget: "터널 대상: {{url}}",
  save: "주소 저장",
  turnOn: "커넥터 켜기",
  turnOff: "커넥터 끄기",
  pair: "{{name}} 페어링",
  pairHint: "공급업체 앱에 커넥터 URL을 추가하세요. 한 번만 표시되므로 지금 복사하세요.",
  bearer: "Bearer 토큰: {{value}}",
  consentKey: "OAuth 동의 키: {{value}}",
  hide: "자격 증명 숨기기",
  oauthOnly:
    "ChatGPT에서 OAuth를 선택하고 이 동의 키를 입력하세요. ChatGPT는 토큰을 받지 않습니다.",
  own: "내 주소",
  internet:
    "커넥터가 인터넷에 공개됩니다. 주소를 아는 사람은 누구나 로그인 페이지에서 활성화된 Bot의 이름을 볼 수 있습니다. Bot을 사용하려면 여전히 해당 토큰이나 동의 키가 필요합니다.",
  tailscaleNeeds: "Tailscale을 설치하고 로그인한 뒤 Funnel을 허용해야 합니다.",
  cloudflareOff: "Cloudflare는 아직 사용할 수 없습니다.",
  localOnly:
    "Amble을 실행하는 컴퓨터에서 켜세요. 연결된 기기에서는 해당 컴퓨터의 포트를 공개할 수 없습니다.",
  notReady: "준비되지 않음: {{reason}}",
  connecting: "연결 중…",
  tunnelFailed: "터널 실패: {{reason}}",
};

const ptBR: typeof en = {
  address: "Endereço público",
  addressHint:
    "Seu próprio endereço HTTPS ou túnel até este computador. Encaminhe apenas /api/external-bots e /.well-known/oauth-*.",
  tunnelTarget: "Aponte seu túnel para {{url}}",
  save: "Salvar endereço",
  turnOn: "Ativar conector",
  turnOff: "Desativar conector",
  pair: "Parear {{name}}",
  pairHint:
    "Adicione a URL do conector no app do fornecedor. Copie agora; isto só aparece uma vez.",
  bearer: "Token Bearer: {{value}}",
  consentKey: "Chave de consentimento OAuth: {{value}}",
  hide: "Ocultar credenciais",
  oauthOnly:
    "No ChatGPT, escolha OAuth e digite esta chave de consentimento. O ChatGPT não aceita token.",
  own: "Próprio",
  internet:
    "Isso coloca o conector na internet. Qualquer pessoa com o endereço pode ver os nomes dos seus Bots ativados na página de login. Usar um Bot ainda exige o token ou a chave de consentimento dele.",
  tailscaleNeeds: "Requer o Tailscale instalado, conectado e com o Funnel permitido.",
  cloudflareOff: "O Cloudflare ainda não está disponível.",
  localOnly:
    "Ative no computador que executa o Amble. Um dispositivo conectado não pode publicar as portas dele.",
  notReady: "Não está pronto: {{reason}}",
  connecting: "Conectando…",
  tunnelFailed: "Falha no túnel: {{reason}}",
};

const ru: typeof en = {
  address: "Публичный адрес",
  addressHint:
    "Ваш HTTPS-адрес или туннель к этому компьютеру. Перенаправляйте только /api/external-bots и /.well-known/oauth-*.",
  tunnelTarget: "Направьте туннель на {{url}}",
  save: "Сохранить адрес",
  turnOn: "Включить коннектор",
  turnOff: "Выключить коннектор",
  pair: "Подключить {{name}}",
  pairHint:
    "Добавьте URL коннектора в приложении поставщика. Скопируйте сейчас: это показывается один раз.",
  bearer: "Токен Bearer: {{value}}",
  consentKey: "Ключ согласия OAuth: {{value}}",
  hide: "Скрыть учётные данные",
  oauthOnly: "В ChatGPT выберите OAuth и введите этот ключ согласия. ChatGPT не принимает токен.",
  own: "Свой",
  internet:
    "Коннектор станет доступен из интернета. Любой, у кого есть адрес, увидит на странице входа имена включённых Bots. Чтобы пользоваться Bot, по-прежнему нужен его токен или ключ согласия.",
  tailscaleNeeds: "Нужен установленный Tailscale с выполненным входом и разрешённым Funnel.",
  cloudflareOff: "Cloudflare пока недоступен.",
  localOnly:
    "Включите это на компьютере, где работает Amble. Подключённое устройство не может открывать его порты.",
  notReady: "Не готово: {{reason}}",
  connecting: "Подключение…",
  tunnelFailed: "Ошибка туннеля: {{reason}}",
};

const uk: typeof en = {
  address: "Публічна адреса",
  addressHint:
    "Ваша HTTPS-адреса або тунель до цього комп’ютера. Пересилайте лише /api/external-bots і /.well-known/oauth-*.",
  tunnelTarget: "Спрямуйте тунель на {{url}}",
  save: "Зберегти адресу",
  turnOn: "Увімкнути конектор",
  turnOff: "Вимкнути конектор",
  pair: "Підключити {{name}}",
  pairHint:
    "Додайте URL конектора в застосунку постачальника. Скопіюйте зараз: це показується лише раз.",
  bearer: "Токен Bearer: {{value}}",
  consentKey: "Ключ згоди OAuth: {{value}}",
  hide: "Приховати облікові дані",
  oauthOnly: "У ChatGPT виберіть OAuth і введіть цей ключ згоди. ChatGPT не приймає токен.",
  own: "Власна",
  internet:
    "Конектор стане доступним з інтернету. Кожен, хто має адресу, побачить на сторінці входу назви ввімкнених Bots. Щоб користуватися Bot, і далі потрібен його токен або ключ згоди.",
  tailscaleNeeds: "Потрібен встановлений Tailscale із виконаним входом і дозволеним Funnel.",
  cloudflareOff: "Cloudflare поки недоступний.",
  localOnly:
    "Увімкніть це на комп’ютері, де працює Amble. Підключений пристрій не може відкривати його порти.",
  notReady: "Не готово: {{reason}}",
  connecting: "Підключення…",
  tunnelFailed: "Помилка тунелю: {{reason}}",
};

const zhCN: typeof en = {
  address: "公开地址",
  addressHint:
    "指向本电脑的自有 HTTPS 地址或隧道。仅转发 /api/external-bots 和 /.well-known/oauth-*。",
  tunnelTarget: "将隧道指向 {{url}}",
  save: "保存地址",
  turnOn: "开启连接器",
  turnOff: "关闭连接器",
  pair: "配对 {{name}}",
  pairHint: "在服务商应用中添加连接器 URL。请立即复制，仅显示一次。",
  bearer: "Bearer 令牌：{{value}}",
  consentKey: "OAuth 同意密钥：{{value}}",
  hide: "隐藏凭据",
  oauthOnly: "在 ChatGPT 中选择 OAuth 并输入此同意密钥。ChatGPT 不接受令牌。",
  own: "自有地址",
  internet:
    "这会将连接器公开到互联网。任何知道地址的人都能在登录页面看到已启用 Bot 的名称。使用 Bot 仍需要其令牌或同意密钥。",
  tailscaleNeeds: "需要安装并登录 Tailscale，并允许 Funnel。",
  cloudflareOff: "Cloudflare 暂不可用。",
  localOnly: "请在运行 Amble 的电脑上开启。已连接的设备无法公开该电脑的端口。",
  notReady: "未就绪：{{reason}}",
  connecting: "正在连接…",
  tunnelFailed: "隧道失败：{{reason}}",
};

export const hostedConnector = {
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
