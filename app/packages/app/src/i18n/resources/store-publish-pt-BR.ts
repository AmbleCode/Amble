/** Brazilian Portuguese translation of the mobile (Google Play / App Store) Publish workflow. */
export const storePublishPtBr = {
  loadingLocal: "Carregando opções de build local…",
  title: "Publicar",
  unavailable:
    "Publicar não está disponível para esta conexão. Peça ao proprietário do computador para permitir Publicar.",
  trigger: { label: "Publicar este projeto", text: "Publicar" },
  header: { fallbackProject: "Este projeto", fallbackComputer: "o computador selecionado" },
  destination: { heading: "Onde você quer publicar?", current: "Destino: {{target}}" },
  steps: { setup: "Configuração", review: "Revisão", publish: "Publicação" },
  store: {
    group: "Loja",
    androidTagline: "Android",
    iosTagline: "iPhone e iPad",
    openPlayConsole: "Abrir o Google Play Console",
    openAppStoreConnect: "Abrir o App Store Connect",
  },
  disconnected: {
    title: "Conecte-se ao seu computador",
    description:
      "A publicação é executada no seu computador. Reconecte para continuar; suas configurações ficam salvas aqui.",
  },
  source: {
    label: "Compilar a partir de",
    saved: "O padrão deste projeto fica salvo neste dispositivo.",
    locked: "Workspace atual sincronizado neste Mac",
    currentTitle: "Workspace atual",
    currentHint: "Usa os arquivos em que você está trabalhando agora.",
    branchTitle: "Outra branch",
    branchHint:
      "Troque este workspace para a branch selecionada antes de compilar. Faça commit das alterações locais primeiro.",
  },
  branch: {
    loading: "Procurando branches...",
    none: "Este projeto não tem branches git, então não há de onde publicar. Conecte-o ao git primeiro ou publique a árvore atual.",
    chooseLabel: "Escolha uma branch para publicar",
    searchPlaceholder: "Buscar branches",
    noMatch: "Nenhuma branch encontrada",
    choose: "Escolher uma branch",
  },
  consent: {
    title: "Ler a configuração deste projeto?",
    body: "O Publish só pode verificar a identidade do app e as configurações de publicação executando o código de configuração deste projeto. O Amble pergunta uma vez por projeto e novamente quando app.config.js ou app.config.ts mudar.",
    action: "Ler configuração",
  },
  status: { done: "Concluído", manual: "Etapa manual", todo: "A fazer" },
  link: {
    openDocs: "Abrir documentação",
    openFailed: "Não foi possível abrir o navegador. Abra {{url}} manualmente.",
    storeOpenFailed: "Não foi possível abrir a loja. Abra {{url}} no navegador.",
  },
  entry: {
    saving: "Salvando...",
    androidIdLabel: "Nome do pacote do Google Play",
    iosIdLabel: "Identificador de bundle da App Store",
    saveAppId: "Salvar ID do app",
    appIdHint:
      "Este ID permanente liga as compilações à sua página na loja. Use o mesmo ID do seu app existente ou escolha um para um app novo.",
    credentialPlaceholder: "Cole o conteúdo da chave JSON",
    credentialHint:
      "Esta chave permite que seu computador envie arquivos para sua conta na loja. Ela fica nesse computador e não entra nos commits.",
    credentialLabel: "JSON de credenciais da loja",
    saveKey: "Salvar chave",
  },
  prereq: {
    helpLabel: "Ajuda com {{label}}",
    next: "Próximo: {{fix}}",
    openGuide: "Abrir guia",
    moreDetail: "Mais detalhes",
    lessDetail: "Menos detalhes",
    installing: "Instalando...",
    back: "Voltar",
    whatIsNeeded: "O que é necessário",
  },
  running: {
    title: "Compilando e enviando…",
    body: "Seu computador está preparando a compilação assinada e enviando para {{store}}. Isso pode levar vários minutos.",
    keepRunning:
      "Mantenha o Amble e o computador ligados. Você pode fechar esta folha e voltar para ver o resultado.",
  },
  uncertain: {
    title: "Aguardando confirmação",
    checkStore: "Verificar a loja",
    resolved: "Já verifiquei: a publicação foi interrompida",
  },
  failed: {
    title: "A publicação precisa de atenção",
    saved: "Suas configurações estão salvas. Verificar de novo não inicia outro envio.",
    retry: "Verificar e tentar novamente",
  },
  setup: {
    finish_one: "Concluir configuração · falta {{count}}",
    finish_other: "Concluir configuração · faltam {{count}}",
    oneMore: "Mais uma etapa antes de publicar",
    completeOnce:
      "Conclua uma única vez. O Amble reutiliza suas configurações salvas nas próximas atualizações.",
    updating: "Atualizando a configuração…",
    checking: "Verificando a configuração…",
    showingLast: "Mostrando a última verificação enquanto o Amble procura mudanças.",
    checklist: "Checklist de configuração",
    checkAgain: "Verificar de novo",
    saving: "Salvando a configuração…",
    incomplete: "A configuração está incompleta",
    reconnect: "Reconecte ao seu computador",
    remaining_one: "Falta {{count}} etapa de configuração",
    remaining_other: "Faltam {{count}} etapas de configuração",
    continueToReview: "Continuar para a revisão",
  },
  result: {
    title: "Envio concluído",
    ios: "Sua compilação está pronta para processamento no App Store Connect. Revise-a lá antes de lançar.",
    another: "Publicar outra atualização",
    done: "Concluído",
  },
  ready: {
    title: "Pronto para publicar",
    titleUpdate: "Pronto para publicar uma atualização",
    settings: "Suas configurações salvas estão prontas. Revise o destino e publique.",
    chooseTrack: "Escolha uma faixa de lançamento na próxima etapa",
    storeProcessing: "Processamento da loja",
    fromBranch: "A partir da branch {{branch}}",
    fromWorkspace: "A partir do seu workspace atual, incluindo alterações locais",
    versionBump: "A versão do Android será incrementada neste envio.",
    androidNext: "Continue para escolher a faixa e revisar o lançamento. Nada foi enviado ainda.",
    iosNext: "Publicar compila e envia seu app para processamento pela loja.",
  },
  review: {
    heading: "Escolha seu lançamento",
    intro: "Revise quem poderá receber esta compilação antes de publicar.",
    trackLabel: "Faixa do Google Play",
    afterUpload: "Após o envio",
    internalOnly:
      "Este computador só aceita rascunhos internos. Atualize o Amble no computador para escolher outra faixa ou enviar um lançamento.",
    draftTitle: "Salvar como rascunho",
    draftHint: "Conclua o lançamento no Play Console.",
    submitTitle: "Enviar lançamento",
    submitHint: "Lançamento após as verificações obrigatórias do Google.",
    ack: "Entendo que isso envia um lançamento público de produção, que pode ficar disponível após a aprovação do Google Play.",
    confirmDraft: "Enviar rascunho",
    confirmSubmit: "Enviar lançamento",
    confirmProduction: "Enviar lançamento de produção",
    confirmIos: "Criar lançamento",
    backToReview: "Voltar para a revisão",
    effectIos:
      "Publicar compila o .ipa da App Store neste Mac e o envia para processamento no App Store Connect.",
    effectIosUpload: "Sua compilação será enviada para processamento no App Store Connect.",
    effectDraft: "Publicar compila e envia um rascunho. Isso não torna seu app público.",
    effectSubmit:
      "O Google Play pode exigir revisão ou configuração adicional antes de este lançamento ficar disponível.",
  },
  tracks: {
    internal: "Teste interno",
    alpha: "Teste fechado",
    beta: "Teste aberto",
    production: "Produção",
    internalHint: "Seus testadores internos",
    alphaHint: "Os grupos de teste que você selecionou",
    betaHint: "Qualquer pessoa elegível para entrar no seu teste",
    productionHint: "Seu público no Google Play",
  },
  summary: {
    destination: "Destino",
    googlePlayTrack: "Google Play · {{track}}",
    appId: "ID do app",
    appIdMissing: "Não informado por este computador",
    version: "Versão atual",
    versionCode: "Código de versão atual",
    atBuild: "Definido pelo projeto na hora da compilação",
    willIncrement:
      "O processo de lançamento do projeto incrementa o código de versão antes de compilar. A compilação confirma o código final.",
    staticNote:
      "Os valores de versão vêm da configuração estática do projeto. Configurações dinâmicas de compilação podem substituí-los.",
    buildSource: "Origem da compilação",
    branchValue: "Branch: {{branch}}",
    workspaceValue: "Workspace atual",
    workspaceBranchValue: "Workspace atual · {{branch}}",
    dirty: "Seu workspace tem alterações sem commit. Uma compilação do workspace atual as inclui.",
    release: "Lançamento",
    releaseIos: "Enviar para processamento no App Store Connect",
    releaseDraft: "Rascunho · não lançado para os usuários",
    releaseSubmit: "Enviar · sujeito à revisão do Google Play",
    androidNote:
      "A página da loja, as capturas de tela, os países e os grupos de testadores existentes continuam como configurados no Play Console. Um lançamento de produção enviado atinge todo o público configurado, não uma porcentagem gradual.",
    iosNote:
      "Revise a compilação processada e os requisitos de envio no App Store Connect antes do lançamento.",
  },
  androidResult: {
    draft:
      "Sua compilação é um rascunho na faixa {{track}}. Ela ainda não é pública. Revise e lance no Google Play Console.",
    submitted:
      "Sua compilação foi enviada para {{track}}. A revisão do Google Play, as configurações de publicação e a elegibilidade da faixa determinam quando ela ficará disponível. Confira o status no Google Play Console.",
  },
  messages: {
    signing:
      "A assinatura falhou. Verifique a configuração de assinatura de lançamento do app e a chave de envio, depois revise e tente novamente.",
    access:
      "O destino recusou o acesso. Verifique a conta da loja, a chave salva e as permissões de publicação, depois revise e tente novamente.",
    build:
      "A compilação falhou. Corrija os erros de compilação do projeto no seu computador, depois revise e tente novamente.",
    stopped:
      "A publicação foi interrompida antes de terminar. Verifique a compilação do projeto e as configurações de destino no seu computador, depois revise e tente novamente.",
    connectFirst:
      "Conecte-se ao seu computador e verifique de novo. Suas configurações estão salvas.",
    releaseUnconfirmed:
      "Este computador não conseguiu confirmar o destino de lançamento selecionado. Atualize o Amble no computador e verifique de novo antes de publicar.",
    checkFailed:
      "Não foi possível verificar este projeto. Reconecte ao seu computador e verifique de novo. Nenhuma publicação foi iniciada.",
    consentFailed:
      "Não foi possível ler a configuração deste projeto. Reconecte-se ao computador e tente novamente.",
    saveFailed:
      "Não foi possível salvar estas informações. Reconecte ao seu computador e tente salvar de novo.",
    installing: "Instalando a ferramenta de envio no seu computador…",
    installUnconfirmed:
      "Não foi possível confirmar a instalação. Verifique os requisitos antes de tentar instalar de novo.",
    trackUnconfirmed:
      "O envio terminou, mas o computador não confirmou a faixa e o status de lançamento selecionados. Confira o Google Play Console antes de iniciar outro envio.",
    resultUnconfirmed:
      "O computador não confirmou o resultado. O lançamento ainda pode estar em andamento. Confira a loja e o computador antes de iniciar outro envio.",
    appIdInvalid:
      "Use um ID de app como com.suaempresa.app. No Android, cada parte deve começar com uma letra.",
    keyTooLarge: "Esta chave é grande demais. Cole somente o arquivo de chave JSON da loja.",
    keyIncomplete: "Cole a chave JSON completa, incluindo as chaves de abertura e fechamento.",
    keyNotObject: "Cole o objeto de chave JSON que você baixou da loja.",
    keyNeeds: "Esta chave precisa de {{fields}}. Verifique se você copiou o arquivo inteiro.",
  },
  host: {
    appIdentity: "Identidade do app",
    pushWork: "Enviar seu trabalho",
    credentials: "Credenciais de {{store}}",
    androidProject: "Projeto Android",
    androidTools: "Ferramentas de compilação do Android",
    releaseSigning: "Assinatura de lançamento",
    appleHardware: "Hardware da Apple",
    iosBuild: "Compilação iOS",
    identityOk: "Este projeto é publicado como {{identifier}}.",
    identityMissing: "Este projeto ainda não tem identificador de bundle nem nome de pacote.",
    identityFixAndroid:
      "Defina expo.android.package em app.json (ou app.config.js) e verifique de novo.",
    identityFixIos:
      "Defina expo.ios.bundleIdentifier em app.json (ou app.config.js) e verifique de novo.",
    identityDynamic: "A identidade do app deste projeto depende de uma configuração executável.",
    identityDynamicFix:
      "Abra Publicar em um cliente Amble atualizado para ler a configuração deste projeto e verificar o lançamento.",
    gitOk: "Seu trabalho receberá commit e push para {{target}}.",
    gitNoRemote: "Este projeto não tem um remoto git para enviar.",
    gitNone: "Este projeto não está conectado ao git.",
    gitFix: "Conecte o projeto a um remoto git ou escolha publicar a árvore atual.",
    fastlaneOk: "A ferramenta de envio, fastlane, está instalada neste computador.",
    fastlaneMissing: "A ferramenta de envio, fastlane, não está instalada neste computador.",
    fastlaneFix:
      "Instale o fastlane uma única vez (gratuito e de código aberto) e verifique de novo. Execute: {{command}}",
    credentialsOk: "Um arquivo de credenciais de {{store}} está conectado a este projeto.",
    credentialsMissing: "Nenhuma credencial de {{store}} está conectada a este projeto.",
    credentialsFix:
      "Coloque {{file}} em .amble/store/ dentro do projeto ou aponte {{env}} para ele. Mantenha as credenciais fora dos commits.",
    androidProjectGenerated: "O projeto Android nativo foi gerado.",
    androidProjectWillGenerate: "O projeto Android nativo será gerado antes da compilação.",
    toolsOk: "Um JDK e o Android SDK estão disponíveis neste computador.",
    toolsMissing: "As ferramentas de compilação do Android não estão disponíveis neste computador.",
    toolsFix: "Instale um JDK e o Android SDK e verifique de novo.",
    signingOk: "Há uma configuração de assinatura de lançamento com um keystore de envio real.",
    signingMissing:
      "Este projeto não tem assinatura de lançamento do Android configurada, então a compilação seria assinada em modo debug e rejeitada pelo Play.",
    signingFix:
      "Adicione um signingConfig de lançamento com seu keystore de envio (não debug.keystore) em android/app/build.gradle.",
    hostOk: "Este Mac pode assinar e enviar a compilação iOS.",
    hostManual: "Compilações iOS precisam ser assinadas e enviadas a partir de um Mac.",
    hostFix: "Execute o Amble em um Mac para compilar e enviar este app.",
    iosReadyGenerated:
      "O Xcode vai arquivar e exportar o .ipa da App Store. O projeto iOS nativo foi gerado.",
    iosReadyWillGenerate:
      "O Xcode vai arquivar e exportar o .ipa da App Store. O projeto iOS nativo será gerado antes da compilação.",
    iosMissing:
      "O Xcode e suas ferramentas de linha de comando são necessários para compilar e assinar o app iOS.",
    iosFix: "Instale o Xcode, abra-o uma vez e entre com seu Apple ID; depois verifique de novo.",
    reasonNoIdentity:
      "Este projeto ainda não tem seu próprio identificador de bundle nem nome de pacote.",
    nextNoIdentity: "Defina o identificador do app nas configurações do projeto e tente novamente.",
    reasonNoArtifact: "Ainda não há uma compilação assinada para enviar.",
    nextNoArtifact: "Gere primeiro um artefato para a loja e depois envie esse arquivo.",
    reasonArtifactMissing: "Não foi possível encontrar o arquivo da compilação assinada.",
    nextArtifactMissing: "Gere o artefato de novo e envie o arquivo novo.",
    reasonNeedsMac: "Envios para iOS precisam de hardware da Apple para entregar a compilação.",
    nextNeedsMac: "Execute isto em um Mac. Veja {{doc}}.",
    reasonNoFastlane:
      "A ferramenta de envio para a loja, fastlane, não está instalada neste computador.",
    nextNoFastlane:
      "Instale o fastlane uma única vez (gratuito e de código aberto) e tente novamente.",
    nextConnectCredentials: "Conecte suas credenciais da loja e tente novamente.",
    reasonConfigCode:
      "A identidade do app deste projeto não foi verificada porque a configuração dele executa código do projeto.",
    nextConfigCode:
      "Abra Publicar em um cliente Amble atualizado para ler a configuração deste projeto e verificar o lançamento.",
    savedCredential: "Salvo em .amble/store/{{file}} neste computador. Nunca é enviado ao Amble.",
    savedIdentityAndroid: "{{identifier}} salvo como expo.android.package em app.json.",
    savedIdentityIos: "{{identifier}} salvo como expo.ios.bundleIdentifier em app.json.",
    credentialNotJson:
      "Isso não é um JSON válido. Cole o arquivo de chave inteiro, incluindo as chaves.",
    credentialNotKey: "Esse JSON não é um arquivo de chave. Cole o objeto que você baixou.",
    credentialMissingFields:
      "Esta chave não tem {{fields}}. Verifique se você baixou o arquivo certo.",
    noAppJson:
      "Nenhum app.json foi encontrado neste projeto. Crie um ou defina a identidade com app.config.js.",
    appJsonNotObject: "app.json não contém um objeto JSON.",
    appJsonInvalid: "app.json não é um JSON válido. Corrija e tente novamente.",
  },
  screenshots: {
    prepare: "1. Preparar os testes de capturas de tela",
    iosOne:
      "Em um Mac, gere o projeto iOS nativo, se necessário. No Xcode, crie um target de UI Test e compartilhe o scheme dele.",
    iosTwo:
      "Adicione o SnapshotHelper.swift do Fastlane e o teste inicial a esse target. Edite o Snapfile com o caminho do seu ios/*.xcworkspace, o scheme compartilhado e os nomes dos simuladores instalados. O teste chama setupSnapshot antes de iniciar e captura a tela inicial; adicione navegação para mais telas.",
    androidOne:
      "Gere primeiro o projeto Android nativo. No Expo, execute npx expo prebuild --platform android. Esta etapa não envia nenhum lançamento.",
    androidTwo:
      "Adicione as dependências do screengrab e de teste do AndroidX, o AndroidJUnitRunner e as permissões de capturas em debug descritas no guia. Defina o pacote e a MainActivity no teste inicial.",
    androidThree:
      "Compile o app de debug e os testes de instrumentação com as tarefas assembleDebug e assembleAndroidTest do Gradle. Defina app_package_name, app_apk_path e tests_apk_path no Screengrabfile e inicie um emulador ou conecte um dispositivo autorizado.",
    preview:
      "Visualize cada modelo antes de criá-lo. Arquivos existentes são preservados. Regenerar as pastas nativas pode apagar os testes; mantenha sua configuração no controle de versão.",
    openGuide: "Abrir o guia de configuração do Fastlane",
    linkFailed:
      "Não foi possível abrir o guia. Verifique a conexão do navegador e tente novamente.",
    captureFrame: "2. Capturar · 3. Moldura (opcional)",
    captureText:
      "A captura executa seus testes com os idiomas e dispositivos configurados. A moldura usa o ImageMagick e baixa as molduras de dispositivo na primeira execução. As imagens do iOS ficam em fastlane/screenshots; as do Android, em fastlane/metadata/android.",
    reviewUse: "4. Revisar e usar na página da loja",
    reviewIos:
      "Revise as imagens capturadas no Mac. Em Enviar, ative Enviar capturas de tela ao enviar para o App Store Connect. Imagens da App Store com moldura precisam de um Framefile.json com um fundo e as dimensões de saída exigidas pela loja.",
    reviewAndroid:
      "Revise as imagens capturadas no computador e depois adicione-as à sua página do Google Play no Play Console. A ação de lançamento Android do Amble envia a compilação; mudanças em capturas e na página ficam no Play Console.",
  },
  guide: {
    "app-identity": {
      title: "Defina a identidade do app",
      p1: "Todo lançamento em loja precisa do identificador de bundle (Apple) ou do nome de pacote (Google Play) do próprio projeto. Ele deve corresponder ao app que você já criou na loja.",
      p2: "Em app.json, defina expo.android.package para o Google Play e expo.ios.bundleIdentifier para a App Store. Não reutilize a identidade de outro app.",
      p3: "Depois de definir, faça uma nova compilação para que o identificador seja incluído no app.",
      link1: "Referência de configuração de app do Expo",
    },
    "git-source": {
      title: "Publicar a partir de uma branch",
      p1: "Publicar a árvore atual não exige git. Publicar a partir de uma branch exige que o projeto seja um repositório git com essa branch disponível: o Amble troca para a branch e compila o estado commitado dela.",
      p2: "O Amble nunca troca de branch enquanto a árvore de trabalho tiver alterações sem commit. Faça commit ou stash delas primeiro, ou publique a árvore atual.",
      p3: "Suas credenciais da loja ficam em .amble/ dentro do projeto; o Amble nunca as inclui em um commit.",
      link1: "Remotos git",
    },
    "install-fastlane": {
      title: "Instale o fastlane",
      p1: "O fastlane é a ferramenta gratuita e de código aberto que envia sua compilação assinada para o Google Play ou o App Store Connect. Ele roda no seu computador e não precisa de uma conta Amble.",
      p2: "Ele exige Ruby 3.1 ou mais recente. No macOS, o caminho mais simples é o Homebrew, que traz o próprio Ruby: execute brew install fastlane. Onde o Ruby já estiver instalado, execute gem install fastlane.",
      p3: "Confirme que funcionou com fastlane --version e volte para verificar de novo. O Amble pode executar a instalação para você quando encontra um gerenciador de pacotes compatível.",
      link1: "Guia de instalação do fastlane",
      link2: "Projeto fastlane (MIT)",
    },
    "play-credentials": {
      title: "Conecte o Google Play",
      p1: "Abra o Play Console, vá em Detalhes da conta e anote o ID do projeto do Google Cloud listado ali.",
      p2: "Nesse projeto do Google Cloud, ative a API Google Play Android Developer, crie uma conta de serviço e baixe a chave JSON dela.",
      p3: "No Play Console, abra Usuários e permissões e convide o e-mail da conta de serviço. Conceda a ela permissões de lançamento.",
      p4: "Salve o JSON baixado como .amble/store/play-service-account.json dentro do projeto ou aponte a variável de ambiente SUPPLY_JSON_KEY para ele. Mantenha este arquivo fora dos commits.",
      p5: "Você pode verificar a chave com fastlane run validate_play_store_json_key json_key:<path>.",
      link1: "Configuração do Play no fastlane",
      link2: "Abrir o Google Play Console",
    },
    "apple-credentials": {
      title: "Conecte o App Store Connect",
      p1: "No App Store Connect, abra Usuários e acesso, depois Integrações, depois API do App Store Connect, e crie uma chave de equipe com acesso de envio.",
      p2: "Anote o Issuer ID e o Key ID e baixe o arquivo .p8. A Apple só permite baixá-lo uma vez, então guarde-o em local seguro.",
      p3: "Reúna key_id, issuer_id e o conteúdo do .p8 em um único arquivo JSON. Salve-o como .amble/store/asc-api-key.json ou aponte ASC_API_KEY_PATH para ele.",
      p4: "Esta é uma chave de envio. Não é a chave de compras no app nem a senha do seu Apple ID.",
      link1: "Usando a API do App Store Connect",
      link2: "Abrir o App Store Connect",
    },
    "android-signing": {
      title: "Configure a assinatura de lançamento",
      p1: "O Google Play rejeita um bundle assinado com o keystore de debug, então o projeto precisa do próprio keystore de envio. Guarde o keystore e as senhas em local seguro; se os perder, você não poderá atualizar o app.",
      p2: "Gere um com o keytool, depois adicione um signingConfig de lançamento que aponte para o storeFile em android/app/build.gradle e use-o no build type de release.",
      p3: "O Amble se recusa a compilar enquanto só existir a configuração debug do modelo, porque o bundle resultante não seria aceito.",
      link1: "Credenciais locais do Expo",
      link2: "Assinatura de apps Android",
    },
    "android-toolchain": {
      title: "Instale as ferramentas de compilação do Android",
      p1: "Uma compilação de lançamento precisa de um JDK e do Android SDK. O Android Studio instala os dois de uma vez.",
      p2: "O Android Studio define ANDROID_HOME para você. Se instalou o SDK de outro jeito, defina ANDROID_HOME ou ANDROID_SDK_ROOT para o Gradle encontrá-lo.",
      p3: "O Amble reutiliza o Gradle wrapper do projeto, então você não precisa instalar o Gradle separadamente.",
      link1: "Instalar o Android Studio",
    },
    "ios-build": {
      title: "Compile o iOS neste Mac",
      p1: "A Apple exige que compilações iOS sejam assinadas e enviadas a partir de um Mac. O Amble executa a compilação aqui e depois envia o .ipa da App Store.",
      p2: "Instale o Xcode e suas ferramentas de linha de comando, abra o Xcode uma vez e entre com seu Apple ID. O Amble usa a assinatura automática do Xcode, então você não precisa exportar certificados nem perfis.",
      p3: "O Amble incrementa expo.ios.buildNumber antes de cada lançamento para que o App Store Connect aceite um envio repetido. A chave do App Store Connect envia a compilação; ela não a assina.",
      link1: "Assinatura de código no fastlane",
      link2: "Introdução às compilações do Expo",
    },
    "build-android": {
      title: "Compile e envie o bundle",
      p1: "O Amble incrementa expo.android.versionCode, gera o projeto nativo quando ele não existe e executa para você a compilação de lançamento do Gradle.",
      p2: "A compilação gera um .aab em android/app/build/outputs/bundle/release/app-release.aab.",
      p3: "Os envios começam na faixa interna como lançamento em rascunho. Promova para produção em uma etapa separada e deliberada, depois de testar.",
      link1: "Faixas de lançamento do Google Play",
    },
  },
} as const;
