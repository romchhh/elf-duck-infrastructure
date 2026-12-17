import React, { useMemo, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Search } from 'lucide-react';

import PageHeader from '@/components/shared/PageHeader';
import { crmFetchJson } from '@/lib/crmFetch';

function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return date.toLocaleString('ru-RU', {
    timeZone: 'Europe/Warsaw',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return date.toLocaleDateString('ru-RU', {
    timeZone: 'Europe/Warsaw',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function statusLabel(status) {
  const map = {
    completed: 'Завершён',
    shipped: 'Отправлен',
    done: 'Готово',
    canceled: 'Отменён',
    annulled: 'Аннулирован',
    processing: 'В работе',
    assembled: 'Собран',
    created: 'Создан',
  };
  return map[String(status || '')] || status || '—';
}

export default function CustomerCard() {
  const { telegramId: routeId } = useParams();
  const navigate = useNavigate();
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const telegramId = String(routeId || '').trim();

  const cardQuery = useQuery({
    queryKey: ['crm-customer-card', telegramId],
    enabled: Boolean(telegramId),
    queryFn: () =>
      crmFetchJson(`/crm/customers/${encodeURIComponent(telegramId)}/card`),
  });

  const searchResultsQuery = useQuery({
    queryKey: ['crm-customer-card-search', searchQuery],
    enabled: searchQuery.length >= 2,
    queryFn: () =>
      crmFetchJson(
        `/crm/customers?period=all&page=1&limit=20&search=${encodeURIComponent(
          searchQuery
        )}`
      ),
  });

  const card = cardQuery.data;
  const searchRows = useMemo(
    () =>
      Array.isArray(searchResultsQuery.data?.rows)
        ? searchResultsQuery.data.rows
        : [],
    [searchResultsQuery.data]
  );

  const runSearch = (event) => {
    event?.preventDefault?.();
    const next = String(searchInput || '')
      .trim()
      .replace(/^@+/, '');
    setSearchQuery(next);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Карточка клиента"
        description="Проверка истории покупок и отзывов для рекомендаций"
      />

      <form
        onSubmit={runSearch}
        className="flex flex-col gap-2 rounded-2xl surface-card p-3 sm:flex-row sm:items-center"
      >
        <div className="relative w-full flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-2" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Поиск: @username, имя, Telegram ID…"
            className="h-10 w-full rounded-lg border border-border bg-[hsl(232_26%_7%)] pl-9 pr-3 text-[13px] outline-none focus:border-[hsl(255_100%_68%/0.4)]"
          />
        </div>
        <button
          type="submit"
          className="h-10 shrink-0 rounded-lg border border-border bg-[hsl(232_26%_7%)] px-4 text-[13px] font-medium hover:border-[hsl(255_100%_68%/0.35)]"
        >
          Найти
        </button>
        <button
          type="button"
          onClick={() => navigate('/sales/customers')}
          className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg border border-border px-3 text-[13px] text-muted-2 hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          К списку
        </button>
      </form>

      {searchQuery ? (
        <div className="rounded-2xl surface-card p-3">
          <div className="mb-2 text-[12px] text-muted-2">
            Результаты поиска «{searchQuery}»
          </div>
          {searchResultsQuery.isFetching ? (
            <div className="text-[13px] text-muted-2">Ищем…</div>
          ) : searchRows.length === 0 ? (
            <div className="text-[13px] text-amber-300/90">
              Совпадений нет. Продолжите проверку вручную в общем чате.
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {searchRows.map((row) => {
                const id = String(row.telegramId || row.id || '').trim();
                const name = String(row.name || '').trim();
                const username = String(row.username || '').trim();
                return (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSearchInput('');
                        navigate(`/sales/customers/${encodeURIComponent(id)}`);
                      }}
                      className="flex w-full items-start justify-between gap-3 px-1 py-2.5 text-left hover:bg-white/[0.03]"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-medium">
                          {name || (username ? `@${username}` : id)}
                        </div>
                        <div className="mt-0.5 text-[11px] text-muted-2">
                          {username ? `@${username} · ` : null}
                          ID {id}
                        </div>
                      </div>
                      <span className="shrink-0 text-[11px] text-muted-2">
                        {Number(row.purchases || 0)} пок.
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}

      {!telegramId ? (
        <div className="rounded-2xl surface-card p-4 text-[13px] text-muted-2">
          Введите данные клиента выше или откройте карточку из списка клиентов /
          отзывов.
        </div>
      ) : cardQuery.isLoading ? (
        <div className="rounded-2xl surface-card p-4 text-[13px] text-muted-2">
          Загрузка карточки…
        </div>
      ) : cardQuery.isError || card?.ok === false ? (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-[13px] text-amber-100">
          {card?.message ||
            'Клиент не найден. Продолжите проверку вручную в общем чате.'}
        </div>
      ) : (
        <>
          {card?.status === 'no_history' ? (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-[13px] text-amber-100">
              {card.message}
            </div>
          ) : null}

          <div className="rounded-2xl surface-card p-4">
            <div className="text-[18px] font-semibold text-foreground">
              {card.client?.displayName ||
                card.client?.handle ||
                card.client?.telegramId}
            </div>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-muted-2">
              {card.client?.username ? (
                <a
                  href={`https://t.me/${encodeURIComponent(card.client.username)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:text-foreground hover:underline"
                >
                  @{card.client.username}
                </a>
              ) : (
                <span>username не указан</span>
              )}
              <span>ID {card.client?.telegramId}</span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <div className="text-[11px] text-muted-2">Завершённых заказов</div>
                <div className="text-[16px] font-semibold">
                  {card.stats?.completedOrders ?? 0}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-muted-2">Первая покупка</div>
                <div className="text-[13px] font-medium">
                  {formatDate(card.stats?.firstPurchaseAt)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-muted-2">Последняя покупка</div>
                <div className="text-[13px] font-medium">
                  {formatDate(card.stats?.lastPurchaseAt)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-muted-2">Оценки сотрудников</div>
                <div className="text-[13px] font-medium">
                  +{card.stats?.staffRatingGood || 0} / −
                  {card.stats?.staffRatingBad || 0}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl surface-card p-4">
            <div className="mb-2 text-[13px] font-semibold">Точки покупок</div>
            {Array.isArray(card.points) && card.points.length > 0 ? (
              <ul className="flex flex-wrap gap-2">
                {card.points.map((p) => (
                  <li
                    key={p.title}
                    className="rounded-full border border-border bg-black/20 px-3 py-1 text-[12px]"
                  >
                    {p.title}
                    <span className="ml-1 text-muted-2">×{p.count}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="text-[13px] text-muted-2">Нет данных по точкам</div>
            )}
          </div>

          <div className="rounded-2xl surface-card p-4">
            <div className="mb-2 text-[13px] font-semibold">История покупок</div>
            {Array.isArray(card.orders) && card.orders.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-left text-[12px]">
                  <thead className="text-muted-2">
                    <tr>
                      <th className="pb-2 font-medium">Дата</th>
                      <th className="pb-2 font-medium">Точка</th>
                      <th className="pb-2 font-medium">Статус</th>
                      <th className="pb-2 font-medium">Заказ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {card.orders.map((o) => (
                      <tr key={`${o.orderNo}-${o.date}`} className="border-t border-border/60">
                        <td className="py-2 pr-2 whitespace-nowrap">
                          {formatDateTime(o.date)}
                        </td>
                        <td className="py-2 pr-2">{o.point || '—'}</td>
                        <td className="py-2 pr-2">{statusLabel(o.status)}</td>
                        <td className="py-2">{o.orderNo || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-[13px] text-muted-2">История пуста</div>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl surface-card p-4">
              <div className="mb-2 text-[13px] font-semibold">
                Оценки менеджеров
              </div>
              {Array.isArray(card.staffRatings) && card.staffRatings.length > 0 ? (
                <ul className="space-y-3">
                  {card.staffRatings.map((r, i) => (
                    <li
                      key={`${r.orderNo}-${i}`}
                      className="rounded-xl border border-border/70 bg-black/15 p-3"
                    >
                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <span
                          className={
                            r.rating === 'good'
                              ? 'text-emerald-300'
                              : 'text-rose-300'
                          }
                        >
                          {r.rating === 'good' ? 'Хороший' : 'Плохой'}
                        </span>
                        <span className="text-muted-2">
                          {formatDateTime(r.date)}
                        </span>
                      </div>
                      {r.comment ? (
                        <p className="mt-1.5 text-[12px] text-foreground/90">
                          {r.comment}
                        </p>
                      ) : null}
                      <div className="mt-1 text-[11px] text-muted-2">
                        {[r.manager, r.orderNo ? `#${r.orderNo}` : '', r.point]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="text-[13px] text-muted-2">Оценок пока нет</div>
              )}
            </div>

            <div className="rounded-2xl surface-card p-4">
              <div className="mb-2 text-[13px] font-semibold">Отзывы клиента</div>
              {Array.isArray(card.reviews) && card.reviews.length > 0 ? (
                <ul className="space-y-3">
                  {card.reviews.map((r, i) => (
                    <li
                      key={`${r.orderNo}-${i}`}
                      className="rounded-xl border border-border/70 bg-black/15 p-3"
                    >
                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <span>{r.rating || 'Отзыв'}</span>
                        <span className="text-muted-2">
                          {formatDateTime(r.date)}
                        </span>
                      </div>
                      {r.comment ? (
                        <p className="mt-1.5 text-[12px] text-foreground/90">
                          {r.comment}
                        </p>
                      ) : null}
                      <div className="mt-1 text-[11px] text-muted-2">
                        {[r.orderNo ? `#${r.orderNo}` : '', r.point]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="text-[13px] text-muted-2">Отзывов пока нет</div>
              )}
            </div>
          </div>
        </>
      )}

      <div className="text-[12px] text-muted-2">
        Также доступно из{' '}
        <Link to="/sales/reviews" className="underline underline-offset-2">
          Отзывов
        </Link>{' '}
        и списка{' '}
        <Link to="/sales/customers" className="underline underline-offset-2">
          Клиентов
        </Link>
        . Платёжные реквизиты и адрес доставки здесь не показываются.
      </div>
    </div>
  );
}
