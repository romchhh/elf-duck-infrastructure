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

export const DUCK_FRAMES = {
  peek,
  curious,
  wink,
  shy,
  sackBack,
  sackFront,
  hug,
  openSack,
  coinsBag,
  coinWink,
  coin,
  coinsFly,
  dance,
  jump,
  dash,
  hold,
  wave,
};

/** Кроки після першого тапа. Останній — нагорода. */
export const DUCK_STEPS = [
  { frame: "wink", ru: "Нажми ещё, я не кусаюсь", pl: "Kliknij jeszcze, nie gryzę" },
  { frame: "shy", ru: "Ну же, ещё разочек", pl: "No dalej, jeszcze raz" },
  { frame: "sackFront", ru: "Кажется, я кое-что принесла", pl: "Chyba coś przyniosłam" },
  { frame: "openSack", ru: "Загляни в мешок", pl: "Zajrzyj do worka" },
  { frame: "coinsBag", ru: "О, там злотые", pl: "O, są złotówki" },
  { frame: "hold", ru: "", pl: "", reward: true },
];
