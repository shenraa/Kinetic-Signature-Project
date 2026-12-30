import { GENERATED_GLOSS_LABELS, GENERATED_PLAY_CONTROLS } from "@/lib/kinesign/i18n/quickSpeakGlosses.generated";
import { GENERATED_PRESET_TRANSLATIONS, GENERATED_QUICK_TAB_LABELS } from "@/lib/kinesign/i18n/quickSpeakPresets.generated";
import { Plus, Play, RotateCcw, Trash2, Volume2 } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";

import { cn } from "@/lib/utils";
import { useApp, useSignLanguage } from "@/lib/kinesign/store";
import { textToSignSequence } from "@/lib/kinesign/engine/textToSignSequence";
import {
  getTtsSnapshot,
  isKokoroSupported,
  preloadKokoro,
  warmTtsPhrases,
  speakText,
  stopSpeech,
  subscribeTtsStatus,
  type TtsStatusSnapshot,
} from "@/lib/kinesign/engine/ttsEngine";
import { SignMotionPlayer } from "@/components/kinesign/stage/SignMotionPlayer";

const SAVED_STORAGE_KEY = "kinesign-quick-speak.saved.v1";

type CategoryId = "everyday" | "saved";

interface PresetPhrase {
  id: string;
  category: Exclude<CategoryId, "saved">;
  signWord: string;
  en: string;
  bm: string;
}

interface SavedPhrase {
  id: string;
  text: string;
}

