import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { currency, num } from '@/lib/mockData';
import DataTable from '@/components/shared/DataTable';
import Badge from '@/components/shared/Badge';
import Pagination from '@/components/shared/Pagination';
import KpiCard from '@/components/shared/KpiCard';
import MetricGrid from '@/components/shared/MetricGrid';
import { usePeriod } from '@/lib/PeriodContext';
import { crmFetch, CRM_API_URL } from '@/lib/crmFetch';
import { useTableSort } from '@/lib/tableSort';
import CrmAvatar from '@/components/shared/CrmAvatar';
import ProductThumbs from '@/components/shared/ProductThumbs';
import { OrderListSkeleton } from '@/components/shared/ListSkeletons';
import LocationFilter from '@/components/dashboard/LocationFilter';
import { useCrmLocation } from '@/lib/useCrmLocation';

const statusMap = {
  done: 'done',
  cancelled: 'cancelled',
  processing: 'processing',
};

const PAGE_SIZE = 50;

function formatOrderDate(value) {
  if (!value) return '—';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return '—';
  }

  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Warsaw',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function formatDateOnly(date) {
  const year = date.getFullYear();

  const month = String(
    date.getMonth() + 1
  ).padStart(2, '0');

  const day = String(
    date.getDate()
  ).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function normalizeTelegramUsername(value) {
  return String(value || '')
    .trim()
    .replace(/^@+/, '');
}

function getCustomerName(row) {
  return String(
    row?.name ||
      row?.customer ||
      row?.telegramId ||
      '—'
  );
}

function getCustomerHandle(row) {
  const username =
    normalizeTelegramUsername(
      row?.username ||
        row?.handle
    );

  if (username) {
    return `@${username}`;
  }

  return String(
    row?.handle ||
      row?.telegramId ||
      '—'
  );
}

