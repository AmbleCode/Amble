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