const PRESET_TRANSLATIONS: Record<string, Partial<Record<string, string>>> = {
  "ev-intro": {
    en: "Hello, I use sign language to communicate.",
    bm: "Helo, saya menggunakan bahasa isyarat untuk berkomunikasi.",
    id: "Halo, saya menggunakan bahasa isyarat untuk berkomunikasi.",
    zh: "\u4f60\u597d\uff0c\u6211\u4f7f\u7528\u624b\u8bed\u8fdb\u884c\u4ea4\u6d41\u3002",
    ar: "\u0645\u0631\u062d\u0628\u0627\u064b\u060c \u0623\u0633\u062a\u062e\u062f\u0645 \u0644\u063a\u0629 \u0627\u0644\u0625\u0634\u0627\u0631\u0629 \u0644\u0644\u062a\u0648\u0627\u0635\u0644.",
    tl: "Kumusta, gumagamit ako ng sign language para makipag-usap.",
    ja: "\u3053\u3093\u306b\u3061\u306f\u3001\u30b3\u30df\u30e5\u30cb\u30b1\u30fc\u30b7\u30e7\u30f3\u306b\u624b\u8a71\u3092\u4f7f\u3063\u3066\u3044\u307e\u3059\u3002",
    ko: "\uc548\ub155\ud558\uc138\uc694, \uc800\ub294 \uc218\uc5b4\ub97c \uc0ac\uc6a9\ud574 \uc18c\ud1b5\ud569\ub2c8\ub2e4.",
    fr: "Bonjour, j'utilise la langue des signes pour communiquer.",
    es: "Hola, uso lengua de se\u00f1as para comunicarme.",
    de: "Hallo, ich benutze Geb\u00e4rdensprache zur Verst\u00e4ndigung.",
    pt: "Ol\u00e1, eu uso l\u00edngua de sinais para me comunicar.",
    it: "Ciao, uso la lingua dei segni per comunicare.",
    ru: "\u0417\u0434\u0440\u0430\u0432\u0441\u0442\u0432\u0443\u0439\u0442\u0435, \u044f \u043e\u0431\u0449\u0430\u044e\u0441\u044c \u043d\u0430 \u0436\u0435\u0441\u0442\u043e\u0432\u043e\u043c \u044f\u0437\u044b\u043a\u0435.",
    hi: "\u0928\u092e\u0938\u094d\u0924\u0947, \u092e\u0948\u0902 \u092c\u093e\u0924\u091a\u0940\u0924 \u0915\u0947 \u0932\u093f\u090f \u0938\u093e\u0902\u0915\u0947\u0924\u093f\u0915 \u092d\u093e\u0937\u093e \u0915\u093e \u0909\u092a\u092f\u094b\u0917 \u0915\u0930\u0924\u093e \u0939\u0942\u0901\u0964",
  },
  "ev-reply": {
    en: "Please speak clearly or type your reply on screen.",
    bm: "Sila bercakap dengan jelas atau taip balasan anda pada skrin.",
    id: "Silakan berbicara dengan jelas atau ketik balasan Anda di layar.",
    zh: "\u8bf7\u6e05\u6670\u5730\u8bf4\u8bdd\u6216\u5728\u5c4f\u5e55\u4e0a\u8f93\u5165\u60a8\u7684\u56de\u590d\u3002",
    ar: "\u064a\u0631\u062c\u0649 \u0627\u0644\u062a\u062d\u062f\u062b \u0628\u0648\u0636\u0648\u062d \u0623\u0648 \u0643\u062a\u0627\u0628\u0629 \u0631\u062f\u0643 \u0639\u0644\u0649 \u0627\u0644\u0634\u0627\u0634\u0629.",
    tl: "Mangyaring magsalita nang malinaw o i-type ang iyong sagot sa screen.",
    ja: "\u306f\u3063\u304d\u308a\u3068\u8a71\u3059\u304b\u3001\u753b\u9762\u306b\u8fd4\u4fe1\u3092\u5165\u529b\u3057\u3066\u304f\u3060\u3055\u3044\u3002",
    ko: "\ub610\ubc15\ub610\ubc15 \ub9d0\uc500\ud558\uc2dc\uac70\ub098 \ud654\uba74\uc5d0 \ub2f5\ubcc0\uc744 \uc785\ub825\ud574 \uc8fc\uc138\uc694.",
    fr: "Veuillez parler clairement ou taper votre r\u00e9ponse \u00e0 l'\u00e9cran.",
    es: "Por favor, hable claro o escriba su respuesta en la pantalla.",
    de: "Bitte sprechen Sie deutlich oder tippen Sie Ihre Antwort auf den Bildschirm.",
    pt: "Por favor, fale claramente ou digite sua resposta na tela.",
    it: "Per favore, parla chiaramente o digita la tua risposta sullo schermo.",
    ru: "\u041f\u043e\u0436\u0430\u043b\u0443\u0439\u0441\u0442\u0430, \u0433\u043e\u0432\u043e\u0440\u0438\u0442\u0435 \u0447\u0451\u0442\u043a\u043e \u0438\u043b\u0438 \u043d\u0430\u043f\u0435\u0447\u0430\u0442\u0430\u0439\u0442\u0435 \u043e\u0442\u0432\u0435\u0442 \u043d\u0430 \u044d\u043a\u0440\u0430\u043d\u0435.",
    hi: "\u0915\u0943\u092a\u092f\u093e \u0938\u094d\u092a\u0937\u094d\u091f \u092c\u094b\u0932\u0947\u0902 \u092f\u093e \u0938\u094d\u0915\u094d\u0930\u0940\u0928 \u092a\u0930 \u0905\u092a\u0928\u093e \u0909\u0924\u094d\u0924\u0930 \u091f\u093e\u0907\u092a \u0915\u0930\u0947\u0902\u0964",
  },
  "ev-repeat": {
    en: "Could you repeat that more slowly?",
    bm: "Boleh ulang dengan lebih perlahan?",
    id: "Bisakah Anda mengulanginya lebih pelan?",
    zh: "\u60a8\u80fd\u6162\u4e00\u70b9\u518d\u8bf4\u4e00\u904d\u5417\uff1f",
    ar: "\u0647\u0644 \u064a\u0645\u0643\u0646\u0643 \u0625\u0639\u0627\u062f\u0629 \u0630\u0644\u0643 \u0628\u0634\u0643\u0644 \u0623\u0628\u0637\u0623\u061f",
    tl: "Maaari mo bang ulitin iyon nang mas mabagal?",
    ja: "\u3082\u3046\u5c11\u3057\u3086\u3063\u304f\u308a\u7e70\u308a\u8fd4\u3057\u3066\u3044\u305f\u3060\u3051\u307e\u3059\u304b\uff1f",
    ko: "\uc870\uae08 \ub354 \ucc9c\ucc9c\ud788 \ub2e4\uc2dc \ub9d0\uc500\ud574 \uc8fc\uc2dc\uaca0\uc5b4\uc694?",
    fr: "Pourriez-vous r\u00e9p\u00e9ter cela plus lentement ?",
    es: "\u00bfPodr\u00eda repetir eso m\u00e1s despacio?",
    de: "K\u00f6nnten Sie das bitte langsamer wiederholen?",
    pt: "Voc\u00ea poderia repetir isso mais devagar?",
    it: "Potresti ripeterlo pi\u00f9 lentamente?",
    ru: "\u041d\u0435 \u043c\u043e\u0433\u043b\u0438 \u0431\u044b \u0432\u044b \u043f\u043e\u0432\u0442\u043e\u0440\u0438\u0442\u044c \u044d\u0442\u043e \u043c\u0435\u0434\u043b\u0435\u043d\u043d\u0435\u0435?",
    hi: "\u0915\u094d\u092f\u093e \u0906\u092a \u0907\u0938\u0947 \u0925\u094b\u0921\u093c\u093e \u0927\u0940\u0930\u0947 \u0926\u094b\u0939\u0930\u093e \u0938\u0915\u0924\u0947 \u0939\u0948\u0902?",
  },
  "ev-thanks": {
    en: "Thank you for your help.",
    bm: "Terima kasih atas bantuan anda.",
    id: "Terima kasih atas bantuan Anda.",
    zh: "\u8c22\u8c22\u4f60\u7684\u5e2e\u52a9\u3002",
    ar: "\u0634\u0643\u0631\u0627\u064b \u0644\u0643 \u0639\u0644\u0649 \u0645\u0633\u0627\u0639\u062f\u062a\u0643.",
    tl: "Salamat sa iyong tulong.",
    ja: "\u3054\u5354\u529b\u3042\u308a\u304c\u3068\u3046\u3054\u3056\u3044\u307e\u3059\u3002",
    ko: "\ub3c4\uc640\uc8fc\uc154\uc11c \uac10\uc0ac\ud569\ub2c8\ub2e4.",
    fr: "Merci pour votre aide.",
    es: "Gracias por su ayuda.",
    de: "Vielen Dank f\u00fcr Ihre Hilfe.",
    pt: "Obrigado pela sua ajuda.",
    it: "Grazie per il tuo aiuto.",
    ru: "\u0421\u043f\u0430\u0441\u0438\u0431\u043e \u0437\u0430 \u0432\u0430\u0448\u0443 \u043f\u043e\u043c\u043e\u0449\u044c.",
    hi: "\u0906\u092a\u0915\u0940 \u092e\u0926\u0926 \u0915\u0947 \u0932\u093f\u090f \u0927\u0928\u094d\u092f\u0935\u093e\u0926\u0964",
  },
  "ev-wait": {
    en: "One moment please, I am typing my message.",
    bm: "Tunggu sebentar, saya sedang menaip mesej saya.",
    id: "Tunggu sebentar, saya sedang mengetik pesan saya.",
    zh: "\u8bf7\u7a0d\u7b49\uff0c\u6211\u6b63\u5728\u8f93\u5165\u6d88\u606f\u3002",
    ar: "\u0644\u062d\u0638\u0629 \u0645\u0646 \u0641\u0636\u0644\u0643\u060c \u0623\u0646\u0627 \u0623\u0643\u062a\u0628 \u0631\u0633\u0627\u0644\u062a\u064a.",
    tl: "Sandali lang po, tina-type ko ang aking mensahe.",
    ja: "\u5c11\u3005\u304a\u5f85\u3061\u304f\u3060\u3055\u3044\u3001\u30e1\u30c3\u30bb\u30fc\u30b8\u3092\u5165\u529b\u3057\u3066\u3044\u307e\u3059\u3002",
    ko: "\uc7a0\uc2dc\ub9cc \uae30\ub2e4\ub824 \uc8fc\uc138\uc694, \uba54\uc2dc\uc9c0\ub97c \uc785\ub825\ud558\uace0 \uc788\uc2b5\ub2c8\ub2e4.",
    fr: "Un instant s'il vous pla\u00eet, je tape mon message.",
    es: "Un momento por favor, estoy escribiendo mi mensaje.",
    de: "Einen Moment bitte, ich tippe meine Nachricht.",
    pt: "Um momento por favor, estou digitando minha mensagem.",
    it: "Un momento per favore, sto scrivendo il mio messaggio.",
    ru: "\u041e\u0434\u043d\u0443 \u043c\u0438\u043d\u0443\u0442\u0443, \u043f\u043e\u0436\u0430\u043b\u0443\u0439\u0441\u0442\u0430, \u044f \u043f\u0435\u0447\u0430\u0442\u0430\u044e \u0441\u0432\u043e\u0451 \u0441\u043e\u043e\u0431\u0449\u0435\u043d\u0438\u0435.",
    hi: "\u0915\u0943\u092a\u092f\u093e \u090f\u0915 \u0915\u094d\u0937\u0923 \u0930\u0941\u0915\u0947\u0902, \u092e\u0948\u0902 \u0905\u092a\u0928\u093e \u0938\u0902\u0926\u0947\u0936 \u091f\u093e\u0907\u092a \u0915\u0930 \u0930\u0939\u093e \u0939\u0942\u0901\u0964",
  },
  "ev-help": {
    en: "Excuse me, I need help with something.",
    bm: "Maaf, saya perlukan bantuan untuk sesuatu.",
    id: "Permisi, saya butuh bantuan untuk sesuatu.",
    zh: "\u6253\u6270\u4e00\u4e0b\uff0c\u6211\u9700\u8981\u5e2e\u52a9\u3002",
    ar: "\u0639\u0630\u0631\u0627\u064b\u060c \u0623\u062d\u062a\u0627\u062c \u0625\u0644\u0649 \u0645\u0633\u0627\u0639\u062f\u0629 \u0641\u064a \u0623\u0645\u0631 \u0645\u0627.",
    tl: "Paumanhin, kailangan ko ng tulong sa isang bagay.",
    ja: "\u3059\u307f\u307e\u305b\u3093\u3001\u5c11\u3057\u624b\u52a9\u3051\u304c\u5fc5\u8981\u3067\u3059\u3002",
    ko: "\uc2e4\ub840\ud569\ub2c8\ub2e4, \ub3c4\uc6c0\uc774 \uc880 \ud544\uc694\ud569\ub2c8\ub2e4.",
    fr: "Excusez-moi, j'ai besoin d'aide pour quelque chose.",
    es: "Disculpe, necesito ayuda con algo.",
    de: "Entschuldigung, ich brauche bei etwas Hilfe.",
    pt: "Com licen\u00e7a, preciso de ajuda com uma coisa.",
    it: "Scusi, ho bisogno di aiuto per qualcosa.",
ru: "\u0418\u0437\u0432\u0438\u043d\u0438\u0442\u0435, \u043c\u043d\u0435 \u043d\u0443\u0436\u043d\u0430 \u043f\u043e\u043c\u043e\u0449\u044c.",
hi: "\u0915\u094d\u0937\u092e\u093e \u0915\u0940\u091c\u093f\u090f, \u092e\u0941\u091d\u0947 \u0915\u093f\u0938\u0940 \u091a\u0940\u091c\u093c \u092e\u0947\u0902 \u092e\u0926\u0926 \u091a\u093e\u0939\u093f\u090f\u0964",
},
"ev-understand": {
en: "Yes, I understand. Thank you.",
bm: "Ya, saya faham. Terima kasih.",
id: "Ya, saya mengerti. Terima kasih.",
zh: "\u662f\u7684\uff0c\u6211\u660e\u767d\u4e86\u3002\u8c22\u8c22\u3002",
ar: "\u0646\u0639\u0645\u060c \u0623\u0646\u0627 \u0623\u0641\u0647\u0645. \u0634\u0643\u0631\u0627\u064b \u0644\u0643.",
tl: "Oo, naiintindihan ko. Salamat.",
ja: "\u306f\u3044\u3001\u308f\u304b\u308a\u307e\u3057\u305f\u3002\u3042\u308a\u304c\u3068\u3046\u3054\u3056\u3044\u307e\u3059\u3002",
ko: "\ub124, \uc774\ud574\ud588\uc2b5\ub2c8\ub2e4. \uac10\uc0ac\ud569\ub2c8\ub2e4.",
fr: "Oui, je comprends. Merci.",
es: "S\u00ed, entiendo. Gracias.",
de: "Ja, ich verstehe. Danke.",
pt: "Sim, eu entendo. Obrigado.",
it: "S\u00ec, ho capito. Grazie.",
ru: "\u0414\u0430, \u044f \u043f\u043e\u043d\u0438\u043c\u0430\u044e. \u0421\u043f\u0430\u0441\u0438\u0431\u043e.",
hi: "\u0939\u093e\u0901, \u092e\u0948\u0902 \u0938\u092e\u091d \u0917\u092f\u093e\u0964 \u0927\u0928\u094d\u092f\u0935\u093e\u0926\u0964",
},
"ev-write": {
en: "Could you write that down for me?",
bm: "Boleh tolong tuliskan untuk saya?",
id: "Bisakah Anda menuliskannya untuk saya?",
zh: "\u60a8\u80fd\u5e2e\u6211\u5199\u4e0b\u6765\u5417\uff1f",
ar: "\u0647\u0644 \u064a\u0645\u0643\u0646\u0643 \u0643\u062a\u0627\u0628\u062a\u0647 \u0644\u064a\u061f",
tl: "Maaari mo bang isulat iyon para sa akin?",
ja: "\u305d\u308c\u3092\u66f8\u3044\u3066\u3044\u305f\u3060\u3051\u307e\u3059\u304b\uff1f",
ko: "\uadf8\uac83\uc744 \uc801\uc5b4 \uc8fc\uc2dc\uaca0\uc5b4\uc694?",
fr: "Pourriez-vous me l'\u00e9crire ?",
es: "\u00bfPodr\u00eda anotarlo por m\u00ed?",
de: "K\u00f6nnten Sie das bitte f\u00fcr mich aufschreiben?",
pt: "Voc\u00ea poderia anotar isso para mim?",
it: "Potresti scriverlo per me?",
ru: "\u041d\u0435 \u043c\u043e\u0433\u043b\u0438 \u0431\u044b \u0432\u044b \u0437\u0430\u043f\u0438\u0441\u0430\u0442\u044c \u044d\u0442\u043e \u0434\u043b\u044f \u043c\u0435\u043d\u044f?",
hi: "\u0915\u094d\u092f\u093e \u0906\u092a \u0907\u0938\u0947 \u092e\u0947\u0930\u0947 \u0932\u093f\u090f \u0932\u093f\u0916 \u0938\u0915\u0924\u0947 \u0939\u0948\u0902?",
},
};
const QUICK_PHRASES_TAB_LABEL: Record<string, string> = {
en: "Quick Phrases",
bm: "Frasa Pantas",
id: "Frasa Cepat",
zh: "\u5feb\u6377\u77ed\u8bed",
ar: "\u0639\u0628\u0627\u0631\u0627\u062a \u0633\u0631\u064a\u0639\u0629",
tl: "Mabilisang Parirala",
ja: "\u30af\u30a4\u30c3\u30af\u30d5\u30ec\u30fc\u30ba",
ko: "\ube60\ub978 \ubb38\uad6c",
fr: "Phrases rapides",
es: "Frases r\u00e1pidas",
de: "Schnellphrasen",
pt: "Frases r\u00e1pidas",
it: "Frasi rapide",
ru: "\u0411\u044b\u0441\u0442\u0440\u044b\u0435 \u0444\u0440\u0430\u0437\u044b",
hi: "\u0924\u094d\u0935\u0930\u093f\u0924 \u0935\u093e\u0915\u094d\u092f\u093e\u0902\u0936",
};function getPresetText(item: PresetPhrase, lang: string): string {
  const hardcoded = PRESET_TRANSLATIONS[item.id]?.[lang];
  if (hardcoded) return hardcoded;
  const generated = GENERATED_PRESET_TRANSLATIONS[item.id]?.[lang];
  if (generated && (lang === "en" || generated !== item.en)) return generated;
  return lang === "bm" ? item.bm : item.en;
}

