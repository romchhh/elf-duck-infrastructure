import { useEffect, useRef, useState } from "react";
import { useUser } from "../../UserContext";
import { API_URL } from "../../api.js";
import { t } from "../../utils/i18n";
import { haptic } from "../../utils/haptics";
import { duckEggMode } from "./duckEggMode.js";
import { DUCK_LINES, DUCK_SEQUENCE } from "./frames.js";
import "./DuckEgg.css";

const REWARD_AMOUNTS = [5, 7, 10];
const LAST_INDEX = DUCK_SEQUENCE.length - 1;
const FRAMES_PER_TAP = 3;
const FRAME_MS = 140;

function wait(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function pickPreviewAmount() {
  return REWARD_AMOUNTS[Math.floor(Math.random() * REWARD_AMOUNTS.length)];
}

export default function DuckEgg() {
  const mode = duckEggMode();
  const { setUser } = useUser();
  const [phase, setPhase] = useState("idle");
  const [side, setSide] = useState("right");
  const [index, setIndex] = useState(0);
  const [pressed, setPressed] = useState(false);
  const [amount, setAmount] = useState(null);
  const [already, setAlready] = useState(false);
  const [line, setLine] = useState(0);
  const [busy, setBusy] = useState(false);
  const indexRef = useRef(0);
  const playingRef = useRef(false);

  useEffect(() => {
    DUCK_SEQUENCE.forEach((frame) => {
      const img = new Image();
      img.src = frame.src;
    });
  }, []);

  useEffect(() => {
    if (mode === "off") return undefined;
    if (mode === "random" && Math.random() > 0.18) return undefined;
    const timer = window.setTimeout(() => {
      setSide(Math.random() < 0.45 ? "left" : "right");
      setPhase("in");
    }, 700);
    return () => window.clearTimeout(timer);
  }, [mode]);

  useEffect(() => {
    if (phase !== "reward") return undefined;
    const timer = window.setTimeout(() => setPhase("out"), 2200);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== "out") return undefined;
    const timer = window.setTimeout(() => setPhase("gone"), 680);
    return () => window.clearTimeout(timer);
  }, [phase]);

  if (mode === "off" || phase === "idle" || phase === "gone") return null;

  const frame = DUCK_SEQUENCE[index];

  const claimReward = async () => {
    const preview = pickPreviewAmount();
    try {
      const response = await fetch(`${API_URL}/duck-egg/claim`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-telegram-init-data": window.Telegram?.WebApp?.initData || "",
          "x-elf-duck-egg": "test",
        },
        body: JSON.stringify({}),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data?.ok) {
        const granted = Number(data.amountZl || preview);
        setAmount(granted);
        setAlready(Boolean(data.already));
        if (Number.isFinite(Number(data.cashbackBalance))) {
          setUser((prev) =>
            prev
              ? { ...prev, cashbackBalance: Number(data.cashbackBalance) }
              : prev
          );
        }
        return;
      }
    } catch {
      /* тестовий перегляд без API */
    }
    setAmount(preview);
    setAlready(false);
  };

  const onTap = async () => {
    if (busy || playingRef.current || phase === "out" || phase === "reward") return;
    if (indexRef.current >= LAST_INDEX) return;
    haptic.light();
    setPressed(true);
    window.setTimeout(() => setPressed(false), 160);

    playingRef.current = true;
    const end = Math.min(LAST_INDEX, indexRef.current + FRAMES_PER_TAP);
    if (end < LAST_INDEX) {
      setLine((current) => Math.min(current + 1, DUCK_LINES.length - 1));
    }
    let landedOnReward = false;
    for (let next = indexRef.current + 1; next <= end; next += 1) {
      indexRef.current = next;
      setIndex(next);
      if (DUCK_SEQUENCE[next]?.reward) {
        landedOnReward = true;
        break;
      }
      if (next < end) await wait(FRAME_MS);
    }
    playingRef.current = false;
    if (!landedOnReward) return;

    setBusy(true);
    await claimReward();
    setBusy(false);
    haptic.medium?.();
    setPhase("reward");
  };

  const speech = (() => {
    if (amount == null) return t(DUCK_LINES[line].ru, DUCK_LINES[line].pl);
    if (already) return t("Второй раз не выступаю.", "Drugi raz nie występuję.");
    return t("На баланс, не в шапку.", "Na saldo, nie do czapki.");
  })();
  const badge = amount != null && !already ? `+${amount} zł` : "";

  return (
    <div
      className={`duckEgg duckEgg--${side}${phase === "out" ? " is-out" : " is-in"}${pressed ? " is-pressed" : ""}`}
    >
      <button
        type="button"
        className="duckEggBtn"
        onClick={onTap}
        aria-label={t("Качур", "Kaczor")}
      >
        <span className="duckEggBubble" key={speech}>
          {speech}
        </span>
        <span className="duckEggStage">
          <span className={`duckEggFlip${side === "left" ? " is-left" : ""}`}>
            <img
              className="duckEggImg"
              src={frame.src}
              alt=""
              draggable="false"
            />
          </span>
          {badge && <span className="duckEggAmount">{badge}</span>}
        </span>
      </button>
    </div>
  );
}
