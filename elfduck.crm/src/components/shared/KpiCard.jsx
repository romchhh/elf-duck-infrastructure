import React from 'react';
import Sparkline from '@/components/shared/Sparkline';
import Delta from '@/components/shared/Delta';

export default function KpiCard({ label, value, delta, series, color = 'hsl(255 100% 68%)', suffix, invert, compact = false }) {
  return (
    <div className={`min-w-0 rounded-2xl surface-card transition-all hover:border-[hsl(255_100%_68%/0.28)] hover:bg-[hsl(234_22%_10%/0.55)] ${compact ? 'p-3' : 'p-4'}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[10px] font-medium uppercase tracking-[0.1em] text-muted-2 sm:text-[11px]">{label}</span>
        {delta !== undefined && (
          <div className="shrink-0 whitespace-nowrap">
            <Delta
              value={invert ? -Math.abs(delta) : delta}
              suffix={suffix}
            />
          </div>
        )}
      </div>
      <div className={`whitespace-nowrap font-heading font-semibold leading-none tracking-tight tabular-nums text-foreground ${compact ? 'mt-2 text-[20px]' : 'mt-2 text-[22px] sm:text-[26px]'}`}>
        {value}
      </div>
      {series && series.length ? (
        <div className={`min-w-0 ${compact ? 'mt-2 h-7' : 'mt-3 h-8'}`}>
          <Sparkline data={series} color={color} area />
        </div>
      ) : null}
    </div>
  );
}