const PRESET_PHRASES: PresetPhrase[] = [
  {
    id: "ev-intro",
    category: "everyday",
    signWord: "HELLO",
    en: "Hello, I use sign language to communicate.",
    bm: "Helo, saya menggunakan bahasa isyarat untuk berkomunikasi.",
  },
  {
    id: "ev-reply",
    category: "everyday",
    signWord: "PLEASE",
    en: "Please speak clearly or type your reply on screen.",
    bm: "Sila bercakap dengan jelas atau taip balasan anda pada skrin.",
  },
  {
    id: "ev-repeat",
    category: "everyday",
    signWord: "UNDERSTAND",
    en: "Could you repeat that more slowly?",
    bm: "Boleh ulang dengan lebih perlahan?",
  },
  {
    id: "ev-thanks",
    category: "everyday",
    signWord: "THANK_YOU",
    en: "Thank you for your help.",
    bm: "Terima kasih atas bantuan anda.",
  },
  {
    id: "ev-wait",
    category: "everyday",
    signWord: "WAIT",
    en: "One moment please, I am typing my message.",
    bm: "Tunggu sebentar, saya sedang menaip mesej saya.",
  },
  {
    id: "ev-help",
    category: "everyday",
    signWord: "HELP",
    en: "Excuse me, I need help with something.",
    bm: "Maaf, saya perlukan bantuan untuk sesuatu.",
  },
  {
    id: "ev-understand",
    category: "everyday",
    signWord: "YES",
    en: "Yes, I understand. Thank you.",
    bm: "Ya, saya faham. Terima kasih.",
  },
  {
    id: "ev-write",
    category: "everyday",
    signWord: "WRITE",
    en: "Could you write that down for me?",
    bm: "Boleh tolong tuliskan untuk saya?",
  },
];

