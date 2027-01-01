import React from 'react';
import { MapPin } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function LocationFilter({
  options = [],
  value = 'all',
  onChange,
  loading = false,
}) {
  const rows = Array.isArray(options) && options.length
    ? options
    : [{ id: 'all', name: 'Все точки', type: 'all' }];

  return (
    <div className="rounded-2xl surface-card px-4 py-3 sm:px-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[hsl(255_100%_68%/0.12)] text-[hsl(255_100%_74%)]">
            <MapPin className="h-4 w-4" />
          </span>
          <div>
            <div className="text-[13px] font-semibold text-foreground">
              Срез по точкам
            </div>
            <div className="text-[12px] text-muted-foreground">
              Все цифры дашборда пересчитываются под выбранную точку
            </div>
          </div>
        </div>

        <div className="flex max-w-full items-center gap-1 overflow-x-auto no-scrollbar">
          {rows.map((option) => {
            const active = option.id === value;
            return (
              <button
                key={option.id}
                type="button"
                disabled={loading}
                onClick={() => onChange?.(option.id)}
                className={cn(
                  'shrink-0 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-all',
                  active
                    ? 'border-[hsl(255_100%_68%/0.45)] bg-[hsl(255_100%_68%/0.16)] text-foreground shadow-[0_0_0_1px_hsl(255_100%_68%/0.12)]'
                    : 'border-border bg-[hsl(232_26%_7%)] text-muted-foreground hover:border-[hsl(255_100%_68%/0.25)] hover:text-foreground'
                )}
              >
                {option.name}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
