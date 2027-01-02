/**
 * Settings text for asking before the agent's browser presses, every supported locale.
 */
export const browserPressGuardResources = {
  en: {
    label: "Ask before the agent buys, sends or deletes in the browser",
    ask: "Buy, send, delete",
    every: "Every press",
    never: "Never",
    hintAsk:
      "Amble asks you in the chat before the agent's click or key buys, sends, deletes or runs a script.",
    hintEvery: "Amble asks you before every click and key the agent makes, allowed sites included.",
    hintNever:
      "The agent clicks, types and runs scripts without asking, except for payments and fields set to Ask.",
    unattendedTitle: "Also ask agents in Bypass or Full Access",
    unattendedHint:
      "Off: agents in a mode that skips permission prompts press without asking, except for payments and fields set to Ask.",
    parentTitle: "Let parent agents answer",
    parentHint: "An agent can answer its subagents’ questions: once, for this chat, or deny.",
    sitesTitle: "Allowed sites",
    sitesEmpty: "None yet. Choosing “Always allow” on a question adds its site here.",
    remove: "Remove",
    removeSite: "Stop always allowing this on {{site}}",
    kind: {
      spend: "Buying and paying",
      send: "Sending and posting",
      delete: "Deleting and cancelling",
      script: "Running scripts",
      press: "Other presses",
    },
    confirmTitle: "Stop asking?",
    confirmMessage:
      "Agents on this computer will be able to buy, send and delete in the browser without asking you.",
    confirmAction: "Stop asking",
    askBefore: "Ask me before",
    askAll: "Ask for everything",
    askNone: "Ask for nothing",
    card: {
      script: "Running scripts",
      send: "Sending and submitting",
      upload: "Uploading files",
      delete: "Deleting and cancelling",
      keys: "Pressing shortcut keys",
    },
    paymentsTitle: "Payments",
    paymentsHint:
      "Spotted by button words, card fields and checkout or billing pages. A one-click buy or an unusual button can get through.",
    passwordTitle: "Password fields",
    codeTitle: "Verification code fields",
    fieldHint:
      "Scripts only: typing isn’t asked, scripts on those pages are. Ask also covers Bypass and Full Access.",
    mode: {
      scripts: "Scripts only",
      ask: "Ask",
      off: "Don’t ask",
    },
    warn: {
      script:
        "A script can click, send, delete or buy on sites you’re signed into. A web page can trick an agent into running one.",
      send: "Agents can send messages and submit forms as you. A web page can trick one into doing it.",
      upload:
        "Agents can upload files from this computer to a website. A web page can trick one into sending the wrong file.",
      delete: "Agents can delete or cancel things in your accounts. It may not be recoverable.",
      keys: "A shortcut key can send or delete on some sites.",
      password: "An agent, or a web page tricking it, could sign into or change your accounts.",
      code: "An agent, or a web page tricking it, could finish a sign-in or confirm an account change.",
      payments:
        "An agent, or a web page tricking it, could spend your money. It may not be recoverable.",
      all: "Agents, or a web page tricking one, could run scripts, send, upload files, delete, sign into or change your accounts and spend your money. Money and deleted items may not be recoverable.",
    },
    master: {
      title: "Amble permissions",
      hintOn: "Amble asks before your agents take risky actions, as set below.",
      hintOff:
        "Off: Amble adds no approval cards or limits of its own, except before a browser press that pays or orders (see Payments). Your other choices and limits are saved but not applied.",
      confirmTitle: "Turn Amble permissions off?",
      confirmAction: "Turn off",
      warn: "Your agents, Bots included, will run scripts, send, upload, delete, type passwords and codes, spend your money, run dangerous commands and control any app without asking. Your rules, sandbox and spend limit stop applying. Money and deleted items may not be recoverable. A web page could steer an agent into your local network, secrets can appear in chats, and Bots handing work to each other can run up costs. A browser press that pays or orders still asks, unless Payments is set to Don’t ask.",
    },
    failed: "Couldn't reach the host.",
  },
  ar: {
    label: "السؤال قبل أن يشتري الوكيل أو يرسل أو يحذف في المتصفح",
    ask: "الشراء والإرسال والحذف",
    every: "كل ضغطة",
    never: "أبدًا",
    hintAsk:
      "يسألك Amble في المحادثة قبل أن تؤدي نقرة الوكيل أو ضغطه على مفتاح إلى شراء أو إرسال أو حذف أو تشغيل برنامج نصي.",
    hintEvery: "يسألك Amble قبل كل نقرة أو مفتاح من الوكيل، بما في ذلك المواقع المسموح بها.",
    hintNever:
      "ينقر الوكيل ويكتب ويشغّل البرامج النصية دون سؤال، باستثناء المدفوعات والحقول المضبوطة على «اسأل».",
    unattendedTitle: "السؤال أيضًا للوكلاء في وضع Bypass أو Full Access",
    unattendedHint:
      "عند الإيقاف: الوكلاء في وضع يتخطى طلبات الأذونات يضغطون دون سؤال، باستثناء المدفوعات والحقول المضبوطة على «اسأل».",
    parentTitle: "السماح للوكيل الأصل بالرد",
    parentHint: "يمكن للوكيل الرد على أسئلة وكلائه الفرعيين: مرة واحدة أو لهذه المحادثة أو الرفض.",
    sitesTitle: "المواقع المسموح بها",
    sitesEmpty: "لا شيء بعد. اختيار «السماح دائمًا» في أحد الأسئلة يضيف موقعه هنا.",
    remove: "إزالة",
    removeSite: "إيقاف السماح الدائم بهذا على {{site}}",
    kind: {
      spend: "الشراء والدفع",
      send: "الإرسال والنشر",
      delete: "الحذف والإلغاء",
      script: "تشغيل البرامج النصية",
      press: "ضغطات أخرى",
    },
    confirmTitle: "إيقاف السؤال؟",
    confirmMessage:
      "سيتمكن الوكلاء على هذا الكمبيوتر من الشراء والإرسال والحذف في المتصفح دون أن يسألوك.",
    confirmAction: "إيقاف السؤال",
    askBefore: "اسألني قبل",
    askAll: "السؤال عن كل شيء",
    askNone: "عدم السؤال عن شيء",
    card: {
      script: "تشغيل البرامج النصية",
      send: "الإرسال وتقديم النماذج",
      upload: "رفع الملفات",
      delete: "الحذف والإلغاء",
      keys: "ضغط مفاتيح الاختصار",
    },
    paymentsTitle: "المدفوعات",
    paymentsHint:
      "تُكتشف من كلمات الأزرار وحقول البطاقة وصفحات الدفع أو الفوترة. قد يفلت الشراء بنقرة واحدة أو زر غير معتاد.",
    passwordTitle: "حقول كلمة المرور",
    codeTitle: "حقول رمز التحقق",
    fieldHint:
      "البرامج النصية فقط: لا يُسأل عن الكتابة، ويُسأل عن البرامج النصية في تلك الصفحات. خيار «اسأل» يشمل أيضًا Bypass وFull Access.",
    mode: {
      scripts: "البرامج النصية فقط",
      ask: "اسأل",
      off: "لا تسأل",
    },
    warn: {
      script:
        "يمكن للبرنامج النصي النقر والإرسال والحذف والشراء في مواقع سجلت الدخول إليها. وقد تخدع صفحة ويب الوكيل ليشغّل واحدًا.",
      send: "يمكن للوكلاء إرسال الرسائل وتقديم النماذج باسمك. وقد تخدع صفحة ويب وكيلًا ليفعل ذلك.",
      upload:
        "يمكن للوكلاء رفع ملفات من هذا الكمبيوتر إلى موقع ويب. وقد تخدع صفحة ويب وكيلًا ليرسل الملف الخطأ.",
      delete: "يمكن للوكلاء حذف أو إلغاء أشياء في حساباتك. وقد يتعذر استرجاعها.",
      keys: "قد يرسل مفتاح اختصار أو يحذف في بعض المواقع.",
      password: "قد يسجل وكيل، أو صفحة ويب تخدعه، الدخول إلى حساباتك أو يغيرها.",
      code: "قد يكمل وكيل، أو صفحة ويب تخدعه، تسجيل دخول أو يؤكد تغييرًا في الحساب.",
      payments: "قد ينفق وكيل، أو صفحة ويب تخدعه، أموالك. وقد يتعذر استرجاعها.",
      all: "قد يقوم الوكلاء، أو صفحة ويب تخدعهم، بتشغيل برامج نصية والإرسال ورفع الملفات والحذف وتسجيل الدخول إلى حساباتك أو تغييرها وإنفاق أموالك. وقد يتعذر استرجاع المال والعناصر المحذوفة.",
    },
    master: {
      title: "أذونات Amble",
      hintOn: "يسأل Amble قبل أن ينفّذ وكلاؤك إجراءات خطرة، حسب الإعدادات أدناه.",
      hintOff:
        "متوقفة: لا يضيف Amble أي بطاقات موافقة أو حدود من عنده، إلا قبل ضغطة في المتصفح تدفع أو تطلب (راجع المدفوعات). تُحفظ اختياراتك وحدودك الأخرى لكنها لا تُطبَّق.",
      confirmTitle: "إيقاف أذونات Amble؟",
      confirmAction: "إيقاف",
      warn: "سيشغّل وكلاؤك، بمن فيهم البوتات، البرامج النصية ويرسلون ويرفعون ويحذفون ويكتبون كلمات المرور والرموز وينفقون أموالك وينفذون أوامر خطيرة ويتحكمون في أي تطبيق دون سؤال. تتوقف قواعدك والعزل وحد الإنفاق. قد يتعذر استرجاع المال والعناصر المحذوفة. قد توجّه صفحة ويب وكيلًا إلى شبكتك المحلية، وقد تظهر الأسرار في المحادثات، وقد يؤدي تناقل العمل بين البوتات إلى تكاليف متزايدة. تظل ضغطة المتصفح التي تدفع أو تطلب تحتاج إلى سؤال، إلا إذا ضُبطت المدفوعات على «لا تسأل».",
    },
    failed: "تعذر الوصول إلى المضيف.",
  },
  es: {
    label: "Preguntar antes de que el agente compre, envíe o borre en el navegador",
    ask: "Comprar, enviar, borrar",
    every: "Cada pulsación",
    never: "Nunca",
    hintAsk:
      "Amble te pregunta en el chat antes de que un clic o una tecla del agente compre, envíe, borre o ejecute un script.",
    hintEvery:
      "Amble te pregunta antes de cada clic y tecla del agente, también en los sitios permitidos.",
    hintNever:
      "El agente hace clic, escribe y ejecuta scripts sin preguntar, salvo en pagos y campos configurados en Preguntar.",
    unattendedTitle: "Preguntar también a los agentes en Bypass o Full Access",
    unattendedHint:
      "Desactivado: los agentes en un modo que omite los permisos pulsan sin preguntar, salvo en pagos y campos configurados en Preguntar.",
    parentTitle: "Permitir que respondan los agentes principales",
    parentHint: "Un agente puede responder a sus subagentes: una vez, en este chat o denegar.",
    sitesTitle: "Sitios permitidos",
    sitesEmpty: "Ninguno todavía. Al elegir «Permitir siempre» en una pregunta se añade su sitio.",
    remove: "Quitar",
    removeSite: "Dejar de permitir esto siempre en {{site}}",
    kind: {
      spend: "Comprar y pagar",
      send: "Enviar y publicar",
      delete: "Borrar y cancelar",
      script: "Ejecutar scripts",
      press: "Otras pulsaciones",
    },
    confirmTitle: "¿Dejar de preguntar?",
    confirmMessage:
      "Los agentes de este equipo podrán comprar, enviar y borrar en el navegador sin preguntarte.",
    confirmAction: "Dejar de preguntar",
    askBefore: "Preguntarme antes de",
    askAll: "Preguntar por todo",
    askNone: "No preguntar por nada",
    card: {
      script: "Ejecutar scripts",
      send: "Enviar y presentar formularios",
      upload: "Subir archivos",
      delete: "Borrar y cancelar",
      keys: "Pulsar atajos de teclado",
    },
    paymentsTitle: "Pagos",
    paymentsHint:
      "Se detectan por el texto de los botones, los campos de tarjeta y las páginas de pago o facturación. Una compra en un clic o un botón poco común pueden escaparse.",
    passwordTitle: "Campos de contraseña",
    codeTitle: "Campos de código de verificación",
    fieldHint:
      "Solo scripts: escribir no se pregunta; los scripts en esas páginas sí. Preguntar también cubre Bypass y Full Access.",
    mode: {
      scripts: "Solo scripts",
      ask: "Preguntar",
      off: "No preguntar",
    },
    warn: {
      script:
        "Un script puede hacer clic, enviar, borrar o comprar en sitios donde has iniciado sesión. Una página web puede engañar a un agente para que lo ejecute.",
      send: "Los agentes pueden enviar mensajes y formularios en tu nombre. Una página web puede engañar a uno para que lo haga.",
      upload:
        "Los agentes pueden subir archivos de este equipo a un sitio web. Una página web puede engañar a uno para que envíe el archivo equivocado.",
      delete:
        "Los agentes pueden borrar o cancelar cosas en tus cuentas. Puede que no se puedan recuperar.",
      keys: "Un atajo de teclado puede enviar o borrar en algunos sitios.",
      password:
        "Un agente, o una página web que lo engañe, podría entrar en tus cuentas o cambiarlas.",
      code: "Un agente, o una página web que lo engañe, podría completar un inicio de sesión o confirmar un cambio en la cuenta.",
      payments:
        "Un agente, o una página web que lo engañe, podría gastar tu dinero. Puede que no se pueda recuperar.",
      all: "Los agentes, o una página web que engañe a uno, podrían ejecutar scripts, enviar, subir archivos, borrar, entrar en tus cuentas o cambiarlas y gastar tu dinero. Puede que el dinero y lo borrado no se recuperen.",
    },
    master: {
      title: "Permisos de Amble",
      hintOn: "Amble pregunta antes de que tus agentes hagan algo arriesgado, según lo de abajo.",
      hintOff:
        "Desactivado: Amble no añade tarjetas de aprobación ni límites propios, salvo antes de una pulsación en el navegador que pague o haga un pedido (ver Pagos). Tus demás opciones y límites se guardan, pero no se aplican.",
      confirmTitle: "¿Desactivar los permisos de Amble?",
      confirmAction: "Desactivar",
      warn: "Tus agentes, incluidos los bots, ejecutarán scripts, enviarán, subirán, borrarán, escribirán contraseñas y códigos, gastarán tu dinero, ejecutarán comandos peligrosos y controlarán cualquier app sin preguntar. Tus reglas, el entorno aislado y el límite de gasto dejan de aplicarse. El dinero y lo borrado quizá no se puedan recuperar. Una página web podría llevar a un agente a tu red local, pueden aparecer secretos en los chats y los bots que se pasan trabajo pueden disparar los costes. Una pulsación en el navegador que pague o haga un pedido sigue preguntando, salvo que Pagos esté en «No preguntar».",
    },
    failed: "No se pudo contactar con el equipo.",
  },
  fr: {
    label: "Demander avant que l’agent achète, envoie ou supprime dans le navigateur",
    ask: "Achat, envoi, suppression",
    every: "Chaque action",
    never: "Jamais",
    hintAsk:
      "Amble vous demande dans la conversation avant qu’un clic ou une touche de l’agent achète, envoie, supprime ou exécute un script.",
    hintEvery:
      "Amble vous demande avant chaque clic et chaque touche de l’agent, sites autorisés compris.",
    hintNever:
      "L’agent clique, écrit et exécute des scripts sans demander, sauf pour les paiements et les champs réglés sur Demander.",
    unattendedTitle: "Demander aussi aux agents en Bypass ou Full Access",
    unattendedHint:
      "Désactivé : les agents dans un mode qui ignore les autorisations agissent sans demander, sauf pour les paiements et les champs réglés sur Demander.",
    parentTitle: "Laisser les agents parents répondre",
    parentHint:
      "Un agent peut répondre à ses sous-agents : une fois, pour cette conversation, ou refuser.",
    sitesTitle: "Sites autorisés",
    sitesEmpty: "Aucun pour l’instant. Choisir « Toujours autoriser » ajoute le site ici.",
    remove: "Retirer",
    removeSite: "Ne plus toujours autoriser ceci sur {{site}}",
    kind: {
      spend: "Achats et paiements",
      send: "Envois et publications",
      delete: "Suppressions et annulations",
      script: "Exécution de scripts",
      press: "Autres actions",
    },
    confirmTitle: "Ne plus demander ?",
    confirmMessage:
      "Les agents de cet ordinateur pourront acheter, envoyer et supprimer dans le navigateur sans vous demander.",
    confirmAction: "Ne plus demander",
    askBefore: "Me demander avant",
    askAll: "Tout demander",
    askNone: "Ne rien demander",
    card: {
      script: "Exécuter des scripts",
      send: "Envoyer et soumettre",
      upload: "Téléverser des fichiers",
      delete: "Supprimer et annuler",
      keys: "Utiliser des raccourcis clavier",
    },
    paymentsTitle: "Paiements",
    paymentsHint:
      "Repérés par le texte des boutons, les champs de carte et les pages de paiement ou de facturation. Un achat en un clic ou un bouton inhabituel peut passer.",
    passwordTitle: "Champs de mot de passe",
    codeTitle: "Champs de code de vérification",
    fieldHint:
      "Scripts seuls : la saisie n’est pas demandée, les scripts sur ces pages le sont. Demander vaut aussi en Bypass et Full Access.",
    mode: {
      scripts: "Scripts seuls",
      ask: "Demander",
      off: "Ne pas demander",
    },
    warn: {
      script:
        "Un script peut cliquer, envoyer, supprimer ou acheter sur les sites où vous êtes connecté. Une page web peut pousser un agent à en exécuter un.",
      send: "Les agents peuvent envoyer des messages et des formulaires en votre nom. Une page web peut en tromper un pour le faire.",
      upload:
        "Les agents peuvent téléverser des fichiers de cet ordinateur vers un site. Une page web peut en tromper un pour envoyer le mauvais fichier.",
      delete:
        "Les agents peuvent supprimer ou annuler des éléments dans vos comptes. Ce peut être irréversible.",
      keys: "Un raccourci clavier peut envoyer ou supprimer sur certains sites.",
      password:
        "Un agent, ou une page web qui le trompe, pourrait se connecter à vos comptes ou les modifier.",
      code: "Un agent, ou une page web qui le trompe, pourrait terminer une connexion ou confirmer un changement de compte.",
      payments:
        "Un agent, ou une page web qui le trompe, pourrait dépenser votre argent. Ce peut être irréversible.",
      all: "Les agents, ou une page web qui en trompe un, pourraient exécuter des scripts, envoyer, téléverser, supprimer, se connecter à vos comptes ou les modifier et dépenser votre argent. L’argent et les éléments supprimés peuvent être irrécupérables.",
    },
    master: {
      title: "Autorisations Amble",
      hintOn:
        "Amble demande avant que vos agents fassent une action risquée, selon les réglages ci-dessous.",
      hintOff:
        "Désactivé : Amble n’ajoute ni cartes d’approbation ni limites, sauf avant un appui dans le navigateur qui paie ou commande (voir Paiements). Vos autres choix et limites sont conservés mais pas appliqués.",
      confirmTitle: "Désactiver les autorisations Amble ?",
      confirmAction: "Désactiver",
      warn: "Vos agents, Bots compris, exécuteront des scripts, enverront, téléverseront, supprimeront, saisiront mots de passe et codes, dépenseront votre argent, lanceront des commandes dangereuses et contrôleront toute application sans demander. Vos règles, le bac à sable et la limite de dépenses ne s’appliquent plus. L’argent et les éléments supprimés peuvent être irrécupérables. Une page web pourrait diriger un agent vers votre réseau local, des secrets peuvent apparaître dans les conversations et des Bots qui se passent le travail peuvent faire grimper les coûts. Un appui dans le navigateur qui paie ou commande demande toujours, sauf si Paiements est réglé sur « Ne pas demander ».",
    },
    failed: "Impossible de joindre l’hôte.",
  },
  ja: {
    label: "エージェントがブラウザで購入・送信・削除する前に確認する",
    ask: "購入・送信・削除",
    every: "すべての操作",
    never: "確認しない",
    hintAsk:
      "エージェントのクリックやキー操作で購入、送信、削除、スクリプト実行が起きる前に、チャットで確認します。",
    hintEvery: "許可したサイトも含め、エージェントのすべてのクリックとキー操作の前に確認します。",
    hintNever:
      "エージェントは確認せずにクリック、入力、スクリプト実行を行います。支払いと「確認する」に設定した欄は除きます。",
    unattendedTitle: "Bypass または Full Access のエージェントにも確認する",
    unattendedHint:
      "オフ: 権限確認を省くモードのエージェントは確認せずに操作します。支払いと「確認する」に設定した欄は除きます。",
    parentTitle: "親エージェントの回答を許可",
    parentHint:
      "エージェントはサブエージェントの確認に回答できます（1回だけ、このチャット中、拒否）。",
    sitesTitle: "許可したサイト",
    sitesEmpty: "まだありません。確認で「常に許可」を選ぶと、そのサイトがここに追加されます。",
    remove: "削除",
    removeSite: "{{site}} での常時許可をやめる",
    kind: {
      spend: "購入と支払い",
      send: "送信と投稿",
      delete: "削除とキャンセル",
      script: "スクリプトの実行",
      press: "その他の操作",
    },
    confirmTitle: "確認をやめますか？",
    confirmMessage:
      "このコンピュータのエージェントは、確認せずにブラウザで購入、送信、削除できるようになります。",
    confirmAction: "確認をやめる",
    askBefore: "次の前に確認する",
    askAll: "すべて確認",
    askNone: "何も確認しない",
    card: {
      script: "スクリプトの実行",
      send: "送信と申し込み",
      upload: "ファイルのアップロード",
      delete: "削除とキャンセル",
      keys: "ショートカットキーの操作",
    },
    paymentsTitle: "支払い",
    paymentsHint:
      "ボタンの文言、カード入力欄、決済や請求のページで判別します。ワンクリック購入や珍しいボタンは見逃すことがあります。",
    passwordTitle: "パスワード欄",
    codeTitle: "確認コード欄",
    fieldHint:
      "スクリプトのみ: 入力は確認せず、そのページのスクリプトは確認します。「確認する」は Bypass と Full Access にも適用されます。",
    mode: {
      scripts: "スクリプトのみ",
      ask: "確認する",
      off: "確認しない",
    },
    warn: {
      script:
        "スクリプトは、ログイン中のサイトでクリック、送信、削除、購入ができます。Web ページがエージェントをだまして実行させることがあります。",
      send: "エージェントがあなたとしてメッセージやフォームを送信できます。Web ページがだましてそうさせることがあります。",
      upload:
        "エージェントがこのコンピュータのファイルを Web サイトにアップロードできます。Web ページがだまして誤ったファイルを送らせることがあります。",
      delete:
        "エージェントがアカウント内のものを削除やキャンセルできます。元に戻せないことがあります。",
      keys: "サイトによってはショートカットキーで送信や削除が行われます。",
      password:
        "エージェント、またはそれをだます Web ページが、アカウントにログインしたり変更したりする可能性があります。",
      code: "エージェント、またはそれをだます Web ページが、ログインを完了したりアカウントの変更を確定したりする可能性があります。",
      payments:
        "エージェント、またはそれをだます Web ページが、あなたのお金を使う可能性があります。取り戻せないことがあります。",
      all: "エージェント、またはそれをだます Web ページが、スクリプト実行、送信、アップロード、削除、アカウントへのログインや変更、支払いを行う可能性があります。お金や削除したものは戻せないことがあります。",
    },
    master: {
      title: "Amble の権限確認",
      hintOn: "下の設定に従い、エージェントが危険な操作をする前に Amble が確認します。",
      hintOff:
        "オフ: ブラウザでの支払い・注文の操作の前を除き、Amble は独自の承認カードや制限を追加しません（「支払い」を参照）。その他の設定と制限は保存されますが、適用されません。",
      confirmTitle: "Amble の権限確認をオフにしますか？",
      confirmAction: "オフにする",
      warn: "ボットを含むエージェントは、確認なしでスクリプト実行、送信、アップロード、削除、パスワードやコードの入力、支払い、危険なコマンドの実行、任意のアプリの操作を行います。ルール、サンドボックス、利用額の上限は適用されなくなります。お金や削除した項目は戻せない場合があります。ウェブページがエージェントをローカルネットワークに誘導したり、機密情報がチャットに表示されたり、ボット間の引き継ぎで費用がかさんだりする可能性があります。ブラウザでの支払い・注文の操作は、「支払い」を「確認しない」にしない限り、引き続き確認します。",
    },
    failed: "ホストに接続できませんでした。",
  },
  ko: {
    label: "에이전트가 브라우저에서 구매, 전송, 삭제하기 전에 묻기",
    ask: "구매, 전송, 삭제",
    every: "모든 누르기",
    never: "묻지 않음",
    hintAsk:
      "에이전트의 클릭이나 키 입력이 구매, 전송, 삭제 또는 스크립트 실행을 하기 전에 채팅에서 묻습니다.",
    hintEvery: "허용한 사이트를 포함해 에이전트의 모든 클릭과 키 입력 전에 묻습니다.",
    hintNever:
      "에이전트가 묻지 않고 클릭, 입력, 스크립트 실행을 합니다. 결제와 ‘묻기’로 설정한 입력란은 예외입니다.",
    unattendedTitle: "Bypass 또는 Full Access 에이전트에게도 묻기",
    unattendedHint:
      "끔: 권한 확인을 건너뛰는 모드의 에이전트는 묻지 않고 누릅니다. 결제와 ‘묻기’로 설정한 입력란은 예외입니다.",
    parentTitle: "상위 에이전트의 응답 허용",
    parentHint:
      "에이전트가 하위 에이전트의 질문에 답할 수 있습니다: 한 번, 이 채팅에서, 또는 거부.",
    sitesTitle: "허용한 사이트",
    sitesEmpty: "아직 없습니다. 질문에서 ‘항상 허용’을 선택하면 해당 사이트가 추가됩니다.",
    remove: "제거",
    removeSite: "{{site}}에서 항상 허용 해제",
    kind: {
      spend: "구매와 결제",
      send: "전송과 게시",
      delete: "삭제와 취소",
      script: "스크립트 실행",
      press: "기타 누르기",
    },
    confirmTitle: "묻지 않을까요?",
    confirmMessage:
      "이 컴퓨터의 에이전트가 묻지 않고 브라우저에서 구매, 전송, 삭제할 수 있게 됩니다.",
    confirmAction: "묻지 않기",
    askBefore: "다음 전에 묻기",
    askAll: "모두 묻기",
    askNone: "아무것도 묻지 않기",
    card: {
      script: "스크립트 실행",
      send: "보내기 및 제출",
      upload: "파일 업로드",
      delete: "삭제 및 취소",
      keys: "단축키 누르기",
    },
    paymentsTitle: "결제",
    paymentsHint:
      "버튼 문구, 카드 입력란, 결제 또는 청구 페이지로 판별합니다. 원클릭 구매나 특이한 버튼은 놓칠 수 있습니다.",
    passwordTitle: "비밀번호 입력란",
    codeTitle: "인증 코드 입력란",
    fieldHint:
      "스크립트만: 입력은 묻지 않고 해당 페이지의 스크립트는 묻습니다. ‘묻기’는 Bypass와 Full Access에도 적용됩니다.",
    mode: {
      scripts: "스크립트만",
      ask: "묻기",
      off: "묻지 않기",
    },
    warn: {
      script:
        "스크립트는 로그인한 사이트에서 클릭, 전송, 삭제, 구매를 할 수 있습니다. 웹 페이지가 에이전트를 속여 실행하게 할 수 있습니다.",
      send: "에이전트가 사용자 이름으로 메시지를 보내고 양식을 제출할 수 있습니다. 웹 페이지가 속여서 그렇게 만들 수 있습니다.",
      upload:
        "에이전트가 이 컴퓨터의 파일을 웹사이트에 업로드할 수 있습니다. 웹 페이지가 속여 잘못된 파일을 보내게 할 수 있습니다.",
      delete: "에이전트가 계정의 항목을 삭제하거나 취소할 수 있습니다. 복구하지 못할 수 있습니다.",
      keys: "일부 사이트에서는 단축키로 전송하거나 삭제할 수 있습니다.",
      password:
        "에이전트 또는 에이전트를 속이는 웹 페이지가 계정에 로그인하거나 계정을 바꿀 수 있습니다.",
      code: "에이전트 또는 에이전트를 속이는 웹 페이지가 로그인을 마치거나 계정 변경을 확정할 수 있습니다.",
      payments:
        "에이전트 또는 에이전트를 속이는 웹 페이지가 돈을 쓸 수 있습니다. 돌려받지 못할 수 있습니다.",
      all: "에이전트 또는 에이전트를 속이는 웹 페이지가 스크립트 실행, 전송, 업로드, 삭제, 계정 로그인이나 변경, 결제를 할 수 있습니다. 돈과 삭제한 항목은 복구하지 못할 수 있습니다.",
    },
    master: {
      title: "Amble 권한 확인",
      hintOn: "아래 설정에 따라 에이전트가 위험한 작업을 하기 전에 Amble이 묻습니다.",
      hintOff:
        "끔: 브라우저에서 결제하거나 주문하는 누름 전을 제외하고 Amble이 자체 승인 카드나 제한을 더하지 않습니다(결제 참조). 다른 설정과 제한은 저장되지만 적용되지 않습니다.",
      confirmTitle: "Amble 권한 확인을 끌까요?",
      confirmAction: "끄기",
      warn: "봇을 포함한 에이전트가 묻지 않고 스크립트 실행, 전송, 업로드, 삭제, 비밀번호와 코드 입력, 결제, 위험한 명령 실행, 모든 앱 제어를 합니다. 규칙, 샌드박스, 지출 한도는 적용되지 않습니다. 돈과 삭제한 항목은 되찾지 못할 수 있습니다. 웹 페이지가 에이전트를 로컬 네트워크로 유도할 수 있고, 비밀 정보가 채팅에 표시될 수 있으며, 봇끼리 작업을 계속 넘기면 비용이 늘 수 있습니다. 결제를 ‘묻지 않기’로 설정하지 않으면 브라우저에서 결제하거나 주문하는 누름은 계속 묻습니다.",
    },
    failed: "호스트에 연결할 수 없습니다.",
  },
  "pt-BR": {
    label: "Perguntar antes de o agente comprar, enviar ou excluir no navegador",
    ask: "Comprar, enviar, excluir",
    every: "Cada ação",
    never: "Nunca",
    hintAsk:
      "O Amble pergunta na conversa antes que um clique ou uma tecla do agente compre, envie, exclua ou execute um script.",
    hintEvery:
      "O Amble pergunta antes de cada clique e tecla do agente, inclusive nos sites permitidos.",
    hintNever:
      "O agente clica, digita e executa scripts sem perguntar, exceto em pagamentos e campos definidos como Perguntar.",
    unattendedTitle: "Perguntar também a agentes em Bypass ou Full Access",
    unattendedHint:
      "Desativado: agentes em um modo que ignora permissões agem sem perguntar, exceto em pagamentos e campos definidos como Perguntar.",
    parentTitle: "Permitir que agentes principais respondam",
    parentHint: "Um agente pode responder aos subagentes: uma vez, nesta conversa ou negar.",
    sitesTitle: "Sites permitidos",
    sitesEmpty: "Nenhum ainda. Escolher “Permitir sempre” em uma pergunta adiciona o site aqui.",
    remove: "Remover",
    removeSite: "Parar de sempre permitir isso em {{site}}",
    kind: {
      spend: "Compras e pagamentos",
      send: "Envios e publicações",
      delete: "Exclusões e cancelamentos",
      script: "Execução de scripts",
      press: "Outras ações",
    },
    confirmTitle: "Parar de perguntar?",
    confirmMessage:
      "Os agentes deste computador poderão comprar, enviar e excluir no navegador sem perguntar.",
    confirmAction: "Parar de perguntar",
    askBefore: "Perguntar antes de",
    askAll: "Perguntar sobre tudo",
    askNone: "Não perguntar nada",
    card: {
      script: "Executar scripts",
      send: "Enviar e submeter",
      upload: "Enviar arquivos",
      delete: "Excluir e cancelar",
      keys: "Pressionar atalhos de teclado",
    },
    paymentsTitle: "Pagamentos",
    paymentsHint:
      "Detectados pelo texto dos botões, campos de cartão e páginas de pagamento ou cobrança. Uma compra em um clique ou um botão incomum pode passar.",
    passwordTitle: "Campos de senha",
    codeTitle: "Campos de código de verificação",
    fieldHint:
      "Só scripts: digitar não é perguntado; scripts nessas páginas são. Perguntar também vale em Bypass e Full Access.",
    mode: {
      scripts: "Só scripts",
      ask: "Perguntar",
      off: "Não perguntar",
    },
    warn: {
      script:
        "Um script pode clicar, enviar, excluir ou comprar em sites onde você está conectado. Uma página pode enganar um agente para executá-lo.",
      send: "Os agentes podem enviar mensagens e formulários em seu nome. Uma página pode enganar um deles para fazer isso.",
      upload:
        "Os agentes podem enviar arquivos deste computador a um site. Uma página pode enganar um deles para enviar o arquivo errado.",
      delete:
        "Os agentes podem excluir ou cancelar coisas nas suas contas. Pode não ser possível recuperar.",
      keys: "Um atalho de teclado pode enviar ou excluir em alguns sites.",
      password: "Um agente, ou uma página que o engane, pode entrar nas suas contas ou alterá-las.",
      code: "Um agente, ou uma página que o engane, pode concluir um login ou confirmar uma alteração na conta.",
      payments:
        "Um agente, ou uma página que o engane, pode gastar seu dinheiro. Pode não ser possível recuperar.",
      all: "Agentes, ou uma página que engane um deles, podem executar scripts, enviar, subir arquivos, excluir, entrar nas suas contas ou alterá-las e gastar seu dinheiro. Dinheiro e itens excluídos podem não ser recuperados.",
    },
    master: {
      title: "Permissões do Amble",
      hintOn: "O Amble pergunta antes de seus agentes fazerem algo arriscado, conforme abaixo.",
      hintOff:
        "Desativado: o Amble não adiciona cartões de aprovação nem limites próprios, exceto antes de um toque no navegador que pague ou faça um pedido (veja Pagamentos). Suas outras opções e limites ficam salvos, mas não são aplicados.",
      confirmTitle: "Desativar as permissões do Amble?",
      confirmAction: "Desativar",
      warn: "Seus agentes, incluindo os bots, vão executar scripts, enviar, fazer upload, excluir, digitar senhas e códigos, gastar seu dinheiro, rodar comandos perigosos e controlar qualquer app sem perguntar. Suas regras, o sandbox e o limite de gastos deixam de valer. Dinheiro e itens excluídos podem não ser recuperáveis. Uma página da web pode levar um agente à sua rede local, segredos podem aparecer nas conversas e bots repassando trabalho entre si podem acumular custos. Um toque no navegador que pague ou faça um pedido ainda pergunta, a menos que Pagamentos esteja em “Não perguntar”.",
    },
    failed: "Não foi possível acessar o host.",
  },
  ru: {
    label: "Спрашивать, прежде чем агент купит, отправит или удалит что-то в браузере",
    ask: "Покупка, отправка, удаление",
    every: "Каждое действие",
    never: "Никогда",
    hintAsk:
      "Amble спрашивает в чате, прежде чем щелчок или клавиша агента что-то купит, отправит, удалит или запустит скрипт.",
    hintEvery:
      "Amble спрашивает перед каждым щелчком и клавишей агента, включая разрешённые сайты.",
    hintNever:
      "Агент нажимает, печатает и запускает скрипты без вопросов, кроме платежей и полей с настройкой «Спрашивать».",
    unattendedTitle: "Спрашивать и агентов в режиме Bypass или Full Access",
    unattendedHint:
      "Выкл.: агенты в режиме без запросов разрешений действуют без вопросов, кроме платежей и полей с настройкой «Спрашивать».",
    parentTitle: "Разрешить родительским агентам отвечать",
    parentHint: "Агент может отвечать своим субагентам: один раз, для этого чата или запретить.",
    sitesTitle: "Разрешённые сайты",
    sitesEmpty: "Пока нет. Выбор «Всегда разрешать» в вопросе добавит сайт сюда.",
    remove: "Убрать",
    removeSite: "Больше не разрешать это всегда на {{site}}",
    kind: {
      spend: "Покупки и платежи",
      send: "Отправка и публикация",
      delete: "Удаление и отмена",
      script: "Запуск скриптов",
      press: "Прочие действия",
    },
    confirmTitle: "Перестать спрашивать?",
    confirmMessage:
      "Агенты на этом компьютере смогут покупать, отправлять и удалять в браузере, не спрашивая вас.",
    confirmAction: "Не спрашивать",
    askBefore: "Спрашивать перед",
    askAll: "Спрашивать обо всём",
    askNone: "Ни о чём не спрашивать",
    card: {
      script: "Запуск скриптов",
      send: "Отправка и подача форм",
      upload: "Загрузка файлов",
      delete: "Удаление и отмена",
      keys: "Нажатие сочетаний клавиш",
    },
    paymentsTitle: "Платежи",
    paymentsHint:
      "Определяются по надписям на кнопках, полям карты и страницам оплаты. Покупка в один клик или необычная кнопка могут пройти.",
    passwordTitle: "Поля паролей",
    codeTitle: "Поля кодов подтверждения",
    fieldHint:
      "Только скрипты: о вводе не спрашивают, о скриптах на таких страницах спрашивают. «Спрашивать» действует и в Bypass и Full Access.",
    mode: {
      scripts: "Только скрипты",
      ask: "Спрашивать",
      off: "Не спрашивать",
    },
    warn: {
      script:
        "Скрипт может нажимать, отправлять, удалять и покупать на сайтах, где вы вошли. Веб-страница может обманом заставить агента запустить его.",
      send: "Агенты смогут отправлять сообщения и формы от вашего имени. Веб-страница может обманом заставить их это сделать.",
      upload:
        "Агенты смогут загружать файлы с этого компьютера на сайт. Веб-страница может обманом заставить отправить не тот файл.",
      delete:
        "Агенты смогут удалять и отменять что-то в ваших аккаунтах. Восстановить это может не получиться.",
      keys: "Сочетание клавиш на некоторых сайтах отправляет или удаляет.",
      password:
        "Агент или обманывающая его веб-страница смогут войти в ваши аккаунты или изменить их.",
      code: "Агент или обманывающая его веб-страница смогут завершить вход или подтвердить изменение аккаунта.",
      payments:
        "Агент или обманывающая его веб-страница смогут потратить ваши деньги. Вернуть их может не получиться.",
      all: "Агенты или обманывающая их веб-страница смогут запускать скрипты, отправлять, загружать файлы, удалять, входить в аккаунты или менять их и тратить ваши деньги. Деньги и удалённое может не получиться вернуть.",
    },
    master: {
      title: "Разрешения Amble",
      hintOn: "Amble спрашивает перед рискованными действиями ваших агентов по настройкам ниже.",
      hintOff:
        "Выкл.: Amble не добавляет своих карточек подтверждения и ограничений, кроме как перед нажатием в браузере, которое оплачивает или оформляет заказ (см. «Платежи»). Остальные настройки и лимиты сохраняются, но не применяются.",
      confirmTitle: "Отключить разрешения Amble?",
      confirmAction: "Отключить",
      warn: "Ваши агенты, включая ботов, будут без вопросов запускать скрипты, отправлять, загружать, удалять, вводить пароли и коды, тратить ваши деньги, выполнять опасные команды и управлять любыми приложениями. Ваши правила, песочница и лимит расходов перестанут действовать. Деньги и удалённое может быть не вернуть. Веб-страница может направить агента в вашу локальную сеть, секреты могут появляться в чатах, а передача работы между ботами может увеличить расходы. Нажатие в браузере, которое оплачивает или оформляет заказ, по-прежнему требует вашего ответа, если для платежей не выбрано «Не спрашивать».",
    },
    failed: "Не удалось связаться с хостом.",
  },
  uk: {
    label: "Запитувати, перш ніж агент щось купить, надішле чи видалить у браузері",
    ask: "Купівля, надсилання, видалення",
    every: "Кожна дія",
    never: "Ніколи",
    hintAsk:
      "Amble запитує в чаті, перш ніж клацання чи клавіша агента щось купить, надішле, видалить або запустить скрипт.",
    hintEvery:
      "Amble запитує перед кожним клацанням і клавішею агента, зокрема на дозволених сайтах.",
    hintNever:
      "Агент натискає, друкує й запускає скрипти без запитань, крім платежів і полів із налаштуванням «Запитувати».",
    unattendedTitle: "Запитувати й агентів у режимі Bypass або Full Access",
    unattendedHint:
      "Вимк.: агенти в режимі без запитів дозволів діють без запитань, крім платежів і полів із налаштуванням «Запитувати».",
    parentTitle: "Дозволити батьківським агентам відповідати",
    parentHint: "Агент може відповідати своїм субагентам: один раз, для цього чату або заборонити.",
    sitesTitle: "Дозволені сайти",
    sitesEmpty: "Поки немає. Вибір «Завжди дозволяти» в запитанні додасть сайт сюди.",
    remove: "Прибрати",
    removeSite: "Більше не дозволяти це завжди на {{site}}",
    kind: {
      spend: "Купівлі та платежі",
      send: "Надсилання та публікації",
      delete: "Видалення та скасування",
      script: "Запуск скриптів",
      press: "Інші дії",
    },
    confirmTitle: "Перестати запитувати?",
    confirmMessage:
      "Агенти на цьому комп’ютері зможуть купувати, надсилати й видаляти в браузері, не запитуючи вас.",
    confirmAction: "Не запитувати",
    askBefore: "Запитувати перед",
    askAll: "Запитувати про все",
    askNone: "Ні про що не запитувати",
    card: {
      script: "Запуск скриптів",
      send: "Надсилання та подання форм",
      upload: "Завантаження файлів",
      delete: "Видалення та скасування",
      keys: "Натискання сполучень клавіш",
    },
    paymentsTitle: "Платежі",
    paymentsHint:
      "Визначаються за написами на кнопках, полями картки та сторінками оплати. Купівля в один клік або незвична кнопка можуть пройти.",
    passwordTitle: "Поля паролів",
    codeTitle: "Поля кодів підтвердження",
    fieldHint:
      "Лише скрипти: про введення не запитують, про скрипти на таких сторінках запитують. «Запитувати» діє також у Bypass і Full Access.",
    mode: {
      scripts: "Лише скрипти",
      ask: "Запитувати",
      off: "Не запитувати",
    },
    warn: {
      script:
        "Скрипт може натискати, надсилати, видаляти й купувати на сайтах, де ви ввійшли. Вебсторінка може обманом змусити агента запустити його.",
      send: "Агенти зможуть надсилати повідомлення й форми від вашого імені. Вебсторінка може обманом змусити їх це зробити.",
      upload:
        "Агенти зможуть завантажувати файли з цього комп’ютера на сайт. Вебсторінка може обманом змусити надіслати не той файл.",
      delete:
        "Агенти зможуть видаляти та скасовувати щось у ваших облікових записах. Відновити це може не вдатися.",
      keys: "Сполучення клавіш на деяких сайтах надсилає або видаляє.",
      password:
        "Агент або вебсторінка, що його обманює, зможуть увійти у ваші облікові записи чи змінити їх.",
      code: "Агент або вебсторінка, що його обманює, зможуть завершити вхід чи підтвердити зміну облікового запису.",
      payments:
        "Агент або вебсторінка, що його обманює, зможуть витратити ваші гроші. Повернути їх може не вдатися.",
      all: "Агенти або вебсторінка, що їх обманює, зможуть запускати скрипти, надсилати, завантажувати файли, видаляти, входити в облікові записи чи змінювати їх і витрачати ваші гроші. Гроші та видалене може не вдатися повернути.",
    },
    master: {
      title: "Дозволи Amble",
      hintOn: "Amble запитує перед ризикованими діями ваших агентів за налаштуваннями нижче.",
      hintOff:
        "Вимк.: Amble не додає власних карток підтвердження й обмежень, окрім як перед натисканням у браузері, що оплачує чи оформлює замовлення (див. «Платежі»). Інші налаштування та ліміти зберігаються, але не застосовуються.",
      confirmTitle: "Вимкнути дозволи Amble?",
      confirmAction: "Вимкнути",
      warn: "Ваші агенти, зокрема боти, без запитань запускатимуть скрипти, надсилатимуть, вивантажуватимуть, видалятимуть, вводитимуть паролі та коди, витрачатимуть ваші гроші, виконуватимуть небезпечні команди й керуватимуть будь-якими застосунками. Ваші правила, пісочниця та ліміт витрат перестануть діяти. Гроші й видалене може бути не повернути. Вебсторінка може спрямувати агента у вашу локальну мережу, секрети можуть з’являтися в чатах, а передавання роботи між ботами може збільшити витрати. Натискання в браузері, що оплачує чи оформлює замовлення, і далі потребує вашої відповіді, якщо для платежів не вибрано «Не запитувати».",
    },
    failed: "Не вдалося зв’язатися з хостом.",
  },
  "zh-CN": {
    label: "智能体在浏览器中购买、发送或删除前先询问",
    ask: "购买、发送、删除",
    every: "每次操作",
    never: "从不",
    hintAsk: "当智能体的点击或按键会购买、发送、删除或运行脚本时，Amble 会先在对话中询问你。",
    hintEvery: "智能体的每次点击和按键前都会询问，包括已允许的网站。",
    hintNever: "代理点击、输入和运行脚本时不询问，付款和设为“询问”的输入框除外。",
    unattendedTitle: "Bypass 或 Full Access 智能体也要询问",
    unattendedHint:
      "关闭：跳过权限提示模式下的代理直接操作，不询问；付款和设为“询问”的输入框除外。",
    parentTitle: "允许父级智能体回复",
    parentHint: "智能体可回复其子智能体的询问：仅一次、本对话内允许或拒绝。",
    sitesTitle: "已允许的网站",
    sitesEmpty: "暂无。在询问中选择“始终允许”后，该网站会显示在这里。",
    remove: "移除",
    removeSite: "不再始终允许 {{site}} 上的此操作",
    kind: {
      spend: "购买和支付",
      send: "发送和发布",
      delete: "删除和取消",
      script: "运行脚本",
      press: "其他操作",
    },
    confirmTitle: "停止询问？",
    confirmMessage: "这台电脑上的智能体将可以在浏览器中购买、发送和删除，而不询问你。",
    confirmAction: "停止询问",
    askBefore: "以下操作前询问我",
    askAll: "全部询问",
    askNone: "全部不询问",
    card: {
      script: "运行脚本",
      send: "发送和提交",
      upload: "上传文件",
      delete: "删除和取消",
      keys: "按快捷键",
    },
    paymentsTitle: "付款",
    paymentsHint:
      "通过按钮文字、银行卡输入框和结账或账单页面识别。一键购买或不常见的按钮可能漏过。",
    passwordTitle: "密码输入框",
    codeTitle: "验证码输入框",
    fieldHint:
      "仅脚本：输入不询问，这些页面上的脚本会询问。“询问”在 Bypass 和 Full Access 下同样生效。",
    mode: {
      scripts: "仅脚本",
      ask: "询问",
      off: "不询问",
    },
    warn: {
      script: "脚本可以在你已登录的网站上点击、发送、删除或购买。网页可能诱骗代理运行脚本。",
      send: "代理可以以你的名义发送消息和提交表单。网页可能诱骗代理这样做。",
      upload: "代理可以把这台电脑上的文件上传到网站。网页可能诱骗代理发错文件。",
      delete: "代理可以删除或取消你账户中的内容。可能无法恢复。",
      keys: "在某些网站上，快捷键可能发送或删除内容。",
      password: "代理或诱骗它的网页可能登录或更改你的账户。",
      code: "代理或诱骗它的网页可能完成登录或确认账户更改。",
      payments: "代理或诱骗它的网页可能花掉你的钱。可能无法追回。",
      all: "代理或诱骗它的网页可能运行脚本、发送、上传文件、删除、登录或更改你的账户并花你的钱。钱款和已删除内容可能无法恢复。",
    },
    master: {
      title: "Amble 权限确认",
      hintOn: "在你的代理执行有风险的操作前，Amble 会按下面的设置询问。",
      hintOff:
        "已关闭：除浏览器中付款或下单的点击之前外，Amble 不添加自己的审批卡片或限制（见“付款”）。你的其他选择和限制会保存，但不生效。",
      confirmTitle: "要关闭 Amble 权限确认吗？",
      confirmAction: "关闭",
      warn: "你的代理（包括机器人）将不经询问即可运行脚本、发送、上传、删除、输入密码和验证码、花你的钱、执行危险命令并控制任何应用。你的规则、沙盒和支出上限不再生效。钱款和已删除内容可能无法找回。网页可能诱导代理访问你的本地网络，机密信息可能出现在聊天中，机器人之间不断交接工作可能增加费用。浏览器中付款或下单的点击仍会询问，除非将“付款”设为“不询问”。",
    },
    failed: "无法连接到主机。",
  },
};
