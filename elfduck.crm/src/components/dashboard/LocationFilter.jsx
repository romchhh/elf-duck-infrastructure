import React from 'react';
import { ChevronDown, MapPin } from 'lucide-react';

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
    <label className="inline-flex w-full min-w-0 items-center gap-2 rounded-2xl border border-white/8 bg-[hsl(232_26%_7%)] px-3 py-2.5 sm:w-auto sm:min-w-[220px] sm:rounded-xl sm:py-2">
      <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-2" />
      <span className="sr-only">Точка продаж</span>
      <select
        value={value}
        disabled={loading}
        onChange={(event) => onChange?.(event.target.value)}
        className="min-w-0 flex-1 appearance-none bg-transparent text-[13px] font-medium text-foreground outline-none"
      >
        {rows.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-2" />
    </label>
  );
}
