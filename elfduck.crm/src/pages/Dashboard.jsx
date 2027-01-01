import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import RevenuePanel from '@/components/dashboard/RevenuePanel';
import KpiGrid from '@/components/dashboard/KpiGrid';
import InsightsRow from '@/components/dashboard/InsightsRow';
import RevenueChart from '@/components/dashboard/RevenueChart';
import RetentionPanel from '@/components/dashboard/RetentionPanel';
import ProductPerformance from '@/components/dashboard/ProductPerformance';
import LocationPerformance from '@/components/dashboard/LocationPerformance';
import TopPartners from '@/components/dashboard/TopPartners';
import LocationFilter from '@/components/dashboard/LocationFilter';
import LocationShare from '@/components/dashboard/LocationShare';

import { usePeriod } from '@/lib/PeriodContext';
import { crmFetch, CRM_API_URL } from '@/lib/crmFetch';

const PERIOD_MAP = {
  Сегодня: 'today',
  Неделя: 'week',
  Месяц: 'month',
  '3 мес': '3m',
  '3 месяца': '3m',
  '6 мес': '6m',
  '6 месяцев': '6m',
  'Всё время': 'all',
  'Все время': 'all',
};

function formatDateOnly(value) {
  if (!value) return '';

  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export default function Dashboard() {
  const { period, customRange } = usePeriod();
  const [locationId, setLocationId] = useState('all');

  const queryString = useMemo(() => {
    const params = new URLSearchParams();

    if (period === 'Свой период') {
      const from = formatDateOnly(customRange?.start);
      const to = formatDateOnly(customRange?.end);

      if (!from || !to) {
        return null;
      }

      params.set('from', from);
      params.set('to', to);
    } else {
      params.set('period', PERIOD_MAP[period] || 'month');
    }

    if (locationId && locationId !== 'all') {
      params.set('location', locationId);
    }

    return params.toString();
  }, [period, customRange?.start, customRange?.end, locationId]);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['crm-dashboard', period, queryString, locationId],
    enabled: Boolean(queryString),
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    queryFn: async () => {
      if (!CRM_API_URL) {
        throw new Error('VITE_CRM_API_URL is not configured');
      }

      const response = await crmFetch(`/crm/dashboard?${queryString}`);
      const result = await response.json().catch(() => ({}));

      if (!response.ok || result?.ok === false) {
        throw new Error(result?.error || 'DASHBOARD_LOAD_FAILED');
      }

      return result;
    },
  });

  const dynamics = Array.isArray(data?.businessDynamics)
    ? data.businessDynamics
    : [];

  const selectedLocation = (data?.locationOptions || []).find(
    (item) => item.id === locationId
  );

  return (
    <div className="space-y-5">
      {isError && (
        <div className="rounded-2xl border border-red-500/20 bg-red-500/5 px-4 py-3 text-[13px] text-red-300">
          Не удалось загрузить данные CRM: {error?.message || 'неизвестная ошибка'}
        </div>
      )}

      <LocationFilter
        options={data?.locationOptions}
        value={locationId}
        onChange={setLocationId}
        loading={isLoading}
      />

      {locationId !== 'all' && (
        <div className="rounded-2xl border border-[hsl(255_100%_68%/0.2)] bg-[hsl(255_100%_68%/0.08)] px-4 py-3 text-[13px] text-foreground">
          Сейчас показаны продажи точки{' '}
          <span className="font-semibold">
            {selectedLocation?.name || 'выбранной точки'}
          </span>
          . Нажмите точку ещё раз или «Все точки», чтобы вернуть общий обзор.
        </div>
      )}

      <div className="grid grid-cols-12 gap-5">
        <div className="col-span-12 xl:col-span-5">
          <RevenuePanel
            revenue={data?.revenue}
            breakdown={data?.revenueBreakdown}
            series={dynamics}
            loading={isLoading}
          />
        </div>

        <div className="col-span-12 xl:col-span-7">
          <KpiGrid data={data} series={dynamics} loading={isLoading} />
        </div>
      </div>

      <LocationShare
        locations={data?.locations?.rows}
        selectedId={locationId}
        onSelect={setLocationId}
        loading={isLoading}
      />

      <InsightsRow data={data} loading={isLoading} locationId={locationId} />

      <div className="grid grid-cols-12 gap-5">
        <div className="col-span-12 lg:col-span-8">
          <RevenueChart data={dynamics} loading={isLoading} />
        </div>

        <div className="col-span-12 lg:col-span-4">
          <RetentionPanel data={data?.retention} loading={isLoading} />
        </div>
      </div>

      <ProductPerformance data={data?.products} loading={isLoading} />

      <LocationPerformance
        data={data?.locations}
        loading={isLoading}
        selectedId={locationId}
        onSelect={setLocationId}
      />

      <TopPartners data={data?.topPartners} loading={isLoading} />
    </div>
  );
}