export default function Orders() {
  const navigate = useNavigate();
  const { period, range } = usePeriod();
  const { locationId, setLocationId, syncLocationOptions } = useCrmLocation();

  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const { sortKey, sortDirection, toggleSort, appendSortParams } =
    useTableSort('date', 'desc');

  useEffect(() => {
    setPage(1);
  }, [
    period,
    range?.start,
    range?.end,
    query,
    sortKey,
    sortDirection,
    locationId,
  ]);

  const queryString = useMemo(() => {
    const params =
      new URLSearchParams();

    const periodMap = {
      Сегодня: 'today',
      Неделя: 'week',
      Месяц: 'month',
      '3 мес': '3m',
      '3 месяца': '3m',
      '6 мес': '6m',
      '6 месяцев': '6m',
      Всё: 'all',
      'Всё время': 'all',
      'Все время': 'all',
    };

    if (
      range?.start &&
      range?.end
    ) {
      params.set(
        'from',
        formatDateOnly(
          range.start
        )
      );

      params.set(
        'to',
        formatDateOnly(
          range.end
        )
      );
    } else {
      params.set(
        'period',
        periodMap[period] ||
          'month'
      );
    }

    params.set(
      'page',
      String(page)
    );

    params.set(
      'limit',
      String(PAGE_SIZE)
    );

    const search =
      query.trim();

    if (search) {
      params.set(
        'search',
        search
      );
    }

    appendSortParams(params);

    if (locationId && locationId !== 'all') {
      params.set('location', locationId);
    }

    return params.toString();
  }, [
    period,
    appendSortParams,
    range?.start,
    range?.end,
    page,
    query,
    locationId,
  ]);

  const {
    data,
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: [
      'crm-orders',
      period,
      locationId,
      queryString,
    ],

    enabled:
      Boolean(queryString),

    queryFn: async () => {
      if (!CRM_API_URL) {
        throw new Error(
          'VITE_CRM_API_URL is not configured'
        );
      }

      const response =
        await crmFetch(
          `/crm/orders?${queryString}`
        );

      const result =
        await response
          .json()
          .catch(() => ({}));

      if (
        !response.ok ||
        result?.ok === false
      ) {
        throw new Error(
          result?.error ||
            'ORDERS_LOAD_FAILED'
        );
      }

      return result;
    },
  });

  useEffect(() => {
    syncLocationOptions(data?.locationOptions);
  }, [data?.locationOptions, syncLocationOptions]);

  const pageRows =
    Array.isArray(data?.rows)
      ? data.rows
      : [];

  const pagination =
    data?.pagination || {};

  const safePage =
    Number(
      pagination.page || page
    );

  const pageCount =
    Number(
      pagination.pageCount || 1
    );

  const total =
    Number(
      pagination.total || 0
    );

  const summary =
    useMemo(() => {
      const apiSummary =
        data?.summary || {};

      return [
        {
          label: 'Заказов',
          value: num(
            apiSummary.orders || 0
          ),
        },

        {
          label: 'Выручка',
          value: currency(
            apiSummary.revenue || 0
          ),
        },

        {
          label: 'Средний чек',
          value: `${Number(
            apiSummary.averageCheck || 0
          ).toLocaleString('pl-PL', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })} zł`,
        },

        {
          label: 'Отмен',
          value: `${Number(
            apiSummary
              .cancellationsPercent ||
              0
          )}%`,
        },
      ];
    }, [data]);

  const openOrder = (row) => {
    const id = String(row?.id || row?.orderNo || '').trim();
    if (id) navigate(`/sales/orders/${encodeURIComponent(id)}`);
  };

  const columns = [
    {
      key: 'orderNo',
      header: 'ID',
      render: (r) => (
        <span className="font-mono text-[12px] text-muted-foreground">
          {r.orderNo}
        </span>
      ),
    },

    {
      key: 'customer',
      header: 'Клиент',
      sortable: false,
      render: (r) => (
        <div className="flex items-center gap-2">
          <CrmAvatar name={getCustomerName(r)} photoUrl={r.photoUrl} size="sm" />
          <div className="min-w-0">
            <div className="font-medium text-foreground">
              {getCustomerName(r)}
            </div>
            <div className="text-[11px] text-muted-2">
              {getCustomerHandle(r)}
            </div>
          </div>
        </div>
      ),
    },

    {
      key: 'date',
      header: 'Дата',
      render: (r) => (
        <span className="text-muted-foreground">
          {formatOrderDate(
            r.date
          )}
        </span>
      ),
    },

    {
      key: 'items',
      header: 'Товары',
      sortable: false,
      render: (r) => (
        <div className="flex min-w-0 items-center gap-2">
          <ProductThumbs items={r.previewItems} />
          <span className="min-w-0 truncate text-muted-foreground">
            {r.items}
          </span>
        </div>
      ),
    },

    {
      key: 'amount',
      header: 'Сумма',
      align: 'right',
      render: (r) => (
        <span className="font-medium text-foreground">
          {r.amount} zł
        </span>
      ),
    },

    {
      key: 'payment',
      header: 'Оплата',
      render: (r) => (
        <span className="text-muted-foreground">
          {r.payment}
        </span>
      ),
    },

    // {
    //   key: 'delivery',
    //   header: 'Доставка',
    //   render: (r) => (
    //     <span className="text-muted-foreground">
    //       {r.delivery}
    //     </span>
    //   ),
    // },

    {
      key: 'location',
      header: 'Точка',
      sortable: false,
      render: (r) => (
        <span className="text-muted-foreground">
          {r.location}
        </span>
      ),
    },

    {
      key: 'status',
      header: 'Статус',
      render: (r) => (
        <Badge
          status={
            statusMap[r.status]
          }
        />
      ),
    },
  ];

  return (
    <div className="space-y-5">

      <div className="flex justify-end">
        <LocationFilter
          options={data?.locationOptions}
          value={locationId}
          onChange={setLocationId}
          loading={isLoading && !data}
        />
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {summary.map((s) => (
          <KpiCard
            key={s.label}
            label={s.label}
            value={isLoading && !data ? '—' : s.value}
          />
        ))}
      </div>

      <div className="flex justify-end">
        <div className="relative w-full sm:w-64">

          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-2" />

          <input
            value={query}
            onChange={(e) =>
              setQuery(
                e.target.value
              )
            }
            placeholder="Поиск заказа…"
            className="h-9 w-full rounded-lg border border-border bg-[hsl(232_26%_7%)] pl-9 pr-3 text-[13px] outline-none focus:border-[hsl(255_100%_68%/0.4)]"
          />

        </div>
      </div>

      <div className="rounded-2xl surface-card p-2">

        {isLoading && <OrderListSkeleton />}

        {isError && (
          <div className="px-4 py-10 text-center text-[13px] text-red-400">
            Не удалось загрузить
            заказы
            {error?.message
              ? `: ${error.message}`
              : ''}
          </div>
        )}

        {!isLoading &&
          !isError &&
          pageRows.length ===
            0 && (
            <div className="px-4 py-10 text-center text-[13px] text-muted-foreground">
              За выбранный период
              заказов нет
            </div>
          )}

        {!isLoading &&
          !isError &&
          pageRows.length >
            0 && (
            <div className="hidden md:block">
              <DataTable
                columns={columns}
                rows={pageRows}
                dense
                sortKey={sortKey}
                sortDirection={sortDirection}
                onSort={toggleSort}
                onRowClick={openOrder}
              />
            </div>
          )}

        {!isLoading &&
          !isError &&
          pageRows.length >
            0 && (
            <div className="space-y-2.5 p-1 md:hidden">

              {pageRows.map(
                (r) => (
                  <OrderMobileRow
                    key={r.id}
                    r={r}
                    onOpen={openOrder}
                  />
                )
              )}

            </div>
          )}

        {!isLoading &&
          !isError &&
          total > 0 && (
            <Pagination
              page={safePage}
              pageCount={
                pageCount
              }
              total={total}
              pageSize={
                PAGE_SIZE
              }
              onPageChange={
                setPage
              }
            />
          )}

      </div>
    </div>
  );
}

