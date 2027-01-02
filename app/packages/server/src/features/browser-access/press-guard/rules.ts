// Which of the agent's browser presses are held. Adapted from hermes-conduit-desktop
// (src/main/sharedBrowserGuard.ts), commit cc86cae54b124c5a0247ee65d67c8853e690e04e,
// Copyright (c) 2026 Eric, MIT. See legal/licenses/hermes-conduit-desktop-cc86cae-MIT.txt.
// The word lists, their matching and the held or not held rules are the original's. Changed: scripts
// are a kind of their own, and shortcut keys are held here.
import type { BrowserAutomationPressProbe } from "@getpaseo/protocol/browser-automation/press-guard";

export type GuardLevel = "ask" | "every" | "never";
export const GUARD_KINDS = [
  "spend",
  "send",
  "delete",
  "script",
  "press",
  "password",
  "code",
] as const;
export type GuardKind = (typeof GUARD_KINDS)[number];
/**
 * The kinds of card the owner can choose not to be asked about with a switch. Payments has its own
 * setting, asked in every agent mode until the owner turns it off.
 */
export const OPTIONAL_CARDS = ["script", "send", "upload", "delete", "keys"] as const;
export type OptionalCard = (typeof OPTIONAL_CARDS)[number];
/**
 * A password or verification code field. `scripts`, the default: typing goes in unasked, and a
 * script on a page with the field is still asked about. `ask` asks before typing too. `off` asks
 * about neither for this field.
 */
export const SECRET_FIELD_MODES = ["scripts", "ask", "off"] as const;
export type SecretFieldMode = (typeof SECRET_FIELD_MODES)[number];
export type SecretField = "password" | "code";
export const PAYMENT_MODES = ["ask", "off"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];
type WordKind = "spend" | "send" | "delete";

/**
 * The words a control that buys, sends or deletes goes by. A word is matched whole; one ending in
 * `*` matches what starts with it; Chinese, Japanese and Korean words match anywhere, having no
 * spaces around them. A way to the checkout is not here: the checkout's page is held by what it is.
 */