const KEYWORD_TO_SIGN: Array<[string[], string]> = [
  [["hello", "hi", "helo", "hai"], "HELLO"],
  [["thank", "thanks", "terima kasih"], "THANK_YOU"],
  [["please", "sila", "tolong"], "PLEASE"],
  [["sorry", "maaf"], "SORRY"],
  [["help", "bantuan"], "HELP"],
  [["water", "air", "minum"], "WATER"],
  [["eat", "food", "makan"], "EAT"],
  [["hospital", "clinic", "klinik"], "HOSPITAL"],
  [["doctor", "doktor", "nurse"], "DOCTOR"],
  [["pain", "hurt", "sakit"], "PAIN"],
  [["toilet", "washroom", "tandas"], "TOILET"],
  [["home", "house", "rumah"], "HOME"],
  [["money", "pay", "bayar", "wang", "duit"], "MONEY"],
  [["stop", "berhenti"], "STOP"],
  [["wait", "tunggu"], "WAIT"],
  [["understand", "faham"], "UNDERSTAND"],
];

function inferSignWordFromText(text: string): string {
  const lower = text.toLowerCase();

  for (const [keywords, word] of KEYWORD_TO_SIGN) {
    if (keywords.some((kw) => lower.includes(kw))) {
      return word;
    }
  }

  return "HELLO";
}