function OrderMobileRow({
  r,
  onOpen,
}) {
  return (
    <button
      type="button"
      onClick={() => onOpen?.(r)}
      className="w-full rounded-2xl border border-white/6 bg-[hsl(232_26%_7%)] p-3.5 text-left shadow-[0_10px_28px_-22px_rgba(0,0,0,0.7)] active:scale-[0.99]"
    >

      <div className="flex items-start justify-between gap-2">

        <div className="flex min-w-0 items-start gap-2.5">
          <CrmAvatar name={getCustomerName(r)} photoUrl={r.photoUrl} />
          <div className="min-w-0">
            <div className="font-mono text-[11px] text-muted-foreground">
              {r.orderNo}
            </div>
            <div className="truncate font-medium text-foreground">
              {getCustomerName(r)}
            </div>
            <div className="truncate text-[11px] text-muted-2">
              {getCustomerHandle(r)}
            </div>
            <div className="text-[11px] text-muted-2">
              {formatOrderDate(
                r.date
              )}
            </div>
          </div>
        </div>

        <Badge
          status={
            statusMap[r.status]
          }
        />

      </div>

      <div className="mt-3 flex items-center gap-2">
        <ProductThumbs items={r.previewItems} />
        <div className="min-w-0 truncate text-[12px] text-muted-foreground">
          {r.items}
        </div>
      </div>

      <div className="mt-3 border-t border-border-soft pt-3">

      <MetricGrid
        cols={2}
        items={[
          {
            label: 'Сумма',
            value: `${r.amount} zł`,
            className:
              'text-foreground',
          },
          {
            label: 'Оплата',
            value: r.payment,
          },
        ]}
      />

        <div className="mt-2 text-[11px] text-muted-2">
          Точка:{' '}
          <span className="text-muted-foreground">
            {r.location}
          </span>
        </div>

      </div>
    </button>
  );
}