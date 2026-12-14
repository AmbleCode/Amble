/**
 * Free remote viewing time used up: the message shown when starting or keeping an app
 * preview or remote desktop is refused for that reason, for every supported locale.
 * `{{date}}` is a UTC reset date and `{{code}}` is the real diagnostic code.
 */
export const remoteViewingAllowanceResources = {
  en: {
    desktopOffNetwork:
      "Remote desktop away from your local network is available on Amble Premium and above. Connect from the same network, or upgrade the computer’s plan.",
    desktopOffNetworkWithoutPurchases:
      "Remote desktop away from your local network is not available on this computer’s plan. You can still connect over the local network.",
    localOnlyTitle: "Remote viewing is on Premium and above",
    localOnlyBody:
      "Remote viewing away from your local network is available on Amble Premium and above. The local network still works. Connect from the same network, or upgrade the computer’s plan.",
    localOnlyBodyWithoutPurchases:
      "Remote viewing away from your local network is not available on this computer’s plan. The local network still works.",
    unavailableWithoutPurchases:
      "Remote viewing is unavailable. Check the computer’s sign-in and remaining allowance, or connect over the local network.",
    exhaustedWithoutPurchases:
      "Remote viewing time for this computer’s account is used up for this month. You can still connect over the local network.",
    exhaustedWithoutPurchasesReset:
      "Remote viewing time for this computer’s account is used up for this month. It resets {{date}}. You can still connect over the local network.",
    exhaustedTitle: "Remote viewing time used up",
    exhaustedBody:
      "You have used your 30 minutes of remote viewing for this month. Upgrade to Premium to continue.",
    exhaustedBodyReset:
      "You have used your 30 minutes of remote viewing for this month. It resets {{date}}, or upgrade to Premium to continue.",
    ownerBody:
      "Remote viewing time for this computer’s account is used up for this month. The account owner can upgrade to Premium to continue.",
    hoursUsedTitle: "Monthly remote viewing used up",
    hoursUsedBody:
      "You have used this month's remote viewing hours on your plan. The local network still works.",
    hoursUsedBodyReset:
      "You have used this month's remote viewing hours on your plan. They reset {{date}}. The local network still works.",
    probableTitle: "Remote viewing unavailable",
    probableBody:
      "This computer’s account may be out of its 30 free minutes of remote viewing this month, or signed out of Amble. The account owner can upgrade to Premium to continue.",
    upgrade: "Upgrade to Premium",
    dismiss: "Dismiss",
    code: "Code: {{code}}",
    selfConnect: "Set up your own connection",
    selfConnectAccessibility: "Read how to connect without Amble's relay",
  },
  ar: {
    desktopOffNetwork:
      "سطح المكتب البعيد خارج شبكتك المحلية متاح في Amble Premium وما فوقها. اتصل من الشبكة نفسها، أو قم بترقية خطة الكمبيوتر.",
    desktopOffNetworkWithoutPurchases:
      "سطح المكتب البعيد خارج شبكتك المحلية غير متاح في خطة هذا الكمبيوتر. لا يزال بإمكانك الاتصال عبر الشبكة المحلية.",
    localOnlyTitle: "المشاهدة عن بُعد متاحة في Premium وما فوقها",
    localOnlyBody:
      "المشاهدة عن بُعد خارج شبكتك المحلية متاحة في Amble Premium وما فوقها. لا تزال الشبكة المحلية تعمل. اتصل من الشبكة نفسها، أو قم بترقية خطة الكمبيوتر.",
    localOnlyBodyWithoutPurchases:
      "المشاهدة عن بُعد خارج شبكتك المحلية غير متاحة في خطة هذا الكمبيوتر. لا تزال الشبكة المحلية تعمل.",
    unavailableWithoutPurchases:
      "المشاهدة عن بُعد غير متاحة. تحقق من تسجيل الدخول والوقت المتبقي على الكمبيوتر، أو اتصل عبر الشبكة المحلية.",
    exhaustedWithoutPurchases:
      "استُنفد وقت المشاهدة عن بُعد لحساب هذا الكمبيوتر لهذا الشهر. لا يزال بإمكانك الاتصال عبر الشبكة المحلية.",
    exhaustedWithoutPurchasesReset:
      "استُنفد وقت المشاهدة عن بُعد لحساب هذا الكمبيوتر لهذا الشهر. يتجدد في {{date}}. لا يزال بإمكانك الاتصال عبر الشبكة المحلية.",
    exhaustedTitle: "انتهى وقت المشاهدة عن بُعد",
    exhaustedBody:
      "لقد استخدمت 30 دقيقة من المشاهدة عن بُعد لهذا الشهر. قم بالترقية إلى Premium للمتابعة.",
    exhaustedBodyReset:
      "لقد استخدمت 30 دقيقة من المشاهدة عن بُعد لهذا الشهر. يتجدد الوقت في {{date}}، أو قم بالترقية إلى Premium للمتابعة.",
    ownerBody:
      "انتهى وقت المشاهدة عن بُعد لحساب هذا الكمبيوتر لهذا الشهر. يمكن لمالك الحساب الترقية إلى Premium للمتابعة.",
    hoursUsedTitle: "استُنفدت ساعات المشاهدة عن بُعد لهذا الشهر",
    hoursUsedBody:
      "لقد استخدمت ساعات المشاهدة عن بُعد المتاحة في خطتك لهذا الشهر. لا تزال الشبكة المحلية تعمل.",
    hoursUsedBodyReset:
      "لقد استخدمت ساعات المشاهدة عن بُعد المتاحة في خطتك لهذا الشهر. تتجدد في {{date}}. لا تزال الشبكة المحلية تعمل.",
    probableTitle: "المشاهدة عن بُعد غير متاحة",
    probableBody:
      "ربما استنفد حساب هذا الكمبيوتر الدقائق الثلاثين المجانية للمشاهدة عن بُعد هذا الشهر، أو أنه غير مسجّل الدخول إلى Amble. يمكن لمالك الحساب الترقية إلى Premium للمتابعة.",
    upgrade: "الترقية إلى Premium",
    dismiss: "إغلاق",
    code: "الرمز: {{code}}",
    selfConnect: "أعدّ اتصالك الخاص",
    selfConnectAccessibility: "اقرأ كيفية الاتصال دون ترحيل Amble",
  },
  es: {
    desktopOffNetwork:
      "El escritorio remoto fuera de tu red local está disponible en Amble Premium y superiores. Conéctate desde la misma red o mejora el plan del ordenador.",
    desktopOffNetworkWithoutPurchases:
      "El escritorio remoto fuera de tu red local no está disponible en el plan de este ordenador. Puedes seguir conectándote por la red local.",
    localOnlyTitle: "La visualización remota está en Premium y superiores",
    localOnlyBody:
      "La visualización remota fuera de tu red local está disponible en Amble Premium y superiores. La red local sigue funcionando. Conéctate desde la misma red o mejora el plan del ordenador.",
    localOnlyBodyWithoutPurchases:
      "La visualización remota fuera de tu red local no está disponible en el plan de este ordenador. La red local sigue funcionando.",
    unavailableWithoutPurchases:
      "La visualización remota no está disponible. Comprueba el inicio de sesión y el tiempo restante del ordenador, o conéctate por la red local.",
    exhaustedWithoutPurchases:
      "Se agotó el tiempo de visualización remota de la cuenta de este ordenador para este mes. Puedes seguir conectándote por la red local.",
    exhaustedWithoutPurchasesReset:
      "Se agotó el tiempo de visualización remota de la cuenta de este ordenador para este mes. Se restablece el {{date}}. Puedes seguir conectándote por la red local.",
    exhaustedTitle: "Se agotó el tiempo de visualización remota",
    exhaustedBody:
      "Has usado tus 30 minutos de visualización remota de este mes. Mejora a Premium para continuar.",
    exhaustedBodyReset:
      "Has usado tus 30 minutos de visualización remota de este mes. Se restablece el {{date}}, o mejora a Premium para continuar.",
    ownerBody:
      "El tiempo de visualización remota de la cuenta de este ordenador se agotó este mes. El propietario de la cuenta puede mejorar a Premium para continuar.",
    hoursUsedTitle: "Horas de visualización remota agotadas este mes",
    hoursUsedBody:
      "Has usado las horas de visualización remota de tu plan de este mes. La red local sigue funcionando.",
    hoursUsedBodyReset:
      "Has usado las horas de visualización remota de tu plan de este mes. Se restablecen el {{date}}. La red local sigue funcionando.",
    probableTitle: "Visualización remota no disponible",
    probableBody:
      "Es posible que la cuenta de este ordenador haya agotado sus 30 minutos gratuitos de visualización remota este mes, o que no haya iniciado sesión en Amble. El propietario de la cuenta puede mejorar a Premium para continuar.",
    upgrade: "Mejorar a Premium",
    dismiss: "Cerrar",
    code: "Código: {{code}}",
    selfConnect: "Configura tu propia conexión",
    selfConnectAccessibility: "Lee cómo conectarte sin el relé de Amble",
  },
  fr: {
    desktopOffNetwork:
      "Le bureau à distance hors de votre réseau local est disponible avec Amble Premium et les offres supérieures. Connectez-vous depuis le même réseau ou passez à une offre supérieure sur l’ordinateur.",
    desktopOffNetworkWithoutPurchases:
      "Le bureau à distance hors de votre réseau local n’est pas disponible avec l’offre de cet ordinateur. Vous pouvez toujours vous connecter via le réseau local.",
    localOnlyTitle:
      "La visualisation à distance est réservée à Premium et au-dessus",
    localOnlyBody:
      "La visualisation à distance hors de votre réseau local est disponible avec Amble Premium et les offres supérieures. Le réseau local fonctionne toujours. Connectez-vous depuis le même réseau, ou faites évoluer l’offre de l’ordinateur.",
    localOnlyBodyWithoutPurchases:
      "La visualisation à distance hors de votre réseau local n’est pas disponible avec l’offre de cet ordinateur. Le réseau local fonctionne toujours.",
    unavailableWithoutPurchases:
      "La visualisation à distance est indisponible. Vérifiez la connexion au compte et le temps restant sur cet ordinateur, ou connectez-vous via le réseau local.",
    exhaustedWithoutPurchases:
      "Le temps de visualisation à distance du compte de cet ordinateur est épuisé pour ce mois. Vous pouvez toujours vous connecter via le réseau local.",
    exhaustedWithoutPurchasesReset:
      "Le temps de visualisation à distance du compte de cet ordinateur est épuisé pour ce mois. Il sera réinitialisé le {{date}}. Vous pouvez toujours vous connecter via le réseau local.",
    exhaustedTitle: "Temps de visualisation à distance épuisé",
    exhaustedBody:
      "Vous avez utilisé vos 30 minutes de visualisation à distance ce mois-ci. Passez à Premium pour continuer.",
    exhaustedBodyReset:
      "Vous avez utilisé vos 30 minutes de visualisation à distance ce mois-ci. Le temps est réinitialisé le {{date}}, ou passez à Premium pour continuer.",
    ownerBody:
      "Le temps de visualisation à distance du compte de cet ordinateur est épuisé pour ce mois. Le propriétaire du compte peut passer à Premium pour continuer.",
    hoursUsedTitle: "Heures de visualisation à distance épuisées ce mois-ci",
    hoursUsedBody:
      "Vous avez utilisé les heures de visualisation à distance de votre forfait pour ce mois-ci. Le réseau local fonctionne toujours.",
    hoursUsedBodyReset:
      "Vous avez utilisé les heures de visualisation à distance de votre forfait pour ce mois-ci. Elles sont réinitialisées le {{date}}. Le réseau local fonctionne toujours.",
    probableTitle: "Visualisation à distance indisponible",
    probableBody:
      "Le compte de cet ordinateur a peut-être épuisé ses 30 minutes gratuites de visualisation à distance ce mois-ci, ou n’est pas connecté à Amble. Le propriétaire du compte peut passer à Premium pour continuer.",
    upgrade: "Passer à Premium",
    dismiss: "Fermer",
    code: "Code : {{code}}",
    selfConnect: "Configurer votre propre connexion",
    selfConnectAccessibility:
      "Lire comment se connecter sans le relais d’Amble",
  },
  ja: {
    desktopOffNetwork:
      "ローカルネットワーク外でのリモートデスクトップは、Amble Premium以上でご利用いただけます。同じネットワークから接続するか、コンピュータのプランをアップグレードしてください。",
    desktopOffNetworkWithoutPurchases:
      "ローカルネットワーク外でのリモートデスクトップは、このコンピュータのプランではご利用いただけません。ローカルネットワーク経由では引き続き接続できます。",
    localOnlyTitle: "リモート表示は Premium 以上で利用できます",
    localOnlyBody:
      "ローカルネットワーク外でのリモート表示は Amble Premium 以上で利用できます。ローカルネットワークは引き続き利用できます。同じネットワークから接続するか、コンピューターのプランをアップグレードしてください。",
    localOnlyBodyWithoutPurchases:
      "ローカルネットワーク外でのリモート表示は、このコンピューターのプランでは利用できません。ローカルネットワークは引き続き利用できます。",
    unavailableWithoutPurchases:
      "リモート表示は利用できません。コンピュータのサインインと残り時間を確認するか、ローカルネットワーク経由で接続してください。",
    exhaustedWithoutPurchases:
      "このコンピュータのアカウントの今月のリモート表示時間を使い切りました。ローカルネットワーク経由では引き続き接続できます。",
    exhaustedWithoutPurchasesReset:
      "このコンピュータのアカウントの今月のリモート表示時間を使い切りました。{{date}}にリセットされます。ローカルネットワーク経由では引き続き接続できます。",
    exhaustedTitle: "リモート表示の時間を使い切りました",
    exhaustedBody:
      "今月のリモート表示の30分を使い切りました。続けるにはPremiumにアップグレードしてください。",
    exhaustedBodyReset:
      "今月のリモート表示の30分を使い切りました。{{date}}にリセットされます。続けるにはPremiumにアップグレードしてください。",
    ownerBody:
      "このコンピュータのアカウントの今月のリモート表示時間を使い切りました。続けるには、アカウントの所有者がPremiumにアップグレードしてください。",
    hoursUsedTitle: "今月のリモート表示時間を使い切りました",
    hoursUsedBody:
      "今月分のプランのリモート表示時間を使い切りました。ローカルネットワークは引き続き利用できます。",
    hoursUsedBodyReset:
      "今月分のプランのリモート表示時間を使い切りました。{{date}} にリセットされます。ローカルネットワークは引き続き利用できます。",
    probableTitle: "リモート表示を利用できません",
    probableBody:
      "このコンピュータのアカウントは、今月の無料リモート表示30分を使い切ったか、Ambleにサインインしていない可能性があります。続けるには、アカウントの所有者がPremiumにアップグレードしてください。",
    upgrade: "Premiumにアップグレード",
    dismiss: "閉じる",
    code: "コード: {{code}}",
    selfConnect: "自分で接続を設定する",
    selfConnectAccessibility: "Amble のリレーを使わずに接続する方法を読む",
  },
  ko: {
    desktopOffNetwork:
      "로컬 네트워크 밖에서의 원격 데스크톱은 Amble Premium 이상에서 사용할 수 있습니다. 같은 네트워크에서 연결하거나 컴퓨터의 요금제를 업그레이드하세요.",
    desktopOffNetworkWithoutPurchases:
      "로컬 네트워크 밖에서의 원격 데스크톱은 이 컴퓨터의 요금제에서 사용할 수 없습니다. 로컬 네트워크로는 계속 연결할 수 있습니다.",
    localOnlyTitle: "원격 보기는 Premium 이상에서 사용할 수 있습니다",
    localOnlyBody:
      "로컬 네트워크 밖에서의 원격 보기는 Amble Premium 이상에서 사용할 수 있습니다. 로컬 네트워크는 계속 사용할 수 있습니다. 같은 네트워크에서 연결하거나 컴퓨터의 요금제를 업그레이드하세요.",
    localOnlyBodyWithoutPurchases:
      "로컬 네트워크 밖에서의 원격 보기는 이 컴퓨터의 요금제에서 사용할 수 없습니다. 로컬 네트워크는 계속 사용할 수 있습니다.",
    unavailableWithoutPurchases:
      "원격 보기를 사용할 수 없습니다. 컴퓨터의 로그인 상태와 남은 시간을 확인하거나 로컬 네트워크로 연결하세요.",
    exhaustedWithoutPurchases:
      "이 컴퓨터 계정의 이번 달 원격 보기 시간을 모두 사용했습니다. 로컬 네트워크로는 계속 연결할 수 있습니다.",
    exhaustedWithoutPurchasesReset:
      "이 컴퓨터 계정의 이번 달 원격 보기 시간을 모두 사용했습니다. {{date}}에 초기화됩니다. 로컬 네트워크로는 계속 연결할 수 있습니다.",
    exhaustedTitle: "원격 보기 시간을 모두 사용했습니다",
    exhaustedBody:
      "이번 달 원격 보기 30분을 모두 사용했습니다. 계속하려면 Premium로 업그레이드하세요.",
    exhaustedBodyReset:
      "이번 달 원격 보기 30분을 모두 사용했습니다. {{date}}에 초기화되며, 계속하려면 Premium로 업그레이드하세요.",
    ownerBody:
      "이 컴퓨터 계정의 이번 달 원격 보기 시간을 모두 사용했습니다. 계속하려면 계정 소유자가 Premium로 업그레이드할 수 있습니다.",
    hoursUsedTitle: "이번 달 원격 보기 시간을 모두 사용했습니다",
    hoursUsedBody:
      "이번 달 요금제의 원격 보기 시간을 모두 사용했습니다. 로컬 네트워크는 계속 사용할 수 있습니다.",
    hoursUsedBodyReset:
      "이번 달 요금제의 원격 보기 시간을 모두 사용했습니다. {{date}}에 초기화됩니다. 로컬 네트워크는 계속 사용할 수 있습니다.",
    probableTitle: "원격 보기를 사용할 수 없습니다",
    probableBody:
      "이 컴퓨터의 계정이 이번 달 무료 원격 보기 30분을 모두 사용했거나 Amble에 로그인되어 있지 않을 수 있습니다. 계속하려면 계정 소유자가 Premium로 업그레이드할 수 있습니다.",
    upgrade: "Premium로 업그레이드",
    dismiss: "닫기",
    code: "코드: {{code}}",
    selfConnect: "직접 연결 설정하기",
    selfConnectAccessibility: "Amble 릴레이 없이 연결하는 방법 읽기",
  },
  "pt-BR": {
    desktopOffNetwork:
      "A área de trabalho remota fora da sua rede local está disponível no Amble Premium e superiores. Conecte-se pela mesma rede ou faça upgrade do plano do computador.",
    desktopOffNetworkWithoutPurchases:
      "A área de trabalho remota fora da sua rede local não está disponível no plano deste computador. Você ainda pode se conectar pela rede local.",
    localOnlyTitle: "A visualização remota está no Premium e acima",
    localOnlyBody:
      "A visualização remota fora da sua rede local está disponível no Amble Premium e acima. A rede local continua funcionando. Conecte-se pela mesma rede ou faça upgrade do plano do computador.",
    localOnlyBodyWithoutPurchases:
      "A visualização remota fora da sua rede local não está disponível no plano deste computador. A rede local continua funcionando.",
    unavailableWithoutPurchases:
      "A visualização remota está indisponível. Verifique o login e o tempo restante no computador ou conecte-se pela rede local.",
    exhaustedWithoutPurchases:
      "O tempo de visualização remota da conta deste computador acabou neste mês. Você ainda pode se conectar pela rede local.",
    exhaustedWithoutPurchasesReset:
      "O tempo de visualização remota da conta deste computador acabou neste mês. Ele será redefinido em {{date}}. Você ainda pode se conectar pela rede local.",
    exhaustedTitle: "Tempo de visualização remota esgotado",
    exhaustedBody:
      "Você usou seus 30 minutos de visualização remota deste mês. Faça upgrade para o Premium para continuar.",
    exhaustedBodyReset:
      "Você usou seus 30 minutos de visualização remota deste mês. O tempo é renovado em {{date}}, ou faça upgrade para o Premium para continuar.",
    ownerBody:
      "O tempo de visualização remota da conta deste computador esgotou neste mês. O proprietário da conta pode fazer upgrade para o Premium para continuar.",
    hoursUsedTitle: "Horas de visualização remota esgotadas neste mês",
    hoursUsedBody:
      "Você usou as horas de visualização remota do seu plano neste mês. A rede local continua funcionando.",
    hoursUsedBodyReset:
      "Você usou as horas de visualização remota do seu plano neste mês. Elas são renovadas em {{date}}. A rede local continua funcionando.",
    probableTitle: "Visualização remota indisponível",
    probableBody:
      "A conta deste computador pode ter esgotado os 30 minutos gratuitos de visualização remota deste mês ou não estar conectada ao Amble. O proprietário da conta pode fazer upgrade para o Premium para continuar.",
    upgrade: "Fazer upgrade para o Premium",
    dismiss: "Dispensar",
    code: "Código: {{code}}",
    selfConnect: "Configure sua própria conexão",
    selfConnectAccessibility: "Leia como se conectar sem o relay do Amble",
  },
  ru: {
    desktopOffNetwork:
      "Удалённый рабочий стол вне вашей локальной сети доступен в Amble Premium и выше. Подключитесь из той же сети или повысьте тариф компьютера.",
    desktopOffNetworkWithoutPurchases:
      "Удалённый рабочий стол вне вашей локальной сети недоступен на тарифе этого компьютера. Вы по-прежнему можете подключаться по локальной сети.",
    localOnlyTitle: "Удалённый просмотр доступен в Premium и выше",
    localOnlyBody:
      "Удалённый просмотр вне локальной сети доступен в Amble Premium и выше. Локальная сеть по-прежнему работает. Подключитесь из той же сети или повысьте тариф компьютера.",
    localOnlyBodyWithoutPurchases:
      "Удалённый просмотр вне локальной сети недоступен на тарифе этого компьютера. Локальная сеть по-прежнему работает.",
    unavailableWithoutPurchases:
      "Удалённый просмотр недоступен. Проверьте вход в аккаунт и оставшееся время на компьютере или подключитесь по локальной сети.",
    exhaustedWithoutPurchases:
      "Время удалённого просмотра для аккаунта этого компьютера в этом месяце израсходовано. Вы по-прежнему можете подключаться по локальной сети.",
    exhaustedWithoutPurchasesReset:
      "Время удалённого просмотра для аккаунта этого компьютера в этом месяце израсходовано. Оно обновится {{date}}. Вы по-прежнему можете подключаться по локальной сети.",
    exhaustedTitle: "Время удалённого просмотра исчерпано",
    exhaustedBody:
      "Вы использовали 30 минут удалённого просмотра в этом месяце. Перейдите на Premium, чтобы продолжить.",
    exhaustedBodyReset:
      "Вы использовали 30 минут удалённого просмотра в этом месяце. Время обновится {{date}}, или перейдите на Premium, чтобы продолжить.",
    ownerBody:
      "Время удалённого просмотра для аккаунта этого компьютера исчерпано в этом месяце. Владелец аккаунта может перейти на Premium, чтобы продолжить.",
    hoursUsedTitle: "Часы удалённого просмотра за этот месяц закончились",
    hoursUsedBody:
      "Вы использовали часы удалённого просмотра по своему тарифу за этот месяц. Локальная сеть по-прежнему работает.",
    hoursUsedBodyReset:
      "Вы использовали часы удалённого просмотра по своему тарифу за этот месяц. Они обновятся {{date}}. Локальная сеть по-прежнему работает.",
    probableTitle: "Удалённый просмотр недоступен",
    probableBody:
      "Возможно, аккаунт этого компьютера израсходовал 30 бесплатных минут удалённого просмотра в этом месяце или не выполнил вход в Amble. Владелец аккаунта может перейти на Premium, чтобы продолжить.",
    upgrade: "Перейти на Premium",
    dismiss: "Закрыть",
    code: "Код: {{code}}",
    selfConnect: "Настроить собственное подключение",
    selfConnectAccessibility:
      "Прочитать, как подключиться без ретранслятора Amble",
  },
  uk: {
    desktopOffNetwork:
      "Віддалений робочий стіл поза вашою локальною мережею доступний у Amble Premium і вище. Підключіться з тієї самої мережі або підвищте тариф комп’ютера.",
    desktopOffNetworkWithoutPurchases:
      "Віддалений робочий стіл поза вашою локальною мережею недоступний на тарифі цього комп’ютера. Ви й далі можете підключатися через локальну мережу.",
    localOnlyTitle: "Віддалений перегляд доступний у Premium і вище",
    localOnlyBody:
      "Віддалений перегляд поза локальною мережею доступний в Amble Premium і вище. Локальна мережа, як і раніше, працює. Підключіться з тієї самої мережі або підвищіть тариф комп’ютера.",
    localOnlyBodyWithoutPurchases:
      "Віддалений перегляд поза локальною мережею недоступний на тарифі цього комп’ютера. Локальна мережа, як і раніше, працює.",
    unavailableWithoutPurchases:
      "Віддалений перегляд недоступний. Перевірте вхід в обліковий запис і залишок часу на комп’ютері або підключіться через локальну мережу.",
    exhaustedWithoutPurchases:
      "Час віддаленого перегляду для облікового запису цього комп’ютера цього місяця вичерпано. Ви й далі можете підключатися через локальну мережу.",
    exhaustedWithoutPurchasesReset:
      "Час віддаленого перегляду для облікового запису цього комп’ютера цього місяця вичерпано. Він оновиться {{date}}. Ви й далі можете підключатися через локальну мережу.",
    exhaustedTitle: "Час віддаленого перегляду вичерпано",
    exhaustedBody:
      "Ви використали 30 хвилин віддаленого перегляду цього місяця. Перейдіть на Premium, щоб продовжити.",
    exhaustedBodyReset:
      "Ви використали 30 хвилин віддаленого перегляду цього місяця. Час оновиться {{date}}, або перейдіть на Premium, щоб продовжити.",
    ownerBody:
      "Час віддаленого перегляду для облікового запису цього комп’ютера вичерпано цього місяця. Власник облікового запису може перейти на Premium, щоб продовжити.",
    hoursUsedTitle: "Години віддаленого перегляду за цей місяць закінчилися",
    hoursUsedBody:
      "Ви використали години віддаленого перегляду за своїм тарифом за цей місяць. Локальна мережа й далі працює.",
    hoursUsedBodyReset:
      "Ви використали години віддаленого перегляду за своїм тарифом за цей місяць. Вони оновляться {{date}}. Локальна мережа й далі працює.",
    probableTitle: "Віддалений перегляд недоступний",
    probableBody:
      "Можливо, обліковий запис цього комп’ютера вичерпав 30 безкоштовних хвилин віддаленого перегляду цього місяця або не ввійшов у Amble. Власник облікового запису може перейти на Premium, щоб продовжити.",
    upgrade: "Перейти на Premium",
    dismiss: "Закрити",
    code: "Код: {{code}}",
    selfConnect: "Налаштувати власне підключення",
    selfConnectAccessibility:
      "Прочитати, як підключитися без ретранслятора Amble",
  },
  "zh-CN": {
    desktopOffNetwork:
      "本地网络之外的远程桌面适用于 Amble Premium 及以上套餐。请在同一网络下连接，或升级此电脑的套餐。",
    desktopOffNetworkWithoutPurchases:
      "此电脑的套餐不支持在本地网络之外使用远程桌面。您仍可通过本地网络连接。",
    localOnlyTitle: "远程查看需要 Premium 及以上套餐",
    localOnlyBody:
      "本地网络之外的远程查看在 Amble Premium 及以上套餐中提供。本地网络仍可使用。请从同一网络连接，或升级这台电脑的套餐。",
    localOnlyBodyWithoutPurchases:
      "这台电脑的套餐不提供本地网络之外的远程查看。本地网络仍可使用。",
    unavailableWithoutPurchases:
      "远程查看不可用。请检查电脑上的登录状态和剩余时间，或通过本地网络连接。",
    exhaustedWithoutPurchases:
      "此电脑账户本月的远程查看时间已用完。您仍可通过本地网络连接。",
    exhaustedWithoutPurchasesReset:
      "此电脑账户本月的远程查看时间已用完。时间将于 {{date}} 重置。您仍可通过本地网络连接。",
    exhaustedTitle: "远程查看时间已用完",
    exhaustedBody:
      "本月 30 分钟的远程查看时间已用完。升级到 Premium 即可继续。",
    exhaustedBodyReset:
      "本月 30 分钟的远程查看时间已用完。将于 {{date}} 重置，或升级到 Premium 继续使用。",
    ownerBody:
      "此电脑账户本月的远程查看时间已用完。账户所有者可以升级到 Premium 继续使用。",
    hoursUsedTitle: "本月远程查看时长已用完",
    hoursUsedBody: "您已用完套餐本月的远程查看时长。本地网络仍可使用。",
    hoursUsedBodyReset:
      "您已用完套餐本月的远程查看时长。将于 {{date}} 重置。本地网络仍可使用。",
    probableTitle: "无法使用远程查看",
    probableBody:
      "此电脑的账户本月的 30 分钟免费远程查看时间可能已用完，或未登录 Amble。账户所有者可以升级到 Premium 继续使用。",
    upgrade: "升级到 Premium",
    dismiss: "关闭",
    code: "代码：{{code}}",
    selfConnect: "设置你自己的连接",
    selfConnectAccessibility: "阅读如何不使用 Amble 中继进行连接",
  },
  de: {
    desktopOffNetwork:
      "Remote-Desktop außerhalb Ihres lokalen Netzwerks ist ab Amble Premium verfügbar. Stellen Sie eine Verbindung über dasselbe Netzwerk her oder aktualisieren Sie den Plan des Computers.",
    desktopOffNetworkWithoutPurchases:
      "Remote-Desktop außerhalb Ihres lokalen Netzwerks ist im Plan dieses Computers nicht verfügbar. Sie können weiterhin eine Verbindung über das lokale Netzwerk herstellen.",
    localOnlyTitle: "Remote Viewing ist ab Premium verfügbar",
    localOnlyBody:
      "Die Fernanzeige außerhalb Ihres lokalen Netzwerks ist auf Amble Premium und höher verfügbar. Das lokale Netzwerk funktioniert weiterhin. Stellen Sie eine Verbindung über dasselbe Netzwerk her oder aktualisieren Sie den Plan des Computers.",
    localOnlyBodyWithoutPurchases:
      "Die Remote-Anzeige außerhalb Ihres lokalen Netzwerks ist im Plan dieses Computers nicht verfügbar. Das lokale Netzwerk funktioniert weiterhin.",
    unavailableWithoutPurchases:
      "Die Fernanzeige ist nicht verfügbar. Überprüfen Sie die Anmeldung des Computers und das verbleibende Kontingent oder stellen Sie eine Verbindung über das lokale Netzwerk her.",
    exhaustedWithoutPurchases:
      "Die Remote-Anzeigezeit für das Konto dieses Computers ist für diesen Monat aufgebraucht. Sie können weiterhin eine Verbindung über das lokale Netzwerk herstellen.",
    exhaustedWithoutPurchasesReset:
      "Die Remote-Anzeigezeit für das Konto dieses Computers ist für diesen Monat aufgebraucht. Es setzt {{date}} zurück. Sie können weiterhin eine Verbindung über das lokale Netzwerk herstellen.",
    exhaustedTitle: "Die Remote-Viewing-Zeit ist aufgebraucht",
    exhaustedBody:
      "Sie haben Ihre 30 Minuten Remote Viewing für diesen Monat genutzt. Upgraden Sie auf Premium, um fortzufahren.",
    exhaustedBodyReset:
      "Sie haben Ihre 30 Minuten Remote Viewing für diesen Monat genutzt. Es setzt {{date}} zurück oder führt ein Upgrade auf Premium durch, um fortzufahren.",
    ownerBody:
      "Die Remote-Anzeigezeit für das Konto dieses Computers ist für diesen Monat aufgebraucht. Der Kontoinhaber kann auf Premium upgraden, um fortzufahren.",
    hoursUsedTitle: "Monatliche Fernanzeige aufgebraucht",
    hoursUsedBody:
      "Sie haben die Remote Viewing-Stunden dieses Monats in Ihrem Plan verwendet. Das lokale Netzwerk funktioniert weiterhin.",
    hoursUsedBodyReset:
      "Sie haben die Remote Viewing-Stunden dieses Monats in Ihrem Plan verwendet. Sie setzen {{date}} zurück. Das lokale Netzwerk funktioniert weiterhin.",
    probableTitle: "Fernanzeige nicht verfügbar",
    probableBody:
      "Möglicherweise sind für das Konto dieses Computers in diesem Monat keine 30 kostenlosen Minuten für die Remote-Anzeige mehr verfügbar oder es ist von Amble abgemeldet. Der Kontoinhaber kann auf Premium upgraden, um fortzufahren.",
    upgrade: "Upgrade auf Premium",
    dismiss: "Schließen",
    code: "Code: {{code}}",
    selfConnect: "Richten Sie Ihre eigene Verbindung ein",
    selfConnectAccessibility:
      "Lesen Sie, wie Sie eine Verbindung ohne das Relais von Amble herstellen",
  },
  id: {
    desktopOffNetwork:
      "Desktop jarak jauh dari jaringan lokal Anda tersedia di Amble Premium dan lebih tinggi. Hubungkan dari jaringan yang sama, atau tingkatkan paket komputer.",
    desktopOffNetworkWithoutPurchases:
      "Desktop jarak jauh dari jaringan lokal Anda tidak tersedia pada paket komputer ini. Anda masih dapat terhubung melalui jaringan lokal.",
    localOnlyTitle: "Tampilan jarak jauh ada di Premium dan lebih tinggi",
    localOnlyBody:
      "Menonton jarak jauh dari jaringan lokal Anda tersedia di Amble Premium dan lebih tinggi. Jaringan lokal masih berfungsi. Hubungkan dari jaringan yang sama, atau tingkatkan paket komputer.",
    localOnlyBodyWithoutPurchases:
      "Melihat jarak jauh dari jaringan lokal Anda tidak tersedia pada paket komputer ini. Jaringan lokal masih berfungsi.",
    unavailableWithoutPurchases:
      "Tampilan jarak jauh tidak tersedia. Periksa waktu masuk komputer dan sisa kuota, atau sambungkan melalui jaringan lokal.",
    exhaustedWithoutPurchases:
      "Waktu menonton jarak jauh untuk akun komputer ini telah habis untuk bulan ini. Anda masih dapat terhubung melalui jaringan lokal.",
    exhaustedWithoutPurchasesReset:
      "Waktu menonton jarak jauh untuk akun komputer ini telah habis untuk bulan ini. Ini mengatur ulang {{date}}. Anda masih dapat terhubung melalui jaringan lokal.",
    exhaustedTitle: "Waktu menonton jarak jauh habis",
    exhaustedBody:
      "Anda telah menggunakan 30 menit menonton jarak jauh untuk bulan ini. Tingkatkan ke Premium untuk melanjutkan.",
    exhaustedBodyReset:
      "Anda telah menggunakan 30 menit menonton jarak jauh untuk bulan ini. Ini akan menyetel ulang {{date}}, atau meningkatkan ke Premium untuk melanjutkan.",
    ownerBody:
      "Waktu menonton jarak jauh untuk akun komputer ini telah habis untuk bulan ini. Pemilik akun dapat meningkatkan ke Premium untuk melanjutkan.",
    hoursUsedTitle: "Penglihatan jarak jauh bulanan sudah habis",
    hoursUsedBody:
      "Anda telah menggunakan jam menonton jarak jauh bulan ini pada paket Anda. Jaringan lokal masih berfungsi.",
    hoursUsedBodyReset:
      "Anda telah menggunakan jam menonton jarak jauh bulan ini pada paket Anda. Mereka mengatur ulang {{date}}. Jaringan lokal masih berfungsi.",
    probableTitle: "Tampilan jarak jauh tidak tersedia",
    probableBody:
      "Akun komputer ini mungkin tidak dapat mengakses 30 menit waktu luangnya dari jarak jauh bulan ini, atau keluar dari Amble. Pemilik akun dapat meningkatkan ke Premium untuk melanjutkan.",
    upgrade: "Tingkatkan ke Premium",
    dismiss: "Tutup",
    code: "Kode: {{code}}",
    selfConnect: "Siapkan koneksi Anda sendiri",
    selfConnectAccessibility: "Baca cara menghubungkan tanpa relai Amble",
  },
  it: {
    desktopOffNetwork:
      "Il desktop remoto lontano dalla rete locale è disponibile su Amble Premium e versioni successive. Connettiti dalla stessa rete o aggiorna il piano del computer.",
    desktopOffNetworkWithoutPurchases:
      "Il desktop remoto lontano dalla rete locale non è disponibile nel piano di questo computer. È comunque possibile connettersi tramite la rete locale.",
    localOnlyTitle:
      "La visualizzazione remota è disponibile su Premium e versioni successive",
    localOnlyBody:
      "La visualizzazione remota lontano dalla rete locale è disponibile su Amble Premium e versioni successive. La rete locale funziona ancora. Connettiti dalla stessa rete o aggiorna il piano del computer.",
    localOnlyBodyWithoutPurchases:
      "La visualizzazione remota lontano dalla rete locale non è disponibile sul piano di questo computer. La rete locale funziona ancora.",
    unavailableWithoutPurchases:
      "La visualizzazione remota non è disponibile. Controlla l'accesso del computer e la disponibilità rimanente oppure connettiti tramite la rete locale.",
    exhaustedWithoutPurchases:
      "Il tempo di visualizzazione remota per l'account di questo computer è esaurito per questo mese. È comunque possibile connettersi tramite la rete locale.",
    exhaustedWithoutPurchasesReset:
      "Il tempo di visualizzazione remota per l'account di questo computer è esaurito per questo mese. Reimposta {{date}}. È comunque possibile connettersi tramite la rete locale.",
    exhaustedTitle: "Tempo di visione remota esaurito",
    exhaustedBody:
      "Hai utilizzato i tuoi 30 minuti di visione remota per questo mese. Passa a Premium per continuare.",
    exhaustedBodyReset:
      "Hai utilizzato i tuoi 30 minuti di visione remota per questo mese. Si reimposta {{date}} o passa a Premium per continuare.",
    ownerBody:
      "Il tempo di visualizzazione remota per l'account di questo computer è esaurito per questo mese. Il proprietario dell'account può passare a Premium per continuare.",
    hoursUsedTitle: "Visualizzazione remota mensile esaurita",
    hoursUsedBody:
      "Hai utilizzato le ore di visione remota di questo mese nel tuo piano. La rete locale funziona ancora.",
    hoursUsedBodyReset:
      "Hai utilizzato le ore di visione remota di questo mese nel tuo piano. Reimpostano {{date}}. La rete locale funziona ancora.",
    probableTitle: "Visualizzazione remota non disponibile",
    probableBody:
      "L'account di questo computer potrebbe aver esaurito i 30 minuti gratuiti di visualizzazione remota questo mese o essere disconnesso da Amble. Il proprietario dell'account può passare a Premium per continuare.",
    upgrade: "Passa a Premium",
    dismiss: "Chiudi",
    code: "Codice: {{code}}",
    selfConnect: "Configura la tua connessione",
    selfConnectAccessibility: "Leggi come connettersi senza il relè di Amble.",
  },
  pl: {
    desktopOffNetwork:
      "Zdalny pulpit poza siecią lokalną jest dostępny w wersji Amble Premium i nowszej. Połącz się z tej samej sieci lub uaktualnij plan komputera.",
    desktopOffNetworkWithoutPurchases:
      "Pulpit zdalny poza siecią lokalną nie jest dostępny w planie tego komputera. Nadal możesz łączyć się przez sieć lokalną.",
    localOnlyTitle: "Zdalny podgląd jest dostępny w wersji Premium i wyższej",
    localOnlyBody:
      "Zdalny podgląd poza siecią lokalną jest dostępny w wersji Amble Premium i nowszej. Sieć lokalna nadal działa. Połącz się z tej samej sieci lub uaktualnij plan komputera.",
    localOnlyBodyWithoutPurchases:
      "Zdalny podgląd poza siecią lokalną nie jest dostępny w abonamencie tego komputera. Sieć lokalna nadal działa.",
    unavailableWithoutPurchases:
      "Zdalny podgląd jest niedostępny. Sprawdź logowanie komputera i pozostały limit lub połącz się przez sieć lokalną.",
    exhaustedWithoutPurchases:
      "Czas zdalnego przeglądania konta tego komputera został wykorzystany w tym miesiącu. Nadal możesz łączyć się przez sieć lokalną.",
    exhaustedWithoutPurchasesReset:
      "Czas zdalnego przeglądania konta tego komputera został wykorzystany w tym miesiącu. Resetuje {{date}}. Nadal możesz łączyć się przez sieć lokalną.",
    exhaustedTitle: "Wykorzystano czas zdalnego podglądu",
    exhaustedBody:
      "Wykorzystałeś 30 minut zdalnego podglądu w tym miesiącu. Aby kontynuować, przejdź na wersję Premium.",
    exhaustedBodyReset:
      "Wykorzystałeś 30 minut zdalnego podglądu w tym miesiącu. Resetuje {{date}} lub uaktualnia do wersji Premium, aby kontynuować.",
    ownerBody:
      "Czas zdalnego przeglądania konta tego komputera został wykorzystany w tym miesiącu. Właściciel konta może przejść na wersję Premium, aby kontynuować.",
    hoursUsedTitle: "Miesięczny zdalny podgląd został wykorzystany",
    hoursUsedBody:
      "Wykorzystałeś godziny zdalnego oglądania w tym miesiącu w ramach swojego planu. Sieć lokalna nadal działa.",
    hoursUsedBodyReset:
      "Wykorzystałeś godziny zdalnego oglądania w tym miesiącu w ramach swojego planu. Resetują {{date}}. Sieć lokalna nadal działa.",
    probableTitle: "Zdalny podgląd niedostępny",
    probableBody:
      "Konto tego komputera może nie mieć już 30 bezpłatnych minut zdalnego przeglądania w tym miesiącu lub może zostać wylogowane z Amble. Właściciel konta może przejść na wersję Premium, aby kontynuować.",
    upgrade: "Uaktualnij do wersji Premium",
    dismiss: "Zamknij",
    code: "Kod: {{code}}",
    selfConnect: "Skonfiguruj własne połączenie",
    selfConnectAccessibility:
      "Przeczytaj jak połączyć się bez przekaźnika Amble.",
  },
  tr: {
    desktopOffNetwork:
      "Yerel ağınızdan uzaktaki uzak masaüstü, Amble Premium ve üzeri sürümlerde mevcuttur. Aynı ağdan bağlanın veya bilgisayarın planını yükseltin.",
    desktopOffNetworkWithoutPurchases:
      "Yerel ağınızdan uzaktaki uzak masaüstü bu bilgisayarın planında mevcut değil. Hala yerel ağ üzerinden bağlanabilirsiniz.",
    localOnlyTitle: "Uzaktan izleme Premium ve üzeri sürümlerdedir",
    localOnlyBody:
      "Yerel ağınızdan uzakta uzaktan görüntüleme, Amble Premium ve üzeri sürümlerde mevcuttur. Yerel ağ hala çalışıyor. Aynı ağdan bağlanın veya bilgisayarın planını yükseltin.",
    localOnlyBodyWithoutPurchases:
      "Yerel ağınızdan uzakta uzaktan görüntüleme bu bilgisayarın planında mevcut değildir. Yerel ağ hala çalışıyor.",
    unavailableWithoutPurchases:
      "Uzaktan görüntüleme kullanılamıyor. Bilgisayarın oturum açma ve kalan izinlerini kontrol edin veya yerel ağ üzerinden bağlanın.",
    exhaustedWithoutPurchases:
      "Bu ay boyunca bu bilgisayarın hesabının uzaktan görüntüleme süresi doldu. Hala yerel ağ üzerinden bağlanabilirsiniz.",
    exhaustedWithoutPurchasesReset:
      "Bu ay boyunca bu bilgisayarın hesabının uzaktan görüntüleme süresi doldu. {{date}}'ı sıfırlar. Hala yerel ağ üzerinden bağlanabilirsiniz.",
    exhaustedTitle: "Uzaktan izleme süresi doldu",
    exhaustedBody:
      "Bu ay için 30 dakikalık uzaktan izleme hakkınızı kullandınız. Devam etmek için Premium'a yükseltin.",
    exhaustedBodyReset:
      "Bu ay için 30 dakikalık uzaktan izleme hakkınızı kullandınız. {{date}} sıfırlanır veya devam etmek için Premium'a yükseltilir.",
    ownerBody:
      "Bu ay boyunca bu bilgisayarın hesabının uzaktan görüntüleme süresi doldu. Hesap sahibi devam etmek için Premium'a yükseltebilir.",
    hoursUsedTitle: "Aylık uzaktan görüntüleme kullanıldı",
    hoursUsedBody:
      "Planınızda bu ayın uzaktan izleme saatlerini kullandınız. Yerel ağ hala çalışıyor.",
    hoursUsedBodyReset:
      "Planınızda bu ayın uzaktan izleme saatlerini kullandınız. {{date}}'ı sıfırladılar. Yerel ağ hala çalışıyor.",
    probableTitle: "Uzaktan görüntüleme kullanılamıyor",
    probableBody:
      "Bu bilgisayarın hesabının bu ayki 30 ücretsiz dakikalık uzaktan görüntüleme süresi dolmuş veya Amble oturumu kapatılmış olabilir. Hesap sahibi devam etmek için Premium'a yükseltebilir.",
    upgrade: "Premium'a Yükselt",
    dismiss: "Kapat",
    code: "Kod: {{code}}",
    selfConnect: "Kendi bağlantınızı kurun",
    selfConnectAccessibility:
      "Amble rölesi olmadan nasıl bağlanacağınızı okuyun",
  },
  "zh-TW": {
    desktopOffNetwork:
      "Amble Premium 及更高版本提供遠離本地網路的遠端桌面。從同一網路連接，或升級電腦的套餐。",
    desktopOffNetworkWithoutPurchases:
      "此電腦的計劃不提供遠離本機網路的遠端桌面。您仍可透過本機網路進行連線。",
    localOnlyTitle: "遠端觀看適用於進階版以上版本",
    localOnlyBody:
      "Amble Premium 及以上版本支援遠離本地網路的遠端檢視。本地網路仍然有效。從同一網路連接，或升級電腦的套餐。",
    localOnlyBodyWithoutPurchases:
      "此電腦的計劃不支援遠離本地網路的遠端查看。本地網路仍然有效。",
    unavailableWithoutPurchases:
      "遠端查看不可用。檢查電腦的登入狀況和剩餘電量，或透過本地網路連線。",
    exhaustedWithoutPurchases:
      "該計算機帳戶本月的遠端查看時間已用完。您仍可透過本機網路進行連線。",
    exhaustedWithoutPurchasesReset:
      "該計算機帳戶本月的遠端查看時間已用完。它重置{{date}}。您仍可透過本機網路進行連線。",
    exhaustedTitle: "遠端查看時間已用完",
    exhaustedBody: "您本月已使用 30 分鐘的遠端查看時間。升級到高級版以繼續。",
    exhaustedBodyReset:
      "您本月已使用 30 分鐘的遠端查看時間。它會重置 {{date}}，或升級到高級版以繼續。",
    ownerBody:
      "該計算機帳戶本月的遠端查看時間已用完。帳戶擁有者可以升級到高級版以繼續。",
    hoursUsedTitle: "每月遠端查看已用完",
    hoursUsedBody: "您已在計劃中使用了本月的遠端查看時間。本地網路仍然有效。",
    hoursUsedBodyReset:
      "您已在計劃中使用了本月的遠端查看時間。他們重置了{{date}}。本地網路仍然有效。",
    probableTitle: "無法遠端查看",
    probableBody:
      "該電腦的帳戶本月可能不再有 30 分鐘免費遠端查看時間，或已登出 Amble。帳戶擁有者可以升級到高級版以繼續。",
    upgrade: "升級至高級版",
    dismiss: "關閉",
    code: "代碼：{{code}}",
    selfConnect: "設定您自己的連接",
    selfConnectAccessibility: "了解如何在沒有 Amble 繼電器的情況下進行連接",
  },
};