function loadSavedPhrases(): SavedPhrase[] {
  if (typeof window === "undefined") return [];

  try {
    const raw = window.localStorage.getItem(SAVED_STORAGE_KEY);
    if (!raw) return [];

    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];

    return parsed.filter(
      (item): item is SavedPhrase =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as SavedPhrase).id === "string" &&
        typeof (item as SavedPhrase).text === "string" &&
        (item as SavedPhrase).text.trim().length > 0,
    );
  } catch {
    return [];
  }
}

function persistSavedPhrases(list: SavedPhrase[]) {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(list));
  } catch {
  }
}


const PRESET_WAV_BY_ID: Record<string, string> = {
  "ev-intro": "/audio/ev-intro-female.wav",
  "ev-reply": "/audio/ev-reply-female.wav",
  "ev-repeat": "/audio/ev-repeat-female.wav",
  "ev-thanks": "/audio/ev-thanks-female.wav",
  "ev-wait": "/audio/ev-wait-female.wav",
  "ev-help": "/audio/ev-help-female.wav",
  "ev-understand": "/audio/ev-understand-female.wav",
  "ev-write": "/audio/ev-write-female.wav",
};
let activePresetEl: HTMLAudioElement | null = null;

function normalizeCustomToEnglishGlossText(raw: string, uiLang: string): string {
  if (!raw || uiLang === "en") return raw;
  const dict = GENERATED_GLOSS_LABELS[uiLang];
  if (!dict) return raw;
  const rev = new Map<string, string>();
  for (const [enKey, locVal] of Object.entries(dict)) {
    if (locVal) rev.set(locVal.trim().toUpperCase(), enKey.replace(/_/g, " "));
  }
  return raw.split(/(\s+|[.,!?;:()]+)/).map((part) => rev.get(part.trim().toUpperCase()) ?? part).join("");
}
export function QuickSpeak() {
  const { state, lang, t1 } = useApp();
  const { signLang } = useSignLanguage();

  const [category, setCategory] = useState<CategoryId>("everyday");
  const [saved, setSaved] = useState<SavedPhrase[]>([]);
  const [draft, setDraft] = useState("");
  const [activeId, setActiveId] = useState<string>("ev-intro");
  const [activeText, setActiveText] = useState<string>(
    getPresetText(PRESET_PHRASES[0]!, lang),
  );
  const [activeQueueIdx, setActiveQueueIdx] = useState(0);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [hasPlayedActive, setHasPlayedActive] = useState(false);
  const [speakError, setSpeakError] = useState<string | null>(null);
  const [ttsSnap, setTtsSnap] = useState<TtsStatusSnapshot>(() =>
    getTtsSnapshot(),
  );

  const playSeqRef = useRef(0);

  useEffect(() => {
    setSaved(loadSavedPhrases());
  }, []);

  useEffect(() => subscribeTtsStatus(setTtsSnap), []);
  useEffect(() => () => stopSpeech(), []);



  useEffect(() => {
    const matchedPreset = PRESET_PHRASES.find((p) => p.id === activeId);

    if (matchedPreset) {
      setActiveText(getPresetText(matchedPreset, lang));
    }
  }, [lang, activeId]);

  const langSupported = true;

  const activeSignWord = useMemo(() => {
    const matchedPreset = PRESET_PHRASES.find((p) => p.id === activeId);

    if (matchedPreset) return matchedPreset.signWord;

    return inferSignWordFromText(activeText);
  }, [activeId, activeText]);

  const signQueue = useMemo(() => {
const matchedPreset = PRESET_PHRASES.find((p) => p.id === activeId);
const signSource = matchedPreset ? matchedPreset.en : normalizeCustomToEnglishGlossText(activeText, lang);
return textToSignSequence(signSource, signLang);
}, [activeId, activeText, signLang]);

  const handleActiveWordChange = useCallback((_word: string, index: number) => {
    setActiveQueueIdx(index);
  }, []);

  useEffect(() => {
    setActiveQueueIdx(0);
    setHasPlayedActive(false);
  }, [activeText]);

  const matchedDictionarySign = useMemo(() => {
    return (
      state.signs.find(
        (s) =>
          s.id.toUpperCase() === activeSignWord ||
          s.keywords.some(
            (k) =>
              k.toUpperCase().replace(/\s+/g, "_") === activeSignWord,
          ),
      ) ?? null
    );
  }, [state.signs, activeSignWord]);

  const playPhrase = useCallback(
    async (text: string, id?: string) => {
      const clean = text.trim();
      if (!clean) return;

      const mine = ++playSeqRef.current;

      if (id) setActiveId(id);

      setActiveText(clean);
      setSpeakError(null);
      setIsSpeaking(true);
      setHasPlayedActive(true);

      stopSpeech();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try { window.speechSynthesis.cancel(); } catch {}
      }
      if (activePresetEl) {
        try {
          activePresetEl.pause();
          activePresetEl.currentTime = 0;
          activePresetEl.src = "";
        } catch {}
        activePresetEl = null;
      }

      const targetId = id ?? activeId;
      const presetWavs = PRESET_WAV_BY_ID[targetId] ? (lang === "en" ? PRESET_WAV_BY_ID[targetId] : "/audio/presets/" + lang + "/" + targetId + ".wav") : undefined;
      if (presetWavs) {
        try {
          const wavUrl = presetWavs;
          const audioEl = new Audio(wavUrl);
          audioEl.playbackRate = state.speechRate || 1;
          activePresetEl = audioEl;
          await audioEl.play();
          if (mine === playSeqRef.current) setIsSpeaking(false);
          return;
        } catch (err) {
          console.warn("[QuickSpeak] Direct WAV playback failed, falling back to Galileo Speech:", err);
        }
      }

      try {
        const res = await speakText(clean, {
          lang: state.profile.lang,
          voice: state.kokoroVoice,
          speed: state.speechRate,
        });

        if (mine === playSeqRef.current && !res.ok) {
          setSpeakError(res.error ?? t1("speakUnsupported"));
        }
      } finally {
        if (mine === playSeqRef.current) {
          setIsSpeaking(false);
        }
      }
    },
    [state.profile.lang, state.kokoroVoice, state.speechRate, t1],
  );

  const handleSaveCustom = (e: FormEvent) => {
    e.preventDefault();

    const clean = draft.trim();
    if (!clean) return;

    const existing = saved.find(
      (s) => s.text.toLowerCase() === clean.toLowerCase(),
    );

    if (existing) {
      setDraft("");
      setCategory("saved");
      void playPhrase(existing.text, existing.id);
      return;
    }

    const nextItem: SavedPhrase = {
      id: `saved-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      text: clean.slice(0, 180),
    };

    const next = [nextItem, ...saved];

    setSaved(next);
    persistSavedPhrases(next);
    setDraft("");
    setCategory("saved");
    void playPhrase(nextItem.text, nextItem.id);
  };

  const handleRemoveSaved = (id: string) => {
    const next = saved.filter((item) => item.id !== id);

    setSaved(next);
    persistSavedPhrases(next);

    if (activeId === id) {
      const fallback = PRESET_PHRASES[0]!;

      setActiveId(fallback.id);
      setActiveText(getPresetText(fallback, lang));
    }
  };

  const categories: { id: CategoryId; label: string; count?: number }[] =
    useMemo(
      () => [
        { id: "everyday", label: QUICK_PHRASES_TAB_LABEL[lang] ?? (GENERATED_QUICK_TAB_LABELS[lang] !== "Quick Phrases" ? GENERATED_QUICK_TAB_LABELS[lang] : undefined) ?? "Quick Phrases" },
        
        {
          id: "saved",
          label: t1("quickSpeakCatSaved"),
          count: saved.length,
        },
      ],
      [t1, saved.length],
    );

  const visiblePresets = useMemo(
    () =>
      category === "saved"
        ? []
        : PRESET_PHRASES.filter((item) => item.category === category).map(
            (item) => ({
              id: item.id,
              text: getPresetText(item, lang),
            }),
          ),
    [category, lang],
  );

  const isSynthesizing = ttsSnap.isGenerating;

  const backendSuffix =
    ttsSnap.backend === "webgpu"
      ? " (WebGPU)"
      : ttsSnap.backend === "wasm"
        ? " (WASM)"
        : "";

  const statusText = !langSupported
    ? t1("ttsStatusFallback")
    : ttsSnap.status === "loading"
      ? `${t1("ttsStatusLoading")}${ttsSnap.progress !== null ? ` (${ttsSnap.progress}%)` : ""}`
      : isSynthesizing
        ? t1("quickSpeakSynthesizing")
        : ttsSnap.status === "ready"
          ? `${t1("ttsStatusReady")}${backendSuffix}`
          : ttsSnap.status === "error"
            ? `${t1("ttsStatusError")}: ${ttsSnap.error ?? "Unknown error"}`
            : t1("ttsStatusIdle");

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 py-1 sm:gap-8 sm:py-2">
      {/* Split Banner: High-Contrast Active Phrase + 3D Upper-Body Sign Mannequin */}
      <section className="grid overflow-hidden rounded-[3px] border border-[#253037] bg-[#151C20] lg:grid-cols-[minmax(0,1fr)_minmax(260px,0.8fr)]">
        <div className="flex min-w-0 flex-col justify-between gap-5 p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-sans text-xs font-medium tracking-normal text-[#8FA8B8]">
              {t1("quickSpeakBannerLabel")}
            </p>

            <span
              data-testid="quick-speak-tts-status"
              role="status"
              aria-live="polite"
              className={cn(
                "font-sans text-xs font-medium tracking-normal",
                !langSupported
                  ? "text-[#8FA8B8]"
                  : ttsSnap.status === "error"
                    ? "text-rose-300"
                    : ttsSnap.status === "ready"
                      ? "text-match-ink"
                      : ttsSnap.status === "loading"
                        ? "text-[#E5C07B]"
                        : "text-[#8FA8B8]",
              )}
            >
              {statusText}
            </span>
          </div>

          <div className="space-y-3">
            <p className="text-xl font-medium leading-relaxed tracking-tight text-[#F7F5F0] sm:text-2xl">
              {activeText || t1("quickSpeakEmpty")}
            </p>

            {signQueue.length > 0 && (
              <div
                aria-label="Sign gloss sequence"
                className="flex flex-wrap items-center gap-1.5 pt-1"
              >
                {signQueue.map((token, idx) => {
                  const isCurrent = idx === activeQueueIdx;
                  return (
                    <span
                      key={`${token}-${idx}`}
                      className={cn(
                        "rounded border px-2 py-0.5 font-sans text-[11px] font-medium tracking-wide transition-colors",
                        isCurrent
                          ? "border-[#E5C07B]/70 bg-[#E5C07B]/15 text-[#E5C07B]"
                          : "border-[#253037] bg-[#0E1316]/70 text-[#8FA8B8]",
                      )}
                    >
                      {GENERATED_GLOSS_LABELS[lang]?.[token.toUpperCase()] ?? token.replace(/_/g, " ")}
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!activeText || isSpeaking}
              onClick={() => void playPhrase(activeText, activeId)}
              data-testid="quick-speak-replay"
              className="tap inline-flex items-center gap-2 rounded-[2px] bg-[#E5C07B] px-5 py-2.5 text-sm font-semibold text-[#0E1316] transition-colors hover:bg-[#ebd098] disabled:opacity-60"
            >
              {hasPlayedActive ? (
                <RotateCcw
                  className={cn("size-4", isSynthesizing && "animate-spin")}
                  strokeWidth={2}
                  aria-hidden="true"
                />
              ) : (
                <Play
                  className="size-4 fill-current"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              )}
              {isSynthesizing
                ? t1("quickSpeakSynthesizing")
                : hasPlayedActive ? (GENERATED_PLAY_CONTROLS[lang]?.replay ?? "Replay") : (GENERATED_PLAY_CONTROLS[lang]?.play ?? "Play")}
            </button>

            {speakError && (
              <p className="text-xs text-rose-300" role="alert">
                {speakError}
              </p>
            )}
          </div>
        </div>

        <div className="relative min-h-[280px] border-t border-[#253037] bg-[#0E1316] lg:min-h-[340px] lg:border-l lg:border-t-0">
          <SignMotionPlayer
            word={activeSignWord}
            signQueue={signQueue}
            onActiveWordChange={handleActiveWordChange}
            sign={matchedDictionarySign}
            langCode={signLang}
          />
        </div>
      </section>

      {/* Category Filter Pills */}
      <nav
        aria-label={t1("modePhrases")}
        className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {categories.map((cat) => {
          const selected = category === cat.id;

          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              aria-pressed={selected}
              data-testid={`quick-speak-tab-${cat.id}`}
              className={cn(
                "tap inline-flex shrink-0 items-center gap-2 rounded-[2px] border px-4 py-2 text-xs font-medium whitespace-nowrap transition-colors sm:text-[13px]",
                selected
                  ? "border-[#E5C07B]/70 bg-[#E5C07B]/12 text-[#E5C07B]"
                  : "border-[#253037] bg-[#151C20] text-[#8FA8B8] hover:border-[#8FA8B8]/40 hover:text-[#F7F5F0]",
              )}
            >
              {cat.label}

              {typeof cat.count === "number" && (
                <span className="font-sans text-[11px] tabular-nums opacity-75">
                  {cat.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* 1-Tap Voice Tiles Grid */}
      {category === "saved" ? (
        saved.length === 0 ? (
          <p className="rounded-[2px] border border-dashed border-[#253037] px-5 py-10 text-center text-sm text-[#8FA8B8]">
            {t1("quickSpeakSavedEmpty")}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {saved.map((item) => {
              const isActive = activeId === item.id;

              return (
                <div
                  key={item.id}
                  className={cn(
                    "group relative flex items-stretch overflow-hidden rounded-[2px] border bg-[#151C20] transition-colors",
                    isActive
                      ? "border-[#E5C07B] bg-[#1A2328]"
                      : "border-[#253037] hover:border-[#E5C07B]/50 hover:bg-[#1A2328]",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => void playPhrase(item.text, item.id)}
                    className="tap flex flex-1 flex-col items-start justify-between gap-3 p-5 text-left"
                  >
                    <span className="text-sm leading-relaxed text-[#F7F5F0]">
                      {item.text}
                    </span>

                    <Volume2
                      className={cn(
                        "size-4 transition-colors",
                        isActive
                          ? "text-[#E5C07B]"
                          : "text-[#8FA8B8]/70 group-hover:text-[#E5C07B]",
                      )}
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />

                    {isActive && isSynthesizing && (
                      <span className="font-sans text-xs font-medium text-[#E5C07B]">
                        {t1("quickSpeakSynthesizing")}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRemoveSaved(item.id)}
                    aria-label={`${t1("quickSpeakDelete")}: ${item.text}`}
                    title={t1("quickSpeakDelete")}
                    className="tap inline-flex w-12 shrink-0 items-center justify-center text-[#8FA8B8]/70 transition-colors hover:bg-rose-500/10 hover:text-rose-300"
                  >
                    <Trash2
                      className="size-4"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              );
            })}
          </div>
        )
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {visiblePresets.map((item) => {
            const isActive = activeId === item.id;

            return (
              <button
                key={item.id}
                type="button"
                data-testid={`quick-speak-tile-${item.id}`}
                onClick={() => {
                  setActiveId(item.id);
                  setActiveText(item.text);
                  setSpeakError(null);
                  setIsSpeaking(false);
                }}
                className={cn(
                  "tap group flex flex-col items-start justify-between gap-4 rounded-[2px] border bg-[#151C20] p-5 text-left transition-colors",
                  isActive
                    ? "border-[#E5C07B] bg-[#1A2328]"
                    : "border-[#253037] hover:border-[#E5C07B]/50 hover:bg-[#1A2328]",
                )}
              >
                <span className="text-sm leading-relaxed text-[#F7F5F0]">
                  {item.text}
                </span>

                <Volume2
                  className={cn(
                    "size-4 transition-colors",
                    isActive
                      ? "text-[#E5C07B]"
                      : "text-[#8FA8B8]/70 group-hover:text-[#E5C07B]",
                  )}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />

                {isActive && isSynthesizing && (
                  <span className="font-sans text-xs font-medium text-[#E5C07B]">
                    {t1("quickSpeakSynthesizing")}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Compact Custom Phrase Creator */}
      <form
        onSubmit={handleSaveCustom}
        className="flex flex-col gap-3 rounded-[2px] border border-[#253037] bg-[#151C20] p-3 sm:flex-row sm:items-center"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value.slice(0, 180))}
          placeholder={t1("quickSpeakInputPlaceholder")}
          aria-label={t1("quickSpeakInputPlaceholder")}
          data-testid="quick-speak-input"
          className="h-10 min-w-0 flex-1 bg-transparent px-3 text-sm text-[#F7F5F0] placeholder:text-[#8FA8B8]/65 focus:outline-hidden"
        />

        <button
          type="submit"
          disabled={!draft.trim()}
          className="tap inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-[2px] bg-[#E5C07B] px-5 text-xs font-semibold text-[#0E1316] transition-colors hover:bg-[#ebd098] disabled:opacity-40"
        >
          <Plus className="size-4" strokeWidth={2} aria-hidden="true" />
          {t1("quickSpeakSave")}
        </button>
      </form>
    </div>
  );
}

