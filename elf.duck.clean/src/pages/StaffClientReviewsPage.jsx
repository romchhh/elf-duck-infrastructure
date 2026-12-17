import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { API_URL } from "../api.js";
import { haptic } from "../utils/haptics";
import "./StaffClientReviewsPage.css";

function formatWhen(value) {
  if (!value) return "—";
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

function formatDate(value) {
  if (!value) return "—";
  try {
    return new Intl.DateTimeFormat("ru-RU", {
      timeZone: "Europe/Warsaw",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date(value));
  } catch {
    return String(value || "");
  }
}

function statusLabel(status) {
  const map = {
    completed: "Завершён",
    shipped: "Отправлен",
    done: "Готово",
    canceled: "Отменён",
    annulled: "Аннулирован",
    processing: "В работе",
    assembled: "Собран",
    created: "Создан",
  };
  return map[String(status || "")] || status || "—";
}

function statusTone(status) {
  const key = String(status || "").trim().toLowerCase();
  if (key === "completed" || key === "done") return "ok";
  if (key === "shipped") return "ship";
  if (key === "canceled" || key === "annulled" || key === "cancelled") {
    return "bad";
  }
  if (key === "processing" || key === "assembled" || key === "created") {
    return "wait";
  }
  return "neutral";
}

function formatMoneyZl(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return `${new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: n % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(n)} zł`;
}

function formatDaysInBot(days, registeredAt) {
  if (days == null || !Number.isFinite(Number(days))) {
    return registeredAt ? formatDate(registeredAt) : "—";
  }
  const n = Math.max(0, Number(days));
  if (n <= 0) return "сегодня";
  if (n === 1) return "1 день";
  const mod10 = n % 10;
  const mod100 = n % 100;
  let unit = "дней";
  if (mod10 === 1 && mod100 !== 11) unit = "день";
  else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    unit = "дня";
  }
  return `${n} ${unit}`;
}

function clientInitials(row) {
  const name = String(row?.displayName || "").trim();
  if (name) {
    const parts = name.split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "?";
  }
  const u = String(row?.username || "").trim();
  if (u) return u.slice(0, 2).toUpperCase();
  const id = String(row?.telegramId || "").trim();
  return id.slice(-2) || "?";
}

function ClientAvatar({ photoUrl, label, size = "md" }) {
  const src = String(photoUrl || "").trim();
  if (src) {
    return (
      <img
        src={src}
        alt=""
        className={`staffClientAvatar is-${size}`}
        loading="lazy"
        referrerPolicy="no-referrer"
      />
    );
  }
  return (
    <span className={`staffClientAvatar is-fallback is-${size}`} aria-hidden>
      {clientInitials(label)}
    </span>
  );
}

function readTelegramManagerProfile() {
  const u = window.Telegram?.WebApp?.initDataUnsafe?.user || {};
  return {
    managerUsername: String(u.username || "").trim(),
    managerFirstName: String(u.first_name || "").trim(),
    managerLastName: String(u.last_name || "").trim(),
  };
}

const SORT_OPTIONS = [
  { id: "recent", label: "Свежие" },
  { id: "score_desc", label: "Рейтинг ↓" },
  { id: "score_asc", label: "Рейтинг ↑" },
  { id: "reviews", label: "Больше отзывов" },
  { id: "name", label: "Имя A–Z" },
];

export default function StaffClientReviewsPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const tid = String(params.get("tid") || "").trim();
  const exp = String(params.get("exp") || "").trim();
  const sig = String(params.get("sig") || "").trim();
  const oid = String(params.get("oid") || "").trim();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [payload, setPayload] = useState(null);

  /** directory | card | orders */
  const [tab, setTab] = useState("card");

  const [rating, setRating] = useState("");
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [savedFlash, setSavedFlash] = useState(false);

  const [dirQ, setDirQ] = useState("");
  const [dirQApplied, setDirQApplied] = useState("");
  const [dirPoint, setDirPoint] = useState("");
  const [dirRating, setDirRating] = useState("any");
  const [dirSort, setDirSort] = useState("recent");
  const [dirLoading, setDirLoading] = useState(false);
  const [directory, setDirectory] = useState(null);
  const [lookup, setLookup] = useState(null);
  const [openingId, setOpeningId] = useState("");

  const accessQ = useMemo(() => {
    const q = new URLSearchParams({ tid, exp, sig });
    if (oid) q.set("oid", oid);
    return q;
  }, [tid, exp, sig, oid]);

  const loadCard = useCallback(async () => {
    if (!tid || !exp || !sig) {
      setError("Ссылка неполная или повреждена.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const r = await fetch(`${API_URL}/staff/client-reviews?${accessQ}`);
      const data = await r.json().catch(() => ({}));
      if (!r.ok || data?.ok === false) {
        setError(
          data?.error === "EXPIRED"
            ? "Срок действия ссылки истёк. Откройте отзывы из актуальной карточки заказа."
            : data?.message || "Не удалось открыть карточку клиента."
        );
        setPayload(null);
        return;
      }
      setPayload(data);
    } catch {
      setError("Ошибка сети. Попробуйте ещё раз.");
    } finally {
      setLoading(false);
    }
  }, [accessQ, tid, exp, sig]);

  const loadDirectory = useCallback(async () => {
    if (!tid || !exp || !sig) return;
    setDirLoading(true);
    try {
      const q = new URLSearchParams(accessQ);
      if (dirQApplied) q.set("q", dirQApplied);
      if (dirPoint) q.set("point", dirPoint);
      if (dirRating && dirRating !== "any") q.set("rating", dirRating);
      if (dirSort) q.set("sort", dirSort);

      const [dirRes, lookupRes] = await Promise.all([
        fetch(`${API_URL}/staff/client-reviews/directory?${q}`),
        dirQApplied.length >= 2
          ? fetch(
              `${API_URL}/staff/client-reviews/lookup?${new URLSearchParams({
                ...Object.fromEntries(accessQ),
                q: dirQApplied,
              })}`
            )
          : Promise.resolve(null),
      ]);

      const dirData = await dirRes.json().catch(() => ({}));
      if (dirRes.ok && dirData?.ok !== false) {
        setDirectory(dirData);
      } else {
        setDirectory({ ok: false, rows: [], message: "Не удалось загрузить список." });
      }

      if (lookupRes) {
        const lookData = await lookupRes.json().catch(() => ({}));
        setLookup(lookData?.ok === false ? null : lookData);
      } else {
        setLookup(null);
      }
    } catch {
      setDirectory({ ok: false, rows: [], message: "Ошибка сети." });
    } finally {
      setDirLoading(false);
    }
  }, [accessQ, dirPoint, dirQApplied, dirRating, dirSort, tid, exp, sig]);

  useEffect(() => {
    loadCard();
  }, [loadCard]);

  useEffect(() => {
    if (tab === "directory") loadDirectory();
  }, [tab, loadDirectory]);

  // Always land on the client card when tid changes (fixes 2nd-tap open).
  useEffect(() => {
    setTab("card");
  }, [tid, oid]);

  const summary = payload?.summary || null;
  const ratings = Array.isArray(payload?.ratings) ? payload.ratings : [];
  const profile = payload?.profile || null;
  const client = payload?.client || null;
  const clientLabel = client?.label || (tid ? `ID ${tid}` : "—");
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

  const dirRows = Array.isArray(directory?.rows) ? directory.rows : [];
  const dirPoints = Array.isArray(directory?.pointOptions)
    ? directory.pointOptions
    : [];

  const lookupExtra = useMemo(() => {
    if (!lookup || !Array.isArray(lookup.rows)) return [];
    const known = new Set(dirRows.map((r) => String(r.telegramId || "")));
    return lookup.rows.filter((row) => !known.has(String(row.telegramId || "")));
  }, [lookup, dirRows]);

  const submitRating = async () => {
    if (!canSubmit) return;
    haptic.light();
    setSubmitting(true);
    setSubmitError("");
    setSavedFlash(false);
    try {
      const profileMgr = readTelegramManagerProfile();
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
          ...profileMgr,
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
    } catch {
      setSubmitError("Ошибка сети. Попробуйте ещё раз.");
    } finally {
      setSubmitting(false);
    }
  };

  const openClientCard = async (targetTid) => {
    const id = String(targetTid || "").trim();
    if (!id) return;
    if (id === tid) {
      setTab("card");
      return;
    }
    setOpeningId(id);
    try {
      const q = new URLSearchParams(accessQ);
      q.set("targetTid", id);
      const r = await fetch(`${API_URL}/staff/client-reviews/open?${q}`);
      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data?.path) return;
      haptic.light();
      navigate(data.path);
      setTab("card");
    } finally {
      setOpeningId("");
    }
  };

  const applyDirectorySearch = (event) => {
    event?.preventDefault?.();
    setDirQApplied(String(dirQ || "").trim().replace(/^@+/, ""));
  };

  return (
    <div className="staffReviewsPage">
      <header className="staffReviewsHeader">
        <p className="staffReviewsEyebrow">ELF DUCK · staff</p>
        <h1 className="staffReviewsTitle">
          {tab === "directory"
            ? "Клиенты с отзывами"
            : canRate
              ? "Оставить отзыв"
              : "Карточка клиента"}
        </h1>
        {tab !== "directory" ? (
          <div className="staffReviewsClientHead">
            <ClientAvatar
              photoUrl={client?.photoUrl}
              label={client || { telegramId: tid }}
              size="lg"
            />
            <div className="staffReviewsClientText">
              <p className="staffReviewsClient">{clientLabel}</p>
              {client?.username ? (
                <p className="staffReviewsMetaLine">
                  @{client.username}
                  {client.displayName ? ` · ${client.displayName}` : ""}
                </p>
              ) : client?.displayName ? (
                <p className="staffReviewsMetaLine">{client.displayName}</p>
              ) : null}
              {orderTarget?.orderNo ? (
                <p className="staffReviewsOrder">
                  Заказ <b>#{orderTarget.orderNo}</b>
                </p>
              ) : null}
            </div>
          </div>
        ) : (
          <p className="staffReviewsMetaLine">
            Поиск, сортировка и проверка рекомендаций
          </p>
        )}
      </header>

      <nav className="staffReviewsTabs" aria-label="Разделы">
        {[
          { id: "directory", label: "Все" },
          { id: "card", label: "Клиент" },
          { id: "orders", label: "Покупки" },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            className={`staffReviewsTab ${tab === item.id ? "is-active" : ""}`}
            onClick={() => {
              haptic.light();
              setTab(item.id);
            }}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {loading && tab !== "directory" ? (
        <p className="staffReviewsStatus">Загрузка…</p>
      ) : error && tab !== "directory" ? (
        <p className="staffReviewsStatus is-error">{error}</p>
      ) : null}

      {tab === "directory" ? (
        <section className="staffReviewsDirectory">
          <form className="staffReviewsSearchForm" onSubmit={applyDirectorySearch}>
            <input
              value={dirQ}
              onChange={(e) => setDirQ(e.target.value)}
              placeholder="@username / имя / ID / комментарий…"
              className="staffReviewsSearchInput"
            />
            <button type="submit" className="staffReviewsSearchBtn">
              Найти
            </button>
          </form>

          <div className="staffReviewsSortRow">
            <label className="staffReviewsSortField">
              <span>Сортировка</span>
              <select
                value={dirSort}
                onChange={(e) => setDirSort(e.target.value)}
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="staffReviewsRateFilter">
              {[
                { id: "any", label: "Все" },
                { id: "good", label: "Только 👍" },
                { id: "bad", label: "Есть 👎" },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`staffReviewsChip ${
                    dirRating === opt.id ? "is-active" : ""
                  }`}
                  onClick={() => setDirRating(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {dirPoints.length > 0 ? (
            <div className="staffReviewsPointChips is-filter">
              <button
                type="button"
                className={`staffReviewsChip ${!dirPoint ? "is-active" : ""}`}
                onClick={() => setDirPoint("")}
              >
                Все точки
              </button>
              {dirPoints.map((title) => (
                <button
                  key={title}
                  type="button"
                  className={`staffReviewsChip ${
                    dirPoint === title ? "is-active" : ""
                  }`}
                  onClick={() =>
                    setDirPoint((prev) => (prev === title ? "" : title))
                  }
                >
                  {title}
                </button>
              ))}
            </div>
          ) : null}

          {(dirQApplied || dirPoint || dirRating !== "any") && (
            <button
              type="button"
              className="staffReviewsSearchBtn is-ghost staffReviewsReset"
              onClick={() => {
                setDirQ("");
                setDirQApplied("");
                setDirPoint("");
                setDirRating("any");
                setDirSort("recent");
              }}
            >
              Сбросить фильтры
            </button>
          )}

          {dirLoading ? (
            <p className="staffReviewsStatus">Загрузка списка…</p>
          ) : (
            <>
              <div className="staffReviewsDirHead">
                <h2 className="staffReviewsListTitle">
                  С отзывами
                  <span className="staffReviewsListCount">
                    {" "}
                    {directory?.total ?? dirRows.length}
                    {directory?.truncated ? "+" : ""}
                  </span>
                </h2>
              </div>

              {dirRows.length === 0 ? (
                <p className="staffReviewsEmpty">
                  {dirQApplied || dirPoint || dirRating !== "any"
                    ? "Никого не найдено по фильтру."
                    : "Пока нет клиентов с отзывами."}
                </p>
              ) : (
                <ul className="staffReviewsLookupList">
                  {dirRows.map((row) => {
                    const id = String(row.telegramId || "");
                    const isCurrent = id === tid;
                    return (
                      <li key={id}>
                        <button
                          type="button"
                          className={`staffReviewsLookupRow ${
                            isCurrent ? "is-current" : ""
                          }`}
                          disabled={openingId === id}
                          onClick={() => openClientCard(id)}
                        >
                          <ClientAvatar photoUrl={row.photoUrl} label={row} />
                          <span className="staffReviewsLookupMain">
                            <strong>
                              {row.displayName || row.handle || id}
                              {isCurrent ? " · сейчас" : ""}
                            </strong>
                            <small>
                              {row.username ? `@${row.username} · ` : ""}
                              {row.score != null
                                ? `${Number(row.score).toFixed(1)}/5`
                                : "нет оценки"}
                              {` · 👍${row.good} 👎${row.bad}`}
                            </small>
                            {row.points?.length ? (
                              <small className="staffReviewsDirPoints">
                                {row.points.slice(0, 3).join(" · ")}
                                {row.points.length > 3
                                  ? ` +${row.points.length - 3}`
                                  : ""}
                              </small>
                            ) : null}
                          </span>
                          <span className="staffReviewsLookupMeta">
                            <b>{row.total}</b>
                            <br />
                            {formatDate(row.lastAt)}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {lookupExtra.length > 0 ? (
                <div className="staffReviewsLookupExtra">
                  <h2 className="staffReviewsListTitle">
                    Без отзывов / проверка рекомендации
                  </h2>
                  {lookup?.message ? (
                    <p
                      className={`staffReviewsBanner ${
                        lookup.status === "unique" &&
                        lookup.rows?.[0]?.hasCompletedHistory
                          ? "is-ok"
                          : "is-warn"
                      }`}
                    >
                      {lookup.message}
                    </p>
                  ) : null}
                  <ul className="staffReviewsLookupList">
                    {lookupExtra.map((row) => {
                      const id = String(row.telegramId || "");
                      return (
                        <li key={`extra-${id}`}>
                          <button
                            type="button"
                            className="staffReviewsLookupRow"
                            disabled={openingId === id}
                            onClick={() => openClientCard(id)}
                          >
                            <ClientAvatar photoUrl={row.photoUrl} label={row} />
                            <span className="staffReviewsLookupMain">
                              <strong>
                                {row.displayName || row.handle || id}
                              </strong>
                              <small>
                                {row.username ? `@${row.username} · ` : ""}
                                ID {id}
                              </small>
                            </span>
                            <span className="staffReviewsLookupMeta">
                              {row.hasCompletedHistory
                                ? `${row.completedOrders} заверш.`
                                : "нет покупок"}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}
            </>
          )}
        </section>
      ) : null}

      {tab === "card" && !loading && !error ? (
        <>
          {profile?.status === "no_history" ? (
            <p className="staffReviewsBanner is-warn">
              {profile.message ||
                "Завершённых покупок нет. При сомнении продолжите проверку вручную."}
            </p>
          ) : null}

          <section className="staffReviewsSummary">
            <div className="staffReviewsScore">{scoreText}</div>
            <div className="staffReviewsStats">
              <span>отзывов {Number(summary?.total || 0)}</span>
              <span>👍 {Number(summary?.good || 0)}</span>
              <span>👎 {Number(summary?.bad || 0)}</span>
            </div>
          </section>

          <section className="staffReviewsProfileGrid staffReviewsProfileGrid--dense">
            <div>
              <span className="staffReviewsProfileLabel">Сумма покупок</span>
              <strong>{formatMoneyZl(profile?.stats?.totalSpentZl)}</strong>
            </div>
            <div>
              <span className="staffReviewsProfileLabel">Завершённых</span>
              <strong>{Number(profile?.stats?.completedOrders || 0)}</strong>
            </div>
            <div>
              <span className="staffReviewsProfileLabel">Всего заказов</span>
              <strong>{Number(profile?.stats?.ordersTotal || 0)}</strong>
            </div>
            <div>
              <span className="staffReviewsProfileLabel">В боте</span>
              <strong>
                {formatDaysInBot(
                  profile?.stats?.daysInBot,
                  profile?.stats?.registeredAt || client?.registeredAt
                )}
              </strong>
            </div>
            <div>
              <span className="staffReviewsProfileLabel">Первая покупка</span>
              <strong>{formatDate(profile?.stats?.firstPurchaseAt)}</strong>
            </div>
            <div>
              <span className="staffReviewsProfileLabel">Последняя</span>
              <strong>{formatDate(profile?.stats?.lastPurchaseAt)}</strong>
            </div>
            <div>
              <span className="staffReviewsProfileLabel">Регистрация</span>
              <strong>
                {formatDate(profile?.stats?.registeredAt || client?.registeredAt)}
              </strong>
            </div>
            <div>
              <span className="staffReviewsProfileLabel">Telegram ID</span>
              <strong className="staffReviewsMono">
                {client?.telegramId || tid || "—"}
              </strong>
            </div>
          </section>

          {(client?.username || client?.displayName || client?.language) && (
            <section className="staffReviewsDetailsBlock">
              <h2 className="staffReviewsListTitle">Профиль</h2>
              <ul className="staffReviewsDetailsList">
                {client?.displayName ? (
                  <li>
                    <span>Имя</span>
                    <b>{client.displayName}</b>
                  </li>
                ) : null}
                {client?.username ? (
                  <li>
                    <span>Username</span>
                    <b>@{client.username}</b>
                  </li>
                ) : (
                  <li>
                    <span>Username</span>
                    <b>не указан</b>
                  </li>
                )}
                <li>
                  <span>Язык</span>
                  <b>{client?.language || "—"}</b>
                </li>
              </ul>
            </section>
          )}

          {Array.isArray(profile?.points) && profile.points.length > 0 ? (
            <section className="staffReviewsPoints">
              <h2 className="staffReviewsListTitle">Точки покупок</h2>
              <div className="staffReviewsPointChips">
                {profile.points.map((p) => (
                  <span key={p.title} className="staffReviewsChip is-static">
                    {p.title}
                    <span>×{p.count}</span>
                  </span>
                ))}
              </div>
            </section>
          ) : null}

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

          <section className="staffReviewsList">
            <div className="staffReviewsDirHead">
              <h2 className="staffReviewsListTitle">
                Отзывы менеджеров
                <span className="staffReviewsListCount">
                  {" "}
                  {ratings.length}
                </span>
              </h2>
              <button
                type="button"
                className="staffReviewsLinkBtn"
                onClick={() => {
                  haptic.light();
                  setTab("directory");
                }}
              >
                Все клиенты →
              </button>
            </div>
            {ratings.length === 0 ? (
              <p className="staffReviewsEmpty">Отзывов пока нет.</p>
            ) : (
              ratings.map((row) => {
                const isGood = String(row.rating) === "good";
                const manager =
                  row.manager ||
                  row.managerUsername ||
                  row.managerDisplayName ||
                  row.managerTelegramId ||
                  "";
                const point = row.point || row.pickupPointTitle || "";
                return (
                  <article
                    key={row.id || `${row.orderNo}-${row.createdAt}`}
                    className={`staffReviewsCard ${
                      isGood ? "is-good" : "is-bad"
                    }`}
                  >
                    <div className="staffReviewsCardTop">
                      <span className="staffReviewsMark">
                        {isGood ? "👍 Хороший" : "👎 Плохой"}
                      </span>
                      <time dateTime={row.createdAt || row.date || undefined}>
                        {formatWhen(row.createdAt || row.date)}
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
      ) : null}

      {tab === "orders" && !loading && !error ? (
        <section className="staffReviewsList">
          <h2 className="staffReviewsListTitle">История покупок</h2>
          {!Array.isArray(profile?.orders) || profile.orders.length === 0 ? (
            <p className="staffReviewsEmpty">История пуста.</p>
          ) : (
            profile.orders.map((row) => {
              const tone = statusTone(row.status);
              return (
                <article
                  key={`${row.orderNo}-${row.date}`}
                  className={`staffReviewsCard staffOrderCard is-status-${tone}`}
                >
                  <div className="staffReviewsCardTop">
                    <span
                      className={`staffOrderStatusPill is-status-${tone}`}
                    >
                      {statusLabel(row.status)}
                    </span>
                    <time dateTime={row.date || undefined}>
                      {formatWhen(row.date)}
                    </time>
                  </div>
                  <div className="staffOrderRow">
                    <p className="staffReviewsMeta">
                      Заказ: <b>#{row.orderNo || "—"}</b>
                    </p>
                    <p className="staffOrderSum">{formatMoneyZl(row.totalZl)}</p>
                  </div>
                  <p className="staffReviewsMeta">
                    Точка: {row.channel || row.point || "—"}
                  </p>
                  {row.completedAt ? (
                    <p className="staffReviewsMeta">
                      Завершён: {formatWhen(row.completedAt)}
                    </p>
                  ) : row.shippedAt ? (
                    <p className="staffReviewsMeta">
                      Отправлен: {formatWhen(row.shippedAt)}
                    </p>
                  ) : null}
                </article>
              );
            })
          )}
        </section>
      ) : null}

      <p className="staffReviewsFootnote">
        Данные обновляются при завершении заказов и новых отзывах. Платёжные
        реквизиты и адрес доставки здесь не показываются.
      </p>
    </div>
  );
}