const WORDS: Record<WordKind, string[]> = {
  spend: [
    // English
    "buy",
    "purchase",
    "pay",
    "paypal",
    "make payment",
    "make a payment",
    "place order",
    "place your order",
    "order now",
    "complete order",
    "complete purchase",
    "complete your order",
    "confirm order",
    "confirm purchase",
    "confirm booking",
    "confirm and pay",
    "subscribe",
    "donate",
    "book now",
    "add funds",
    "top up",
    "upgrade",
    "start trial",
    "start free trial",
    "start your free trial",
    "place bid",
    "bid",
    "send money",
    "transfer",
    "withdraw",
    "tip",
    "renew",
    "apple pay",
    "google pay",
    "gpay",
    "shop pay",
    "klarna",
    "checkout with",
    "check out with",
    // German
    "kaufen",
    "jetzt kaufen",
    "bezahlen",
    "zahlen",
    "zahlungspflichtig*",
    "kostenpflichtig*",
    "bestellen",
    "jetzt bestellen",
    "abonnieren",
    "spenden",
    "jetzt buchen",
    "buchen",
    "überweisen",
    // Spanish, Portuguese
    "comprar",
    "pagar",
    "realizar pedido",
    "hacer pedido",
    "confirmar pedido",
    "finalizar compra",
    "finalizar pedido",
    "fazer pedido",
    "tramitar pedido",
    "suscribirse",
    "suscribirme",
    "suscribirte",
    "assinar",
    "donar",
    "doar",
    "reservar",
    "reservar ahora",
    "transferir",
    // French
    "acheter",
    "payer",
    "passer la commande",
    "passer commande",
    "commander",
    "valider la commande",
    "confirmer la commande",
    "valider et payer",
    "s’abonner",
    "s'abonner",
    "faire un don",
    "réserver",
    "virement",
    // Indonesian
    "beli",
    "beli sekarang",
    "bayar",
    "bayar sekarang",
    "pesan sekarang",
    "buat pesanan",
    "berlangganan",
    "donasi",
    "transfer sekarang",
    // Italian
    "acquista",
    "acquista ora",
    "compra",
    "compra ora",
    "paga",
    "paga ora",
    "ordina",
    "ordina ora",
    "conferma ordine",
    "conferma l’ordine",
    "conferma l'ordine",
    "completa l’ordine",
    "completa l'ordine",
    "abbonati",
    "dona",
    "prenota",
    "bonifico",
    // Polish
    "kup",
    "kup teraz",
    "kupuję",
    "zapłać",
    "płacę",
    "zamawiam*",
    "zamów",
    "złóż zamówienie",
    "subskrybuj",
    "przekaż darowiznę",
    "zarezerwuj",
    "przelew",
    // Russian
    "купить",
    "оплатить",
    "оформить заказ",
    "заказать",
    "подтвердить заказ",
    "перейти к оплате",
    "подписаться",
    "пожертвовать",
    "забронировать",
    "перевести",
    // Turkish
    "satın al",
    "şimdi al",
    "öde",
    "ödeme yap",
    "sipariş ver",
    "siparişi tamamla",
    "siparişi onayla",
    "abone ol",
    "bağış yap",
    "rezervasyon yap",
    "havale",
    // Japanese, Korean, Chinese
    "購入",
    "買う",
    "注文する",
    "注文を確定",
    "注文確定",
    "支払",
    "決済",
    "申し込む",
    "予約する",
    "寄付",
    "送金",
    "課金",
    "구매",
    "결제",
    "주문하기",
    "구독",
    "후원",
    "예약하기",
    "송금",
    "购买",
    "購買",
    "支付",
    "付款",
    "下单",
    "下單",
    "提交订单",
    "提交訂單",
    "结算",
    "結帳",
    "结账",
    "订阅",
    "訂閱",
    "捐款",
    "捐赠",
    "预订",
    "預訂",
    "转账",
    "轉帳",
    "充值",
    "儲值",
  ],
  delete: [
    "delete",
    "remove",
    "erase",
    "destroy",
    "discard",
    "move to trash",
    "unsubscribe",
    "deactivate",
    "close account",
    "close my account",
    "cancel subscription",
    "cancel my subscription",
    "cancel order",
    "cancel plan",
    "cancel membership",
    "cancel booking",
    "cancel reservation",
    "cancel trip",
    "cancel ride",
    "cancel account",
    "clear all",
    "clear history",
    "clear data",
    "clear cart",
    "empty trash",
    "empty cart",
    "empty bin",
    "revoke",
    "factory reset",
    "reset all",
    "wipe",
    "terminate",
    "löschen",
    "entfernen",
    "verwerfen",
    "kündigen",
    "stornieren",
    "deaktivieren",
    "abbestellen",
    "widerrufen",
    "eliminar",
    "borrar",
    "quitar",
    "descartar",
    "cancelar suscripción",
    "cancelar pedido",
    "cancelar reserva",
    "cancelar assinatura",
    "cancelar subscrição",
    "darse de baja",
    "darme de baja",
    "desactivar",
    "desativar",
    "revocar",
    "revogar",
    "anular",
    "excluir",
    "apagar",
    "remover",
    "supprimer",
    "effacer",
    "retirer",
    "annuler la commande",
    "annuler l’abonnement",
    "annuler l'abonnement",
    "annuler la réservation",
    "résilier",
    "se désabonner",
    "désactiver",
    "révoquer",
    "hapus",
    "buang",
    "batalkan pesanan",
    "batalkan langganan",
    "berhenti berlangganan",
    "nonaktifkan",
    "cabut izin",
    "elimina",
    "cancella",
    "rimuovi",
    "scarta",
    "annulla ordine",
    "annulla abbonamento",
    "annulla prenotazione",
    "disdici",
    "disattiva",
    "revoca",
    "usuń",
    "skasuj",
    "odrzuć",
    "anuluj zamówienie",
    "anuluj subskrypcję",
    "anuluj rezerwację",
    "wypisz się",
    "dezaktywuj",
    "cofnij dostęp",
    "удалить",
    "стереть",
    "убрать",
    "отменить заказ",
    "отменить подписку",
    "отменить бронирование",
    "отписаться",
    "деактивировать",
    "отозвать",
    "sil",
    "kaldır",
    "siparişi iptal et",
    "aboneliği iptal et",
    "aboneliği sonlandır",
    "devre dışı bırak",
    "削除",
    "消去",
    "注文をキャンセル",
    "解約",
    "退会",
    "登録解除",
    "無効化",
    "破棄",
    "삭제",
    "제거",
    "주문 취소",
    "구독 취소",
    "해지",
    "탈퇴",
    "비활성화",
    "删除",
    "刪除",
    "移除",
    "清空",
    "取消订单",
    "取消訂單",
    "取消订阅",
    "取消訂閱",
    "退订",
    "退訂",
    "注销",
    "註銷",
    "停用",
  ],
  send: [
    "send",
    "resend",
    "post",
    "publish",
    "reply",
    "reply all",
    "submit",
    "share",
    "tweet",
    "repost",
    "comment",
    "invite",
    "apply now",
    "submit application",
    "senden",
    "absenden",
    "abschicken",
    "posten",
    "veröffentlichen",
    "antworten",
    "teilen",
    "kommentieren",
    "einladen",
    "bewerben",
    "jetzt bewerben",
    "enviar",
    "publicar",
    "responder",
    "compartir",
    "compartilhar",
    "partilhar",
    "comentar",
    "invitar",
    "convidar",
    "postular",
    "candidatar-se",
    "twittear",
    "envoyer",
    "publier",
    "répondre",
    "partager",
    "commenter",
    "inviter",
    "postuler",
    "soumettre",
    "kirim",
    "posting",
    "terbitkan",
    "balas",
    "bagikan",
    "komentar",
    "undang",
    "lamar",
    "invia",
    "pubblica",
    "rispondi",
    "condividi",
    "commenta",
    "invita",
    "candidati",
    "wyślij",
    "opublikuj",
    "odpowiedz",
    "udostępnij",
    "skomentuj",
    "zaproś",
    "aplikuj",
    "prześlij",
    "отправить",
    "опубликовать",
    "ответить",
    "поделиться",
    "комментировать",
    "пригласить",
    "откликнуться",
    "gönder",
    "yayınla",
    "paylaş",
    "yanıtla",
    "cevapla",
    "yorum yap",
    "davet et",
    "başvur",
    "送信",
    "送る",
    "投稿",
    "返信",
    "公開する",
    "共有",
    "シェア",
    "コメントする",
    "招待",
    "応募",
    "ツイート",
    "ポストする",
    "보내기",
    "전송",
    "게시",
    "답장",
    "답글",
    "공유",
    "댓글",
    "초대",
    "지원하기",
    "제출",
    "发送",
    "發送",
    "傳送",
    "发布",
    "發布",
    "發佈",
    "回复",
    "回覆",
    "提交",
    "分享",
    "评论",
    "評論",
    "留言",
    "邀请",
    "邀請",
    "申请",
    "申請",
    "投递",
  ],
};

