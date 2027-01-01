import React from 'react';
import {
  TrendingDown,
  TrendingUp,
} from 'lucide-react';

import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts';

const moneyFormatter = new Intl.NumberFormat('pl-PL', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function currency(value) {
  return `${moneyFormatter.format(Number(value || 0))} zł`;
}

function signedCurrency(value) {
  const number = Number(value || 0);
  const formatted = currency(Math.abs(number));
  if (number > 0) return `+${formatted}`;
  if (number < 0) return `−${formatted}`;
  return formatted;
}

function formatChartDate(value) {
  if (!value) return '';
  const [year, month, day] = String(value).split('-');
  if (!year || !month || !day) return value;
  return `${day}.${month}`;
}

export default function RevenuePanel({
  netRevenue,
  breakdown,
  series = [],
  loading = false,
}) {
  const value = Number(
    netRevenue?.value ?? breakdown?.collected ?? 0
  );
  const change = netRevenue?.changeValue;
  const hasChange = change !== null && change !== undefined;
  const positive = Number(change || 0) >= 0;

  const data = series.map((row) => ({
    date: row.date,
    value: Number(row.revenue || 0),
  }));

  const xTicks =
    data.length <= 8
      ? data.map((item) => item.date)
      : Array.from({ length: 8 }, (_, i) => {
          const index = Math.round(((data.length - 1) * i) / 7);
          return data[index]?.date;
        }).filter(Boolean);

  const renderXAxisTick = ({ x, y, payload, index }) => {
    const isFirst = index === 0;
    const isLast = index === xTicks.length - 1;

    return (
      <text
        x={x}
        y={y + 12}
        fill="hsl(228 10% 44%)"
        fontSize={10}
        textAnchor={isFirst ? 'start' : isLast ? 'end' : 'middle'}
      >
        {formatChartDate(payload.value)}
      </text>
    );
  };

  const rows = [
    { label: 'Сумма заказов', value: breakdown?.gross, hint: 'товары и доставка' },
    { label: 'Кэшбэк', value: breakdown?.cashback, hint: 'списано клиентами' },
    { label: 'Промокоды', value: breakdown?.promo, hint: 'скидка по коду' },
  ];

  return (
    <div className="relative overflow-hidden rounded-[24px] surface-card p-4 sm:p-6">
      <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-[hsl(255_100%_68%/0.08)] blur-3xl" />

      <div className="relative">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted-2 sm:text-[12px]">
              Чистая выручка
            </div>
            <div className="mt-2 font-heading text-[30px] font-semibold leading-none tracking-tight tabular-nums text-foreground sm:text-[36px]">
              {loading ? '—' : currency(value)}
            </div>
            <div className="mt-2 hidden text-[12px] text-muted-foreground sm:block">
              Сколько осталось к оплате после кэшбэка и промокодов
            </div>
          </div>

          {hasChange && !loading && (
            <span
              className={
                positive
                  ? 'inline-flex items-center gap-1 rounded-full border border-[hsl(142_64%_47%/0.2)] bg-[hsl(142_64%_47%/0.1)] px-2 py-0.5 text-[12px] font-medium text-[hsl(142_70%_58%)]'
                  : 'inline-flex items-center gap-1 rounded-full border border-red-500/20 bg-red-500/10 px-2 py-0.5 text-[12px] font-medium text-red-400'
              }
            >
              {positive ? (
                <TrendingUp className="h-3 w-3" />
              ) : (
                <TrendingDown className="h-3 w-3" />
              )}
              {signedCurrency(change)}
            </span>
          )}
        </div>

        {hasChange && !loading && (
          <div className="mt-2 text-[12px] text-muted-foreground">
            К прошлому периоду: {signedCurrency(change)}
          </div>
        )}

        <div className="mt-4 grid grid-cols-3 gap-2 sm:hidden">
          {rows.map((item) => (
            <div key={item.label} className="rounded-2xl border border-white/5 bg-[hsl(232_26%_7%/0.8)] px-2.5 py-2">
              <div className="truncate text-[10px] text-muted-2">{item.label}</div>
              <div className="mt-1 truncate text-[12px] font-semibold tabular-nums text-foreground">
                {loading ? '—' : currency(item.value)}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 hidden space-y-2 rounded-xl border border-border-soft bg-[hsl(232_26%_7%/0.8)] p-3 sm:block">
          {rows.map((item) => (
            <div
              key={item.label}
              className="flex items-center justify-between gap-3 text-[12px]"
            >
              <span className="text-muted-foreground">
                {item.label}
                <span className="ml-1 text-muted-2">· {item.hint}</span>
              </span>
              <span className="shrink-0 font-medium tabular-nums text-foreground">
                {loading ? '—' : currency(item.value)}
              </span>
            </div>
          ))}
          <div className="flex items-center justify-between gap-3 border-t border-border-soft pt-2 text-[12px]">
            <span className="font-medium text-foreground">Чистая выручка</span>
            <span className="shrink-0 font-semibold tabular-nums text-foreground">
              {loading ? '—' : currency(value)}
            </span>
          </div>
        </div>

        <div className="mt-4 h-[108px] min-w-0 sm:mt-5 sm:h-[120px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={data}
              margin={{ top: 4, right: 0, bottom: 0, left: 0 }}
            >
              <defs>
                <linearGradient id="rev-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="hsl(255 100% 68%)" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="hsl(255 100% 68%)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis
                dataKey="date"
                ticks={xTicks}
                tick={renderXAxisTick}
                axisLine={false}
                tickLine={false}
                interval={0}
                padding={{ left: 0, right: 0 }}
              />
              <YAxis hide domain={['dataMin', 'dataMax']} />
              <Tooltip
                cursor={{
                  stroke: 'hsl(255 100% 68%)',
                  strokeWidth: 1,
                  strokeDasharray: '4 4',
                }}
                contentStyle={{
                  background: 'hsl(232 26% 8%)',
                  border: '1px solid hsl(234 18% 15%)',
                  borderRadius: 12,
                  fontSize: 12,
                  color: '#fff',
                  boxShadow: '0 8px 30px -8px rgba(0,0,0,0.6)',
                }}
                labelStyle={{
                  color: 'hsl(228 12% 62%)',
                  fontSize: 11,
                  marginBottom: 4,
                }}
                labelFormatter={formatChartDate}
                formatter={(v) => [currency(v), 'Сумма заказов']}
              />
              <Area
                type="monotone"
                dataKey="value"
                stroke="hsl(255 100% 68%)"
                strokeWidth={2}
                fill="url(#rev-fill)"
                dot={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
