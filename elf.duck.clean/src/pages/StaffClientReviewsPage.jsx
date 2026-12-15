import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { API_URL } from "../api.js";
import { haptic } from "../utils/haptics";
import "./StaffClientReviewsPage.css";

function formatWhen(value) {
  try {
    return new Intl.DateTimeFormat("ru-RU", {
      timeZone: "Europe/Warsaw",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value));
  } catch {
    return String(value || "");
  }
}

function readTelegramManagerProfile() {
  const u = window.Telegram?.WebApp?.initDataUnsafe?.user || {};
  return {
    managerUsername: String(u.username || "").trim(),
    managerFirstName: String(u.first_name || "").trim(),
    managerLastName: String(u.last_name || "").trim(),
  };
}

export default function StaffClientReviewsPage() {
  const [params] = useSearchParams();
  const tid = String(params.get("tid") || "").trim();
  const exp = String(params.get("exp") || "").trim();
  const sig = String(params.get("sig") || "").trim();
  const oid = String(params.get("oid") || "").trim();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [payload, setPayload] = useState(null);

  const [rating, setRating] = useState("");
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [savedFlash, setSavedFlash] = useState(false);

  const loadReviews = async () => {
    if (!tid || !exp || !sig) {
      setError("Ссылка неполная или повреждена.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const q = new URLSearchParams({ tid, exp, sig });
      if (oid) q.set("oid", oid);
      const r = await fetch(`${API_URL}/staff/client-reviews?${q}`);
      const data = await r.json().catch(() => ({}));
      if (!r.ok || data?.ok === false) {
        setError(
          data?.error === "EXPIRED"
            ? "Срок действия ссылки истёк. Откройте отзывы из актуальной карточки заказа."
            : "Не удалось открыть историю отзывов."
        );
        setPayload(null);
        return;
      }
      setPayload(data);
    } catch (e) {
      setError("Ошибка сети. Попробуйте ещё раз.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let alive = true;
    (async () => {
      await loadReviews();
      if (!alive) return;
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tid, exp, sig, oid]);

  const summary = payload?.summary || null;
  const ratings = Array.isArray(payload?.ratings) ? payload.ratings : [];
  const clientLabel = payload?.client?.label || (tid ? `ID ${tid}` : "—");
  const orderTarget = payload?.orderTarget || null;
  const canRate = Boolean(oid && orderTarget?.canRate);

  const scoreText = useMemo(() => {
    if (!summary || summary.score == null || !summary.total) return "—";
    return `${Number(summary.score).toFixed(1)}/5`;
  }, [summary]);

  const commentRequired = rating === "bad";
  const canSubmit =
    canRate &&
    (rating === "good" || rating === "bad") &&
    (!commentRequired || String(comment || "").trim().length >= 2) &&
    !submitting;

  const submitRating = async () => {
    if (!canSubmit) return;
    haptic.light();
    setSubmitting(true);
    setSubmitError("");
    setSavedFlash(false);
    try {
      const profile = readTelegramManagerProfile();
      const r = await fetch(`${API_URL}/staff/client-reviews`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-telegram-init-data": window?.Telegram?.WebApp?.initData || "",
        },
        body: JSON.stringify({
          tid,
          exp,
          sig,
          oid,
          rating,
          comment: String(comment || "").trim(),
          ...profile,
        }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || data?.ok === false) {
        const code = String(data?.error || "");
        setSubmitError(
          code === "STAFF_RATING_ALREADY_EXISTS"
            ? "Оценка по этому заказу уже сохранена."
            : code === "STAFF_RATING_COMMENT_REQUIRED"
              ? "Для отрицательной оценки нужен комментарий."
              : "Не удалось сохранить отзыв."
        );
        return;
      }
      setPayload(data);
      setSavedFlash(true);
      setRating("");
      setComment("");
      haptic.success?.();
    } catch (e) {
      setSubmitError("Ошибка сети. Попробуйте ещё раз.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="staffReviewsPage">
      <header className="staffReviewsHeader">
        <p className="staffReviewsEyebrow">ELF DUCK · staff</p>
        <h1 className="staffReviewsTitle">
          {canRate ? "Оставить отзыв" : "История отзывов"}
        </h1>
        <p className="staffReviewsClient">{clientLabel}</p>
        {orderTarget?.orderNo ? (
          <p className="staffReviewsOrder">
            Заказ <b>#{orderTarget.orderNo}</b>
          </p>
        ) : null}
      </header>

      {loading ? (
        <p className="staffReviewsStatus">Загрузка…</p>
      ) : error ? (
        <p className="staffReviewsStatus is-error">{error}</p>
      ) : (
        <>
          {canRate ? (
            <section className="staffReviewsForm">
              <p className="staffReviewsFormHint">
                Оценка клиента по этому заказу · плохо / хорошо + комментарий
              </p>
              <div className="staffReviewsRateRow">
                <button
                  type="button"
                  className={`staffReviewsRateBtn is-good ${
                    rating === "good" ? "is-active" : ""
                  }`}
                  onClick={() => {
                    haptic.light();
                    setRating("good");
                    setSubmitError("");
                  }}
                >
                  👍 Хороший
                </button>
                <button
                  type="button"
                  className={`staffReviewsRateBtn is-bad ${
                    rating === "bad" ? "is-active" : ""
                  }`}
                  onClick={() => {
                    haptic.light();
                    setRating("bad");
                    setSubmitError("");
                  }}
                >
                  👎 Плохой
                </button>
              </div>

              <label className="staffReviewsCommentField">
                <span>
                  Комментарий
                  {commentRequired ? " (обязательно)" : " (необязательно)"}
                </span>
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value.slice(0, 1000))}
                  rows={4}
                  placeholder={
                    commentRequired
                      ? "Почему оценка отрицательная…"
                      : "Короткий комментарий при необходимости…"
                  }
                />
              </label>

              {submitError ? (
                <p className="staffReviewsStatus is-error">{submitError}</p>
              ) : null}

              <button
                type="button"
                className={`staffReviewsSubmit ${canSubmit ? "is-active" : ""}`}
                disabled={!canSubmit}
                onClick={submitRating}
              >
                {submitting ? "Сохранение…" : "Сохранить отзыв"}
              </button>
            </section>
          ) : oid && orderTarget?.alreadyRated ? (
            <section className="staffReviewsForm is-done">
              <p className="staffReviewsFormHint">
                Оценка по заказу #{orderTarget.orderNo || "—"} уже сохранена
                {orderTarget.staffRating
                  ? ` · ${
                      orderTarget.staffRating === "good"
                        ? "👍 Хороший"
                        : "👎 Плохой"
                    }`
                  : ""}
                .
              </p>
              {savedFlash ? (
                <p className="staffReviewsSavedFlash">Отзыв сохранён</p>
              ) : null}
            </section>
          ) : null}

          <section className="staffReviewsSummary">
            <div className="staffReviewsScore">{scoreText}</div>
            <div className="staffReviewsStats">
              <span>всего {Number(summary?.total || 0)}</span>
              <span>👍 {Number(summary?.good || 0)}</span>
              <span>👎 {Number(summary?.bad || 0)}</span>
            </div>
          </section>

          <section className="staffReviewsList">
            <h2 className="staffReviewsListTitle">История</h2>
            {ratings.length === 0 ? (
              <p className="staffReviewsEmpty">Отзывов пока нет.</p>
            ) : (
              ratings.map((row) => {
                const isGood = String(row.rating) === "good";
                const manager =
                  row.managerUsername ||
                  row.managerDisplayName ||
                  row.managerTelegramId ||
                  "";
                const point = row.pickupPointTitle || row.pickupPointKey || "";
                return (
                  <article
                    key={row.id || `${row.orderNo}-${row.createdAt}`}
                    className={`staffReviewsCard ${isGood ? "is-good" : "is-bad"}`}
                  >
                    <div className="staffReviewsCardTop">
                      <span className="staffReviewsMark">
                        {isGood ? "👍 Хороший" : "👎 Плохой"}
                      </span>
                      <time dateTime={row.createdAt || undefined}>
                        {formatWhen(row.createdAt)}
                      </time>
                    </div>
                    {row.orderNo ? (
                      <p className="staffReviewsMeta">
                        Заказ: <b>#{row.orderNo}</b>
                      </p>
                    ) : null}
                    {point ? (
                      <p className="staffReviewsMeta">Точка: {point}</p>
                    ) : null}
                    {manager ? (
                      <p className="staffReviewsMeta">Менеджер: {manager}</p>
                    ) : null}
                    {row.comment ? (
                      <p className="staffReviewsComment">{row.comment}</p>
                    ) : null}
                  </article>
                );
              })
            )}
          </section>
        </>
      )}
    </div>
  );
}
