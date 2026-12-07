import { useEffect, useRef, useState } from "react";
import { useUser } from "../../UserContext";
import { API_URL } from "../../api.js";
import { t } from "../../utils/i18n";
import { haptic } from "../../utils/haptics";
import { duckEggMode } from "./duckEggMode.js";
import { DUCK_LINES, DUCK_SEQUENCE } from "./frames.js";
import { playDuckCoins, playDuckReward, playDuckTap, stopDuckCoins } from "./duckSounds.js";
import "./DuckEgg.css";

const REWARD_AMOUNTS = [5, 7, 10];
const LAST_INDEX = DUCK_SEQUENCE.length - 1;
const FRAMES_PER_TAP = 2;
const FRAME_MS = 560;
const SPARK_COUNT = 8;

function wait(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function pickPreviewAmount() {
  return REWARD_AMOUNTS[Math.floor(Math.random() * REWARD_AMOUNTS.length)];
}

function makeSparks(seed) {
  return Array.from({ length: SPARK_COUNT }, (_, index) => {
    const angle = (Math.PI * 2 * index) / SPARK_COUNT + seed;
    const distance = 36 + ((index * 17) % 28);
    return {
      id: `${seed}-${index}`,
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance,
    };
  });
}

export default function DuckEgg() {
  const mode = duckEggMode();
  const { setUser } = useUser();
  const [phase, setPhase] = useState("idle");
  const [side, setSide] = useState("left");
  const [crossing, setCrossing] = useState(false);
  const [index, setIndex] = useState(0);
  const [prevIndex, setPrevIndex] = useState(null);
  const [pressed, setPressed] = useState(false);
  const [amount, setAmount] = useState(null);
  const [already, setAlready] = useState(false);
  const [line, setLine] = useState(0);
  const [busy, setBusy] = useState(false);
  const [sparks, setSparks] = useState([]);
  const [flash, setFlash] = useState(0);
  const indexRef = useRef(0);
  const playingRef = useRef(false);
  const sideRef = useRef("left");

  useEffect(() => () => stopDuckCoins(), []);

  useEffect(() => {
    DUCK_SEQUENCE.forEach((frame) => {
      const img = new Image();
      img.src = frame.src;
    });
  }, []);

  useEffect(() => {
    if (mode === "off") return undefined;
    if (mode === "random" && Math.random() > 0.18) return undefined;
    const timer = window.setTimeout(() => setPhase("in"), 700);
    return () => window.clearTimeout(timer);
  }, [mode]);

  useEffect(() => {
    if (prevIndex == null) return undefined;
    const timer = window.setTimeout(() => setPrevIndex(null), 460);
    return () => window.clearTimeout(timer);
  }, [prevIndex, index]);

  if (mode === "off" || phase === "idle" || phase === "gone") return null;

  const frame = DUCK_SEQUENCE[index];
  const prevFrame = prevIndex == null ? null : DUCK_SEQUENCE[prevIndex];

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
    if (sideRef.current === "left") {
      haptic.light();
      playDuckTap();
      setPressed(true);
      window.setTimeout(() => setPressed(false), 280);
      sideRef.current = "right";
      setSide("right");
      setCrossing(true);
      playingRef.current = true;
      await wait(920);
      playingRef.current = false;
      setCrossing(false);
      return;
    }
    haptic.light();
    playDuckTap();
    setPressed(true);
    setFlash((value) => value + 1);
    setSparks(makeSparks(indexRef.current + 0.4));
    window.setTimeout(() => setPressed(false), 280);

    playingRef.current = true;
    const end = Math.min(LAST_INDEX, indexRef.current + FRAMES_PER_TAP);
    if (end < LAST_INDEX) {
      setLine((current) => Math.min(current + 1, DUCK_LINES.length - 1));
    }
    let landedOnReward = false;
    for (let next = indexRef.current + 1; next <= end; next += 1) {
      setPrevIndex(indexRef.current);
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
    playDuckReward();
    playDuckCoins();
    setPhase("reward");
  };

  const closeReward = () => {
    if (phase !== "reward") return;
    stopDuckCoins();
    setPhase("gone");
  };

  const speech = t(DUCK_LINES[line].ru, DUCK_LINES[line].pl);
  const rewardNote = already
    ? t(
        "Они уже лежат на бонусном счёте.",
        "One już leżą na koncie bonusowym."
      )
    : t("Они на бонусном счёте.", "Są na koncie bonusowym.");

  return (
    <>
      {phase !== "gone" && (
        <div
          className={`duckEgg ${side === "right" ? "is-right" : "is-left"}${pressed ? " is-pressed" : ""}`}
        >
          <button
            type="button"
            className="duckEggBtn"
            onClick={onTap}
            aria-label={t("Качур", "Kaczor")}
          >
            <span className="duckEggStage">
              <span className="duckEggGlow" key={flash} />
              <span className="duckEggSparks" aria-hidden="true">
                {sparks.map((spark) => (
                  <i
                    key={spark.id}
                    style={{ "--spark-x": `${spark.x}px`, "--spark-y": `${spark.y}px` }}
                  />
                ))}
              </span>
              <span className={`duckEggFlip${side === "left" ? " is-left" : ""}`}>
                {prevFrame && (
                  <img
                    className="duckEggImg duckEggImg--prev"
                    src={prevFrame.src}
                    alt=""
                    draggable="false"
                  />
                )}
                <img
                  key={frame.id}
                  className="duckEggImg"
                  src={frame.src}
                  alt=""
                  draggable="false"
                />
              </span>
            </span>
          </button>
        </div>
      )}

      {phase === "in" && !crossing && (
        <p className={`duckEggBubble duckEggBubble--${side}`} key={speech}>
          {speech}
        </p>
      )}

      {phase === "reward" && amount != null && (
        <div
          className="duckEggFinale"
          role="dialog"
          aria-modal="true"
          onClick={closeReward}
        >
          <div
            className="duckEggFinaleCard"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="duckEggFinaleCloseX"
              aria-label="Close"
              onClick={closeReward}
            >
              ×
            </button>
            <p className="duckEggFinaleAmount">+{amount} zł</p>
            <p className="duckEggFinaleNote">{rewardNote}</p>
          </div>
        </div>
      )}
    </>
  );
}
