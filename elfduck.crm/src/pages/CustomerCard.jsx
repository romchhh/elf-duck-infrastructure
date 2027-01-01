import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Search } from 'lucide-react';

import PageHeader from '@/components/shared/PageHeader';
import CrmAvatar from '@/components/shared/CrmAvatar';
import ProductThumbs from '@/components/shared/ProductThumbs';
import { DetailSkeleton } from '@/components/shared/ListSkeletons';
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

export function CustomerCheckPanel({ embedded = false }) {
  const { telegramId: routeId } = useParams();
  const navigate = useNavigate();
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [pickedId, setPickedId] = useState('');
  const openedQueryRef = useRef('');

  const telegramId = embedded
    ? String(pickedId || '').trim()
    : String(routeId || '').trim();

  const cardQuery = useQuery({
    queryKey: ['crm-customer-card', telegramId],
    enabled: Boolean(telegramId),
    queryFn: () =>
      crmFetchJson(`/crm/customers/${encodeURIComponent(telegramId)}/card`),
  });

  const searchResultsQuery = useQuery({
    queryKey: ['crm-customer-lookup', searchQuery],
    enabled: searchQuery.length >= 2,
    queryFn: () =>
      crmFetchJson(
        `/crm/customers/lookup?q=${encodeURIComponent(searchQuery)}`
      ),
  });

  const card = cardQuery.data;
  const lookup = searchResultsQuery.data;
  const searchRows = useMemo(
    () => (Array.isArray(lookup?.rows) ? lookup.rows : []),
    [lookup]
  );

  useEffect(() => {
    if (lookup?.status !== 'unique') return;
    const id = String(lookup.rows?.[0]?.telegramId || '').trim();
    if (!id || openedQueryRef.current === searchQuery) return;
    openedQueryRef.current = searchQuery;
    if (embedded) setPickedId(id);
    else navigate(`/sales/customers/${encodeURIComponent(id)}`);
  }, [lookup, searchQuery, embedded, navigate]);

  const runSearch = (event) => {
    event?.preventDefault?.();
    const next = String(searchInput || '')
      .trim()
      .replace(/^@+/, '');
    openedQueryRef.current = '';
    setSearchQuery(next);
  };

  return (
    <div className="space-y-5">
      {embedded ? (
        <div>
          <h2 className="text-[16px] font-semibold text-foreground">
            Проверка клиента
          </h2>
          <p className="mt-1 text-[12px] text-muted-2">
            Поиск по @username, имени или Telegram ID. История за весь период,
            без платёжных данных и адреса.
          </p>
        </div>
      ) : (
        <PageHeader
          title="Карточка клиента"
          subtitle="Проверка истории покупок и отзывов для рекомендаций"
        />
      )}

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
        {embedded ? null : (
          <button
            type="button"
            onClick={() => navigate('/sales/customers')}
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg border border-border px-3 text-[13px] text-muted-2 hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            К списку
          </button>
        )}
      </form>

      {searchQuery ? (
        <div className="rounded-2xl surface-card p-3">
          <div className="mb-2 text-[12px] text-muted-2">
            Результаты поиска «{searchQuery}»
          </div>
          {searchQuery.length < 2 ? (
            <div className="text-[13px] text-amber-300/90">
              Введите минимум 2 символа.
            </div>
          ) : searchResultsQuery.isError ? (
            <div className="text-[13px] text-amber-300/90">
              {searchResultsQuery.error?.message || 'Не удалось выполнить поиск.'}
            </div>
          ) : lookup?.message ? (
            <div
              className={
                lookup.status === 'unique' && searchRows[0]?.hasCompletedHistory
                  ? 'mb-2 text-[13px] text-emerald-300/90'
                  : 'mb-2 text-[13px] text-amber-300/90'
              }
            >
              {lookup.message}
            </div>
          ) : null}
          {searchResultsQuery.isFetching ? (
            <div className="space-y-2">
              {[0, 1, 2].map((key) => (
                <div key={key} className="flex items-center gap-3 py-2">
                  <div className="h-10 w-10 animate-pulse rounded-full bg-white/10" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="h-3 w-2/3 animate-pulse rounded bg-white/10" />
                    <div className="h-2.5 w-1/3 animate-pulse rounded bg-white/8" />
                  </div>
                </div>
              ))}
            </div>
          ) : searchRows.length === 0 ? null : (
            <ul className="divide-y divide-border">
              {searchRows.map((row) => {
                const id = String(row.telegramId || row.id || '').trim();
                const name = String(row.displayName || row.name || '').trim();
                const username = String(row.username || '').trim();
                return (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => {
                        if (embedded) {
                          setPickedId(id);
                          return;
                        }
                        navigate(`/sales/customers/${encodeURIComponent(id)}`);
                      }}
                      className="flex w-full items-center justify-between gap-3 px-1 py-2.5 text-left hover:bg-white/[0.03]"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <CrmAvatar
                          name={name || username || id}
                          photoUrl={row.photoUrl}
                        />
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-medium">
                            {name || (username ? `@${username}` : id)}
                          </div>
                          <div className="mt-0.5 text-[11px] text-muted-2">
                            {username ? `@${username} · ` : null}
                            ID {id}
                          </div>
                        </div>
                      </div>
                      <span className="shrink-0 text-right text-[11px] text-muted-2">
                        {row.hasCompletedHistory
                          ? `${Number(row.completedOrders || 0)} заверш.`
                          : 'нет покупок'}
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
        <DetailSkeleton />
      ) : cardQuery.isError ? (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-[13px] text-amber-100">
          {cardQuery.error?.message ||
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
            <div className="flex items-center gap-3">
              <CrmAvatar
                name={
                  card.client?.displayName ||
                  card.client?.handle ||
                  card.client?.telegramId
                }
                photoUrl={card.client?.photoUrl}
                size="lg"
              />
              <div className="min-w-0">
                <div className="text-[18px] font-semibold text-foreground">
                  {card.client?.displayName ||
                    card.client?.handle ||
                    card.client?.telegramId}
                </div>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-muted-2">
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
              <ul className="space-y-2">
                {card.orders.map((o) => {
                  const orderPath = o.id || o.orderNo
                    ? `/sales/orders/${encodeURIComponent(o.id || o.orderNo)}`
                    : '';
                  const content = (
                    <>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-mono text-[12px] text-foreground">
                            {o.orderNo || '—'}
                          </div>
                          <div className="mt-0.5 text-[11px] text-muted-2">
                            {formatDateTime(o.date)}
                          </div>
                        </div>
                        <div className="shrink-0 text-right text-[12px] text-muted-foreground">
                          {statusLabel(o.status)}
                        </div>
                      </div>
                      <div className="mt-1 text-[12px] text-muted-2">
                        {o.point || '—'}
                      </div>
                      {Array.isArray(o.previewItems) && o.previewItems.length > 0 ? (
                        <div className="mt-2">
                          <ProductThumbs items={o.previewItems} />
                        </div>
                      ) : null}
                    </>
                  );

                  return (
                    <li key={`${o.id || o.orderNo}-${o.date}`}>
                      {orderPath ? (
                        <Link
                          to={orderPath}
                          className="block rounded-2xl border border-white/6 bg-black/15 p-3"
                        >
                          {content}
                        </Link>
                      ) : (
                        <div className="rounded-2xl border border-white/6 bg-black/15 p-3">
                          {content}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="text-[13px] text-muted-2">История пуста</div>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl surface-card p-4">
              <div className="mb-2 text-[13px] font-semibold">
                Отзывы менеджеров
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

export default function CustomerCard() {
  return <CustomerCheckPanel />;
}
