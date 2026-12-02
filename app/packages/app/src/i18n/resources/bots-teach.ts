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
      "This looks like it contains a password, key or token. Remove it and say where the Bot should ask you for it instead. (SONG_TEACH_SECRET)",
    tooLong: "Keep the teaching to {{max}} characters. (SONG_TEACH_TEXT_TOO_LONG)",
    titleTooLong: "Keep the name to {{max}} characters. (SONG_TEACH_TITLE_TOO_LONG)",
    needResearch: "Allow Research records under Access & permissions before teaching.",
    needLearning: "Allow Reviewed learning proposals under Access & permissions before teaching.",
    needEnrollment:
      "This conversation is not enrolled in learning. Teach from a new, empty conversation with learning allowed.",
    needMemory:
      "Explicit specialist memories is off, so you can review facts but not save them until you allow it.",
    limits: "At most {{count}} proposals come from one teaching.",
    prepare: "Prepare teaching request",
    prepared:
      "Teaching request prepared in the unsent Amble composer. Review and send it there. Proposals appear below under Reviewed learning, and nothing changes until you approve one.",
    failed:
      "Could not prepare the teaching request. Your text is still here. (SONG_KNOWLEDGE_UNAVAILABLE)",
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
      "يبدو أن النص يحتوي على كلمة مرور أو مفتاح أو رمز. احذفه واذكر أين ينبغي أن يطلبه Bot منك بدلًا من ذلك. (SONG_TEACH_SECRET)",
    tooLong: "اجعل التعليم في حدود {{max}} حرفًا. (SONG_TEACH_TEXT_TOO_LONG)",
    titleTooLong: "اجعل الاسم في حدود {{max}} حرفًا. (SONG_TEACH_TITLE_TOO_LONG)",
    needResearch: "اسمح بسجلات البحث ضمن «الوصول والأذونات» قبل التعليم.",
    needLearning: "اسمح باقتراحات التعلّم المُراجَع ضمن «الوصول والأذونات» قبل التعليم.",
    needEnrollment:
      "هذه المحادثة غير مسجّلة في التعلّم. علّم من محادثة جديدة وفارغة مع السماح بالتعلّم.",
    needMemory:
      "ذكريات المتخصص الصريحة متوقفة، لذا يمكنك مراجعة المعلومات لكن لا يمكنك حفظها حتى تسمح بذلك.",
    limits: "يصدر عن كل تعليم {{count}} اقتراحات كحد أقصى.",
    prepare: "تجهيز طلب التعليم",
    prepared:
      "جُهّز طلب التعليم في مربع الرسالة غير المرسَل في Amble. راجعه وأرسله من هناك. تظهر الاقتراحات أدناه ضمن «التعلّم المُراجَع»، ولا يتغيّر شيء حتى توافق على أحدها.",
    failed: "تعذّر تجهيز طلب التعليم. نصّك ما زال هنا. (SONG_KNOWLEDGE_UNAVAILABLE)",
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
    recUsed: "أُضيفت الخطوات المسجّلة. راجعها قبل تجهيز الطلب. أي نص صفحة فيها غير موثوق ولم يُنفَّذ.",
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
      "Parece que contiene una contraseña, clave o token. Quítalo e indica dónde debe pedírtelo el Bot. (SONG_TEACH_SECRET)",
    tooLong: "Limita la enseñanza a {{max}} caracteres. (SONG_TEACH_TEXT_TOO_LONG)",
    titleTooLong: "Limita el nombre a {{max}} caracteres. (SONG_TEACH_TITLE_TOO_LONG)",
    needResearch: "Permite Registros de investigación en Acceso y permisos antes de enseñar.",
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
      "No se pudo preparar la solicitud de enseñanza. Tu texto sigue aquí. (SONG_KNOWLEDGE_UNAVAILABLE)",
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
      "Ce texte semble contenir un mot de passe, une clé ou un jeton. Retirez-le et indiquez plutôt où le Bot doit vous le demander. (SONG_TEACH_SECRET)",
    tooLong: "Limitez l'enseignement à {{max}} caractères. (SONG_TEACH_TEXT_TOO_LONG)",
    titleTooLong: "Limitez le nom à {{max}} caractères. (SONG_TEACH_TITLE_TOO_LONG)",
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
      "Impossible de préparer la demande d'enseignement. Votre texte est toujours là. (SONG_KNOWLEDGE_UNAVAILABLE)",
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
      "パスワード、キー、トークンらしき内容が含まれています。削除し、代わりに Bot があなたに尋ねる場所を書いてください。(SONG_TEACH_SECRET)",
    tooLong: "教える内容は {{max}} 文字以内にしてください。(SONG_TEACH_TEXT_TOO_LONG)",
    titleTooLong: "名前は {{max}} 文字以内にしてください。(SONG_TEACH_TITLE_TOO_LONG)",
    needResearch: "教える前に、アクセスと権限で「調査記録」を許可してください。",
    needLearning: "教える前に、アクセスと権限で「確認済みの学習提案」を許可してください。",
    needEnrollment:
      "この会話は学習に登録されていません。学習を許可した新しい空の会話から教えてください。",
    needMemory:
      "「明示的な専門メモリ」がオフのため、事実の確認はできますが、許可するまで保存はできません。",
    limits: "1 回の指導から出る提案は最大 {{count}} 件です。",
    prepare: "指導リクエストを準備",
    prepared:
      "未送信の Amble 入力欄に指導リクエストを準備しました。内容を確認してそこから送信してください。提案は下の「確認済みの学習」に表示され、承認するまで何も変わりません。",
    failed:
      "指導リクエストを準備できませんでした。入力は残っています。(SONG_KNOWLEDGE_UNAVAILABLE)",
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
      "비밀번호, 키 또는 토큰이 포함된 것 같습니다. 삭제하고 대신 Bot이 어디에서 물어봐야 하는지 적어 주세요. (SONG_TEACH_SECRET)",
    tooLong: "가르치는 내용은 {{max}}자 이내로 작성하세요. (SONG_TEACH_TEXT_TOO_LONG)",
    titleTooLong: "이름은 {{max}}자 이내로 작성하세요. (SONG_TEACH_TITLE_TOO_LONG)",
    needResearch: "가르치기 전에 액세스 및 권한에서 '조사 기록'을 허용하세요.",
    needLearning: "가르치기 전에 액세스 및 권한에서 '검토된 학습 제안'을 허용하세요.",
    needEnrollment:
      "이 대화는 학습에 등록되어 있지 않습니다. 학습을 허용한 새 빈 대화에서 가르치세요.",
    needMemory:
      "'명시적 전문가 메모리'가 꺼져 있어 사실을 검토할 수는 있지만 허용하기 전에는 저장할 수 없습니다.",
    limits: "한 번 가르칠 때 제안은 최대 {{count}}개입니다.",
    prepare: "가르치기 요청 준비",
    prepared:
      "전송 전 Amble 입력란에 가르치기 요청을 준비했습니다. 거기서 검토하고 보내세요. 제안은 아래 '검토된 학습'에 나타나며 승인하기 전에는 아무것도 바뀌지 않습니다.",
    failed:
      "가르치기 요청을 준비하지 못했습니다. 입력한 내용은 그대로 있습니다. (SONG_KNOWLEDGE_UNAVAILABLE)",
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
      "Parece conter uma senha, chave ou token. Remova e diga onde o Bot deve pedir isso a você. (SONG_TEACH_SECRET)",
    tooLong: "Limite o ensinamento a {{max}} caracteres. (SONG_TEACH_TEXT_TOO_LONG)",
    titleTooLong: "Limite o nome a {{max}} caracteres. (SONG_TEACH_TITLE_TOO_LONG)",
    needResearch: "Permita Registros de pesquisa em Acesso e permissões antes de ensinar.",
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
      "Não foi possível preparar o pedido de ensino. Seu texto continua aqui. (SONG_KNOWLEDGE_UNAVAILABLE)",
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
      "Похоже, текст содержит пароль, ключ или токен. Удалите его и укажите, где Bot должен спросить его у вас. (SONG_TEACH_SECRET)",
    tooLong: "Уложитесь в {{max}} символов. (SONG_TEACH_TEXT_TOO_LONG)",
    titleTooLong: "Уложите название в {{max}} символов. (SONG_TEACH_TITLE_TOO_LONG)",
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
      "Не удалось подготовить запрос на обучение. Ваш текст сохранён. (SONG_KNOWLEDGE_UNAVAILABLE)",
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
      "Схоже, текст містить пароль, ключ або токен. Видаліть його й укажіть, де Bot має запитати його у вас. (SONG_TEACH_SECRET)",
    tooLong: "Вкладіться в {{max}} символів. (SONG_TEACH_TEXT_TOO_LONG)",
    titleTooLong: "Вкладіть назву в {{max}} символів. (SONG_TEACH_TITLE_TOO_LONG)",
    needResearch: "Перед навчанням дозвольте «Записи досліджень» у розділі «Доступ і дозволи».",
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
      "Не вдалося підготувати запит на навчання. Ваш текст збережено. (SONG_KNOWLEDGE_UNAVAILABLE)",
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
      "内容看起来包含密码、密钥或令牌。请删除,并改为说明 Bot 应在哪里向你索取。(SONG_TEACH_SECRET)",
    tooLong: "教学内容请控制在 {{max}} 个字符以内。(SONG_TEACH_TEXT_TOO_LONG)",
    titleTooLong: "名称请控制在 {{max}} 个字符以内。(SONG_TEACH_TITLE_TOO_LONG)",
    needResearch: "教学之前,请先在“访问和权限”中允许“研究记录”。",
    needLearning: "教学之前,请先在“访问和权限”中允许“已审阅的学习提案”。",
    needEnrollment: "此对话未加入学习。请在已允许学习的新空对话中进行教学。",
    needMemory: "“明确的专家记忆”已关闭,你可以审阅事实,但在允许之前无法保存。",
    limits: "每次教学最多产生 {{count}} 条提案。",
    prepare: "准备教学请求",
    prepared:
      "教学请求已准备在 Amble 尚未发送的输入框中。请在那里检查并发送。提案会显示在下方的“已审阅的学习”中,在你批准之前不会有任何改变。",
    failed: "无法准备教学请求。你输入的文字仍在这里。(SONG_KNOWLEDGE_UNAVAILABLE)",
    recStart: "记录我的步骤",
    recHint:
      "在你停止之前,记录你在此标签页中的点击和输入。密码、卡号、令牌等敏感字段绝不会被记录。在你于“教这个 Bot”中检查步骤并亲自发送之前,不会发送或学习任何内容。在检查文本中,你输入或选择的内容只显示为以字段名命名的占位符,绝不显示具体值。",
    recIndicator: "正在记录",
    recCount: "目前 {{count}} 个步骤",
    recStop: "停止记录",
    recFailed: "操作未成功。没有记录任何内容。({{code}})",
    recDone: "已记录 {{count}} 个步骤。打开“教这个 Bot”(知识,学习标签页)检查并发送给你的 Bot。",
    recDoneCut:
      "已记录 {{count}} 个步骤。记录已在上限处截断。打开“教这个 Bot”(知识,学习标签页)进行检查。",
    recDiscard: "放弃记录",
    recReady: "你在 Bot 的浏览器中记录了 {{count}} 个步骤。请检查并编辑,然后准备请求。",
    recUse: "使用我记录的步骤",
    recUsed: "已添加记录的步骤。准备请求前请检查。其中的页面文字不可信,也未被执行。",
  },
} as const;
