import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { API_URL } from "../api.js";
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

export default function StaffClientReviewsPage() {
  const [params] = useSearchParams();
  const tid = String(params.get("tid") || "").trim();
  const exp = String(params.get("exp") || "").trim();
  const sig = String(params.get("sig") || "").trim();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [payload, setPayload] = useState(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!tid || !exp || !sig) {
        setError("Ссылка неполная или повреждена.");
        setLoading(false);
        return;
      }
      try {
        const q = new URLSearchParams({ tid, exp, sig });
        const r = await fetch(`${API_URL}/staff/client-reviews?${q}`);
        const data = await r.json().catch(() => ({}));
        if (!alive) return;
        if (!r.ok || data?.ok === false) {
          setError(
            data?.error === "EXPIRED"
              ? "Срок действия ссылки истёк. Откройте отзывы из актуальной карточки заказа."
              : "Не удалось открыть историю отзывов."
          );
          setLoading(false);
          return;
        }
        setPayload(data);
      } catch (e) {
        if (alive) setError("Ошибка сети. Попробуйте ещё раз.");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [tid, exp, sig]);

  const summary = payload?.summary || null;
  const ratings = Array.isArray(payload?.ratings) ? payload.ratings : [];
  const clientLabel = payload?.client?.label || (tid ? `ID ${tid}` : "—");

  const scoreText = useMemo(() => {
    if (!summary || summary.score == null || !summary.total) return "—";
    return `${Number(summary.score).toFixed(1)}/5`;
  }, [summary]);

  return (
    <div className="staffReviewsPage">
      <header className="staffReviewsHeader">
        <p className="staffReviewsEyebrow">ELF DUCK · staff</p>
        <h1 className="staffReviewsTitle">История отзывов</h1>
        <p className="staffReviewsClient">{clientLabel}</p>
      </header>

      {loading ? (
        <p className="staffReviewsStatus">Загрузка…</p>
      ) : error ? (
        <p className="staffReviewsStatus is-error">{error}</p>
      ) : (
        <>
          <section className="staffReviewsSummary">
            <div className="staffReviewsScore">{scoreText}</div>
            <div className="staffReviewsStats">
              <span>всего {Number(summary?.total || 0)}</span>
              <span>👍 {Number(summary?.good || 0)}</span>
              <span>👎 {Number(summary?.bad || 0)}</span>
            </div>
          </section>

          <section className="staffReviewsList">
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
                    {!isGood && row.comment ? (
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
