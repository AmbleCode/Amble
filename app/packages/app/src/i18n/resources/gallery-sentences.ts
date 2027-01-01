import type { SupportedLocale } from "../locales";

/** The picture gallery passes its English sentences to the translator as the keys. */
export const gallerySentenceResources: Record<SupportedLocale, Record<string, string>> = {
  en: {
    "Previous picture": "Previous picture",
    "Next picture": "Next picture",
    "Pictures in this folder": "Pictures in this folder",
    "Unable to open the pictures in this folder.": "Unable to open the pictures in this folder.",
  },
  ar: {
    "Previous picture": "الصورة السابقة",
    "Next picture": "الصورة التالية",
    "Pictures in this folder": "الصور في هذا المجلد",
    "Unable to open the pictures in this folder.": "تعذر فتح الصور في هذا المجلد.",
  },
  es: {
    "Previous picture": "Imagen anterior",
    "Next picture": "Imagen siguiente",
    "Pictures in this folder": "Imágenes de esta carpeta",
    "Unable to open the pictures in this folder.":
      "No se pueden abrir las imágenes de esta carpeta.",
  },
  fr: {
    "Previous picture": "Image précédente",
    "Next picture": "Image suivante",
    "Pictures in this folder": "Images de ce dossier",
    "Unable to open the pictures in this folder.": "Impossible d’ouvrir les images de ce dossier.",
  },
  ja: {
    "Previous picture": "前の画像",
    "Next picture": "次の画像",
    "Pictures in this folder": "このフォルダーの画像",
    "Unable to open the pictures in this folder.": "このフォルダーの画像を開けません。",
  },
  ko: {
    "Previous picture": "이전 사진",
    "Next picture": "다음 사진",
    "Pictures in this folder": "이 폴더의 사진",
    "Unable to open the pictures in this folder.": "이 폴더의 사진을 열 수 없습니다.",
  },
  "pt-BR": {
    "Previous picture": "Imagem anterior",
    "Next picture": "Próxima imagem",
    "Pictures in this folder": "Imagens nesta pasta",
    "Unable to open the pictures in this folder.": "Não foi possível abrir as imagens desta pasta.",
  },
  ru: {
    "Previous picture": "Предыдущее изображение",
    "Next picture": "Следующее изображение",
    "Pictures in this folder": "Изображения в этой папке",
    "Unable to open the pictures in this folder.": "Не удалось открыть изображения в этой папке.",
  },
  uk: {
    "Previous picture": "Попереднє зображення",
    "Next picture": "Наступне зображення",
    "Pictures in this folder": "Зображення в цій папці",
    "Unable to open the pictures in this folder.": "Не вдалося відкрити зображення в цій папці.",
  },
  "zh-CN": {
    "Previous picture": "上一张图片",
    "Next picture": "下一张图片",
    "Pictures in this folder": "此文件夹中的图片",
    "Unable to open the pictures in this folder.": "无法打开此文件夹中的图片。",
  },
};
