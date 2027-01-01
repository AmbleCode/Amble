import type { SupportedLocale } from "../locales";

/** The Markdown preview's Export menu passes its English sentence to the translator as the key. */
export const reportExportSentenceResources: Record<SupportedLocale, Record<string, string>> = {
  en: {
    Export: "Export",
    "Word (.docx)": "Word (.docx)",
    "Saved {{path}}": "Saved {{path}}",
    "Install Python on the computer with this file to export.":
      "Install Python on the computer with this file to export.",
    "Install python-docx for Python on that computer to export.":
      "Install python-docx for Python on that computer to export.",
    "Install pypdf for Python on that computer to export a PDF.":
      "Install pypdf for Python on that computer to export a PDF.",
    "Install LibreOffice on that computer to export a PDF.":
      "Install LibreOffice on that computer to export a PDF.",
    "The report could not be exported.": "The report could not be exported.",
  },
  ar: {
    Export: "تصدير",
    "Word (.docx)": "Word (.docx)",
    "Saved {{path}}": "تم حفظ {{path}}",
    "Install Python on the computer with this file to export.":
      "ثبّت Python على الكمبيوتر الذي يحتوي هذا الملف للتصدير.",
    "Install python-docx for Python on that computer to export.":
      "ثبّت python-docx لـ Python على ذلك الكمبيوتر للتصدير.",
    "Install pypdf for Python on that computer to export a PDF.":
      "ثبّت pypdf لـ Python على ذلك الكمبيوتر لتصدير PDF.",
    "Install LibreOffice on that computer to export a PDF.":
      "ثبّت LibreOffice على ذلك الكمبيوتر لتصدير PDF.",
    "The report could not be exported.": "تعذر تصدير التقرير.",
  },
  es: {
    Export: "Exportar",
    "Word (.docx)": "Word (.docx)",
    "Saved {{path}}": "Guardado {{path}}",
    "Install Python on the computer with this file to export.":
      "Instala Python en el equipo que tiene este archivo para exportar.",
    "Install python-docx for Python on that computer to export.":
      "Instala python-docx para Python en ese equipo para exportar.",
    "Install pypdf for Python on that computer to export a PDF.":
      "Instala pypdf para Python en ese equipo para exportar un PDF.",
    "Install LibreOffice on that computer to export a PDF.":
      "Instala LibreOffice en ese equipo para exportar un PDF.",
    "The report could not be exported.": "No se pudo exportar el informe.",
  },
  fr: {
    Export: "Exporter",
    "Word (.docx)": "Word (.docx)",
    "Saved {{path}}": "{{path}} enregistré",
    "Install Python on the computer with this file to export.":
      "Installez Python sur l’ordinateur qui contient ce fichier pour exporter.",
    "Install python-docx for Python on that computer to export.":
      "Installez python-docx pour Python sur cet ordinateur pour exporter.",
    "Install pypdf for Python on that computer to export a PDF.":
      "Installez pypdf pour Python sur cet ordinateur pour exporter un PDF.",
    "Install LibreOffice on that computer to export a PDF.":
      "Installez LibreOffice sur cet ordinateur pour exporter un PDF.",
    "The report could not be exported.": "Impossible d’exporter le rapport.",
  },
  ja: {
    Export: "書き出す",
    "Word (.docx)": "Word (.docx)",
    "Saved {{path}}": "{{path}} を保存しました",
    "Install Python on the computer with this file to export.":
      "書き出すには、このファイルがあるコンピューターに Python をインストールしてください。",
    "Install python-docx for Python on that computer to export.":
      "書き出すには、そのコンピューターの Python に python-docx をインストールしてください。",
    "Install pypdf for Python on that computer to export a PDF.":
      "PDF を書き出すには、そのコンピューターの Python に pypdf をインストールしてください。",
    "Install LibreOffice on that computer to export a PDF.":
      "PDF を書き出すには、そのコンピューターに LibreOffice をインストールしてください。",
    "The report could not be exported.": "レポートを書き出せませんでした。",
  },
  ko: {
    Export: "내보내기",
    "Word (.docx)": "Word (.docx)",
    "Saved {{path}}": "{{path}} 저장됨",
    "Install Python on the computer with this file to export.":
      "내보내려면 이 파일이 있는 컴퓨터에 Python을 설치하세요.",
    "Install python-docx for Python on that computer to export.":
      "내보내려면 해당 컴퓨터의 Python에 python-docx를 설치하세요.",
    "Install pypdf for Python on that computer to export a PDF.":
      "PDF를 내보내려면 해당 컴퓨터의 Python에 pypdf를 설치하세요.",
    "Install LibreOffice on that computer to export a PDF.":
      "PDF를 내보내려면 해당 컴퓨터에 LibreOffice를 설치하세요.",
    "The report could not be exported.": "보고서를 내보낼 수 없습니다.",
  },
  "pt-BR": {
    Export: "Exportar",
    "Word (.docx)": "Word (.docx)",
    "Saved {{path}}": "{{path}} salvo",
    "Install Python on the computer with this file to export.":
      "Instale o Python no computador com este arquivo para exportar.",
    "Install python-docx for Python on that computer to export.":
      "Instale o python-docx no Python desse computador para exportar.",
    "Install pypdf for Python on that computer to export a PDF.":
      "Instale o pypdf no Python desse computador para exportar um PDF.",
    "Install LibreOffice on that computer to export a PDF.":
      "Instale o LibreOffice nesse computador para exportar um PDF.",
    "The report could not be exported.": "Não foi possível exportar o relatório.",
  },
  ru: {
    Export: "Экспорт",
    "Word (.docx)": "Word (.docx)",
    "Saved {{path}}": "Сохранено: {{path}}",
    "Install Python on the computer with this file to export.":
      "Чтобы экспортировать, установите Python на компьютере с этим файлом.",
    "Install python-docx for Python on that computer to export.":
      "Чтобы экспортировать, установите python-docx для Python на том компьютере.",
    "Install pypdf for Python on that computer to export a PDF.":
      "Чтобы экспортировать PDF, установите pypdf для Python на том компьютере.",
    "Install LibreOffice on that computer to export a PDF.":
      "Чтобы экспортировать PDF, установите LibreOffice на том компьютере.",
    "The report could not be exported.": "Не удалось экспортировать отчёт.",
  },
  uk: {
    Export: "Експорт",
    "Word (.docx)": "Word (.docx)",
    "Saved {{path}}": "Збережено: {{path}}",
    "Install Python on the computer with this file to export.":
      "Щоб експортувати, установіть Python на комп’ютері з цим файлом.",
    "Install python-docx for Python on that computer to export.":
      "Щоб експортувати, установіть python-docx для Python на тому комп’ютері.",
    "Install pypdf for Python on that computer to export a PDF.":
      "Щоб експортувати PDF, установіть pypdf для Python на тому комп’ютері.",
    "Install LibreOffice on that computer to export a PDF.":
      "Щоб експортувати PDF, установіть LibreOffice на тому комп’ютері.",
    "The report could not be exported.": "Не вдалося експортувати звіт.",
  },
  "zh-CN": {
    Export: "导出",
    "Word (.docx)": "Word (.docx)",
    "Saved {{path}}": "已保存 {{path}}",
    "Install Python on the computer with this file to export.":
      "要导出，请在存放此文件的电脑上安装 Python。",
    "Install python-docx for Python on that computer to export.":
      "要导出，请在该电脑上为 Python 安装 python-docx。",
    "Install pypdf for Python on that computer to export a PDF.":
      "要导出 PDF，请在该电脑上为 Python 安装 pypdf。",
    "Install LibreOffice on that computer to export a PDF.":
      "要导出 PDF，请在该电脑上安装 LibreOffice。",
    "The report could not be exported.": "无法导出报告。",
  },
};
