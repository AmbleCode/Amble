/**
 * "Teach this Bot": the Owner describes a task or pastes the steps they took, every supported
 * locale. Bot stays "Bot" in every language; diagnostic codes in parentheses stay as written.
 * Stage 8 slice 1 (ADR-0162).
 */
export const botsTeachResources = {
  en: {
    title: "Teach this Bot",
    hint: "Describe a task, or paste the steps you took. The Bot turns it into proposals you review below. Nothing changes until you approve one, and the Bot cannot approve its own.",
    modeDescribe: "Describe it",
    modeSteps: "Paste my steps",
    wantLabel: "What should it become?",
    wantAny: "Let the Bot decide",
    wantFact: "A fact",
    wantSkill: "A skill",
    wantInstruction: "An instruction",
    titleLabel: "Name (optional)",
    textLabel: "What should it learn?",
    stepsLabel: "The steps you took",
    counter: "{{count}} of {{max}} characters",
    secret:
      "This looks like it contains a password, key or token. Remove it and say where the Bot should ask you for it instead. (BOT_TEACH_SECRET)",
    tooLong:
      "Keep the teaching to {{max}} characters. (BOT_TEACH_TEXT_TOO_LONG)",
    titleTooLong:
      "Keep the name to {{max}} characters. (BOT_TEACH_TITLE_TOO_LONG)",
    needResearch:
      "Allow Research records under Access & permissions before teaching.",
    needLearning:
      "Allow Reviewed learning proposals under Access & permissions before teaching.",
    needEnrollment:
      "This conversation is not enrolled in learning. Teach from a new, empty conversation with learning allowed.",
    needMemory:
      "Explicit specialist memories is off, so you can review facts but not save them until you allow it.",
    limits: "At most {{count}} proposals come from one teaching.",
    prepare: "Prepare teaching request",
    prepared:
      "Teaching request prepared in the unsent Amble composer. Review and send it there. Proposals appear below under Reviewed learning, and nothing changes until you approve one.",
    failed:
      "Could not prepare the teaching request. Your text is still here. (BOT_KNOWLEDGE_UNAVAILABLE)",
    recStart: "Record my steps",
    recHint:
      "Records what you click and type in this tab until you stop. Passwords, card numbers, tokens and other sensitive fields are never recorded. Nothing is sent or learned until you review the steps in Teach this Bot and send them yourself. In the review text, what you type or choose is shown only as a placeholder named after the field, never as the value.",
    recIndicator: "Recording",
    recCount: "{{count}} steps so far",
    recStop: "Stop recording",
    recFailed: "That did not work. Nothing was recorded. ({{code}})",
    recDone:
      "{{count}} steps recorded. Open Teach this Bot (Knowledge, Learning tab) to review them and send them to your Bot.",
    recDoneCut:
      "{{count}} steps recorded. The recording was cut at its limit. Open Teach this Bot (Knowledge, Learning tab) to review it.",
    recDiscard: "Discard recording",
    recReady:
      "You recorded {{count}} steps in the Bot's browser. Review and edit them, then prepare the request.",
    recUse: "Use my recorded steps",
    recUsed:
      "Recorded steps added. Review them before preparing the request. Page text in them is untrusted and was not run.",
  },
  ar: {
    title: "علّم هذا Bot",
    hint: "صف مهمة أو الصق الخطوات التي اتبعتها. يحوّلها Bot إلى اقتراحات تراجعها أدناه. لا يتغيّر شيء حتى توافق على أحدها، ولا يستطيع Bot الموافقة على اقتراحاته بنفسه.",
    modeDescribe: "صِفها",
    modeSteps: "الصق خطواتي",
    wantLabel: "ماذا ينبغي أن تصبح؟",
    wantAny: "دع Bot يقرر",
    wantFact: "معلومة",
    wantSkill: "مهارة",
    wantInstruction: "تعليمة",
    titleLabel: "الاسم (اختياري)",
    textLabel: "ماذا ينبغي أن يتعلّم؟",
    stepsLabel: "الخطوات التي اتبعتها",
    counter: "{{count}} من {{max}} حرفًا",
    secret:
      "يبدو أن النص يحتوي على كلمة مرور أو مفتاح أو رمز. احذفه واذكر أين ينبغي أن يطلبه Bot منك بدلًا من ذلك. (BOT_TEACH_SECRET)",
    tooLong: "اجعل التعليم في حدود {{max}} حرفًا. (BOT_TEACH_TEXT_TOO_LONG)",
    titleTooLong: "اجعل الاسم في حدود {{max}} حرفًا. (BOT_TEACH_TITLE_TOO_LONG)",
    needResearch: "اسمح بسجلات البحث ضمن «الوصول والأذونات» قبل التعليم.",
    needLearning:
      "اسمح باقتراحات التعلّم المُراجَع ضمن «الوصول والأذونات» قبل التعليم.",
    needEnrollment:
      "هذه المحادثة غير مسجّلة في التعلّم. علّم من محادثة جديدة وفارغة مع السماح بالتعلّم.",
    needMemory:
      "ذكريات المتخصص الصريحة متوقفة، لذا يمكنك مراجعة المعلومات لكن لا يمكنك حفظها حتى تسمح بذلك.",
    limits: "يصدر عن كل تعليم {{count}} اقتراحات كحد أقصى.",
    prepare: "تجهيز طلب التعليم",
    prepared:
      "جُهّز طلب التعليم في مربع الرسالة غير المرسَل في Amble. راجعه وأرسله من هناك. تظهر الاقتراحات أدناه ضمن «التعلّم المُراجَع»، ولا يتغيّر شيء حتى توافق على أحدها.",
    failed:
      "تعذّر تجهيز طلب التعليم. نصّك ما زال هنا. (BOT_KNOWLEDGE_UNAVAILABLE)",
    recStart: "سجّل خطواتي",
    recHint:
      "يسجّل ما تنقر عليه وتكتبه في هذه العلامة حتى توقفه. لا تُسجَّل أبدًا كلمات المرور وأرقام البطاقات والرموز وغيرها من الحقول الحساسة. لا يُرسَل شيء ولا يتعلّم Bot شيئًا حتى تراجع الخطوات في «علّم هذا Bot» وترسلها بنفسك. في نص المراجعة، يظهر ما تكتبه أو تختاره كعنصر نائب باسم الحقل فقط، وليس كقيمة.",
    recIndicator: "جارٍ التسجيل",
    recCount: "{{count}} خطوات حتى الآن",
    recStop: "أوقف التسجيل",
    recFailed: "لم تنجح العملية. لم يُسجَّل شيء. ({{code}})",
    recDone:
      "تم تسجيل {{count}} خطوات. افتح «علّم هذا Bot» (المعرفة، تبويب التعلّم) لمراجعتها وإرسالها إلى Bot.",
    recDoneCut:
      "تم تسجيل {{count}} خطوات. انقطع التسجيل عند حدّه. افتح «علّم هذا Bot» (المعرفة، تبويب التعلّم) لمراجعته.",
    recDiscard: "تجاهل التسجيل",
    recReady: "سجّلت {{count}} خطوات في متصفح Bot. راجعها وعدّلها ثم جهّز الطلب.",
    recUse: "استخدم خطواتي المسجّلة",
    recUsed:
      "أُضيفت الخطوات المسجّلة. راجعها قبل تجهيز الطلب. أي نص صفحة فيها غير موثوق ولم يُنفَّذ.",
  },
  es: {
    title: "Enseñar a este Bot",
    hint: "Describe una tarea o pega los pasos que seguiste. El Bot la convierte en propuestas que revisas abajo. Nada cambia hasta que apruebes una, y el Bot no puede aprobar las suyas.",
    modeDescribe: "Describirlo",
    modeSteps: "Pegar mis pasos",
    wantLabel: "¿En qué debe convertirse?",
    wantAny: "Que decida el Bot",
    wantFact: "Un dato",
    wantSkill: "Una habilidad",
    wantInstruction: "Una instrucción",
    titleLabel: "Nombre (opcional)",
    textLabel: "¿Qué debe aprender?",
    stepsLabel: "Los pasos que seguiste",
    counter: "{{count}} de {{max}} caracteres",
    secret:
      "Parece que contiene una contraseña, clave o token. Quítalo e indica dónde debe pedírtelo el Bot. (BOT_TEACH_SECRET)",
    tooLong:
      "Limita la enseñanza a {{max}} caracteres. (BOT_TEACH_TEXT_TOO_LONG)",
    titleTooLong:
      "Limita el nombre a {{max}} caracteres. (BOT_TEACH_TITLE_TOO_LONG)",
    needResearch:
      "Permite Registros de investigación en Acceso y permisos antes de enseñar.",
    needLearning:
      "Permite Propuestas de aprendizaje revisadas en Acceso y permisos antes de enseñar.",
    needEnrollment:
      "Esta conversación no está inscrita en el aprendizaje. Enseña desde una conversación nueva y vacía con el aprendizaje permitido.",
    needMemory:
      "Los recuerdos explícitos del especialista están desactivados: puedes revisar datos, pero no guardarlos hasta que lo permitas.",
    limits: "Cada enseñanza genera como máximo {{count}} propuestas.",
    prepare: "Preparar solicitud de enseñanza",
    prepared:
      "Solicitud de enseñanza preparada en el cuadro de mensaje sin enviar de Amble. Revísala y envíala allí. Las propuestas aparecen abajo en Aprendizaje revisado, y nada cambia hasta que apruebes una.",
    failed:
      "No se pudo preparar la solicitud de enseñanza. Tu texto sigue aquí. (BOT_KNOWLEDGE_UNAVAILABLE)",
    recStart: "Grabar mis pasos",
    recHint:
      "Graba lo que pulsas y escribes en esta pestaña hasta que lo detengas. Nunca se graban contraseñas, números de tarjeta, tokens ni otros campos sensibles. No se envía ni se aprende nada hasta que revises los pasos en Enseñar a este Bot y los envíes tú. En el texto de revisión, lo que escribes o eliges aparece solo como un marcador con el nombre del campo, nunca como el valor.",
    recIndicator: "Grabando",
    recCount: "{{count}} pasos hasta ahora",
    recStop: "Detener grabación",
    recFailed: "No funcionó. No se grabó nada. ({{code}})",
    recDone:
      "{{count}} pasos grabados. Abre Enseñar a este Bot (Conocimiento, pestaña Aprendizaje) para revisarlos y enviarlos a tu Bot.",
    recDoneCut:
      "{{count}} pasos grabados. La grabación se cortó en su límite. Abre Enseñar a este Bot (Conocimiento, pestaña Aprendizaje) para revisarla.",
    recDiscard: "Descartar grabación",
    recReady:
      "Grabaste {{count}} pasos en el navegador del Bot. Revísalos y edítalos, y luego prepara la solicitud.",
    recUse: "Usar mis pasos grabados",
    recUsed:
      "Pasos grabados añadidos. Revísalos antes de preparar la solicitud. El texto de página que contienen no es de confianza y no se ejecutó.",
  },
  fr: {
    title: "Enseigner à ce Bot",
    hint: "Décrivez une tâche ou collez les étapes que vous avez suivies. Le Bot en tire des propositions que vous examinez ci-dessous. Rien ne change tant que vous n'en approuvez pas une, et le Bot ne peut pas approuver les siennes.",
    modeDescribe: "La décrire",
    modeSteps: "Coller mes étapes",
    wantLabel: "En quoi cela doit-il devenir ?",
    wantAny: "Laisser le Bot décider",
    wantFact: "Un fait",
    wantSkill: "Une compétence",
    wantInstruction: "Une consigne",
    titleLabel: "Nom (facultatif)",
    textLabel: "Que doit-il apprendre ?",
    stepsLabel: "Les étapes que vous avez suivies",
    counter: "{{count}} sur {{max}} caractères",
    secret:
      "Ce texte semble contenir un mot de passe, une clé ou un jeton. Retirez-le et indiquez plutôt où le Bot doit vous le demander. (BOT_TEACH_SECRET)",
    tooLong:
      "Limitez l'enseignement à {{max}} caractères. (BOT_TEACH_TEXT_TOO_LONG)",
    titleTooLong:
      "Limitez le nom à {{max}} caractères. (BOT_TEACH_TITLE_TOO_LONG)",
    needResearch:
      "Autorisez les Enregistrements de recherche dans Accès et autorisations avant d'enseigner.",
    needLearning:
      "Autorisez les Propositions d'apprentissage examinées dans Accès et autorisations avant d'enseigner.",
    needEnrollment:
      "Cette conversation n'est pas inscrite à l'apprentissage. Enseignez depuis une nouvelle conversation vide avec l'apprentissage autorisé.",
    needMemory:
      "Les souvenirs explicites du spécialiste sont désactivés : vous pouvez examiner des faits, mais pas les enregistrer tant que vous ne l'autorisez pas.",
    limits: "Un enseignement produit au plus {{count}} propositions.",
    prepare: "Préparer la demande d'enseignement",
    prepared:
      "Demande d'enseignement préparée dans la zone de message non envoyée d'Amble. Relisez-la et envoyez-la là-bas. Les propositions apparaissent ci-dessous dans Apprentissage examiné, et rien ne change tant que vous n'en approuvez pas une.",
    failed:
      "Impossible de préparer la demande d'enseignement. Votre texte est toujours là. (BOT_KNOWLEDGE_UNAVAILABLE)",
    recStart: "Enregistrer mes étapes",
    recHint:
      "Enregistre ce que vous cliquez et saisissez dans cet onglet jusqu'à l'arrêt. Les mots de passe, numéros de carte, jetons et autres champs sensibles ne sont jamais enregistrés. Rien n'est envoyé ni appris tant que vous n'avez pas relu les étapes dans Enseigner à ce Bot et ne les avez pas envoyées vous-même. Dans le texte de relecture, ce que vous saisissez ou choisissez apparaît uniquement comme un marqueur portant le nom du champ, jamais comme la valeur.",
    recIndicator: "Enregistrement",
    recCount: "{{count}} étapes jusqu'ici",
    recStop: "Arrêter l'enregistrement",
    recFailed: "Cela n'a pas fonctionné. Rien n'a été enregistré. ({{code}})",
    recDone:
      "{{count}} étapes enregistrées. Ouvrez Enseigner à ce Bot (Connaissances, onglet Apprentissage) pour les relire et les envoyer à votre Bot.",
    recDoneCut:
      "{{count}} étapes enregistrées. L'enregistrement a été coupé à sa limite. Ouvrez Enseigner à ce Bot (Connaissances, onglet Apprentissage) pour le relire.",
    recDiscard: "Abandonner l'enregistrement",
    recReady:
      "Vous avez enregistré {{count}} étapes dans le navigateur du Bot. Relisez-les et modifiez-les, puis préparez la demande.",
    recUse: "Utiliser mes étapes enregistrées",
    recUsed:
      "Étapes enregistrées ajoutées. Relisez-les avant de préparer la demande. Le texte de page qu'elles contiennent n'est pas fiable et n'a pas été exécuté.",
  },
  ja: {
    title: "この Bot に教える",
    hint: "作業を説明するか、行った手順を貼り付けてください。Bot がそれを提案にまとめ、下で確認できます。承認するまで何も変わらず、Bot が自分で承認することはできません。",
    modeDescribe: "説明する",
    modeSteps: "手順を貼り付ける",
    wantLabel: "何にしますか?",
    wantAny: "Bot に任せる",
    wantFact: "事実",
    wantSkill: "スキル",
    wantInstruction: "指示",
    titleLabel: "名前(任意)",
    textLabel: "何を学ばせますか?",
    stepsLabel: "行った手順",
    counter: "{{max}} 文字中 {{count}} 文字",
    secret:
      "パスワード、キー、トークンらしき内容が含まれています。削除し、代わりに Bot があなたに尋ねる場所を書いてください。(BOT_TEACH_SECRET)",
    tooLong:
      "教える内容は {{max}} 文字以内にしてください。(BOT_TEACH_TEXT_TOO_LONG)",
    titleTooLong:
      "名前は {{max}} 文字以内にしてください。(BOT_TEACH_TITLE_TOO_LONG)",
    needResearch:
      "教える前に、アクセスと権限で「調査記録」を許可してください。",
    needLearning:
      "教える前に、アクセスと権限で「確認済みの学習提案」を許可してください。",
    needEnrollment:
      "この会話は学習に登録されていません。学習を許可した新しい空の会話から教えてください。",
    needMemory:
      "「明示的な専門メモリ」がオフのため、事実の確認はできますが、許可するまで保存はできません。",
    limits: "1 回の指導から出る提案は最大 {{count}} 件です。",
    prepare: "指導リクエストを準備",
    prepared:
      "未送信の Amble 入力欄に指導リクエストを準備しました。内容を確認してそこから送信してください。提案は下の「確認済みの学習」に表示され、承認するまで何も変わりません。",
    failed:
      "指導リクエストを準備できませんでした。入力は残っています。(BOT_KNOWLEDGE_UNAVAILABLE)",
    recStart: "操作を記録する",
    recHint:
      "停止するまで、このタブでのクリックと入力を記録します。パスワード、カード番号、トークンなどの機密フィールドは記録されません。「この Bot に教える」で手順を確認し、あなた自身が送信するまで、何も送信も学習もされません。 確認用テキストでは、入力または選択した内容は値そのものではなく、フィールド名のプレースホルダーとして表示されます。",
    recIndicator: "記録中",
    recCount: "ここまで {{count}} ステップ",
    recStop: "記録を停止",
    recFailed: "うまくいきませんでした。何も記録されていません。({{code}})",
    recDone:
      "{{count}} ステップを記録しました。「この Bot に教える」(ナレッジの学習タブ)で確認し、Bot に送信してください。",
    recDoneCut:
      "{{count}} ステップを記録しました。記録は上限で打ち切られました。「この Bot に教える」(ナレッジの学習タブ)で確認してください。",
    recDiscard: "記録を破棄",
    recReady:
      "Bot のブラウザーで {{count}} ステップを記録しました。確認と編集をしてから、リクエストを準備してください。",
    recUse: "記録した手順を使う",
    recUsed:
      "記録した手順を追加しました。リクエストを準備する前に確認してください。含まれるページのテキストは信頼できず、実行されていません。",
  },
  ko: {
    title: "이 Bot 가르치기",
    hint: "작업을 설명하거나 따라 한 단계를 붙여넣으세요. Bot이 이를 제안으로 만들어 아래에서 검토할 수 있습니다. 승인하기 전에는 아무것도 바뀌지 않으며 Bot은 자기 제안을 스스로 승인할 수 없습니다.",
    modeDescribe: "설명하기",
    modeSteps: "내 단계 붙여넣기",
    wantLabel: "무엇이 되어야 하나요?",
    wantAny: "Bot이 정하게 하기",
    wantFact: "사실",
    wantSkill: "스킬",
    wantInstruction: "지침",
    titleLabel: "이름(선택)",
    textLabel: "무엇을 배워야 하나요?",
    stepsLabel: "따라 한 단계",
    counter: "{{max}}자 중 {{count}}자",
    secret:
      "비밀번호, 키 또는 토큰이 포함된 것 같습니다. 삭제하고 대신 Bot이 어디에서 물어봐야 하는지 적어 주세요. (BOT_TEACH_SECRET)",
    tooLong:
      "가르치는 내용은 {{max}}자 이내로 작성하세요. (BOT_TEACH_TEXT_TOO_LONG)",
    titleTooLong:
      "이름은 {{max}}자 이내로 작성하세요. (BOT_TEACH_TITLE_TOO_LONG)",
    needResearch: "가르치기 전에 액세스 및 권한에서 '조사 기록'을 허용하세요.",
    needLearning:
      "가르치기 전에 액세스 및 권한에서 '검토된 학습 제안'을 허용하세요.",
    needEnrollment:
      "이 대화는 학습에 등록되어 있지 않습니다. 학습을 허용한 새 빈 대화에서 가르치세요.",
    needMemory:
      "'명시적 전문가 메모리'가 꺼져 있어 사실을 검토할 수는 있지만 허용하기 전에는 저장할 수 없습니다.",
    limits: "한 번 가르칠 때 제안은 최대 {{count}}개입니다.",
    prepare: "가르치기 요청 준비",
    prepared:
      "전송 전 Amble 입력란에 가르치기 요청을 준비했습니다. 거기서 검토하고 보내세요. 제안은 아래 '검토된 학습'에 나타나며 승인하기 전에는 아무것도 바뀌지 않습니다.",
    failed:
      "가르치기 요청을 준비하지 못했습니다. 입력한 내용은 그대로 있습니다. (BOT_KNOWLEDGE_UNAVAILABLE)",
    recStart: "내 단계 기록",
    recHint:
      "중지할 때까지 이 탭에서 클릭하고 입력한 내용을 기록합니다. 비밀번호, 카드 번호, 토큰 및 기타 민감한 필드는 절대 기록되지 않습니다. '이 Bot 가르치기'에서 단계를 검토하고 직접 보내기 전에는 아무것도 전송되거나 학습되지 않습니다. 검토 텍스트에서는 입력하거나 선택한 내용이 값이 아니라 필드 이름의 자리 표시자로만 표시됩니다.",
    recIndicator: "기록 중",
    recCount: "지금까지 {{count}}단계",
    recStop: "기록 중지",
    recFailed: "작동하지 않았습니다. 아무것도 기록되지 않았습니다. ({{code}})",
    recDone:
      "{{count}}단계를 기록했습니다. '이 Bot 가르치기'(지식, 학습 탭)를 열어 검토한 뒤 Bot에게 보내세요.",
    recDoneCut:
      "{{count}}단계를 기록했습니다. 기록이 한도에서 잘렸습니다. '이 Bot 가르치기'(지식, 학습 탭)를 열어 검토하세요.",
    recDiscard: "기록 삭제",
    recReady:
      "Bot의 브라우저에서 {{count}}단계를 기록했습니다. 검토하고 수정한 뒤 요청을 준비하세요.",
    recUse: "기록한 단계 사용",
    recUsed:
      "기록한 단계를 추가했습니다. 요청을 준비하기 전에 검토하세요. 포함된 페이지 텍스트는 신뢰할 수 없으며 실행되지 않았습니다.",
  },
  "pt-BR": {
    title: "Ensinar este Bot",
    hint: "Descreva uma tarefa ou cole os passos que você seguiu. O Bot transforma isso em propostas que você revisa abaixo. Nada muda até você aprovar uma, e o Bot não pode aprovar as próprias.",
    modeDescribe: "Descrever",
    modeSteps: "Colar meus passos",
    wantLabel: "Em que deve se transformar?",
    wantAny: "Deixar o Bot decidir",
    wantFact: "Um fato",
    wantSkill: "Uma habilidade",
    wantInstruction: "Uma instrução",
    titleLabel: "Nome (opcional)",
    textLabel: "O que ele deve aprender?",
    stepsLabel: "Os passos que você seguiu",
    counter: "{{count}} de {{max}} caracteres",
    secret:
      "Parece conter uma senha, chave ou token. Remova e diga onde o Bot deve pedir isso a você. (BOT_TEACH_SECRET)",
    tooLong:
      "Limite o ensinamento a {{max}} caracteres. (BOT_TEACH_TEXT_TOO_LONG)",
    titleTooLong:
      "Limite o nome a {{max}} caracteres. (BOT_TEACH_TITLE_TOO_LONG)",
    needResearch:
      "Permita Registros de pesquisa em Acesso e permissões antes de ensinar.",
    needLearning:
      "Permita Propostas de aprendizado revisadas em Acesso e permissões antes de ensinar.",
    needEnrollment:
      "Esta conversa não está inscrita no aprendizado. Ensine a partir de uma conversa nova e vazia com o aprendizado permitido.",
    needMemory:
      "As memórias explícitas do especialista estão desativadas: você pode revisar fatos, mas não salvá-los até permitir.",
    limits: "Cada ensinamento gera no máximo {{count}} propostas.",
    prepare: "Preparar pedido de ensino",
    prepared:
      "Pedido de ensino preparado na caixa de mensagem não enviada do Amble. Revise e envie por lá. As propostas aparecem abaixo em Aprendizado revisado, e nada muda até você aprovar uma.",
    failed:
      "Não foi possível preparar o pedido de ensino. Seu texto continua aqui. (BOT_KNOWLEDGE_UNAVAILABLE)",
    recStart: "Gravar meus passos",
    recHint:
      "Grava o que você clica e digita nesta aba até você parar. Senhas, números de cartão, tokens e outros campos sensíveis nunca são gravados. Nada é enviado nem aprendido até você revisar os passos em Ensinar este Bot e enviá-los você mesmo. No texto de revisão, o que você digita ou escolhe aparece apenas como um marcador com o nome do campo, nunca como o valor.",
    recIndicator: "Gravando",
    recCount: "{{count}} passos até agora",
    recStop: "Parar gravação",
    recFailed: "Não funcionou. Nada foi gravado. ({{code}})",
    recDone:
      "{{count}} passos gravados. Abra Ensinar este Bot (Conhecimento, aba Aprendizado) para revisá-los e enviá-los ao seu Bot.",
    recDoneCut:
      "{{count}} passos gravados. A gravação foi cortada no limite. Abra Ensinar este Bot (Conhecimento, aba Aprendizado) para revisá-la.",
    recDiscard: "Descartar gravação",
    recReady:
      "Você gravou {{count}} passos no navegador do Bot. Revise e edite, depois prepare a solicitação.",
    recUse: "Usar meus passos gravados",
    recUsed:
      "Passos gravados adicionados. Revise antes de preparar a solicitação. O texto de página neles não é confiável e não foi executado.",
  },
  ru: {
    title: "Обучить этого Bot",
    hint: "Опишите задачу или вставьте шаги, которые вы выполнили. Bot превратит это в предложения, которые вы проверите ниже. Ничего не изменится, пока вы не одобрите предложение, а Bot не может одобрять свои предложения сам.",
    modeDescribe: "Описать",
    modeSteps: "Вставить мои шаги",
    wantLabel: "Чем это должно стать?",
    wantAny: "Пусть решит Bot",
    wantFact: "Факт",
    wantSkill: "Навык",
    wantInstruction: "Инструкция",
    titleLabel: "Название (необязательно)",
    textLabel: "Чему он должен научиться?",
    stepsLabel: "Шаги, которые вы выполнили",
    counter: "{{count}} из {{max}} символов",
    secret:
      "Похоже, текст содержит пароль, ключ или токен. Удалите его и укажите, где Bot должен спросить его у вас. (BOT_TEACH_SECRET)",
    tooLong: "Уложитесь в {{max}} символов. (BOT_TEACH_TEXT_TOO_LONG)",
    titleTooLong:
      "Уложите название в {{max}} символов. (BOT_TEACH_TITLE_TOO_LONG)",
    needResearch:
      "Перед обучением разрешите «Записи исследований» в разделе «Доступ и разрешения».",
    needLearning:
      "Перед обучением разрешите «Проверяемые предложения обучения» в разделе «Доступ и разрешения».",
    needEnrollment:
      "Эта беседа не подключена к обучению. Обучайте из новой пустой беседы с разрешённым обучением.",
    needMemory:
      "Явные воспоминания специалиста отключены: факты можно просматривать, но нельзя сохранять, пока вы это не разрешите.",
    limits: "Одно обучение даёт не более {{count}} предложений.",
    prepare: "Подготовить запрос на обучение",
    prepared:
      "Запрос на обучение подготовлен в неотправленном поле сообщения Amble. Проверьте и отправьте его там. Предложения появятся ниже в разделе «Проверенное обучение», и ничего не изменится, пока вы не одобрите одно из них.",
    failed:
      "Не удалось подготовить запрос на обучение. Ваш текст сохранён. (BOT_KNOWLEDGE_UNAVAILABLE)",
    recStart: "Записать мои шаги",
    recHint:
      "Записывает, на что вы нажимаете и что вводите на этой вкладке, пока вы не остановите запись. Пароли, номера карт, токены и другие конфиденциальные поля никогда не записываются. Ничего не отправляется и не запоминается, пока вы не проверите шаги в разделе «Научить этого Bot» и не отправите их сами. В тексте для проверки то, что вы вводите или выбираете, показывается только как заполнитель с названием поля, а не как значение.",
    recIndicator: "Идёт запись",
    recCount: "Шагов пока: {{count}}",
    recStop: "Остановить запись",
    recFailed: "Не получилось. Ничего не записано. ({{code}})",
    recDone:
      "Записано шагов: {{count}}. Откройте «Научить этого Bot» (Знания, вкладка «Обучение»), чтобы проверить их и отправить вашему Bot.",
    recDoneCut:
      "Записано шагов: {{count}}. Запись обрезана по лимиту. Откройте «Научить этого Bot» (Знания, вкладка «Обучение»), чтобы проверить её.",
    recDiscard: "Удалить запись",
    recReady:
      "Вы записали шагов в браузере Bot: {{count}}. Проверьте и отредактируйте их, затем подготовьте запрос.",
    recUse: "Использовать записанные шаги",
    recUsed:
      "Записанные шаги добавлены. Проверьте их перед подготовкой запроса. Текст страниц в них недостоверен и не выполнялся.",
  },
  uk: {
    title: "Навчити цього Bot",
    hint: "Опишіть завдання або вставте кроки, які ви виконали. Bot перетворить це на пропозиції, які ви переглянете нижче. Нічого не зміниться, доки ви не схвалите пропозицію, а Bot не може схвалювати власні.",
    modeDescribe: "Описати",
    modeSteps: "Вставити мої кроки",
    wantLabel: "Чим це має стати?",
    wantAny: "Хай вирішує Bot",
    wantFact: "Факт",
    wantSkill: "Навичка",
    wantInstruction: "Інструкція",
    titleLabel: "Назва (необов'язково)",
    textLabel: "Чого він має навчитися?",
    stepsLabel: "Кроки, які ви виконали",
    counter: "{{count}} із {{max}} символів",
    secret:
      "Схоже, текст містить пароль, ключ або токен. Видаліть його й укажіть, де Bot має запитати його у вас. (BOT_TEACH_SECRET)",
    tooLong: "Вкладіться в {{max}} символів. (BOT_TEACH_TEXT_TOO_LONG)",
    titleTooLong:
      "Вкладіть назву в {{max}} символів. (BOT_TEACH_TITLE_TOO_LONG)",
    needResearch:
      "Перед навчанням дозвольте «Записи досліджень» у розділі «Доступ і дозволи».",
    needLearning:
      "Перед навчанням дозвольте «Перевірені пропозиції навчання» у розділі «Доступ і дозволи».",
    needEnrollment:
      "Цю розмову не підключено до навчання. Навчайте з нової порожньої розмови з дозволеним навчанням.",
    needMemory:
      "Явні спогади спеціаліста вимкнено: факти можна переглядати, але не зберігати, доки ви цього не дозволите.",
    limits: "Одне навчання дає не більше {{count}} пропозицій.",
    prepare: "Підготувати запит на навчання",
    prepared:
      "Запит на навчання підготовлено в ще не надісланому полі повідомлення Amble. Перегляньте й надішліть його там. Пропозиції з'являться нижче в розділі «Перевірене навчання», і нічого не зміниться, доки ви не схвалите одну з них.",
    failed:
      "Не вдалося підготувати запит на навчання. Ваш текст збережено. (BOT_KNOWLEDGE_UNAVAILABLE)",
    recStart: "Записати мої кроки",
    recHint:
      "Записує, на що ви натискаєте і що вводите на цій вкладці, доки ви не зупините запис. Паролі, номери карток, токени та інші чутливі поля ніколи не записуються. Нічого не надсилається і не запам'ятовується, доки ви не перевірите кроки в розділі «Навчити цього Bot» і не надішлете їх самі. У тексті для перевірки те, що ви вводите або обираєте, показується лише як заповнювач із назвою поля, а не як значення.",
    recIndicator: "Триває запис",
    recCount: "Кроків поки що: {{count}}",
    recStop: "Зупинити запис",
    recFailed: "Не вийшло. Нічого не записано. ({{code}})",
    recDone:
      "Записано кроків: {{count}}. Відкрийте «Навчити цього Bot» (Знання, вкладка «Навчання»), щоб перевірити їх і надіслати вашому Bot.",
    recDoneCut:
      "Записано кроків: {{count}}. Запис обрізано за лімітом. Відкрийте «Навчити цього Bot» (Знання, вкладка «Навчання»), щоб перевірити його.",
    recDiscard: "Видалити запис",
    recReady:
      "Ви записали кроків у браузері Bot: {{count}}. Перевірте й відредагуйте їх, потім підготуйте запит.",
    recUse: "Використати записані кроки",
    recUsed:
      "Записані кроки додано. Перевірте їх перед підготовкою запиту. Текст сторінок у них ненадійний і не виконувався.",
  },
  "zh-CN": {
    title: "教这个 Bot",
    hint: "描述一项任务,或粘贴你做过的步骤。Bot 会把它变成提案,你可以在下方审阅。在你批准之前不会有任何改变,Bot 也无法批准自己的提案。",
    modeDescribe: "描述",
    modeSteps: "粘贴我的步骤",
    wantLabel: "它应该变成什么?",
    wantAny: "让 Bot 决定",
    wantFact: "一条事实",
    wantSkill: "一项技能",
    wantInstruction: "一条指令",
    titleLabel: "名称(可选)",
    textLabel: "它应该学会什么?",
    stepsLabel: "你做过的步骤",
    counter: "{{max}} 个字符中的 {{count}} 个",
    secret:
      "内容看起来包含密码、密钥或令牌。请删除,并改为说明 Bot 应在哪里向你索取。(BOT_TEACH_SECRET)",
    tooLong: "教学内容请控制在 {{max}} 个字符以内。(BOT_TEACH_TEXT_TOO_LONG)",
    titleTooLong: "名称请控制在 {{max}} 个字符以内。(BOT_TEACH_TITLE_TOO_LONG)",
    needResearch: "教学之前,请先在“访问和权限”中允许“研究记录”。",
    needLearning: "教学之前,请先在“访问和权限”中允许“已审阅的学习提案”。",
    needEnrollment: "此对话未加入学习。请在已允许学习的新空对话中进行教学。",
    needMemory: "“明确的专家记忆”已关闭,你可以审阅事实,但在允许之前无法保存。",
    limits: "每次教学最多产生 {{count}} 条提案。",
    prepare: "准备教学请求",
    prepared:
      "教学请求已准备在 Amble 尚未发送的输入框中。请在那里检查并发送。提案会显示在下方的“已审阅的学习”中,在你批准之前不会有任何改变。",
    failed:
      "无法准备教学请求。你输入的文字仍在这里。(BOT_KNOWLEDGE_UNAVAILABLE)",
    recStart: "记录我的步骤",
    recHint:
      "在你停止之前,记录你在此标签页中的点击和输入。密码、卡号、令牌等敏感字段绝不会被记录。在你于“教这个 Bot”中检查步骤并亲自发送之前,不会发送或学习任何内容。在检查文本中,你输入或选择的内容只显示为以字段名命名的占位符,绝不显示具体值。",
    recIndicator: "正在记录",
    recCount: "目前 {{count}} 个步骤",
    recStop: "停止记录",
    recFailed: "操作未成功。没有记录任何内容。({{code}})",
    recDone:
      "已记录 {{count}} 个步骤。打开“教这个 Bot”(知识,学习标签页)检查并发送给你的 Bot。",
    recDoneCut:
      "已记录 {{count}} 个步骤。记录已在上限处截断。打开“教这个 Bot”(知识,学习标签页)进行检查。",
    recDiscard: "放弃记录",
    recReady:
      "你在 Bot 的浏览器中记录了 {{count}} 个步骤。请检查并编辑,然后准备请求。",
    recUse: "使用我记录的步骤",
    recUsed:
      "已添加记录的步骤。准备请求前请检查。其中的页面文字不可信,也未被执行。",
  },
  de: {
    title: "Lehren Sie dies Bot",
    hint: "Beschreiben Sie eine Aufgabe oder fügen Sie die Schritte ein, die Sie unternommen haben. Das Bot wandelt es in Vorschläge um, die Sie unten überprüfen. Es ändert sich nichts, bis Sie eines genehmigen, und das Bot kann sein eigenes nicht genehmigen.",
    modeDescribe: "Beschreiben Sie es",
    modeSteps: "Füge meine Schritte ein",
    wantLabel: "Was soll daraus werden?",
    wantAny: "Lassen Sie die Bot entscheiden",
    wantFact: "Eine Tatsache",
    wantSkill: "Eine Fähigkeit",
    wantInstruction: "Eine Anweisung",
    titleLabel: "Name (optional)",
    textLabel: "Was soll es lernen?",
    stepsLabel: "Die Schritte, die Sie unternommen haben",
    counter: "{{count}} von {{max}} Zeichen",
    secret:
      "Es sieht so aus, als ob es ein Passwort, einen Schlüssel oder einen Token enthält. Entfernen Sie es und sagen Sie, wo Bot Sie stattdessen danach fragen soll. (BOT_TEACH_SECRET)",
    tooLong:
      "Beschränken Sie die Lehre auf {{max}} Zeichen. (BOT_TEACH_TEXT_TOO_LONG)",
    titleTooLong:
      "Beschränken Sie den Namen auf {{max}} Zeichen. (BOT_TEACH_TITLE_TOO_LONG)",
    needResearch:
      "Erlauben Sie Forschungsaufzeichnungen unter „Zugriff und Berechtigungen vor dem Unterrichten“.",
    needLearning:
      "Lassen Sie überprüfte Lernvorschläge vor dem Unterrichten unter „Zugriff und Berechtigungen“ zu.",
    needEnrollment:
      "Dieses Gespräch ist nicht für das Lernen angemeldet. Lehren Sie aus einem neuen, leeren Gespräch, wobei das Lernen erlaubt ist.",
    needMemory:
      "Explizite Fachspeicher sind deaktiviert, sodass Sie Fakten überprüfen, aber erst speichern können, wenn Sie dies zulassen.",
    limits: "Höchstens {{count}} Vorschläge stammen aus einer Lehre.",
    prepare: "Unterrichtsanfrage vorbereiten",
    prepared:
      "Unterrichtsanfrage im nicht gesendeten Amble Komponisten vorbereitet. Überprüfen Sie es und senden Sie es dorthin. Vorschläge werden unten unter „Überprüftes Lernen“ angezeigt und es ändert sich nichts, bis Sie einen genehmigen.",
    failed:
      "Die Unterrichtsanfrage konnte nicht vorbereitet werden. Dein Text ist noch da. (BOT_KNOWLEDGE_UNAVAILABLE)",
    recStart: "Zeichnen Sie meine Schritte auf",
    recHint:
      "Zeichnet auf, was Sie auf dieser Registerkarte anklicken und eingeben, bis Sie aufhören. Passwörter, Kartennummern, Token und andere sensible Felder werden niemals aufgezeichnet. Es wird nichts gesendet oder gelernt, bis Sie die Schritte unter „Teach this“ Bot überprüfen und sie selbst senden. Im Überprüfungstext wird das, was Sie eingeben oder auswählen, nur als Platzhalter angezeigt, der nach dem Feld benannt ist, niemals als Wert.",
    recIndicator: "Aufnahme",
    recCount: "Bisher {{count}} Schritte",
    recStop: "Stoppen Sie die Aufnahme",
    recFailed:
      "Das hat nicht funktioniert. Es wurde nichts aufgezeichnet. ({{code}})",
    recDone:
      "{{count}} Schritte aufgezeichnet. Öffnen Sie „Teach this Bot“ (Registerkarte „Wissen“, „Lernen“), um sie zu überprüfen und an Ihr Bot zu senden.",
    recDoneCut:
      "{{count}} Schritte aufgezeichnet. Die Aufnahme wurde am Limit gekürzt. Öffnen Sie „Teach this Bot“ (Registerkarte „Wissen“, „Lernen“), um es zu überprüfen.",
    recDiscard: "Aufnahme verwerfen",
    recReady:
      "Sie haben {{count}} Schritte im Browser von Bot aufgezeichnet. Überprüfen und bearbeiten Sie sie und bereiten Sie dann die Anfrage vor.",
    recUse: "Benutze meine aufgezeichneten Schritte",
    recUsed:
      "Aufgezeichnete Schritte hinzugefügt. Überprüfen Sie diese, bevor Sie die Anfrage vorbereiten. Der darin enthaltene Seitentext ist nicht vertrauenswürdig und wurde nicht ausgeführt.",
  },
  id: {
    title: "Ajarkan ini Bot",
    hint: "Jelaskan tugas, atau tempelkan langkah-langkah yang Anda ambil. Bot mengubahnya menjadi proposal yang Anda ulas di bawah. Tidak ada yang berubah sampai Anda menyetujuinya, dan Bot tidak dapat menyetujuinya sendiri.",
    modeDescribe: "Jelaskan itu",
    modeSteps: "Tempel langkah saya",
    wantLabel: "Apa yang seharusnya terjadi?",
    wantAny: "Biarkan Bot yang memutuskan",
    wantFact: "Sebuah fakta",
    wantSkill: "Sebuah keterampilan",
    wantInstruction: "Sebuah instruksi",
    titleLabel: "Nama (opsional)",
    textLabel: "Apa yang harus dipelajarinya?",
    stepsLabel: "Langkah-langkah yang Anda ambil",
    counter: "{{count}} dari {{max}} karakter",
    secret:
      "Sepertinya ini berisi kata sandi, kunci, atau token. Hapus dan katakan di mana Bot seharusnya menanyakannya kepada Anda. (BOT_TEACH_SECRET)",
    tooLong:
      "Pertahankan pengajaran pada {{max}} karakter. (BOT_TEACH_TEXT_TOO_LONG)",
    titleTooLong:
      "Pertahankan nama hingga {{max}} karakter. (BOT_TEACH_TITLE_TOO_LONG)",
    needResearch:
      "Izinkan catatan Penelitian di bawah Akses & izin sebelum mengajar.",
    needLearning:
      "Izinkan proposal pembelajaran yang ditinjau di bawah Akses & izin sebelum mengajar.",
    needEnrollment:
      "Percakapan ini tidak terdaftar dalam pembelajaran. Mengajar dari percakapan baru yang kosong dengan pembelajaran diperbolehkan.",
    needMemory:
      "Memori khusus yang eksplisit tidak aktif, sehingga Anda dapat meninjau fakta namun tidak dapat menyimpannya hingga Anda mengizinkannya.",
    limits: "Paling banyak {{count}} proposal berasal dari satu pengajaran.",
    prepare: "Siapkan permintaan pengajaran",
    prepared:
      "Permintaan pengajaran disiapkan di komposer yang belum terkirim Amble. Tinjau dan kirimkan ke sana. Proposal muncul di bawah pada Pembelajaran yang telah ditinjau, dan tidak ada perubahan sampai Anda menyetujuinya.",
    failed:
      "Tidak dapat menyiapkan permintaan pengajaran. Teks Anda masih di sini. (BOT_KNOWLEDGE_UNAVAILABLE)",
    recStart: "Catat langkahku",
    recHint:
      "Rekam apa yang Anda klik dan ketik di tab ini sampai Anda berhenti. Kata sandi, nomor kartu, token, dan bidang sensitif lainnya tidak pernah dicatat. Tidak ada yang dikirim atau dipelajari sampai Anda meninjau langkah-langkah dalam Ajarkan ini Bot dan mengirimkannya sendiri. Dalam teks ulasan, apa yang Anda ketik atau pilih hanya ditampilkan sebagai placeholder yang diberi nama sesuai bidang, tidak pernah sebagai nilainya.",
    recIndicator: "Rekaman",
    recCount: "{{count}} langkah sejauh ini",
    recStop: "Berhenti merekam",
    recFailed: "Itu tidak berhasil. Tidak ada yang direkam. ({{code}})",
    recDone:
      "{{count}} langkah dicatat. Buka Ajarkan ini Bot (tab Pengetahuan, Pembelajaran) untuk meninjaunya dan mengirimkannya ke Bot Anda.",
    recDoneCut:
      "{{count}} langkah dicatat. Rekaman dipotong hingga batasnya. Buka Ajarkan ini Bot (tab Pengetahuan, Pembelajaran) untuk meninjaunya.",
    recDiscard: "Buang rekaman",
    recReady:
      "Anda mencatat langkah {{count}} di browser Bot. Tinjau dan edit, lalu siapkan permintaan.",
    recUse: "Gunakan langkah-langkah saya yang tercatat",
    recUsed:
      "Langkah-langkah yang direkam ditambahkan. Tinjaulah sebelum menyiapkan permintaan. Teks halaman di dalamnya tidak dipercaya dan tidak dijalankan.",
  },
  it: {
    title: "Insegna questo Bot",
    hint: "Descrivi un'attività o incolla i passaggi che hai eseguito. Il Bot lo trasforma nelle proposte che esaminerai di seguito. Non cambia nulla finché non ne approvi uno, e il Bot non può approvare il proprio.",
    modeDescribe: "Descrivilo",
    modeSteps: "Incolla i miei passi",
    wantLabel: "Cosa dovrebbe diventare?",
    wantAny: "Lasciamo che siano i Bot a decidere",
    wantFact: "Un fatto",
    wantSkill: "Un'abilità",
    wantInstruction: "Un'istruzione",
    titleLabel: "Nome (facoltativo)",
    textLabel: "Cosa dovrebbe imparare?",
    stepsLabel: "I passi che hai fatto",
    counter: "{{count}} di {{max}} caratteri",
    secret:
      "Sembra che contenga una password, una chiave o un token. Rimuovilo e dì invece dove Bot dovrebbe chiedertelo. (BOT_TEACH_SECRET)",
    tooLong:
      "Mantieni l'insegnamento a {{max}} caratteri. (BOT_TEACH_TEXT_TOO_LONG)",
    titleTooLong:
      "Mantieni il nome a {{max}} caratteri. (BOT_TEACH_TITLE_TOO_LONG)",
    needResearch:
      "Consenti i record di ricerca in Accesso e autorizzazioni prima di insegnare.",
    needLearning:
      "Consenti proposte di apprendimento revisionate in Accesso e autorizzazioni prima dell'insegnamento.",
    needEnrollment:
      "Questa conversazione non è iscritta all'apprendimento. Insegna da una conversazione nuova e vuota con l'apprendimento consentito.",
    needMemory:
      "Le memorie specialistiche esplicite sono disattivate, quindi puoi rivedere i fatti ma non salvarli finché non lo consenti.",
    limits: "Al massimo {{count}} proposte provengono da un insegnamento.",
    prepare: "Preparare la richiesta di insegnamento",
    prepared:
      "Richiesta di insegnamento preparata nel compositore Amble non inviato. Rivedi e invialo lì. Le proposte vengono visualizzate sotto nella sezione Apprendimento rivisto e nulla cambia finché non ne approvi una.",
    failed:
      "Impossibile preparare la richiesta di insegnamento. Il tuo testo è ancora qui. (BOT_KNOWLEDGE_UNAVAILABLE)",
    recStart: "Registra i miei passi",
    recHint:
      "Registra ciò su cui fai clic e digiti in questa scheda finché non ti fermi. Password, numeri di carta, token e altri campi sensibili non vengono mai registrati. Non viene inviato o appreso nulla finché non si rivedono i passaggi in Insegna questo Bot e non li si invia personalmente. Nel testo della revisione, ciò che digiti o scegli viene mostrato solo come segnaposto che prende il nome dal campo, mai come valore.",
    recIndicator: "Registrazione",
    recCount: "{{count}} passi finora",
    recStop: "Interrompi la registrazione",
    recFailed: "Non ha funzionato. Non è stato registrato nulla. ({{code}})",
    recDone:
      "{{count}} passi registrati. Apri Insegna questo Bot (scheda Conoscenza, Apprendimento) per rivederli e inviarli al tuo Bot.",
    recDoneCut:
      "{{count}} passi registrati. La registrazione è stata tagliata al limite. Aprire Insegna questo Bot (Conoscenza, scheda Apprendimento) per rivederlo.",
    recDiscard: "Elimina la registrazione",
    recReady:
      "Hai registrato {{count}} passaggi nel browser di Bot. Esaminali e modificali, quindi prepara la richiesta.",
    recUse: "Usa i miei passi registrati",
    recUsed:
      "Aggiunti passaggi registrati. Esaminateli prima di preparare la richiesta. Il testo della pagina in essi contenuto non è attendibile e non è stato eseguito.",
  },
  pl: {
    title: "Naucz tego Bot",
    hint: "Opisz zadanie lub wklej wykonane kroki. Bot zamienia to w propozycje, które przeglądasz poniżej. Nic się nie zmienia, dopóki jednego nie zatwierdzisz, a Bot nie może zatwierdzić własnego.",
    modeDescribe: "Opisz to",
    modeSteps: "Wklej moje kroki",
    wantLabel: "Czym powinien się stać?",
    wantAny: "Niech Bot zadecyduje",
    wantFact: "Fakt",
    wantSkill: "Umiejętność",
    wantInstruction: "Instrukcja",
    titleLabel: "Imię (opcjonalnie)",
    textLabel: "Czego powinno się uczyć?",
    stepsLabel: "Kroki, które podjąłeś",
    counter: "{{count}} z {{max}} znaków",
    secret:
      "Wygląda na to, że zawiera hasło, klucz lub token. Usuń go i powiedz, gdzie Bot powinien cię o to poprosić. (BOT_TEACH_SECRET)",
    tooLong: "Zachowaj nauczanie do {{max}} znaków. (BOT_TEACH_TEXT_TOO_LONG)",
    titleTooLong:
      "Zachowaj nazwę składającą się z {{max}} znaków. (BOT_TEACH_TITLE_TOO_LONG)",
    needResearch:
      "Zezwól na badania w obszarze Dostęp i uprawnienia przed nauczaniem.",
    needLearning:
      "Zezwól na sprawdzone propozycje zajęć w obszarze Dostęp i uprawnienia przed rozpoczęciem nauczania.",
    needEnrollment:
      "Ta rozmowa nie jest zaliczana do nauki. Ucz z nowej, pustej rozmowy, z dozwoloną nauką.",
    needMemory:
      "Jawne wspomnienia specjalistyczne są wyłączone, więc możesz przeglądać fakty, ale nie zapisywać ich, dopóki na to nie pozwolisz.",
    limits: "Co najwyżej {{count}} propozycje pochodzą z jednego nauczania.",
    prepare: "Przygotuj prośbę o nauczanie",
    prepared:
      "Prośba o nauczanie przygotowana w niewysłanym Amble kompozytorze. Przejrzyj i wyślij tam. Propozycje pojawiają się poniżej w sekcji Sprawdzone szkolenia i nic się nie zmienia, dopóki ich nie zatwierdzisz.",
    failed:
      "Nie można przygotować prośby o nauczanie. Twój tekst nadal tu jest. (BOT_KNOWLEDGE_UNAVAILABLE)",
    recStart: "Zapisz moje kroki",
    recHint:
      "Rejestruje to, co klikasz i piszesz na tej karcie, dopóki nie przestaniesz. Hasła, numery kart, tokeny i inne wrażliwe pola nigdy nie są rejestrowane. Nic nie zostanie wysłane ani nauczone, dopóki nie zapoznasz się z krokami w Naucz tego Bot i wyślesz je samodzielnie. W tekście recenzji to, co wpiszesz lub wybierzesz, będzie widoczne tylko jako element zastępczy nazwany na cześć pola, nigdy jako wartość.",
    recIndicator: "Nagranie",
    recCount: "{{count}} kroków do tej pory",
    recStop: "Zatrzymaj nagrywanie",
    recFailed: "To nie zadziałało. Nic nie zostało nagrane. ({{code}})",
    recDone:
      "{{count}} zarejestrowanych kroków. Otwórz Naucz tego Bot (zakładka Wiedza, Nauka), aby przejrzeć je i wysłać do swojego Bot.",
    recDoneCut:
      "{{count}} zarejestrowanych kroków. Nagranie zostało obcięte do granic możliwości. Otwórz Naucz tego Bot (zakładka Wiedza, Nauka), aby to przejrzeć.",
    recDiscard: "Odrzuć nagranie",
    recReady:
      "Zapisałeś {{count}} kroków w przeglądarce Bot. Przejrzyj je i edytuj, a następnie przygotuj żądanie.",
    recUse: "Skorzystaj z moich nagranych kroków",
    recUsed:
      "Dodano nagrane kroki. Przejrzyj je przed przygotowaniem wniosku. Tekst strony w nich jest niezaufany i nie został uruchomiony.",
  },
  tr: {
    title: "Bunu öğret Bot",
    hint: "Bir görevi tanımlayın veya gerçekleştirdiğiniz adımları yapıştırın. Bot bunu aşağıda inceleyeceğiniz tekliflere dönüştürür. Siz birini onaylayana kadar hiçbir şey değişmez ve Bot kendisininkini onaylayamaz.",
    modeDescribe: "Açıkla",
    modeSteps: "Adımlarımı yapıştır",
    wantLabel: "Ne olmalı?",
    wantAny: "Bırakın Bot karar versin",
    wantFact: "Bir gerçek",
    wantSkill: "Bir beceri",
    wantInstruction: "Bir talimat",
    titleLabel: "Ad (isteğe bağlı)",
    textLabel: "Ne öğrenmeli?",
    stepsLabel: "Attığınız adımlar",
    counter: "{{count}} / {{max}} karakter",
    secret:
      "Bu bir şifre, anahtar veya jeton içeriyor gibi görünüyor. Onu kaldırın ve bunun yerine Bot'un sizden bunu nerede isteyeceğini söyleyin. (BOT_TEACH_SECRET)",
    tooLong: "Öğretmeyi {{max}} karakterle sürdürün. (BOT_TEACH_TEXT_TOO_LONG)",
    titleTooLong:
      "Adı {{max}} karakterden oluşacak şekilde tutun. (BOT_TEACH_TITLE_TOO_LONG)",
    needResearch:
      "Öğretmeden önce Erişim ve izinler altında Araştırma kayıtlarına izin verin.",
    needLearning:
      "Öğretmeden önce Erişim ve izinler altında İncelenen öğrenim tekliflerine izin ver.",
    needEnrollment:
      "Bu konuşma öğrenmeye kayıtlı değil. Öğrenmeye izin verilen yeni, boş bir konuşmadan öğretin.",
    needMemory:
      "Açık uzman hafızaları kapalı olduğundan gerçekleri inceleyebilir ancak izin verene kadar kaydedemezsiniz.",
    limits: "En fazla {{count}} teklif bir öğretiden gelir.",
    prepare: "Öğretme talebini hazırlayın",
    prepared:
      "Gönderilmemiş Amble bestecide hazırlanan öğretim isteği. İnceleyip oraya gönderin. Teklifler aşağıda Gözden geçirilen öğrenim altında görünür ve siz bir teklifi onaylayana kadar hiçbir şey değişmez.",
    failed:
      "Öğretim talebi hazırlanamadı. Metniniz hâlâ burada. (BOT_KNOWLEDGE_UNAVAILABLE)",
    recStart: "Adımlarımı kaydet",
    recHint:
      "Siz duruncaya kadar bu sekmeye tıkladığınız ve yazdıklarınızı kaydeder. Şifreler, kart numaraları, jetonlar ve diğer hassas alanlar asla kaydedilmez. Bunu öğret Bot bölümündeki adımları gözden geçirip bunları kendiniz gönderene kadar hiçbir şey gönderilmez veya öğrenilmez. İnceleme metninde yazdıklarınız veya seçtiğiniz şey, değer olarak değil, yalnızca alanın adını taşıyan bir yer tutucu olarak gösterilir.",
    recIndicator: "Kayıt",
    recCount: "şu ana kadar {{count}} adım",
    recStop: "Kaydı durdur",
    recFailed: "Bu işe yaramadı. Hiçbir şey kaydedilmedi. ({{code}})",
    recDone:
      "{{count}} adım kaydedildi. Bunları gözden geçirmek ve Bot cihazınıza göndermek için Bunu Öğret Bot'i (Bilgi, Öğrenme sekmesi) açın.",
    recDoneCut:
      "{{count}} adım kaydedildi. Kayıt sınırına kadar kesildi. İncelemek için Bunu Öğret Bot (Bilgi, Öğrenme sekmesi) öğesini açın.",
    recDiscard: "Kaydı sil",
    recReady:
      "{{count}} adımlarını Bot tarayıcısına kaydettiniz. Bunları inceleyip düzenleyin ve ardından isteği hazırlayın.",
    recUse: "Kaydedilen adımlarımı kullan",
    recUsed:
      "Kaydedilen adımlar eklendi. Talebi hazırlamadan önce bunları inceleyin. İçlerindeki sayfa metni güvenilir değil ve çalıştırılmadı.",
  },
  "zh-TW": {
    title: "教這個Bot",
    hint: "描述任務，或貼上您執行的步驟。 Bot 將其轉化為您在下面查看的提案。在您批准一項之前，什麼都不會改變，並且 Bot 無法批准自己的。",
    modeDescribe: "描述一下",
    modeSteps: "請貼一下我的步驟",
    wantLabel: "它應該變成什麼？",
    wantAny: "讓Bot決定",
    wantFact: "一個事實",
    wantSkill: "一項技能",
    wantInstruction: "一條指令",
    titleLabel: "姓名（可選）",
    textLabel: "它應該學習什麼？",
    stepsLabel: "你採取的步驟",
    counter: "{{count}} 個字符，共 {{max}} 個字符",
    secret:
      "這看起來像是包含密碼、金鑰或令牌。將其刪除並說明 Bot 應該在哪裡詢問您。 （BOT_TEACH_秘密） (BOT_TEACH_SECRET)",
    tooLong: "將教學保留為 {{max}} 個字元。 (BOT_TEACH_TEXT_TOO_LONG)",
    titleTooLong: "將名稱保留為 {{max}} 個字元。 (BOT_TEACH_TITLE_TOO_LONG)",
    needResearch: "在教學前允許在“訪問和權限”下進行研究記錄。",
    needLearning: "允許 在教學前在「存取和權限」下查看學習建議。",
    needEnrollment:
      "本次對話不參與學習。在允許學習的情況下，從新的、空洞的對話中進行教學。",
    needMemory:
      "明確的專業記憶已關閉，因此您可以回顧事實，但在您允許之前不要保存它們。",
    limits: "至多 {{count}} 個提案來自一項教學。",
    prepare: "準備教學要求",
    prepared:
      "教學要求在未發送的Amble作曲家中編寫。查看並將其發送到那裡。提案將顯示在下方「已審核的學習內容」下，在您批准之前不會發生任何變更。",
    failed:
      "無法準備教學請求。你的文字還在這裡。 () (BOT_KNOWLEDGE_UNAVAILABLE)",
    recStart: "記錄我的腳步",
    recHint:
      "記錄您在此標籤中按一下和鍵入的內容，直到您停止為止。密碼、卡號、令牌和其他敏感欄位永遠不會被記錄。在您查看教學 Bot 中的步驟並親自發送之前，不會發送或學習任何內容。在審閱文字中，您鍵入或選擇的內容僅顯示為以欄位命名的佔位符，而不顯示為值。",
    recIndicator: "記錄",
    recCount: "到目前為止 {{count}} 步",
    recStop: "停止錄音",
    recFailed: "那沒有用。沒有任何記錄。 ({{code}})",
    recDone:
      "已記錄 {{count}} 步。打開教導此 Bot（知識、學習標籤）以查看它們並將它們發送到您的 Bot。",
    recDoneCut:
      "已記錄 {{count}} 步。錄音已達極限。開啟教導此 Bot（知識、學習標籤）進行檢視。",
    recDiscard: "放棄錄音",
    recReady:
      "您在 Bot 的瀏覽器中記錄了 {{count}} 個步驟。查看並編輯它們，然後準備請求。",
    recUse: "使用我記錄的步數",
    recUsed:
      "新增了記錄的步驟。在準備請求之前查看它們。其中的頁面文字不受信任且未運行。",
  },
} as const;
