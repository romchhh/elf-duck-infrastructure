import peek from "../../assets/duckEgg/01-peek.png";
import curious from "../../assets/duckEgg/02-curious.png";
import wink from "../../assets/duckEgg/03-wink.png";
import shy from "../../assets/duckEgg/04-shy.png";
import sackBack from "../../assets/duckEgg/05-sack-back.png";
import sackFront from "../../assets/duckEgg/06-sack-front.png";
import hug from "../../assets/duckEgg/07-hug.png";
import openSack from "../../assets/duckEgg/08-open.png";
import coinsBag from "../../assets/duckEgg/09-coins-bag.png";
import coinWink from "../../assets/duckEgg/10-coin-wink.png";
import coin from "../../assets/duckEgg/11-coin.png";
import coinsFly from "../../assets/duckEgg/12-coins-fly.png";
import dance from "../../assets/duckEgg/13-dance.png";
import jump from "../../assets/duckEgg/14-jump.png";
import dash from "../../assets/duckEgg/15-dash.png";
import hold from "../../assets/duckEgg/16-hold.png";
import wave from "../../assets/duckEgg/17-wave.png";

/** Одна репліка на тап. Кадр міняється, текст стоїть. */
export const DUCK_LINES = [
  { ru: "Бонус есть. Объяснять не буду.", pl: "Bonus jest. Tłumaczyć nie będę." },
  { ru: "Моргаю по сценарию.", pl: "Mrugam według scenariusza." },
  { ru: "В мешке не обед.", pl: "W worku nie ma obiadu." },
  { ru: "Злотые настоящие. Почти.", pl: "Złotówki prawdziwe. Prawie." },
  { ru: "Не благодари. Я и так молодец.", pl: "Nie dziękuj. I tak jestem dobry." },
  { ru: "Последний номер, потом касса.", pl: "Ostatni numer, potem kasa." },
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