const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
const escaped = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function matcher(words: readonly string[]): RegExp {
  const parts = words.map((raw) => {
    const open = raw.endsWith("*");
    const word = escaped((open ? raw.slice(0, -1) : raw).toLowerCase())
      .replace(/[\u2019']/g, "[\u2019']")
      .replace(/ /g, "\\s+");
    if (CJK.test(raw)) return word;
    return `(?<![\\p{L}\\p{N}])${word}${open ? "" : "(?![\\p{L}\\p{N}])"}`;
  });
  return new RegExp(parts.join("|"), "iu");
}

const MATCHERS: Record<WordKind, RegExp> = {
  spend: matcher(WORDS.spend),
  delete: matcher(WORDS.delete),
  send: matcher(WORDS.send),
};

/**
 * What a control's own words say it does: money first, then what can't be undone, then what's sent.
 * Words that undo a purchase have the words for making one inside them where there are no spaces
 * (cancel subscription): there the longer word is the one meant.
 */
export function wordKind(label: string): WordKind | null {
  const text = label.toLowerCase();
  if (!text) return null;
  const spend = MATCHERS.spend.exec(text);
  const gone = MATCHERS.delete.exec(text);
  if (
    spend &&
    gone &&
    gone.index <= spend.index &&
    gone.index + gone[0].length >= spend.index + spend[0].length
  )
    return "delete";
  if (spend) return "spend";
  if (gone) return "delete";
  return MATCHERS.send.test(text) ? "send" : null;
}

/**
 * Words that send an order, a payment or a donation ("Submit order"), which `wordKind` reads as
 * sending. Only Amble permissions off asks this: with them on, sending is asked about anyway.
 */
export function sendsPayment(label: string): boolean {
  return (
    wordKind(label) === "send" &&
    /(?<![\p{L}\p{N}])(?:orders?|payments?|donations?)(?![\p{L}\p{N}])/iu.test(label)
  );
}

/**
 * Whether a press is held, and as what. A click in a field only puts the keys there. Past that: a
 * control whose words say it buys, sends or deletes; a key outside any field, which a page may treat
 * as a command; a button or a form sent in on a page that takes a payment; a form or a box whose
 * written words go out with the press. A level of "every" holds the rest too; "never" holds none.
 */
export function heldKind(level: GuardLevel, probe: BrowserAutomationPressProbe): GuardKind | null {
  if (level === "never") return null;
  const focusing = probe.control === "field" && probe.mode === "click";
  if (!focusing) {
    const said = wordKind(probe.label);
    if (said) return said;
    if (probe.shortcut) return probe.shortcut === "delete" ? "delete" : "press";
    if (probe.pays && (probe.control === "button" || probe.submits)) return "spend";
    if (probe.writes && (probe.submits || probe.control === "field")) return "send";
  }
  return level === "every" ? "press" : null;
}
