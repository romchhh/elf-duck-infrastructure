import { useEffect, useState } from "react";
import { useUser } from "../../UserContext";
import { API_URL } from "../../api.js";
import { t } from "../../utils/i18n";
import { haptic } from "../../utils/haptics";
import { duckEggMode } from "./duckEggMode.js";
import { DUCK_FRAMES, DUCK_STEPS } from "./frames.js";
import "./DuckEgg.css";

const REWARD_AMOUNTS = [5, 7, 10];

function pickPreviewAmount() {
  return REWARD_AMOUNTS[Math.floor(Math.random() * REWARD_AMOUNTS.length)];
}

export default function DuckEgg() {
  const mode = duckEggMode();
  const { setUser } = useUser();
  const [phase, setPhase] = useState("idle");
  const [side, setSide] = useState("right");
  const [step, setStep] = useState(-1);
  const [pressed, setPressed] = useState(false);
  const [amount, setAmount] = useState(null);
  const [already, setAlready] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (mode === "off") return undefined;
    if (mode === "random" && Math.random() > 0.18) return undefined;
    const timer = window.setTimeout(() => {
      setSide(Math.random() < 0.45 ? "left" : "right");
      setPhase("enter");
    }, 700);
    return () => window.clearTimeout(timer);
  }, [mode]);

  useEffect(() => {
    if (phase !== "reward") return undefined;
    const timer = window.setTimeout(() => setPhase("leave"), 2600);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== "leave") return undefined;
    const timer = window.setTimeout(() => setPhase("gone"), 700);
    return () => window.clearTimeout(timer);
  }, [phase]);

  if (mode === "off" || phase === "idle" || phase === "gone") return null;

  const current =
    step >= 0 ? DUCK_STEPS[Math.min(step, DUCK_STEPS.length - 1)] : null;
  const frameKey =
    phase === "reward" || phase === "leave"
      ? "wave"
      : current?.frame || (phase === "enter" ? "peek" : "curious");
  const frame = DUCK_FRAMES[frameKey] || DUCK_FRAMES.curious;

  const bubble = (() => {
    if (phase === "reward" || phase === "leave") {
      if (!amount) {
        return t("Лови!", "Łap!");
      }
      if (already) {
        return t(
          `Эти ${amount} zł уже на балансе`,
          `Te ${amount} zł już są na saldzie`
        );
      }
      return t(`Держи ${amount} zł`, `Masz ${amount} zł`);
    }
    if (!current) {
      return t("Псс… это я", "Psst… to ja");
    }
    if (current.reward && amount) {
      return already
        ? t(`Уже забрала: ${amount} zł`, `Już odebrane: ${amount} zł`)
        : t(`+${amount} zł тебе`, `+${amount} zł dla ciebie`);
    }
    return t(current.ru, current.pl);
  })();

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
    if (busy || phase === "leave" || phase === "reward") return;
    haptic.light();
    setPressed(true);
    window.setTimeout(() => setPressed(false), 180);

    if (phase === "enter") {
      setPhase("play");
      setStep(0);
      return;
    }

    const next = step + 1;
    if (next >= DUCK_STEPS.length) return;
    const nextStep = DUCK_STEPS[next];
    if (nextStep?.reward) {
      setBusy(true);
      setStep(next);
      await claimReward();
      setBusy(false);
      haptic.medium?.();
      window.setTimeout(() => setPhase("reward"), 900);
      return;
    }
    setStep(next);
  };

  return (
    <div
      className={`duckEgg duckEgg--${side} duckEgg--${phase}${pressed ? " is-pressed" : ""}`}
      style={{ "--duck-bob": phase === "play" ? "1" : "1" }}
    >
      <button
        type="button"
        className="duckEggBtn"
        onClick={onTap}
        aria-label={t("Секретная утка", "Sekretna kaczka")}
      >
        <span className="duckEggBubble" key={`${phase}-${step}-${bubble}`}>
          {bubble}
        </span>
        <img
          key={`${frameKey}-${step}-${phase}`}
          className="duckEggImg"
          src={frame}
          alt=""
          draggable="false"
        />
        {(phase === "reward" || (current?.reward && amount)) && (
          <span className="duckEggAmount">+{amount} zł</span>
        )}
      </button>
    </div>
  );
}
