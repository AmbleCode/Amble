/**
 * "Learn from my chats": the per-Bot switch for the scheduled learning analyst, every supported
 * locale. Bot stays "Bot" in every language. Stage 4 slice 2 (ADR-0164).
 */
export const botsLearningResources = {
  en: {
    switch: "Learn from my chats",
    hint: "Off by default. When on, a separate learning conversation runs on the schedule below and proposes memories and skills for you to review under Reviewed learning. It never approves anything itself.",
    needsSetup:
      "To turn this on, choose a learning conversation and a schedule below, then save the setup.",
    confirmTitle: "Learn from my chats?",
    confirmMessage:
      "On its schedule, a separate learning conversation reads the research notes you archived for this Bot and proposes memories and skills. You approve or dismiss each one. Nothing changes without your approval.",
    confirmOn: "Turn on",
    failed: "Couldn't change the learning schedule. Nothing was changed.",
  },
  ar: {
    switch: "التعلّم من محادثاتي",
    hint: "متوقف افتراضيًا. عند التشغيل، تعمل محادثة تعلّم منفصلة وفق الجدول أدناه وتقترح ذكريات ومهارات لتراجعها ضمن «التعلّم المُراجَع». ولا توافق على أي شيء بنفسها.",
    needsSetup:
      "لتشغيل هذا الخيار، اختر محادثة تعلّم وجدولًا أدناه ثم احفظ الإعداد.",
    confirmTitle: "التعلّم من محادثاتي؟",
    confirmMessage:
      "وفق جدولها، تقرأ محادثة تعلّم منفصلة ملاحظات البحث التي أرشفتها لهذا Bot وتقترح ذكريات ومهارات. توافق على كل اقتراح أو ترفضه. لا يتغيّر شيء دون موافقتك.",
    confirmOn: "تشغيل",
    failed: "تعذّر تغيير جدول التعلّم. لم يتغيّر شيء.",
  },
  es: {
    switch: "Aprender de mis chats",
    hint: "Desactivado por defecto. Si lo activas, una conversación de aprendizaje independiente se ejecuta según el horario de abajo y propone recuerdos y habilidades para que los revises en Aprendizaje revisado. Nunca aprueba nada por sí misma.",
    needsSetup:
      "Para activarlo, elige una conversación de aprendizaje y un horario abajo y guarda la configuración.",
    confirmTitle: "¿Aprender de mis chats?",
    confirmMessage:
      "Según su horario, una conversación de aprendizaje independiente lee las notas de investigación que archivaste para este Bot y propone recuerdos y habilidades. Tú apruebas o descartas cada una. Nada cambia sin tu aprobación.",
    confirmOn: "Activar",
    failed: "No se pudo cambiar el horario de aprendizaje. No se cambió nada.",
  },
  fr: {
    switch: "Apprendre de mes conversations",
    hint: "Désactivé par défaut. Une fois activé, une conversation d'apprentissage distincte s'exécute selon le planning ci-dessous et propose des souvenirs et des compétences à examiner dans Apprentissage examiné. Elle n'approuve jamais rien elle-même.",
    needsSetup:
      "Pour l'activer, choisissez une conversation d'apprentissage et un planning ci-dessous, puis enregistrez la configuration.",
    confirmTitle: "Apprendre de mes conversations ?",
    confirmMessage:
      "Selon son planning, une conversation d'apprentissage distincte lit les notes de recherche que vous avez archivées pour ce Bot et propose des souvenirs et des compétences. Vous approuvez ou écartez chacune. Rien ne change sans votre approbation.",
    confirmOn: "Activer",
    failed:
      "Impossible de modifier le planning d'apprentissage. Rien n'a été modifié.",
  },
  ja: {
    switch: "チャットから学習する",
    hint: "初期設定ではオフです。オンにすると、別の学習用の会話が下のスケジュールで実行され、「レビュー済みの学習」で確認できる記憶とスキルを提案します。自分で承認することはありません。",
    needsSetup:
      "オンにするには、下で学習用の会話とスケジュールを選び、設定を保存してください。",
    confirmTitle: "チャットから学習しますか?",
    confirmMessage:
      "スケジュールに従い、別の学習用の会話がこの Bot のために保存した調査メモを読み、記憶とスキルを提案します。承認または却下はあなたが行います。承認なしでは何も変わりません。",
    confirmOn: "オンにする",
    failed: "学習スケジュールを変更できませんでした。何も変更されていません。",
  },
  ko: {
    switch: "내 채팅에서 학습",
    hint: "기본값은 꺼짐입니다. 켜면 별도의 학습 대화가 아래 일정에 따라 실행되어 '검토된 학습'에서 확인할 수 있는 기억과 스킬을 제안합니다. 스스로 승인하는 일은 없습니다.",
    needsSetup: "켜려면 아래에서 학습 대화와 일정을 고른 뒤 설정을 저장하세요.",
    confirmTitle: "내 채팅에서 학습할까요?",
    confirmMessage:
      "일정에 따라 별도의 학습 대화가 이 Bot을 위해 보관한 조사 메모를 읽고 기억과 스킬을 제안합니다. 각 항목은 직접 승인하거나 무시합니다. 승인 없이는 아무것도 바뀌지 않습니다.",
    confirmOn: "켜기",
    failed: "학습 일정을 변경하지 못했습니다. 아무것도 바뀌지 않았습니다.",
  },
  "pt-BR": {
    switch: "Aprender com meus chats",
    hint: "Desativado por padrão. Quando ativado, uma conversa de aprendizado separada roda no horário abaixo e propõe memórias e habilidades para você revisar em Aprendizado revisado. Ela nunca aprova nada sozinha.",
    needsSetup:
      "Para ativar, escolha uma conversa de aprendizado e um horário abaixo e salve a configuração.",
    confirmTitle: "Aprender com meus chats?",
    confirmMessage:
      "No horário definido, uma conversa de aprendizado separada lê as notas de pesquisa que você arquivou para este Bot e propõe memórias e habilidades. Você aprova ou dispensa cada uma. Nada muda sem a sua aprovação.",
    confirmOn: "Ativar",
    failed:
      "Não foi possível alterar o horário de aprendizado. Nada foi alterado.",
  },
  ru: {
    switch: "Учиться на моих чатах",
    hint: "По умолчанию выключено. Когда включено, отдельная обучающая беседа запускается по расписанию ниже и предлагает воспоминания и навыки, которые вы проверяете в разделе «Проверенное обучение». Сама она ничего не одобряет.",
    needsSetup:
      "Чтобы включить, выберите ниже обучающую беседу и расписание и сохраните настройку.",
    confirmTitle: "Учиться на моих чатах?",
    confirmMessage:
      "По расписанию отдельная обучающая беседа читает заметки исследований, которые вы архивировали для этого Bot, и предлагает воспоминания и навыки. Каждое предложение вы одобряете или отклоняете. Без вашего одобрения ничего не меняется.",
    confirmOn: "Включить",
    failed: "Не удалось изменить расписание обучения. Ничего не изменено.",
  },
  uk: {
    switch: "Вчитися з моїх чатів",
    hint: "За замовчуванням вимкнено. Коли ввімкнено, окрема навчальна розмова запускається за розкладом нижче та пропонує спогади й навички, які ви перевіряєте в розділі «Перевірене навчання». Сама вона нічого не схвалює.",
    needsSetup:
      "Щоб увімкнути, виберіть нижче навчальну розмову та розклад і збережіть налаштування.",
    confirmTitle: "Вчитися з моїх чатів?",
    confirmMessage:
      "За розкладом окрема навчальна розмова читає нотатки досліджень, які ви архівували для цього Bot, і пропонує спогади й навички. Кожну пропозицію ви схвалюєте або відхиляєте. Без вашого схвалення нічого не змінюється.",
    confirmOn: "Увімкнути",
    failed: "Не вдалося змінити розклад навчання. Нічого не змінено.",
  },
  "zh-CN": {
    switch: "从我的聊天中学习",
    hint: "默认关闭。开启后,一个独立的学习对话会按下方日程运行,并提出记忆和技能供你在“已审核的学习”中查看。它自己绝不会批准任何内容。",
    needsSetup: "要开启,请先在下方选择学习对话和日程,然后保存设置。",
    confirmTitle: "从我的聊天中学习?",
    confirmMessage:
      "按日程,一个独立的学习对话会读取你为这个 Bot 归档的研究笔记,并提出记忆和技能。每一项都由你批准或忽略。未经你批准,不会有任何改变。",
    confirmOn: "开启",
    failed: "无法更改学习日程。没有任何改变。",
  },
  de: {
    switch: "Lernen Sie aus meinen Chats",
    hint: "Standardmäßig deaktiviert. Wenn diese Option aktiviert ist, läuft ein separates Lerngespräch nach dem unten stehenden Zeitplan und schlägt Ihnen Erinnerungen und Fähigkeiten vor, die Sie unter „Überprüftes Lernen“ überprüfen können. Es genehmigt nie selbst etwas.",
    needsSetup:
      "Um dies zu aktivieren, wählen Sie unten ein Lerngespräch und einen Zeitplan aus und speichern Sie dann die Einrichtung.",
    confirmTitle: "Aus meinen Chats lernen?",
    confirmMessage:
      "Ein separates Lerngespräch liest nach seinem Zeitplan die Forschungsnotizen, die Sie hierfür archiviert haben Bot und schlägt Erinnerungen und Fähigkeiten vor. Sie genehmigen oder lehnen jedes einzelne ab. Ohne Ihre Zustimmung ändert sich nichts.",
    confirmOn: "Einschalten",
    failed:
      "Der Lernplan konnte nicht geändert werden. Es wurde nichts geändert.",
  },
  id: {
    switch: "Belajar dari obrolan saya",
    hint: "Mati secara default. Jika aktif, percakapan pembelajaran terpisah berjalan sesuai jadwal di bawah ini dan mengusulkan kenangan dan keterampilan untuk Anda tinjau di bagian Pembelajaran yang ditinjau. Ia sendiri tidak pernah menyetujui apa pun.",
    needsSetup:
      "Untuk mengaktifkannya, pilih percakapan pembelajaran dan jadwal di bawah, lalu simpan pengaturannya.",
    confirmTitle: "Belajar dari obrolan saya?",
    confirmMessage:
      "Pada jadwalnya, percakapan pembelajaran terpisah membacakan catatan penelitian yang Anda arsipkan untuk ini Bot dan mengusulkan kenangan dan keterampilan. Anda menyetujui atau menolak masing-masing. Tidak ada yang berubah tanpa persetujuan Anda.",
    confirmOn: "Nyalakan",
    failed: "Tidak dapat mengubah jadwal pembelajaran. Tidak ada yang berubah.",
  },
  it: {
    switch: "Impara dalle mie chat",
    hint: "Disattivato per impostazione predefinita. Quando è attivo, viene eseguita una conversazione di apprendimento separata secondo il programma riportato di seguito e propone ricordi e competenze da rivedere in Apprendimento rivisto. Non approva mai nulla da solo.",
    needsSetup:
      "Per attivarla, scegli una conversazione di apprendimento e un programma di seguito, quindi salva la configurazione.",
    confirmTitle: "Imparare dalle mie chat?",
    confirmMessage:
      "Nel suo programma, una conversazione di apprendimento separata legge gli appunti di ricerca che hai archiviato per questo Bot e propone ricordi e abilità. Approvi o respingi ognuno di essi. Niente cambia senza la tua approvazione.",
    confirmOn: "Attiva",
    failed:
      "Impossibile modificare il programma di apprendimento. Niente è stato cambiato.",
  },
  pl: {
    switch: "Ucz się z moich czatów",
    hint: "Domyślnie wyłączone. Gdy ta opcja jest włączona, uruchamiana jest oddzielna rozmowa edukacyjna według poniższego harmonogramu, w której proponowane są wspomnienia i umiejętności do przejrzenia w sekcji Recenzja nauki. Nigdy niczego sama nie aprobuje.",
    needsSetup:
      "Aby włączyć tę opcję, wybierz poniżej rozmowę szkoleniową i harmonogram, a następnie zapisz konfigurację.",
    confirmTitle: "Uczysz się z moich czatów?",
    confirmMessage:
      "W swoim harmonogramie oddzielna rozmowa edukacyjna zawiera notatki z badań, które zarchiwizowałeś w tym celu Bot, oraz proponuje wspomnienia i umiejętności. Zatwierdzasz lub odrzucasz każdy z nich. Nic się nie zmieni bez Twojej zgody.",
    confirmOn: "Włącz",
    failed:
      "Nie udało się zmienić harmonogramu zajęć. Nic nie zostało zmienione.",
  },
  tr: {
    switch: "Sohbetlerimden öğrenin",
    hint: "Varsayılan olarak kapalıdır. Açıldığında, aşağıdaki programa göre ayrı bir öğrenme görüşmesi yürütülür ve Gözden Geçirilen öğrenim altında gözden geçirmeniz için anılar ve beceriler önerilir. Hiçbir zaman hiçbir şeyi kendisi onaylamaz.",
    needsSetup:
      "Bunu açmak için aşağıdan bir öğrenme görüşmesi ve program seçin, ardından kurulumu kaydedin.",
    confirmTitle: "Sohbetlerimden mi öğreneceksin?",
    confirmMessage:
      "Programına göre, ayrı bir öğrenme sohbeti bunun için arşivlediğiniz araştırma notlarını okur Bot ve anılar ve beceriler önerir. Her birini onaylıyor veya reddediyorsunuz. Onayınız olmadan hiçbir şey değişmez.",
    confirmOn: "Aç",
    failed: "Öğrenme planı değiştirilemedi. Hiçbir şey değişmedi.",
  },
  "zh-TW": {
    switch: "從我的聊天中學習",
    hint: "預設關閉。啟用後，將按照下面的時間表進行單獨的學習對話，並提出記憶和技能供您在「已複習的學習」下複習。它本身從不批准任何事情。",
    needsSetup: "若要開啟此功能，請選擇下方的學習對話和時間表，然後儲存設定。",
    confirmTitle: "從我的聊天中學習？",
    confirmMessage:
      "在其日程安排中，一個單獨的學習對話會閱讀您為此Bot存檔的研究筆記，並提出記憶和技能。您批准或駁回每一項。未經您的批准，任何事情都不會改變。",
    confirmOn: "開啟",
    failed: "無法更改學習計劃。一切都沒有改變。",
  },
};
