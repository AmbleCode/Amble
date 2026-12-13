/**
 * Remote agents (AG-UI) in Settings > AI & agents, for every supported locale (ADR-0183).
 * `{{host}}` is a host and port and `{{header}}` a header name: shown as they are, never translated.
 * Bot stays "Bot" and AG-UI stays "AG-UI" in every language. The `disclosure` sentence is the
 * ADR-0005 Tier 2 wording and says the same thing in every language.
 */
export const agUiSettingsResources = {
  en: {
    title: "Remote agents",
    hint: "Connect a Bot to an agent that runs somewhere else and speaks AG-UI. You add its address and, if it needs one, a key. The key is saved on this computer and is never shown again.",
    noTools:
      "Amble does not offer its own tools to a remote agent. Tools the agent runs itself run on its side, and any approval it asks for appears as the usual permission prompt.",
    loading: "Reading remote agents…",
    unavailable:
      "Remote agents are unavailable until this computer is connected and up to date.",
    denied: "Only the owner of this computer can manage remote agents.",
    loadError: "Couldn't read remote agents.",
    retry: "Try again",
    empty: "No remote agents yet. Add one to back a Bot with it.",
    add: "Add remote agent",
    noHost: "Address not usable",
    state_untested: "Not tested yet",
    state_available: "Available",
    state_unavailable: "Unavailable",
    keySaved: "Key saved on this computer",
    noKey: "No key saved",
    sentIn: "sent in {{header}}",
    privateConfirmed: "You confirmed this address is on your own network.",
    testedOk: "Connection test passed.",
    disclosure:
      "This Bot runs on an agent at {{host}}. Amble sends it your conversation, including tool results. Amble cannot see or limit what the agent does on its own.",
    thisAddress: "the address you entered",
    fieldName: "Name",
    fieldUrl: "Agent address",
    fieldUrlHint:
      "An address that starts with https://. An agent running on this computer may use http://localhost.",
    fieldUrlHintEdit: "Saved: {{host}}. Leave blank to keep it.",
    fieldFramework: "Framework (optional)",
    fieldKey: "Key (optional)",
    fieldKeyHint: "Saved on this computer. It is never shown again.",
    fieldKeyHintEdit:
      "Leave blank to keep the saved key. A new key replaces it.",
    fieldHeader: "Header that carries the key (optional)",
    fieldHeaderHint: "Leave blank to send it as Authorization: Bearer.",
    confirmDisclosure:
      "I understand this agent is outside Amble and receives my conversation",
    confirmPrivate: "I know this is on my network",
    privateHint:
      "Addresses on a home or office network are refused unless you confirm this exact host and port here. They must still use https. The address is checked again every time Amble connects.",
    save: "Save",
    cancel: "Cancel",
    working: "Working…",
    test: "Test connection",
    edit: "Edit",
    remove: "Remove",
    removeKey: "Remove key",
    removeAsk: "Remove this remote agent and its key?",
    removeYes: "Remove",
    keep: "Keep",
    errName: "Enter a name.",
    errUrl: "Enter an address that starts with https://.",
    errDisclosure: "Confirm that this agent receives your conversation.",
    errHeader: "Use a header name made of letters, digits and hyphens.",
    errKey: "The key may only contain visible characters, with no spaces.",
    code_AGUI_UNAUTHORIZED: "The agent refused the key.",
    code_AGUI_UNREACHABLE: "The agent could not be reached.",
    code_AGUI_TIMEOUT: "The agent did not answer in time.",
    code_AGUI_PROTOCOL_ERROR:
      "The address answered, but not as an AG-UI agent.",
    code_AGUI_REDIRECT_REFUSED:
      "The address redirects somewhere else. Amble does not follow redirects; use the final address.",
    code_AGUI_ENDPOINT_BLOCKED:
      "This address is refused. It must be https to a public address or this computer; an address on a home or office network needs the confirmation above.",
    code_AGUI_ENDPOINT_INVALID: "That is not a usable address.",
    code_AGUI_DISCLOSURE_UNCONFIRMED:
      "Confirm that this agent receives your conversation, then save again.",
    code_AGUI_CREDENTIAL_MISSING:
      "The saved key could not be read. Enter it again.",
    code_AGUI_RESPONSE_TOO_LARGE: "The agent sent more than Amble will accept.",
    code_AGUI_CONFIG_INVALID: "The settings were not accepted.",
    code_unknown: "Something went wrong. Try again.",
  },
  ar: {
    title: "الوكلاء البعيدون",
    hint: "اربط Bot بوكيل يعمل في مكان آخر ويتحدث AG-UI. تضيف عنوانه ومفتاحًا إن احتاج إليه. يُحفظ المفتاح على هذا الكمبيوتر ولا يُعرض مرة أخرى.",
    noTools:
      "لا يقدّم Amble أدواته الخاصة إلى وكيل بعيد. الأدوات التي ينفذها الوكيل بنفسه تعمل من جهته، وأي موافقة يطلبها تظهر كطلب الإذن المعتاد.",
    loading: "جارٍ قراءة الوكلاء البعيدين…",
    unavailable:
      "الوكلاء البعيدون غير متاحين حتى يتصل هذا الكمبيوتر ويكون محدّثًا.",
    denied: "مالك هذا الكمبيوتر وحده يمكنه إدارة الوكلاء البعيدين.",
    loadError: "تعذّرت قراءة الوكلاء البعيدين.",
    retry: "حاول مرة أخرى",
    empty: "لا يوجد وكلاء بعيدون بعد. أضف واحدًا ليدعم Bot.",
    add: "إضافة وكيل بعيد",
    noHost: "العنوان غير صالح للاستخدام",
    state_untested: "لم يُختبر بعد",
    state_available: "متاح",
    state_unavailable: "غير متاح",
    keySaved: "المفتاح محفوظ على هذا الكمبيوتر",
    noKey: "لا يوجد مفتاح محفوظ",
    sentIn: "يُرسل في {{header}}",
    privateConfirmed: "أكّدت أن هذا العنوان على شبكتك الخاصة.",
    testedOk: "نجح اختبار الاتصال.",
    disclosure:
      "يعمل هذا Bot على وكيل في {{host}}. يرسل Amble إليه محادثتك، بما في ذلك نتائج الأدوات. لا يستطيع Amble رؤية ما يفعله الوكيل بمفرده أو تقييده.",
    thisAddress: "العنوان الذي أدخلته",
    fieldName: "الاسم",
    fieldUrl: "عنوان الوكيل",
    fieldUrlHint:
      "عنوان يبدأ بـ https://. يمكن لوكيل يعمل على هذا الكمبيوتر استخدام http://localhost.",
    fieldUrlHintEdit: "المحفوظ: {{host}}. اتركه فارغًا للإبقاء عليه.",
    fieldFramework: "الإطار (اختياري)",
    fieldKey: "المفتاح (اختياري)",
    fieldKeyHint: "يُحفظ على هذا الكمبيوتر ولا يُعرض مرة أخرى.",
    fieldKeyHintEdit:
      "اتركه فارغًا للإبقاء على المفتاح المحفوظ. المفتاح الجديد يستبدله.",
    fieldHeader: "الترويسة التي تحمل المفتاح (اختياري)",
    fieldHeaderHint: "اتركها فارغة لإرساله بصيغة Authorization: Bearer.",
    confirmDisclosure: "أفهم أن هذا الوكيل خارج Amble وأنه يتلقى محادثتي",
    confirmPrivate: "أعلم أن هذا على شبكتي",
    privateHint:
      "تُرفض العناوين على شبكة منزلية أو مكتبية ما لم تؤكّد هنا هذا المضيف والمنفذ بالتحديد. ويجب أن تستخدم https أيضًا. يُفحص العنوان من جديد في كل مرة يتصل فيها Amble.",
    save: "حفظ",
    cancel: "إلغاء",
    working: "جارٍ العمل…",
    test: "اختبار الاتصال",
    edit: "تعديل",
    remove: "إزالة",
    removeKey: "إزالة المفتاح",
    removeAsk: "هل تريد إزالة هذا الوكيل البعيد ومفتاحه؟",
    removeYes: "إزالة",
    keep: "إبقاء",
    errName: "أدخل اسمًا.",
    errUrl: "أدخل عنوانًا يبدأ بـ https://.",
    errDisclosure: "أكّد أن هذا الوكيل يتلقى محادثتك.",
    errHeader: "استخدم اسم ترويسة من أحرف وأرقام وشرطات.",
    errKey: "يجوز أن يحتوي المفتاح على أحرف مرئية فقط ودون مسافات.",
    code_AGUI_UNAUTHORIZED: "رفض الوكيل المفتاح.",
    code_AGUI_UNREACHABLE: "تعذّر الوصول إلى الوكيل.",
    code_AGUI_TIMEOUT: "لم يردّ الوكيل في الوقت المناسب.",
    code_AGUI_PROTOCOL_ERROR: "ردّ العنوان، لكن ليس كوكيل AG-UI.",
    code_AGUI_REDIRECT_REFUSED:
      "يعيد العنوان التوجيه إلى مكان آخر. لا يتبع Amble عمليات إعادة التوجيه؛ استخدم العنوان النهائي.",
    code_AGUI_ENDPOINT_BLOCKED:
      "هذا العنوان مرفوض. يجب أن يكون https إلى عنوان عام أو إلى هذا الكمبيوتر؛ أما عنوان على شبكة منزلية أو مكتبية فيحتاج إلى التأكيد أعلاه.",
    code_AGUI_ENDPOINT_INVALID: "هذا ليس عنوانًا صالحًا للاستخدام.",
    code_AGUI_DISCLOSURE_UNCONFIRMED:
      "أكّد أن هذا الوكيل يتلقى محادثتك ثم احفظ مرة أخرى.",
    code_AGUI_CREDENTIAL_MISSING:
      "تعذّرت قراءة المفتاح المحفوظ. أدخله مرة أخرى.",
    code_AGUI_RESPONSE_TOO_LARGE: "أرسل الوكيل أكثر مما يقبله Amble.",
    code_AGUI_CONFIG_INVALID: "لم تُقبل الإعدادات.",
    code_unknown: "حدث خطأ ما. حاول مرة أخرى.",
  },
  es: {
    title: "Agentes remotos",
    hint: "Conecta un Bot a un agente que se ejecuta en otro lugar y habla AG-UI. Añades su dirección y, si la necesita, una clave. La clave se guarda en este ordenador y no se vuelve a mostrar.",
    noTools:
      "Amble no ofrece sus propias herramientas a un agente remoto. Las herramientas que el agente ejecuta por su cuenta se ejecutan en su lado, y cualquier aprobación que pida aparece como el aviso de permiso habitual.",
    loading: "Leyendo agentes remotos…",
    unavailable:
      "Los agentes remotos no están disponibles hasta que este ordenador esté conectado y actualizado.",
    denied:
      "Solo el propietario de este ordenador puede gestionar los agentes remotos.",
    loadError: "No se pudieron leer los agentes remotos.",
    retry: "Intentar de nuevo",
    empty: "Aún no hay agentes remotos. Añade uno para respaldar un Bot.",
    add: "Añadir agente remoto",
    noHost: "Dirección no utilizable",
    state_untested: "Aún sin probar",
    state_available: "Disponible",
    state_unavailable: "No disponible",
    keySaved: "Clave guardada en este ordenador",
    noKey: "Sin clave guardada",
    sentIn: "se envía en {{header}}",
    privateConfirmed: "Confirmaste que esta dirección está en tu propia red.",
    testedOk: "La prueba de conexión fue correcta.",
    disclosure:
      "Este Bot se ejecuta en un agente en {{host}}. Amble le envía tu conversación, incluidos los resultados de herramientas. Amble no puede ver ni limitar lo que el agente hace por su cuenta.",
    thisAddress: "la dirección que introdujiste",
    fieldName: "Nombre",
    fieldUrl: "Dirección del agente",
    fieldUrlHint:
      "Una dirección que empiece por https://. Un agente que se ejecute en este ordenador puede usar http://localhost.",
    fieldUrlHintEdit: "Guardada: {{host}}. Déjalo en blanco para conservarla.",
    fieldFramework: "Framework (opcional)",
    fieldKey: "Clave (opcional)",
    fieldKeyHint: "Se guarda en este ordenador. No se vuelve a mostrar.",
    fieldKeyHintEdit:
      "Déjalo en blanco para conservar la clave guardada. Una clave nueva la reemplaza.",
    fieldHeader: "Cabecera que lleva la clave (opcional)",
    fieldHeaderHint:
      "Déjalo en blanco para enviarla como Authorization: Bearer.",
    confirmDisclosure:
      "Entiendo que este agente está fuera de Amble y recibe mi conversación",
    confirmPrivate: "Sé que esto está en mi red",
    privateHint:
      "Las direcciones de una red doméstica o de oficina se rechazan a menos que confirmes aquí este host y puerto exactos. Aun así deben usar https. La dirección se comprueba de nuevo cada vez que Amble se conecta.",
    save: "Guardar",
    cancel: "Cancelar",
    working: "Trabajando…",
    test: "Probar conexión",
    edit: "Editar",
    remove: "Quitar",
    removeKey: "Quitar clave",
    removeAsk: "¿Quitar este agente remoto y su clave?",
    removeYes: "Quitar",
    keep: "Conservar",
    errName: "Introduce un nombre.",
    errUrl: "Introduce una dirección que empiece por https://.",
    errDisclosure: "Confirma que este agente recibe tu conversación.",
    errHeader: "Usa un nombre de cabecera con letras, dígitos y guiones.",
    errKey: "La clave solo puede contener caracteres visibles, sin espacios.",
    code_AGUI_UNAUTHORIZED: "El agente rechazó la clave.",
    code_AGUI_UNREACHABLE: "No se pudo contactar con el agente.",
    code_AGUI_TIMEOUT: "El agente no respondió a tiempo.",
    code_AGUI_PROTOCOL_ERROR:
      "La dirección respondió, pero no como un agente AG-UI.",
    code_AGUI_REDIRECT_REFUSED:
      "La dirección redirige a otro sitio. Amble no sigue redirecciones; usa la dirección final.",
    code_AGUI_ENDPOINT_BLOCKED:
      "Esta dirección se rechaza. Debe ser https hacia una dirección pública o este ordenador; una dirección de una red doméstica o de oficina necesita la confirmación de arriba.",
    code_AGUI_ENDPOINT_INVALID: "Esa no es una dirección utilizable.",
    code_AGUI_DISCLOSURE_UNCONFIRMED:
      "Confirma que este agente recibe tu conversación y guarda de nuevo.",
    code_AGUI_CREDENTIAL_MISSING:
      "No se pudo leer la clave guardada. Introdúcela de nuevo.",
    code_AGUI_RESPONSE_TOO_LARGE: "El agente envió más de lo que Amble acepta.",
    code_AGUI_CONFIG_INVALID: "No se aceptaron los ajustes.",
    code_unknown: "Algo salió mal. Inténtalo de nuevo.",
  },
  fr: {
    title: "Agents distants",
    hint: "Connectez un Bot à un agent qui s'exécute ailleurs et parle AG-UI. Vous ajoutez son adresse et, s'il en faut une, une clé. La clé est enregistrée sur cet ordinateur et n'est plus jamais affichée.",
    noTools:
      "Amble n'offre pas ses propres outils à un agent distant. Les outils que l'agent exécute lui-même s'exécutent de son côté, et toute approbation qu'il demande apparaît comme la demande d'autorisation habituelle.",
    loading: "Lecture des agents distants…",
    unavailable:
      "Les agents distants sont indisponibles tant que cet ordinateur n'est pas connecté et à jour.",
    denied:
      "Seul le propriétaire de cet ordinateur peut gérer les agents distants.",
    loadError: "Impossible de lire les agents distants.",
    retry: "Réessayer",
    empty:
      "Aucun agent distant pour l'instant. Ajoutez-en un pour soutenir un Bot.",
    add: "Ajouter un agent distant",
    noHost: "Adresse inutilisable",
    state_untested: "Pas encore testé",
    state_available: "Disponible",
    state_unavailable: "Indisponible",
    keySaved: "Clé enregistrée sur cet ordinateur",
    noKey: "Aucune clé enregistrée",
    sentIn: "envoyée dans {{header}}",
    privateConfirmed:
      "Vous avez confirmé que cette adresse est sur votre propre réseau.",
    testedOk: "Le test de connexion a réussi.",
    disclosure:
      "Ce Bot s'exécute sur un agent à l'adresse {{host}}. Amble lui envoie votre conversation, y compris les résultats des outils. Amble ne peut ni voir ni limiter ce que l'agent fait de lui-même.",
    thisAddress: "l'adresse que vous avez saisie",
    fieldName: "Nom",
    fieldUrl: "Adresse de l'agent",
    fieldUrlHint:
      "Une adresse qui commence par https://. Un agent qui s'exécute sur cet ordinateur peut utiliser http://localhost.",
    fieldUrlHintEdit: "Enregistrée : {{host}}. Laissez vide pour la conserver.",
    fieldFramework: "Framework (facultatif)",
    fieldKey: "Clé (facultatif)",
    fieldKeyHint:
      "Enregistrée sur cet ordinateur. Elle n'est plus jamais affichée.",
    fieldKeyHintEdit:
      "Laissez vide pour conserver la clé enregistrée. Une nouvelle clé la remplace.",
    fieldHeader: "En-tête qui porte la clé (facultatif)",
    fieldHeaderHint: "Laissez vide pour l'envoyer en Authorization: Bearer.",
    confirmDisclosure:
      "Je comprends que cet agent est hors d'Amble et reçoit ma conversation",
    confirmPrivate: "Je sais que c'est sur mon réseau",
    privateHint:
      "Les adresses d'un réseau domestique ou d'entreprise sont refusées sauf si vous confirmez ici cet hôte et ce port exacts. Elles doivent toujours utiliser https. L'adresse est revérifiée à chaque connexion d'Amble.",
    save: "Enregistrer",
    cancel: "Annuler",
    working: "En cours…",
    test: "Tester la connexion",
    edit: "Modifier",
    remove: "Supprimer",
    removeKey: "Supprimer la clé",
    removeAsk: "Supprimer cet agent distant et sa clé ?",
    removeYes: "Supprimer",
    keep: "Conserver",
    errName: "Saisissez un nom.",
    errUrl: "Saisissez une adresse qui commence par https://.",
    errDisclosure: "Confirmez que cet agent reçoit votre conversation.",
    errHeader:
      "Utilisez un nom d'en-tête fait de lettres, de chiffres et de tirets.",
    errKey:
      "La clé ne peut contenir que des caractères visibles, sans espaces.",
    code_AGUI_UNAUTHORIZED: "L'agent a refusé la clé.",
    code_AGUI_UNREACHABLE: "Impossible de joindre l'agent.",
    code_AGUI_TIMEOUT: "L'agent n'a pas répondu à temps.",
    code_AGUI_PROTOCOL_ERROR:
      "L'adresse a répondu, mais pas comme un agent AG-UI.",
    code_AGUI_REDIRECT_REFUSED:
      "L'adresse redirige ailleurs. Amble ne suit pas les redirections ; utilisez l'adresse finale.",
    code_AGUI_ENDPOINT_BLOCKED:
      "Cette adresse est refusée. Elle doit être en https vers une adresse publique ou cet ordinateur ; une adresse d'un réseau domestique ou d'entreprise demande la confirmation ci-dessus.",
    code_AGUI_ENDPOINT_INVALID: "Ce n'est pas une adresse utilisable.",
    code_AGUI_DISCLOSURE_UNCONFIRMED:
      "Confirmez que cet agent reçoit votre conversation, puis enregistrez à nouveau.",
    code_AGUI_CREDENTIAL_MISSING:
      "La clé enregistrée n'a pas pu être lue. Saisissez-la à nouveau.",
    code_AGUI_RESPONSE_TOO_LARGE:
      "L'agent a envoyé plus qu'Amble n'en accepte.",
    code_AGUI_CONFIG_INVALID: "Les réglages n'ont pas été acceptés.",
    code_unknown: "Une erreur s'est produite. Réessayez.",
  },
  ja: {
    title: "リモートエージェント",
    hint: "別の場所で動作し AG-UI を話すエージェントに Bot をつなぎます。アドレスと、必要ならキーを追加します。キーはこのコンピューターに保存され、再び表示されることはありません。",
    noTools:
      "Amble は独自のツールをリモートエージェントに提供しません。エージェントが自分で実行するツールはエージェント側で動作し、承認が必要な場合は通常の権限プロンプトとして表示されます。",
    loading: "リモートエージェントを読み込み中…",
    unavailable:
      "このコンピューターが接続され最新になるまで、リモートエージェントは利用できません。",
    denied:
      "リモートエージェントを管理できるのは、このコンピューターの所有者だけです。",
    loadError: "リモートエージェントを読み込めませんでした。",
    retry: "再試行",
    empty:
      "リモートエージェントはまだありません。追加して Bot の基盤にできます。",
    add: "リモートエージェントを追加",
    noHost: "使用できないアドレス",
    state_untested: "未テスト",
    state_available: "利用可能",
    state_unavailable: "利用不可",
    keySaved: "キーはこのコンピューターに保存済み",
    noKey: "保存されたキーなし",
    sentIn: "{{header}} で送信",
    privateConfirmed:
      "このアドレスが自分のネットワーク上にあることを確認済みです。",
    testedOk: "接続テストに成功しました。",
    disclosure:
      "この Bot は {{host}} のエージェント上で動作します。Amble はツールの結果を含むあなたの会話をそのエージェントに送ります。エージェントが独自に行うことを Amble が見たり制限したりすることはできません。",
    thisAddress: "入力したアドレス",
    fieldName: "名前",
    fieldUrl: "エージェントのアドレス",
    fieldUrlHint:
      "https:// で始まるアドレス。このコンピューターで動作するエージェントは http://localhost も使えます。",
    fieldUrlHintEdit: "保存済み: {{host}}。空欄のままにすると維持されます。",
    fieldFramework: "フレームワーク（任意）",
    fieldKey: "キー（任意）",
    fieldKeyHint:
      "このコンピューターに保存されます。再び表示されることはありません。",
    fieldKeyHintEdit:
      "空欄のままにすると保存済みのキーを維持します。新しいキーで置き換わります。",
    fieldHeader: "キーを運ぶヘッダー（任意）",
    fieldHeaderHint:
      "空欄のままにすると Authorization: Bearer として送信します。",
    confirmDisclosure:
      "このエージェントは Amble の外にあり、会話を受け取ることを理解しました",
    confirmPrivate: "これが自分のネットワーク上にあることを承知しています",
    privateHint:
      "家庭やオフィスのネットワーク上のアドレスは、ここでこのホストとポートを正確に確認しない限り拒否されます。https の使用も必要です。Amble が接続するたびにアドレスは再確認されます。",
    save: "保存",
    cancel: "キャンセル",
    working: "処理中…",
    test: "接続をテスト",
    edit: "編集",
    remove: "削除",
    removeKey: "キーを削除",
    removeAsk: "このリモートエージェントとキーを削除しますか？",
    removeYes: "削除",
    keep: "残す",
    errName: "名前を入力してください。",
    errUrl: "https:// で始まるアドレスを入力してください。",
    errDisclosure: "このエージェントが会話を受け取ることを確認してください。",
    errHeader: "英字、数字、ハイフンからなるヘッダー名を使ってください。",
    errKey: "キーには、スペースなしの表示可能な文字だけを使えます。",
    code_AGUI_UNAUTHORIZED: "エージェントがキーを拒否しました。",
    code_AGUI_UNREACHABLE: "エージェントに接続できませんでした。",
    code_AGUI_TIMEOUT: "エージェントが時間内に応答しませんでした。",
    code_AGUI_PROTOCOL_ERROR:
      "アドレスは応答しましたが、AG-UI エージェントではありません。",
    code_AGUI_REDIRECT_REFUSED:
      "このアドレスは別の場所へリダイレクトします。Amble はリダイレクトに従いません。最終的なアドレスを使ってください。",
    code_AGUI_ENDPOINT_BLOCKED:
      "このアドレスは拒否されました。公開アドレスまたはこのコンピューターへの https である必要があります。家庭やオフィスのネットワーク上のアドレスには上の確認が必要です。",
    code_AGUI_ENDPOINT_INVALID: "使用できるアドレスではありません。",
    code_AGUI_DISCLOSURE_UNCONFIRMED:
      "このエージェントが会話を受け取ることを確認してから、もう一度保存してください。",
    code_AGUI_CREDENTIAL_MISSING:
      "保存されたキーを読み取れませんでした。もう一度入力してください。",
    code_AGUI_RESPONSE_TOO_LARGE:
      "エージェントが Amble の受け入れ上限を超えるデータを送りました。",
    code_AGUI_CONFIG_INVALID: "設定は受け付けられませんでした。",
    code_unknown: "問題が発生しました。もう一度お試しください。",
  },
  ko: {
    title: "원격 에이전트",
    hint: "다른 곳에서 실행되며 AG-UI를 사용하는 에이전트에 Bot을 연결합니다. 주소를 추가하고, 필요하면 키도 추가하세요. 키는 이 컴퓨터에 저장되며 다시 표시되지 않습니다.",
    noTools:
      "Amble은 자체 도구를 원격 에이전트에 제공하지 않습니다. 에이전트가 직접 실행하는 도구는 에이전트 쪽에서 실행되며, 에이전트가 요청하는 승인은 평소의 권한 요청으로 표시됩니다.",
    loading: "원격 에이전트를 읽는 중…",
    unavailable:
      "이 컴퓨터가 연결되고 최신 상태가 될 때까지 원격 에이전트를 사용할 수 없습니다.",
    denied: "원격 에이전트는 이 컴퓨터의 소유자만 관리할 수 있습니다.",
    loadError: "원격 에이전트를 읽을 수 없습니다.",
    retry: "다시 시도",
    empty: "아직 원격 에이전트가 없습니다. 추가하여 Bot의 기반으로 사용하세요.",
    add: "원격 에이전트 추가",
    noHost: "사용할 수 없는 주소",
    state_untested: "아직 테스트하지 않음",
    state_available: "사용 가능",
    state_unavailable: "사용 불가",
    keySaved: "키가 이 컴퓨터에 저장됨",
    noKey: "저장된 키 없음",
    sentIn: "{{header}}에 담아 전송",
    privateConfirmed: "이 주소가 내 네트워크에 있음을 확인했습니다.",
    testedOk: "연결 테스트에 성공했습니다.",
    disclosure:
      "이 Bot은 {{host}}의 에이전트에서 실행됩니다. Amble은 도구 결과를 포함한 대화를 에이전트에 보냅니다. 에이전트가 스스로 하는 일은 Amble이 볼 수도 제한할 수도 없습니다.",
    thisAddress: "입력한 주소",
    fieldName: "이름",
    fieldUrl: "에이전트 주소",
    fieldUrlHint:
      "https://로 시작하는 주소. 이 컴퓨터에서 실행되는 에이전트는 http://localhost를 사용할 수 있습니다.",
    fieldUrlHintEdit: "저장됨: {{host}}. 비워 두면 그대로 유지됩니다.",
    fieldFramework: "프레임워크(선택)",
    fieldKey: "키(선택)",
    fieldKeyHint: "이 컴퓨터에 저장되며 다시 표시되지 않습니다.",
    fieldKeyHintEdit:
      "비워 두면 저장된 키를 유지합니다. 새 키는 기존 키를 대체합니다.",
    fieldHeader: "키를 담는 헤더(선택)",
    fieldHeaderHint: "비워 두면 Authorization: Bearer로 보냅니다.",
    confirmDisclosure:
      "이 에이전트가 Amble 밖에 있으며 내 대화를 받는다는 것을 이해합니다",
    confirmPrivate: "이것이 내 네트워크에 있음을 알고 있습니다",
    privateHint:
      "가정이나 사무실 네트워크의 주소는 여기에서 정확한 호스트와 포트를 확인하지 않으면 거부됩니다. 그래도 https를 사용해야 합니다. 주소는 Amble이 연결할 때마다 다시 확인됩니다.",
    save: "저장",
    cancel: "취소",
    working: "처리 중…",
    test: "연결 테스트",
    edit: "편집",
    remove: "제거",
    removeKey: "키 제거",
    removeAsk: "이 원격 에이전트와 키를 제거할까요?",
    removeYes: "제거",
    keep: "유지",
    errName: "이름을 입력하세요.",
    errUrl: "https://로 시작하는 주소를 입력하세요.",
    errDisclosure: "이 에이전트가 대화를 받는다는 것을 확인하세요.",
    errHeader: "영문자, 숫자, 하이픈으로 이루어진 헤더 이름을 사용하세요.",
    errKey: "키에는 공백 없이 보이는 문자만 사용할 수 있습니다.",
    code_AGUI_UNAUTHORIZED: "에이전트가 키를 거부했습니다.",
    code_AGUI_UNREACHABLE: "에이전트에 연결할 수 없습니다.",
    code_AGUI_TIMEOUT: "에이전트가 제시간에 응답하지 않았습니다.",
    code_AGUI_PROTOCOL_ERROR: "주소가 응답했지만 AG-UI 에이전트가 아닙니다.",
    code_AGUI_REDIRECT_REFUSED:
      "이 주소는 다른 곳으로 리디렉션합니다. Amble은 리디렉션을 따르지 않으니 최종 주소를 사용하세요.",
    code_AGUI_ENDPOINT_BLOCKED:
      "이 주소는 거부되었습니다. 공개 주소 또는 이 컴퓨터로의 https여야 하며, 가정이나 사무실 네트워크의 주소는 위의 확인이 필요합니다.",
    code_AGUI_ENDPOINT_INVALID: "사용할 수 있는 주소가 아닙니다.",
    code_AGUI_DISCLOSURE_UNCONFIRMED:
      "이 에이전트가 대화를 받는다는 것을 확인한 뒤 다시 저장하세요.",
    code_AGUI_CREDENTIAL_MISSING:
      "저장된 키를 읽을 수 없습니다. 다시 입력하세요.",
    code_AGUI_RESPONSE_TOO_LARGE:
      "에이전트가 Amble이 받아들이는 양보다 많이 보냈습니다.",
    code_AGUI_CONFIG_INVALID: "설정이 받아들여지지 않았습니다.",
    code_unknown: "문제가 발생했습니다. 다시 시도하세요.",
  },
  "pt-BR": {
    title: "Agentes remotos",
    hint: "Conecte um Bot a um agente que roda em outro lugar e fala AG-UI. Você adiciona o endereço e, se ele exigir, uma chave. A chave fica salva neste computador e nunca é exibida de novo.",
    noTools:
      "O Amble não oferece suas próprias ferramentas a um agente remoto. As ferramentas que o agente executa por conta própria rodam do lado dele, e qualquer aprovação que ele peça aparece como o aviso de permissão de sempre.",
    loading: "Lendo agentes remotos…",
    unavailable:
      "Os agentes remotos ficam indisponíveis até que este computador esteja conectado e atualizado.",
    denied:
      "Somente o proprietário deste computador pode gerenciar agentes remotos.",
    loadError: "Não foi possível ler os agentes remotos.",
    retry: "Tentar novamente",
    empty: "Ainda não há agentes remotos. Adicione um para sustentar um Bot.",
    add: "Adicionar agente remoto",
    noHost: "Endereço inutilizável",
    state_untested: "Ainda não testado",
    state_available: "Disponível",
    state_unavailable: "Indisponível",
    keySaved: "Chave salva neste computador",
    noKey: "Nenhuma chave salva",
    sentIn: "enviada em {{header}}",
    privateConfirmed:
      "Você confirmou que este endereço está na sua própria rede.",
    testedOk: "O teste de conexão passou.",
    disclosure:
      "Este Bot roda em um agente em {{host}}. O Amble envia a ele a sua conversa, incluindo os resultados de ferramentas. O Amble não consegue ver nem limitar o que o agente faz por conta própria.",
    thisAddress: "o endereço que você digitou",
    fieldName: "Nome",
    fieldUrl: "Endereço do agente",
    fieldUrlHint:
      "Um endereço que começa com https://. Um agente rodando neste computador pode usar http://localhost.",
    fieldUrlHintEdit: "Salvo: {{host}}. Deixe em branco para mantê-lo.",
    fieldFramework: "Framework (opcional)",
    fieldKey: "Chave (opcional)",
    fieldKeyHint: "Fica salva neste computador. Nunca é exibida de novo.",
    fieldKeyHintEdit:
      "Deixe em branco para manter a chave salva. Uma chave nova a substitui.",
    fieldHeader: "Cabeçalho que leva a chave (opcional)",
    fieldHeaderHint:
      "Deixe em branco para enviá-la como Authorization: Bearer.",
    confirmDisclosure:
      "Entendo que este agente está fora do Amble e recebe a minha conversa",
    confirmPrivate: "Sei que isto está na minha rede",
    privateHint:
      "Endereços de uma rede doméstica ou de escritório são recusados, a menos que você confirme aqui este host e porta exatos. Eles ainda precisam usar https. O endereço é verificado de novo a cada conexão do Amble.",
    save: "Salvar",
    cancel: "Cancelar",
    working: "Processando…",
    test: "Testar conexão",
    edit: "Editar",
    remove: "Remover",
    removeKey: "Remover chave",
    removeAsk: "Remover este agente remoto e a chave dele?",
    removeYes: "Remover",
    keep: "Manter",
    errName: "Digite um nome.",
    errUrl: "Digite um endereço que comece com https://.",
    errDisclosure: "Confirme que este agente recebe a sua conversa.",
    errHeader: "Use um nome de cabeçalho com letras, dígitos e hifens.",
    errKey: "A chave só pode ter caracteres visíveis, sem espaços.",
    code_AGUI_UNAUTHORIZED: "O agente recusou a chave.",
    code_AGUI_UNREACHABLE: "Não foi possível alcançar o agente.",
    code_AGUI_TIMEOUT: "O agente não respondeu a tempo.",
    code_AGUI_PROTOCOL_ERROR:
      "O endereço respondeu, mas não como um agente AG-UI.",
    code_AGUI_REDIRECT_REFUSED:
      "O endereço redireciona para outro lugar. O Amble não segue redirecionamentos; use o endereço final.",
    code_AGUI_ENDPOINT_BLOCKED:
      "Este endereço foi recusado. Ele deve ser https para um endereço público ou para este computador; um endereço de rede doméstica ou de escritório precisa da confirmação acima.",
    code_AGUI_ENDPOINT_INVALID: "Esse não é um endereço utilizável.",
    code_AGUI_DISCLOSURE_UNCONFIRMED:
      "Confirme que este agente recebe a sua conversa e salve de novo.",
    code_AGUI_CREDENTIAL_MISSING:
      "Não foi possível ler a chave salva. Digite-a de novo.",
    code_AGUI_RESPONSE_TOO_LARGE: "O agente enviou mais do que o Amble aceita.",
    code_AGUI_CONFIG_INVALID: "As configurações não foram aceitas.",
    code_unknown: "Algo deu errado. Tente novamente.",
  },
  ru: {
    title: "Удалённые агенты",
    hint: "Подключите Bot к агенту, который работает в другом месте и говорит на AG-UI. Вы добавляете его адрес и, если нужно, ключ. Ключ сохраняется на этом компьютере и больше не показывается.",
    noTools:
      "Amble не предлагает удалённому агенту свои инструменты. Инструменты, которые агент запускает сам, работают на его стороне, а любое запрошенное им подтверждение появляется как обычный запрос разрешения.",
    loading: "Чтение удалённых агентов…",
    unavailable:
      "Удалённые агенты недоступны, пока этот компьютер не подключён и не обновлён.",
    denied:
      "Управлять удалёнными агентами может только владелец этого компьютера.",
    loadError: "Не удалось прочитать удалённых агентов.",
    retry: "Повторить",
    empty:
      "Удалённых агентов пока нет. Добавьте одного, чтобы запускать на нём Bot.",
    add: "Добавить удалённого агента",
    noHost: "Адрес непригоден",
    state_untested: "Ещё не проверен",
    state_available: "Доступен",
    state_unavailable: "Недоступен",
    keySaved: "Ключ сохранён на этом компьютере",
    noKey: "Ключ не сохранён",
    sentIn: "передаётся в {{header}}",
    privateConfirmed:
      "Вы подтвердили, что этот адрес находится в вашей собственной сети.",
    testedOk: "Проверка подключения пройдена.",
    disclosure:
      "Этот Bot работает на агенте по адресу {{host}}. Amble отправляет ему вашу беседу, включая результаты инструментов. Amble не может видеть и ограничивать то, что агент делает сам.",
    thisAddress: "введённый вами адрес",
    fieldName: "Название",
    fieldUrl: "Адрес агента",
    fieldUrlHint:
      "Адрес, начинающийся с https://. Агент, работающий на этом компьютере, может использовать http://localhost.",
    fieldUrlHintEdit: "Сохранён: {{host}}. Оставьте пустым, чтобы не менять.",
    fieldFramework: "Фреймворк (необязательно)",
    fieldKey: "Ключ (необязательно)",
    fieldKeyHint: "Сохраняется на этом компьютере. Больше не показывается.",
    fieldKeyHintEdit:
      "Оставьте пустым, чтобы сохранить текущий ключ. Новый ключ заменит его.",
    fieldHeader: "Заголовок для ключа (необязательно)",
    fieldHeaderHint:
      "Оставьте пустым, чтобы отправлять как Authorization: Bearer.",
    confirmDisclosure:
      "Я понимаю, что этот агент находится вне Amble и получает мою беседу",
    confirmPrivate: "Я знаю, что это находится в моей сети",
    privateHint:
      "Адреса в домашней или офисной сети отклоняются, пока вы не подтвердите здесь именно этот хост и порт. Они всё равно должны использовать https. Адрес проверяется заново при каждом подключении Amble.",
    save: "Сохранить",
    cancel: "Отмена",
    working: "Выполняется…",
    test: "Проверить подключение",
    edit: "Изменить",
    remove: "Удалить",
    removeKey: "Удалить ключ",
    removeAsk: "Удалить этого удалённого агента и его ключ?",
    removeYes: "Удалить",
    keep: "Оставить",
    errName: "Введите название.",
    errUrl: "Введите адрес, начинающийся с https://.",
    errDisclosure: "Подтвердите, что этот агент получает вашу беседу.",
    errHeader: "Используйте имя заголовка из букв, цифр и дефисов.",
    errKey: "Ключ может содержать только видимые символы без пробелов.",
    code_AGUI_UNAUTHORIZED: "Агент отклонил ключ.",
    code_AGUI_UNREACHABLE: "Не удалось связаться с агентом.",
    code_AGUI_TIMEOUT: "Агент не ответил вовремя.",
    code_AGUI_PROTOCOL_ERROR: "Адрес ответил, но не как агент AG-UI.",
    code_AGUI_REDIRECT_REFUSED:
      "Адрес перенаправляет в другое место. Amble не следует перенаправлениям; используйте конечный адрес.",
    code_AGUI_ENDPOINT_BLOCKED:
      "Этот адрес отклонён. Нужен https к публичному адресу или к этому компьютеру; адрес в домашней или офисной сети требует подтверждения выше.",
    code_AGUI_ENDPOINT_INVALID: "Этот адрес непригоден.",
    code_AGUI_DISCLOSURE_UNCONFIRMED:
      "Подтвердите, что этот агент получает вашу беседу, и сохраните снова.",
    code_AGUI_CREDENTIAL_MISSING:
      "Не удалось прочитать сохранённый ключ. Введите его снова.",
    code_AGUI_RESPONSE_TOO_LARGE: "Агент прислал больше, чем принимает Amble.",
    code_AGUI_CONFIG_INVALID: "Настройки не приняты.",
    code_unknown: "Что-то пошло не так. Повторите попытку.",
  },
  uk: {
    title: "Віддалені агенти",
    hint: "Підключіть Bot до агента, який працює деінде й говорить AG-UI. Ви додаєте його адресу та, якщо потрібно, ключ. Ключ зберігається на цьому комп'ютері й більше не показується.",
    noTools:
      "Amble не пропонує віддаленому агентові власні інструменти. Інструменти, які агент запускає сам, працюють на його боці, а будь-яке запитане ним підтвердження з'являється як звичайний запит дозволу.",
    loading: "Читання віддалених агентів…",
    unavailable:
      "Віддалені агенти недоступні, доки цей комп'ютер не підключений і не оновлений.",
    denied: "Керувати віддаленими агентами може лише власник цього комп'ютера.",
    loadError: "Не вдалося прочитати віддалених агентів.",
    retry: "Спробувати ще раз",
    empty:
      "Віддалених агентів ще немає. Додайте одного, щоб Bot працював на ньому.",
    add: "Додати віддаленого агента",
    noHost: "Адреса непридатна",
    state_untested: "Ще не перевірено",
    state_available: "Доступний",
    state_unavailable: "Недоступний",
    keySaved: "Ключ збережено на цьому комп'ютері",
    noKey: "Ключ не збережено",
    sentIn: "передається в {{header}}",
    privateConfirmed:
      "Ви підтвердили, що ця адреса міститься у вашій власній мережі.",
    testedOk: "Перевірку з'єднання пройдено.",
    disclosure:
      "Цей Bot працює на агентові за адресою {{host}}. Amble надсилає йому вашу розмову, зокрема результати інструментів. Amble не може бачити й обмежувати те, що агент робить сам.",
    thisAddress: "введену вами адресу",
    fieldName: "Назва",
    fieldUrl: "Адреса агента",
    fieldUrlHint:
      "Адреса, що починається з https://. Агент, який працює на цьому комп'ютері, може використовувати http://localhost.",
    fieldUrlHintEdit:
      "Збережено: {{host}}. Залиште порожнім, щоб не змінювати.",
    fieldFramework: "Фреймворк (необов'язково)",
    fieldKey: "Ключ (необов'язково)",
    fieldKeyHint: "Зберігається на цьому комп'ютері. Більше не показується.",
    fieldKeyHintEdit:
      "Залиште порожнім, щоб зберегти поточний ключ. Новий ключ замінить його.",
    fieldHeader: "Заголовок для ключа (необов'язково)",
    fieldHeaderHint:
      "Залиште порожнім, щоб надсилати як Authorization: Bearer.",
    confirmDisclosure:
      "Я розумію, що цей агент перебуває поза Amble й отримує мою розмову",
    confirmPrivate: "Я знаю, що це в моїй мережі",
    privateHint:
      "Адреси в домашній або офісній мережі відхиляються, доки ви не підтвердите тут саме цей хост і порт. Вони все одно мусять використовувати https. Адресу перевіряють заново під час кожного підключення Amble.",
    save: "Зберегти",
    cancel: "Скасувати",
    working: "Виконується…",
    test: "Перевірити з'єднання",
    edit: "Змінити",
    remove: "Вилучити",
    removeKey: "Вилучити ключ",
    removeAsk: "Вилучити цього віддаленого агента та його ключ?",
    removeYes: "Вилучити",
    keep: "Залишити",
    errName: "Введіть назву.",
    errUrl: "Введіть адресу, що починається з https://.",
    errDisclosure: "Підтвердьте, що цей агент отримує вашу розмову.",
    errHeader: "Використайте назву заголовка з літер, цифр і дефісів.",
    errKey: "Ключ може містити лише видимі символи без пробілів.",
    code_AGUI_UNAUTHORIZED: "Агент відхилив ключ.",
    code_AGUI_UNREACHABLE: "Не вдалося зв'язатися з агентом.",
    code_AGUI_TIMEOUT: "Агент не відповів вчасно.",
    code_AGUI_PROTOCOL_ERROR: "Адреса відповіла, але не як агент AG-UI.",
    code_AGUI_REDIRECT_REFUSED:
      "Адреса перенаправляє в інше місце. Amble не переходить за перенаправленнями; використайте кінцеву адресу.",
    code_AGUI_ENDPOINT_BLOCKED:
      "Цю адресу відхилено. Потрібен https до публічної адреси або до цього комп'ютера; адреса в домашній чи офісній мережі потребує підтвердження вище.",
    code_AGUI_ENDPOINT_INVALID: "Ця адреса непридатна.",
    code_AGUI_DISCLOSURE_UNCONFIRMED:
      "Підтвердьте, що цей агент отримує вашу розмову, і збережіть ще раз.",
    code_AGUI_CREDENTIAL_MISSING:
      "Не вдалося прочитати збережений ключ. Введіть його ще раз.",
    code_AGUI_RESPONSE_TOO_LARGE: "Агент надіслав більше, ніж приймає Amble.",
    code_AGUI_CONFIG_INVALID: "Налаштування не прийнято.",
    code_unknown: "Щось пішло не так. Спробуйте ще раз.",
  },
  "zh-CN": {
    title: "远程代理",
    hint: "将 Bot 连接到运行在别处、使用 AG-UI 的代理。你添加它的地址，如需要还可添加密钥。密钥保存在这台电脑上，不会再次显示。",
    noTools:
      "Amble 不会向远程代理提供自己的工具。代理自己运行的工具在它那一侧运行，它请求的任何批准都会显示为常见的权限提示。",
    loading: "正在读取远程代理…",
    unavailable: "在这台电脑连接并更新之前，远程代理不可用。",
    denied: "只有这台电脑的所有者可以管理远程代理。",
    loadError: "无法读取远程代理。",
    retry: "重试",
    empty: "还没有远程代理。添加一个来支撑 Bot。",
    add: "添加远程代理",
    noHost: "地址不可用",
    state_untested: "尚未测试",
    state_available: "可用",
    state_unavailable: "不可用",
    keySaved: "密钥已保存在这台电脑上",
    noKey: "未保存密钥",
    sentIn: "通过 {{header}} 发送",
    privateConfirmed: "你已确认此地址在你自己的网络上。",
    testedOk: "连接测试通过。",
    disclosure:
      "这个 Bot 运行在 {{host}} 的代理上。Amble 会把你的对话（包括工具结果）发送给它。Amble 无法看到或限制该代理自行执行的操作。",
    thisAddress: "你输入的地址",
    fieldName: "名称",
    fieldUrl: "代理地址",
    fieldUrlHint:
      "以 https:// 开头的地址。运行在这台电脑上的代理可以使用 http://localhost。",
    fieldUrlHintEdit: "已保存：{{host}}。留空则保持不变。",
    fieldFramework: "框架（可选）",
    fieldKey: "密钥（可选）",
    fieldKeyHint: "保存在这台电脑上，不会再次显示。",
    fieldKeyHintEdit: "留空则保留已保存的密钥。新密钥会替换它。",
    fieldHeader: "携带密钥的请求头（可选）",
    fieldHeaderHint: "留空则以 Authorization: Bearer 发送。",
    confirmDisclosure: "我明白这个代理在 Amble 之外，并且会收到我的对话",
    confirmPrivate: "我知道这在我的网络上",
    privateHint:
      "家庭或办公网络上的地址会被拒绝，除非你在此确认这个确切的主机和端口。它们仍须使用 https。每次 Amble 连接时都会重新检查该地址。",
    save: "保存",
    cancel: "取消",
    working: "处理中…",
    test: "测试连接",
    edit: "编辑",
    remove: "移除",
    removeKey: "移除密钥",
    removeAsk: "移除这个远程代理及其密钥？",
    removeYes: "移除",
    keep: "保留",
    errName: "请输入名称。",
    errUrl: "请输入以 https:// 开头的地址。",
    errDisclosure: "请确认这个代理会收到你的对话。",
    errHeader: "请使用由字母、数字和连字符组成的请求头名称。",
    errKey: "密钥只能包含可见字符，不能有空格。",
    code_AGUI_UNAUTHORIZED: "代理拒绝了密钥。",
    code_AGUI_UNREACHABLE: "无法连接到代理。",
    code_AGUI_TIMEOUT: "代理未在规定时间内响应。",
    code_AGUI_PROTOCOL_ERROR: "该地址有响应，但不是 AG-UI 代理。",
    code_AGUI_REDIRECT_REFUSED:
      "该地址会重定向到别处。Amble 不会跟随重定向；请使用最终地址。",
    code_AGUI_ENDPOINT_BLOCKED:
      "此地址被拒绝。它必须是指向公共地址或这台电脑的 https；家庭或办公网络上的地址需要上面的确认。",
    code_AGUI_ENDPOINT_INVALID: "这不是可用的地址。",
    code_AGUI_DISCLOSURE_UNCONFIRMED:
      "请确认这个代理会收到你的对话，然后再次保存。",
    code_AGUI_CREDENTIAL_MISSING: "无法读取已保存的密钥。请重新输入。",
    code_AGUI_RESPONSE_TOO_LARGE: "代理发送的内容超出了 Amble 可接受的范围。",
    code_AGUI_CONFIG_INVALID: "设置未被接受。",
    code_unknown: "出了点问题。请重试。",
  },
  de: {
    title: "Remote-Agenten",
    hint: "Verbinden Sie einen Bot mit einem Agenten, der woanders läuft und AG-UI spricht. Sie fügen seine Adresse und, falls erforderlich, einen Schlüssel hinzu. Der Schlüssel wird auf diesem Computer gespeichert und nie wieder angezeigt.",
    noTools:
      "Amble bietet einem Remote-Agenten keine eigenen Tools an. Tools, die der Agent selbst ausführt, laufen nebenbei, und jede von ihm angeforderte Genehmigung erscheint als übliche Berechtigungsaufforderung.",
    loading: "Remote-Agenten lesen…",
    unavailable:
      "Remote-Agenten sind erst verfügbar, wenn dieser Computer verbunden und auf dem neuesten Stand ist.",
    denied: "Nur der Besitzer dieses Computers kann Remote-Agenten verwalten.",
    loadError: "Remote-Agenten konnten nicht gelesen werden.",
    retry: "Erneut versuchen",
    empty:
      "Noch keine Remote-Agenten. Fügen Sie eins hinzu, um ein Bot damit zu untermauern.",
    add: "Remote-Agent hinzufügen",
    noHost: "Adresse nicht verwendbar",
    state_untested: "Noch nicht getestet",
    state_available: "Verfügbar",
    state_unavailable: "Nicht verfügbar",
    keySaved: "Schlüssel auf diesem Computer gespeichert",
    noKey: "Kein Schlüssel gespeichert",
    sentIn: "gesendet in {{header}}",
    privateConfirmed:
      "Sie haben bestätigt, dass sich diese Adresse in Ihrem eigenen Netzwerk befindet.",
    testedOk: "Verbindungstest bestanden.",
    disclosure:
      "Dieses Bot läuft auf einem Agenten unter {{host}}. Amble sendet ihm Ihre Konversation, einschließlich der Tool-Ergebnisse. Amble kann nicht sehen oder einschränken, was der Agent selbst tut.",
    thisAddress: "die von Ihnen eingegebene Adresse",
    fieldName: "Name",
    fieldUrl: "Agentenadresse",
    fieldUrlHint:
      "Eine Adresse, die mit https://. beginnt. Ein auf diesem Computer ausgeführter Agent kann http://localhost. verwenden.",
    fieldUrlHintEdit:
      "Gespeichert: {{host}}. Lassen Sie das Feld leer, um es aufzubewahren.",
    fieldFramework: "Framework (optional)",
    fieldKey: "Schlüssel (optional)",
    fieldKeyHint:
      "Auf diesem Computer gespeichert. Es wird nie wieder gezeigt.",
    fieldKeyHintEdit:
      "Lassen Sie das Feld leer, um den gespeicherten Schlüssel zu behalten. Ein neuer Schlüssel ersetzt ihn.",
    fieldHeader: "Header, der den Schlüssel trägt (optional)",
    fieldHeaderHint:
      "Lassen Sie das Feld leer, um es als Autorisierung: Inhaber zu senden.",
    confirmDisclosure:
      "Ich verstehe, dass dieser Agent außerhalb von Amble ist und mein Gespräch empfängt",
    confirmPrivate: "Ich weiß, dass dies in meinem Netzwerk ist",
    privateHint:
      "Adressen in einem Heim- oder Büronetzwerk werden abgelehnt, es sei denn, Sie bestätigen hier genau diesen Host und Port. Sie müssen weiterhin https verwenden. Die Adresse wird jedes Mal erneut überprüft, wenn Amble eine Verbindung herstellt.",
    save: "Sichern",
    cancel: "Abbrechen",
    working: "Arbeitet …",
    test: "Verbindung testen",
    edit: "Bearbeiten",
    remove: "Entfernen",
    removeKey: "Schlüssel entfernen",
    removeAsk: "Diesen Remote-Agenten und seinen Schlüssel entfernen?",
    removeYes: "Entfernen",
    keep: "Halten",
    errName: "Geben Sie einen Namen ein.",
    errUrl: "Geben Sie eine Adresse ein, die mit https://. beginnt.",
    errDisclosure: "Bestätigen Sie, dass dieser Agent Ihr Gespräch empfängt.",
    errHeader:
      "Verwenden Sie einen Kopfnamen, der aus Buchstaben, Ziffern und Bindestrichen besteht.",
    errKey:
      "Der Schlüssel darf nur sichtbare Zeichen ohne Leerzeichen enthalten.",
    code_AGUI_UNAUTHORIZED: "Der Agent lehnte die Schlüsselübergabe ab.",
    code_AGUI_UNREACHABLE: "Der Agent konnte nicht erreicht werden.",
    code_AGUI_TIMEOUT: "Der Agent antwortete nicht rechtzeitig.",
    code_AGUI_PROTOCOL_ERROR:
      "Die Adresse hat geantwortet, jedoch nicht als AG-UI-Agent.",
    code_AGUI_REDIRECT_REFUSED:
      "Die Adresse leitet an eine andere Stelle weiter. Amble folgt keinen Weiterleitungen; Verwenden Sie die endgültige Adresse.",
    code_AGUI_ENDPOINT_BLOCKED:
      "Diese Adresse wird abgelehnt. Es muss sich um https zu einer öffentlichen Adresse oder diesem Computer handeln; Eine Adresse in einem Heim- oder Büronetzwerk benötigt die oben stehende Bestätigung.",
    code_AGUI_ENDPOINT_INVALID: "Das ist keine brauchbare Adresse.",
    code_AGUI_DISCLOSURE_UNCONFIRMED:
      "Bestätigen Sie, dass dieser Agent Ihr Gespräch empfängt, und speichern Sie es dann erneut.",
    code_AGUI_CREDENTIAL_MISSING:
      "Der gespeicherte Schlüssel konnte nicht gelesen werden. Geben Sie es erneut ein.",
    code_AGUI_RESPONSE_TOO_LARGE:
      "Der Agent, der mehr als Amble gesendet hat, wird akzeptiert.",
    code_AGUI_CONFIG_INVALID: "Die Einstellungen wurden nicht übernommen.",
    code_unknown: "Etwas ist schief gelaufen. Versuchen Sie es erneut.",
  },
  id: {
    title: "Agen jarak jauh",
    hint: "Hubungkan Bot ke agen yang berjalan di tempat lain dan menggunakan AG-UI. Anda menambahkan alamatnya dan, jika memerlukannya, sebuah kunci. Kuncinya disimpan di komputer ini dan tidak pernah ditampilkan lagi.",
    noTools:
      "Amble tidak menawarkan alatnya sendiri kepada agen jarak jauh. Alat yang dijalankan agen itu sendiri berjalan di sisinya, dan persetujuan apa pun yang diminta akan muncul sebagai perintah izin biasa.",
    loading: "Membaca agen jarak jauh…",
    unavailable:
      "Agen jarak jauh tidak tersedia hingga komputer ini tersambung dan diperbarui.",
    denied: "Hanya pemilik komputer ini yang dapat mengelola agen jarak jauh.",
    loadError: "Tidak dapat membaca agen jarak jauh.",
    retry: "Coba lagi",
    empty:
      "Belum ada agen jarak jauh. Tambahkan satu untuk mendukung Bot dengannya.",
    add: "Tambahkan agen jarak jauh",
    noHost: "Alamat tidak dapat digunakan",
    state_untested: "Belum diuji",
    state_available: "Tersedia",
    state_unavailable: "Tidak tersedia",
    keySaved: "Kunci disimpan di komputer ini",
    noKey: "Tidak ada kunci yang disimpan",
    sentIn: "dikirim dalam {{header}}",
    privateConfirmed:
      "Anda mengonfirmasi alamat ini ada di jaringan Anda sendiri.",
    testedOk: "Uji koneksi berhasil.",
    disclosure:
      "Bot ini berjalan pada agen di {{host}}. Amble mengirimkan percakapan Anda, termasuk hasil alat. Amble tidak dapat melihat atau membatasi apa yang dilakukan agen sendiri.",
    thisAddress: "alamat yang Anda masukkan",
    fieldName: "Nama",
    fieldUrl: "Alamat agen",
    fieldUrlHint:
      "Alamat yang dimulai dengan https://. Agen yang berjalan di komputer ini dapat menggunakan http://localhost.",
    fieldUrlHintEdit: "Tersimpan: {{host}}. Biarkan kosong untuk menyimpannya.",
    fieldFramework: "Kerangka (opsional)",
    fieldKey: "Kunci (opsional)",
    fieldKeyHint:
      "Disimpan di komputer ini. Itu tidak pernah ditampilkan lagi.",
    fieldKeyHintEdit:
      "Biarkan kosong untuk menyimpan kunci yang disimpan. Kunci baru menggantikannya.",
    fieldHeader: "Header yang membawa kunci (opsional)",
    fieldHeaderHint:
      "Biarkan kosong untuk mengirimkannya sebagai Otorisasi: Pembawa.",
    confirmDisclosure:
      "Saya memahami agen ini berada di luar Amble dan menerima percakapan saya",
    confirmPrivate: "Saya tahu ini ada di jaringan saya",
    privateHint:
      "Alamat di jaringan rumah atau kantor ditolak kecuali Anda mengonfirmasi host dan port yang tepat di sini. Mereka tetap harus menggunakan https. Alamat diperiksa lagi setiap kali Amble terhubung.",
    save: "Simpan",
    cancel: "Batalkan",
    working: "Bekerja…",
    test: "Uji koneksi",
    edit: "Edit",
    remove: "Hapus",
    removeKey: "Hapus kunci",
    removeAsk: "Hapus agen jarak jauh ini dan kuncinya?",
    removeYes: "Hapus",
    keep: "Menyimpan",
    errName: "Masukkan nama.",
    errUrl: "Masukkan alamat yang dimulai dengan https://.",
    errDisclosure: "Konfirmasikan bahwa agen ini menerima percakapan Anda.",
    errHeader:
      "Gunakan nama header yang terdiri dari huruf, angka, dan tanda hubung.",
    errKey: "Kunci hanya boleh berisi karakter yang terlihat, tanpa spasi.",
    code_AGUI_UNAUTHORIZED: "Agen menolak kuncinya.",
    code_AGUI_UNREACHABLE: "Agennya tidak dapat dihubungi.",
    code_AGUI_TIMEOUT: "Agen tidak menjawab tepat waktu.",
    code_AGUI_PROTOCOL_ERROR:
      "Alamatnya menjawab, tapi bukan sebagai agen AG-UI.",
    code_AGUI_REDIRECT_REFUSED:
      "Alamatnya dialihkan ke tempat lain. Amble tidak mengikuti pengalihan; gunakan alamat akhir.",
    code_AGUI_ENDPOINT_BLOCKED:
      "Alamat ini ditolak. Itu harus https ke alamat publik atau komputer ini; alamat di jaringan rumah atau kantor memerlukan konfirmasi di atas.",
    code_AGUI_ENDPOINT_INVALID: "Itu bukan alamat yang bisa digunakan.",
    code_AGUI_DISCLOSURE_UNCONFIRMED:
      "Konfirmasikan bahwa agen ini menerima percakapan Anda, lalu simpan lagi.",
    code_AGUI_CREDENTIAL_MISSING:
      "Kunci yang disimpan tidak dapat dibaca. Masukkan lagi.",
    code_AGUI_RESPONSE_TOO_LARGE:
      "Agen yang mengirim lebih dari Amble akan menerima.",
    code_AGUI_CONFIG_INVALID: "Pengaturannya tidak diterima.",
    code_unknown: "Ada yang tidak beres. Coba lagi.",
  },
  it: {
    title: "Agenti remoti",
    hint: "Connetti un Bot a un agente che viene eseguito da qualche altra parte e parla AG-UI. Aggiungi il suo indirizzo e, se ne ha bisogno, una chiave. La chiave viene salvata su questo computer e non viene mai più mostrata.",
    noTools:
      "Amble non offre i propri strumenti a un agente remoto. Gli strumenti eseguiti dall'agente vengono eseguiti dalla sua parte e qualsiasi approvazione richiesta viene visualizzata come la consueta richiesta di autorizzazione.",
    loading: "Lettura degli agenti remoti…",
    unavailable:
      "Gli agenti remoti non saranno disponibili finché il computer non sarà connesso e aggiornato.",
    denied:
      "Solo il proprietario di questo computer può gestire gli agenti remoti.",
    loadError: "Impossibile leggere gli agenti remoti.",
    retry: "Riprova",
    empty:
      "Nessun agente remoto ancora. Aggiungine uno per sostenere un Bot con esso.",
    add: "Aggiungi agente remoto",
    noHost: "Indirizzo non utilizzabile",
    state_untested: "Non ancora testato",
    state_available: "Disponibile",
    state_unavailable: "Non disponibile",
    keySaved: "Chiave salvata su questo computer",
    noKey: "Nessuna chiave salvata",
    sentIn: "inviato in {{header}}",
    privateConfirmed: "Hai confermato che questo indirizzo è sulla tua rete.",
    testedOk: "Test di connessione superato.",
    disclosure:
      "Questo Bot viene eseguito su un agente presso {{host}}. Amble invia la tua conversazione, inclusi i risultati dello strumento. Amble non può vedere o limitare ciò che fa l'agente da solo.",
    thisAddress: "l'indirizzo che hai inserito",
    fieldName: "Nome",
    fieldUrl: "Indirizzo dell'agente",
    fieldUrlHint:
      "Un indirizzo che inizia con https://. Un agente in esecuzione su questo computer può utilizzare http://localhost.",
    fieldUrlHintEdit: "Salvato: {{host}}. Lascia vuoto per mantenerlo.",
    fieldFramework: "Quadro (facoltativo)",
    fieldKey: "Chiave (opzionale)",
    fieldKeyHint: "Salvato su questo computer. Non viene mai più mostrato.",
    fieldKeyHintEdit:
      "Lascia vuoto per mantenere la chiave salvata. Una nuova chiave la sostituisce.",
    fieldHeader: "Intestazione che porta la chiave (facoltativo)",
    fieldHeaderHint:
      "Lascia vuoto per inviarlo come Autorizzazione: Al portatore.",
    confirmDisclosure:
      "Mi risulta che questo agente si trovi all'esterno di Amble e riceva la mia conversazione",
    confirmPrivate: "So che questo è sulla mia rete",
    privateHint:
      "Gli indirizzi su una rete domestica o aziendale vengono rifiutati a meno che non confermi qui l'host e la porta esatti. Devono comunque utilizzare https. L'indirizzo viene controllato nuovamente ogni volta che Amble si connette.",
    save: "Salva",
    cancel: "Annulla",
    working: "Al lavoro…",
    test: "Verifica connessione",
    edit: "Modifica",
    remove: "Rimuovi",
    removeKey: "Rimuovi chiave",
    removeAsk: "Rimuovere questo agente remoto e la relativa chiave?",
    removeYes: "Rimuovi",
    keep: "Mantenere",
    errName: "Inserisci un nome.",
    errUrl: "Inserisci un indirizzo che inizi con https://.",
    errDisclosure: "Conferma che questo agente riceve la tua conversazione.",
    errHeader:
      "Utilizza un nome di intestazione composto da lettere, cifre e trattini.",
    errKey: "La chiave può contenere solo caratteri visibili, senza spazi.",
    code_AGUI_UNAUTHORIZED: "L'agente ha rifiutato la chiave.",
    code_AGUI_UNREACHABLE: "Non è stato possibile raggiungere l'agente.",
    code_AGUI_TIMEOUT: "L'agente non ha risposto in tempo.",
    code_AGUI_PROTOCOL_ERROR:
      "L'indirizzo ha risposto, ma non come agente AG-UI.",
    code_AGUI_REDIRECT_REFUSED:
      "L'indirizzo reindirizza da qualche altra parte. Amble non segue i reindirizzamenti; utilizzare l'indirizzo finale.",
    code_AGUI_ENDPOINT_BLOCKED:
      "Questo indirizzo è rifiutato. Deve essere https a un indirizzo pubblico o a questo computer; un indirizzo su una rete domestica o aziendale necessita della conferma di cui sopra.",
    code_AGUI_ENDPOINT_INVALID: "Questo non è un indirizzo utilizzabile.",
    code_AGUI_DISCLOSURE_UNCONFIRMED:
      "Conferma che questo agente riceve la tua conversazione, quindi salva di nuovo.",
    code_AGUI_CREDENTIAL_MISSING:
      "Impossibile leggere la chiave salvata. Inseriscilo di nuovo.",
    code_AGUI_RESPONSE_TOO_LARGE: "L'agente inviato più di Amble accetterà.",
    code_AGUI_CONFIG_INVALID: "Le impostazioni non sono state accettate.",
    code_unknown: "Qualcosa è andato storto. Riprova.",
  },
  pl: {
    title: "Zdalni agenci",
    hint: "Podłącz Bot do agenta, który działa gdzie indziej i mówi AG-UI. Dodajesz jego adres i, jeśli potrzebuje, klucz. Klucz zostanie zapisany na tym komputerze i nigdy więcej nie będzie wyświetlany.",
    noTools:
      "Amble nie oferuje zdalnym agentom własnych narzędzi. Narzędzia uruchamiane przez agenta działają po jego stronie, a każda zgoda, o którą prosi, pojawia się jako zwykły monit o pozwolenie.",
    loading: "Czytanie zdalnych agentów…",
    unavailable:
      "Zdalni agenci są niedostępni, dopóki ten komputer nie zostanie podłączony i zaktualizowany.",
    denied: "Tylko właściciel tego komputera może zarządzać zdalnymi agentami.",
    loadError: "Nie udało się odczytać agentów zdalnych.",
    retry: "Spróbuj ponownie",
    empty:
      "Nie ma jeszcze zdalnych agentów. Dodaj jeden, aby wesprzeć Bot za jego pomocą.",
    add: "Dodaj zdalnego agenta",
    noHost: "Adres nie do wykorzystania",
    state_untested: "Jeszcze nie przetestowane",
    state_available: "Dostępny",
    state_unavailable: "Niedostępne",
    keySaved: "Klucz zapisany na tym komputerze",
    noKey: "Żaden klucz nie został zapisany",
    sentIn: "wysłane w {{header}}",
    privateConfirmed:
      "Potwierdziłeś, że ten adres znajduje się w Twojej sieci.",
    testedOk: "Test połączenia przeszedł pomyślnie.",
    disclosure:
      "To Bot działa na agencie w {{host}}. Amble wysyła do niego Twoją rozmowę, łącznie z wynikami narzędzia. Amble nie może widzieć ani ograniczać tego, co agent robi samodzielnie.",
    thisAddress: "adres, który wpisałeś",
    fieldName: "Nazwa",
    fieldUrl: "Adres agenta",
    fieldUrlHint:
      "Adres zaczynający się od https://. Agent działający na tym komputerze może używać http://localhost.",
    fieldUrlHintEdit: "Zapisano: {{host}}. Pozostaw puste, aby je zachować.",
    fieldFramework: "Ramy (opcjonalnie)",
    fieldKey: "Klucz (opcjonalnie)",
    fieldKeyHint: "Zapisano na tym komputerze. Nigdy więcej tego nie pokazano.",
    fieldKeyHintEdit:
      "Pozostaw puste, aby zachować zapisany klucz. Zastępuje go nowy klucz.",
    fieldHeader: "Nagłówek zawierający klucz (opcjonalnie)",
    fieldHeaderHint:
      "Pozostaw puste, aby wysłać je jako Autoryzacja: Nosiciel.",
    confirmDisclosure:
      "Rozumiem, że ten agent jest na zewnątrz Amble i odbiera moją rozmowę",
    confirmPrivate: "Wiem, że to jest w mojej sieci",
    privateHint:
      "Adresy w sieci domowej lub biurowej są odrzucane, chyba że potwierdzisz tutaj dokładnie tego hosta i port. Muszą nadal używać protokołu https. Adres jest sprawdzany ponownie przy każdym połączeniu Amble.",
    save: "Zapisz",
    cancel: "Anuluj",
    working: "Pracuje…",
    test: "Testuj połączenie",
    edit: "Edycja",
    remove: "Usuń",
    removeKey: "Usuń klucz",
    removeAsk: "Usunąć tego zdalnego agenta i jego klucz?",
    removeYes: "Usuń",
    keep: "Trzymać",
    errName: "Wpisz nazwę.",
    errUrl: "Wprowadź adres zaczynający się od https://.",
    errDisclosure: "Potwierdź, że ten agent otrzyma Twoją rozmowę.",
    errHeader: "Użyj nazwy nagłówka składającej się z liter, cyfr i łączników.",
    errKey: "Klucz może zawierać tylko widoczne znaki, bez spacji.",
    code_AGUI_UNAUTHORIZED: "Agent odmówił przyjęcia klucza.",
    code_AGUI_UNREACHABLE: "Nie udało się skontaktować z agentem.",
    code_AGUI_TIMEOUT: "Agent nie odpowiedział na czas.",
    code_AGUI_PROTOCOL_ERROR: "Adres odpowiedział, ale nie jako agent AG-UI.",
    code_AGUI_REDIRECT_REFUSED:
      "Adres przekierowuje gdzie indziej. Amble nie podąża za przekierowaniami; użyj ostatniego adresu.",
    code_AGUI_ENDPOINT_BLOCKED:
      "Ten adres został odrzucony. Musi to być https dla adresu publicznego lub tego komputera; adres w sieci domowej lub biurowej wymaga powyższego potwierdzenia.",
    code_AGUI_ENDPOINT_INVALID: "To nie jest użyteczny adres.",
    code_AGUI_DISCLOSURE_UNCONFIRMED:
      "Potwierdź, że ten agent odebrał Twoją rozmowę, a następnie zapisz ponownie.",
    code_AGUI_CREDENTIAL_MISSING:
      "Nie można odczytać zapisanego klucza. Wprowadź go ponownie.",
    code_AGUI_RESPONSE_TOO_LARGE: "Agent wysłał więcej niż Amble zaakceptuje.",
    code_AGUI_CONFIG_INVALID: "Ustawienia nie zostały zaakceptowane.",
    code_unknown: "Coś poszło nie tak. Spróbuj ponownie.",
  },
  tr: {
    title: "Uzak aracılar",
    hint: "Başka bir yerde çalışan ve AG-UI konuşan bir aracıya Bot bağlayın. Adresini ve gerekiyorsa bir anahtar eklersiniz. Anahtar bu bilgisayarda kayıtlı ve bir daha asla gösterilmiyor.",
    noTools:
      "Amble uzak bir aracıya kendi araçlarını sunmaz. Aracının kendi çalıştırdığı araçlar kendi tarafında çalışır ve istediği herhangi bir onay, olağan izin istemi olarak görünür.",
    loading: "Uzak temsilciler okunuyor…",
    unavailable:
      "Bu bilgisayar bağlanana ve güncellenene kadar uzak aracılar kullanılamaz.",
    denied: "Yalnızca bu bilgisayarın sahibi uzak aracıları yönetebilir.",
    loadError: "Uzaktaki aracılar okunamadı.",
    retry: "Yeniden Dene",
    empty: "Henüz uzak temsilci yok. Onunla bir Bot arkasına bir tane ekleyin.",
    add: "Uzak aracı ekle",
    noHost: "Adres kullanılamıyor",
    state_untested: "Henüz test edilmedi",
    state_available: "Mevcut",
    state_unavailable: "Kullanılamıyor",
    keySaved: "Anahtar bu bilgisayara kaydedildi",
    noKey: "Anahtar kaydedilmedi",
    sentIn: "{{header}} içinde gönderildi",
    privateConfirmed: "Bu adresin kendi ağınızda olduğunu onayladınız.",
    testedOk: "Bağlantı testi geçildi.",
    disclosure:
      "Bu Bot, {{host}} adresindeki bir aracı üzerinde çalışır. Amble, araç sonuçları da dahil olmak üzere görüşmenizi ona gönderir. Amble temsilcinin kendi başına yaptıklarını göremez veya sınırlayamaz.",
    thisAddress: "girdiğiniz adres",
    fieldName: "Ad",
    fieldUrl: "Temsilci adresi",
    fieldUrlHint:
      "https://. ile başlayan bir adres Bu bilgisayarda çalışan bir aracı http://localhost. kullanabilir",
    fieldUrlHintEdit: "Kaydedildi: {{host}}. Saklamak için boş bırakın.",
    fieldFramework: "Çerçeve (isteğe bağlı)",
    fieldKey: "Anahtar (isteğe bağlı)",
    fieldKeyHint: "Bu bilgisayara kaydedildi. Bir daha asla gösterilmiyor.",
    fieldKeyHintEdit:
      "Kaydedilen anahtarı saklamak için boş bırakın. Onun yerine yeni bir anahtar geliyor.",
    fieldHeader: "Anahtarı taşıyan başlık (isteğe bağlı)",
    fieldHeaderHint: "Yetki: Taşıyıcı olarak göndermek için boş bırakın.",
    confirmDisclosure:
      "Bu temsilcinin Amble dışında olduğunu ve konuşmamı aldığını anlıyorum",
    confirmPrivate: "Bunun benim ağımda olduğunu biliyorum",
    privateHint:
      "Burada tam olarak bu ana makineyi ve bağlantı noktasını onaylamadığınız sürece, ev veya ofis ağındaki adresler reddedilir. Hala https kullanmaları gerekiyor. Amble her bağlandığında adres tekrar kontrol edilir.",
    save: "Kaydet",
    cancel: "Vazgeç",
    working: "Çalışıyor…",
    test: "Bağlantıyı test et",
    edit: "Düzenle",
    remove: "Kaldır",
    removeKey: "Anahtarı kaldır",
    removeAsk: "Bu uzak aracı ve anahtarı kaldırılsın mı?",
    removeYes: "Kaldır",
    keep: "Kale",
    errName: "Bir ad girin.",
    errUrl: "https://. ile başlayan bir adres girin",
    errDisclosure: "Bu temsilcinin görüşmenizi aldığını doğrulayın.",
    errHeader:
      "Harflerden, rakamlardan ve kısa çizgilerden oluşan bir başlık adı kullanın.",
    errKey: "Anahtar yalnızca boşluk içermeyen görünür karakterler içerebilir.",
    code_AGUI_UNAUTHORIZED: "Temsilci anahtarı reddetti.",
    code_AGUI_UNREACHABLE: "Temsilciye ulaşılamadı.",
    code_AGUI_TIMEOUT: "Temsilci zamanında cevap vermedi.",
    code_AGUI_PROTOCOL_ERROR:
      "Adres yanıt verdi, ancak bir AG-UI temsilcisi olarak değil.",
    code_AGUI_REDIRECT_REFUSED:
      "Adres başka bir yere yönlendiriyor. Amble yönlendirmeleri takip etmiyor; son adresi kullanın.",
    code_AGUI_ENDPOINT_BLOCKED:
      "Bu adres reddedildi. Genel bir adrese veya bu bilgisayara https olmalıdır; ev veya ofis ağındaki bir adresin yukarıdaki onaya ihtiyacı vardır.",
    code_AGUI_ENDPOINT_INVALID: "Kullanılabilir bir adres değil.",
    code_AGUI_DISCLOSURE_UNCONFIRMED:
      "Bu temsilcinin görüşmenizi aldığını doğrulayın ve ardından tekrar kaydedin.",
    code_AGUI_CREDENTIAL_MISSING: "Kaydedilen anahtar okunamadı. Tekrar girin.",
    code_AGUI_RESPONSE_TOO_LARGE:
      "Amble'den fazla gönderilen temsilci kabul edecektir.",
    code_AGUI_CONFIG_INVALID: "Ayarlar kabul edilmedi.",
    code_unknown: "Bir şeyler ters gitti. Tekrar deneyin.",
  },
  "zh-TW": {
    title: "遠端代理",
    hint: "將 Bot 連接到在其他地方運行並使用 AG-UI 的代理程式。您新增它的位址，如果需要的話，也可以新增一把金鑰。密鑰保存在此計算機上，並且不會再次顯示。",
    noTools:
      "Amble does not offer its own tools to a remote agent. Tools the agent runs itself run on its side, and any approval it asks for appears as the usual permission prompt.",
    loading: "讀取遠端代理...",
    unavailable:
      "Remote agents are unavailable until this computer is connected and up to date.",
    denied: "Only the owner of this computer can manage remote agents.",
    loadError: "無法讀取遠端代理。",
    retry: "再試一次",
    empty: "還沒有遠端代理。加一以支持Bot。",
    add: "新增遠端代理",
    noHost: "地址不可用",
    state_untested: "尚未測試",
    state_available: "可用的",
    state_unavailable: "無法使用",
    keySaved: "密鑰保存在此計算機上",
    noKey: "沒有儲存密鑰",
    sentIn: "已寄至 {{header}}",
    privateConfirmed: "您確認該位址位於您自己的網路上。",
    testedOk: "連接測試通過。",
    disclosure:
      "此 Bot 在 {{host}} 處的代理上運行。 Amble 向其发送您的对话，包括工具结果。 Amble 无法查看或限制代理自行执行的操作。",
    thisAddress: "您輸入的地址",
    fieldName: "名稱",
    fieldUrl: "代理地址",
    fieldUrlHint:
      "An address that starts with https://. An agent running on this computer may use http://localhost.",
    fieldUrlHintEdit: "已儲存：{{host}}。留空以保留它。",
    fieldFramework: "框架（可選）",
    fieldKey: "鑰匙（可選）",
    fieldKeyHint: "儲存在此電腦上。它再也不會出現。",
    fieldKeyHintEdit: "留空以保留已儲存的密鑰。新鑰匙取代了它。",
    fieldHeader: "攜帶密鑰的標頭（可選）",
    fieldHeaderHint: "留空以將其作為授權：承載者發送。",
    confirmDisclosure:
      "I understand this agent is outside Amble and receives my conversation",
    confirmPrivate: "我知道這是在我的網路上",
    privateHint:
      "除非您在此處確認確切的主機和端口，否則家庭或辦公室網路上的地址將被拒絕。他們仍必須使用 https。每次 Amble 連線時都會再次檢查該位址。",
    save: "儲存",
    cancel: "取消",
    working: "處理中…",
    test: "測試連線",
    edit: "編輯",
    remove: "移除",
    removeKey: "移除金鑰",
    removeAsk: "刪除此遠端代理及其密鑰？",
    removeYes: "移除",
    keep: "保持",
    errName: "輸入名稱。",
    errUrl: "輸入以 https://. 開頭的位址",
    errDisclosure: "確認該客服人員收到您的對話。",
    errHeader: "Use a header name made of letters, digits and hyphens.",
    errKey: "The key may only contain visible characters, with no spaces.",
    code_AGUI_UNAUTHORIZED: "代理人拒絕了鑰匙。",
    code_AGUI_UNREACHABLE: "無法聯繫到該代理人。",
    code_AGUI_TIMEOUT: "經紀人沒有及時回覆。",
    code_AGUI_PROTOCOL_ERROR:
      "The address answered, but not as an AG-UI agent.",
    code_AGUI_REDIRECT_REFUSED:
      "該地址重定向到其他地方。 Amble 不遵循重定向；使用最終位址。",
    code_AGUI_ENDPOINT_BLOCKED:
      "該地址被拒絕。必須是 https 到公共位址或這台電腦；家庭或辦公室網路上的位址需要上述確認。",
    code_AGUI_ENDPOINT_INVALID: "這不是一個可用的地址。",
    code_AGUI_DISCLOSURE_UNCONFIRMED:
      "Confirm that this agent receives your conversation, then save again.",
    code_AGUI_CREDENTIAL_MISSING: "無法讀取已儲存的密鑰。再次輸入。",
    code_AGUI_RESPONSE_TOO_LARGE: "發送超過 Amble 的代理將接受。",
    code_AGUI_CONFIG_INVALID: "設定未被接受。",
    code_unknown: "出了點問題。再試一次。",
  },
} as const;
