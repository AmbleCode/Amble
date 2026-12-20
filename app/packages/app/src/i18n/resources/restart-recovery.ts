// The notice shown after a computer restarted while chats were still working.
export const restartRecoveryResources = {
  en: {
    title: "Amble restarted while chats were working",
    body: "Amble closed unexpectedly while {{chats}} chat(s) were mid-task.",
    named: "Affected: {{titles}}.",
    others: "And {{more}} more.",
    preserved:
      "Saved chats, drafts and logs are preserved. Open an affected chat to check where it stopped.",
  },
  ar: {
    title: "أعاد Amble التشغيل أثناء عمل المحادثات",
    body: "أُغلق Amble بشكل غير متوقع أثناء عمل {{chats}} محادثة.",
    named: "المتأثرة: {{titles}}.",
    others: "و{{more}} أخرى.",
    preserved:
      "المحادثات والمسودات والسجلات المحفوظة باقية. افتح المحادثة المتأثرة لمعرفة مكان التوقف.",
  },
  es: {
    title: "Amble se reinició mientras había chats trabajando",
    body: "Amble se cerró inesperadamente mientras {{chats}} chat(s) estaban en curso.",
    named: "Afectados: {{titles}}.",
    others: "Y {{more}} más.",
    preserved:
      "Los chats, borradores y registros guardados se conservan. Abre un chat afectado para ver dónde se detuvo.",
  },
  fr: {
    title: "Amble a redémarré pendant que des chats travaillaient",
    body: "Amble s’est fermé inopinément alors que {{chats}} chat(s) étaient en cours.",
    named: "Concernés : {{titles}}.",
    others: "Et {{more}} de plus.",
    preserved:
      "Les chats, brouillons et journaux enregistrés sont conservés. Ouvrez un chat concerné pour voir où il s’est arrêté.",
  },
  ja: {
    title: "チャットの作業中に Amble が再起動しました",
    body: "{{chats}} 件のチャットが処理中に Amble が予期せず終了しました。",
    named: "影響: {{titles}}。",
    others: "ほか {{more}} 件。",
    preserved:
      "保存されたチャット、下書き、ログは残っています。影響を受けたチャットを開いて停止箇所を確認してください。",
  },
  ko: {
    title: "채팅이 작업 중일 때 Amble이 다시 시작되었습니다",
    body: "{{chats}}개의 채팅이 작업 중일 때 Amble이 예기치 않게 종료되었습니다.",
    named: "영향 받은 채팅: {{titles}}.",
    others: "그 외 {{more}}개.",
    preserved:
      "저장된 채팅, 초안, 로그는 보존됩니다. 영향을 받은 채팅을 열어 중단된 위치를 확인하세요.",
  },
  "pt-BR": {
    title: "O Amble reiniciou enquanto conversas estavam trabalhando",
    body: "O Amble fechou inesperadamente enquanto {{chats}} conversa(s) estavam em andamento.",
    named: "Afetadas: {{titles}}.",
    others: "E mais {{more}}.",
    preserved:
      "Conversas, rascunhos e registros salvos foram preservados. Abra uma conversa afetada para ver onde parou.",
  },
  ru: {
    title: "Amble перезапустился, пока чаты работали",
    body: "Amble неожиданно завершился, пока {{chats}} чат(ов) выполняли задачу.",
    named: "Затронутые: {{titles}}.",
    others: "И ещё {{more}}.",
    preserved:
      "Сохранённые чаты, черновики и журналы сохранены. Откройте затронутый чат, чтобы проверить, где он остановился.",
  },
  uk: {
    title: "Amble перезапустився, поки чати працювали",
    body: "Amble несподівано завершився, поки {{chats}} чат(ів) виконували завдання.",
    named: "Зачеплені: {{titles}}.",
    others: "І ще {{more}}.",
    preserved:
      "Збережені чати, чернетки та журнали збережено. Відкрийте зачеплений чат, щоб перевірити, де він зупинився.",
  },
  "zh-CN": {
    title: "聊天仍在工作时 Amble 重启了",
    body: "当 {{chats}} 个聊天正在执行任务时，Amble 意外关闭了。",
    named: "受影响：{{titles}}。",
    others: "另有 {{more}} 个。",
    preserved: "已保存的聊天、草稿和日志均已保留。打开受影响的聊天以查看它停在哪里。",
  },
} as const;
