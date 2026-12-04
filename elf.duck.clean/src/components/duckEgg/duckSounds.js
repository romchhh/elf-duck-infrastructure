import coinsUrl from "../../assets/cashback.mp3";

let audioContext = null;
let coinsAudio = null;
let coinsStopTimer = null;

function context() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!audioContext) audioContext = new AudioCtx();
  if (audioContext.state === "suspended") {
    audioContext.resume().catch(() => {});
  }
  return audioContext;
}

function tone(ctx, { freq, dur, type = "sine", gain = 0.06, slide, delay = 0 }) {
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (slide) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, slide), start + dur);
  }
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(gain, start + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

export function playDuckTap() {
  const ctx = context();
  if (!ctx) return;
  tone(ctx, { freq: 640, dur: 0.09, type: "triangle", gain: 0.045, slide: 340 });
  tone(ctx, { freq: 980, dur: 0.14, type: "sine", gain: 0.035, delay: 0.02 });
}

export function playDuckReward() {
  const ctx = context();
  if (!ctx) return;
  tone(ctx, { freq: 523, dur: 0.22, type: "sine", gain: 0.06 });
  tone(ctx, { freq: 659, dur: 0.22, type: "sine", gain: 0.06, delay: 0.1 });
  tone(ctx, { freq: 784, dur: 0.36, type: "triangle", gain: 0.07, delay: 0.2 });
}

export function playDuckCoins() {
  if (!coinsAudio) {
    coinsAudio = new Audio(coinsUrl);
    coinsAudio.preload = "auto";
  }
  coinsAudio.pause();
  coinsAudio.currentTime = 0;
  coinsAudio.volume = 0.75;
  window.clearTimeout(coinsStopTimer);
  coinsAudio.play().catch(() => {});
  coinsStopTimer = window.setTimeout(stopDuckCoins, 6000);
}

export function stopDuckCoins() {
  window.clearTimeout(coinsStopTimer);
  coinsStopTimer = null;
  if (!coinsAudio) return;
  coinsAudio.pause();
  coinsAudio.currentTime = 0;
}
