import React, { useEffect, useMemo, useState } from 'react';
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
import { useCrmSession } from '@/lib/crmMiniApp';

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
  const { data: session } = useCrmSession();
  const [locationId, setLocationId] = useState('all');

  useEffect(() => {
    const ids = Array.isArray(session?.locationIds) ? session.locationIds : [];
    if (session?.pointScoped && ids.length === 1 && locationId === 'all') {
      setLocationId(ids[0]);
    }
  }, [session?.pointScoped, session?.locationIds, locationId]);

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

  const { data, isLoading, isFetching, isError, error } = useQuery({
    queryKey: ['crm-dashboard', period, queryString, locationId],
    enabled: Boolean(queryString),
    staleTime: 3 * 60_000,
    gcTime: 15 * 60_000,
    placeholderData: (previous) => previous,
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

  useEffect(() => {
    const options = Array.isArray(data?.locationOptions) ? data.locationOptions : [];
    if (!options.length) return;
    if (!options.some((option) => option.id === locationId)) {
      setLocationId(options[0].id);
    }
  }, [data?.locationOptions, locationId]);

  const dynamics = Array.isArray(data?.businessDynamics)
    ? data.businessDynamics
    : [];

  return (
    <div className="mobile-fade-up space-y-4 lg:space-y-5">
      {isError && (
        <div className="rounded-2xl border border-red-500/20 bg-red-500/5 px-4 py-3 text-[13px] text-red-300">
          Не удалось загрузить данные CRM: {error?.message || 'неизвестная ошибка'}
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="hidden sm:block">
          <div className="text-[13px] font-semibold text-foreground">
            Обзор продаж
          </div>
          <div className="text-[12px] text-muted-foreground">
            {isFetching && !isLoading
              ? 'Обновляем цифры…'
              : 'Чистая выручка и показатели за выбранный период'}
          </div>
        </div>
        {isFetching && !isLoading ? (
          <div className="text-[12px] text-muted-foreground sm:hidden">Обновляем цифры…</div>
        ) : null}
        <LocationFilter
          options={data?.locationOptions}
          value={locationId}
          onChange={setLocationId}
          loading={isLoading && !data}
        />
      </div>

      <div className="grid grid-cols-12 gap-3 lg:gap-5">
        <div className="col-span-12 xl:col-span-5">
          <RevenuePanel
            netRevenue={data?.netRevenue}
            breakdown={data?.revenueBreakdown}
            series={dynamics}
            loading={isLoading && !data}
          />
        </div>

        <div className="col-span-12 xl:col-span-7">
          <KpiGrid data={data} series={dynamics} loading={isLoading && !data} />
        </div>
      </div>

      <LocationShare
        locations={data?.locations?.rows}
        selectedId={locationId}
        onSelect={setLocationId}
        loading={isLoading && !data}
      />

      <InsightsRow data={data} loading={isLoading && !data} locationId={locationId} />

      <div className="grid grid-cols-12 gap-5">
        <div className="col-span-12 lg:col-span-8">
          <RevenueChart data={dynamics} loading={isLoading && !data} />
        </div>

        <div className="col-span-12 lg:col-span-4">
          <RetentionPanel data={data?.retention} loading={isLoading && !data} />
        </div>
      </div>

      <ProductPerformance data={data?.products} loading={isLoading && !data} />

      <LocationPerformance
        data={data?.locations}
        loading={isLoading && !data}
        selectedId={locationId}
        onSelect={setLocationId}
      />

      <TopPartners data={data?.topPartners} loading={isLoading && !data} />
    </div>
  );
}
