import peek from "../../assets/duckEgg/01-peek.webp";
import curious from "../../assets/duckEgg/02-curious.webp";
import wink from "../../assets/duckEgg/03-wink.webp";
import shy from "../../assets/duckEgg/04-shy.webp";
import sackBack from "../../assets/duckEgg/05-sack-back.webp";
import sackFront from "../../assets/duckEgg/06-sack-front.webp";
import hug from "../../assets/duckEgg/07-hug.webp";
import openSack from "../../assets/duckEgg/08-open.webp";
import coinsBag from "../../assets/duckEgg/09-coins-bag.webp";
import coinWink from "../../assets/duckEgg/10-coin-wink.webp";
import coin from "../../assets/duckEgg/11-coin.webp";
import coinsFly from "../../assets/duckEgg/12-coins-fly.webp";
import dance from "../../assets/duckEgg/13-dance.webp";
import jump from "../../assets/duckEgg/14-jump.webp";
import dash from "../../assets/duckEgg/15-dash.webp";
import hold from "../../assets/duckEgg/16-hold.webp";
import wave from "../../assets/duckEgg/17-wave.webp";

/** Одна репліка на тап. Кадр міняється повільніше, текст стоїть. */
export const DUCK_LINES = [
  { ru: "О, живой клиент.", pl: "O, żywy klient." },
  { ru: "Не уходи. У меня смена.", pl: "Nie wychodź. Mam zmianę." },
  { ru: "В мешке не жижа.", pl: "W worku nie ma liquidu." },
  { ru: "Злотые греют лучше шапки.", pl: "Złotówki grzeją lepiej niż czapka." },
  { ru: "Считаю в уме. Почти.", pl: "Licę w głowie. Prawie." },
  { ru: "Отдал бы больше, но касса не моя.", pl: "Oddałbym więcej, ale kasa nie moja." },
  { ru: "Не хлопай. Я работаю.", pl: "Nie klaszcz. Pracuję." },
  { ru: "Тише. Сейчас касса.", pl: "Ciszej. Zaraz kasa." },
];

/** Усі пози з аркуша, по порядку. Остання — монета і нагорода. */
export const DUCK_SEQUENCE = [
  { id: "peek", src: peek },
  { id: "curious", src: curious },
  { id: "wink", src: wink },
  { id: "shy", src: shy },
  { id: "sackBack", src: sackBack },
  { id: "sackFront", src: sackFront },
  { id: "hug", src: hug },
  { id: "openSack", src: openSack },
  { id: "coinsBag", src: coinsBag },
  { id: "coinWink", src: coinWink },
  { id: "coin", src: coin },
  { id: "coinsFly", src: coinsFly },
  { id: "dance", src: dance },
  { id: "jump", src: jump },
  { id: "dash", src: dash },
  { id: "wave", src: wave },
  { id: "hold", src: hold, reward: true },
];
