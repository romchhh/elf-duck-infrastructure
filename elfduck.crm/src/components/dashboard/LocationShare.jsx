import React, { useMemo } from 'react';
import { cn } from '@/lib/utils';

const moneyFormatter = new Intl.NumberFormat('pl-PL', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const COLORS = [
  'hsl(255 100% 68%)',
  'hsl(214 84% 60%)',
  'hsl(142 64% 47%)',
  'hsl(36 92% 56%)',
  'hsl(280 70% 64%)',
  'hsl(190 70% 48%)',
];

function money(value) {
  return `${moneyFormatter.format(Number(value || 0))} zł`;
}

export default function LocationShare({
  locations = [],
  selectedId = 'all',
  onSelect,
  loading = false,
}) {
  const rows = useMemo(() => {
    return (locations || [])
      .filter((row) => Number(row?.revenue || 0) > 0)
      .sort((a, b) => Number(b.revenue || 0) - Number(a.revenue || 0));
  }, [locations]);

  const total = rows.reduce(
    (sum, row) => sum + Number(row.revenue || 0),
    0
  );

  if (loading) {
    return (
      <div className="rounded-2xl surface-card p-5 text-[13px] text-muted-foreground">
        Считаем долю точек…
      </div>
    );
  }

  if (!rows.length) {
    return null;
  }

  return (
    <div className="rounded-2xl surface-card p-5">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h3 className="font-heading text-[15px] font-semibold text-foreground">
            Доля выручки по точкам
          </h3>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            Сумма точек совпадает с общей выручкой периода
          </p>
        </div>
        <div className="text-right text-[12px] tabular-nums text-muted-foreground">
          {money(total)}
        </div>
      </div>

      <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-[hsl(234_22%_11%)]">
        {rows.map((row, index) => {
          const share = total > 0 ? (Number(row.revenue || 0) / total) * 100 : 0;
          return (
            <button
              key={row.id}
              type="button"
              title={`${row.name}: ${money(row.revenue)}`}
              onClick={() => onSelect?.(row.id)}
              className="h-full transition-opacity hover:opacity-80"
              style={{
                width: `${share}%`,
                background: COLORS[index % COLORS.length],
              }}
            />
          );
        })}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((row, index) => {
          const share = total > 0 ? (Number(row.revenue || 0) / total) * 100 : 0;
          const active = selectedId === row.id;
          return (
            <button
              key={row.id}
              type="button"
              onClick={() => onSelect?.(active ? 'all' : row.id)}
              className={cn(
                'flex items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors',
                active
                  ? 'border-[hsl(255_100%_68%/0.4)] bg-[hsl(255_100%_68%/0.1)]'
                  : 'border-border-soft bg-[hsl(232_26%_7%)] hover:border-[hsl(255_100%_68%/0.22)]'
              )}
            >
              <span className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ background: COLORS[index % COLORS.length] }}
                />
                <span className="truncate text-[13px] font-medium text-foreground">
                  {row.name}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-[12px] font-medium tabular-nums text-foreground">
                  {money(row.revenue)}
                </span>
                <span className="block text-[11px] tabular-nums text-muted-2">
                  {share.toFixed(1)}%
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
