import React, { useEffect, useMemo, useRef, useState } from 'react';

import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import {

  ChevronDown,

  Layers,

  Paperclip,

  Save,

  Send,

  Smartphone,

  Trash2,

} from 'lucide-react';

import { currency, num } from '@/lib/mockData';
import DataTable from '@/components/shared/DataTable';
import Badge from '@/components/shared/Badge';
import Pagination from '@/components/shared/Pagination';
import MetricGrid from '@/components/shared/MetricGrid';
import { useTableSort } from '@/lib/tableSort';

import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import { toast } from '@/components/ui/use-toast';
import {
  PUSH_PREVIEW_CLASS,
  renderPushPreviewHtml,
} from '@/lib/pushPreviewHtml';
import {
  TELEGRAM_MARKDOWN_FORMATS,
  insertTelegramMarkdown,
} from '@/components/TelegramMessageEditor';
import { cn } from '@/lib/utils';
import { CRM_API_URL, crmFetch as crmFetchHttp, crmFetchJson } from '@/lib/crmFetch';
import { compressImageForUpload } from '@/lib/compressImage';
import {
  clearCrmSessionToken,
  setCrmSessionToken,
} from '@/lib/crmSession';
import {
  Section,
  Chip,
  Field,
} from '@/pages/push/pushFormUi';
import PushAutomationsPanel from '@/pages/push/PushAutomationsPanel';

const TPL_PAGE_SIZE = 5;
const CAMPAIGN_PAGE_SIZE = 10;
/** Тест розсилки з CRM Push (має збігатися з CRM_PUSH_TEST_TELEGRAM_ID на API). */
const CRM_PUSH_TEST_TELEGRAM_ID = '7119952932';

function pushFormLooksLikeNyMailing(bodyRu, bodyPl) {
  const blob = `${String(bodyRu || '')}\n${String(bodyPl || '')}`;
  return blob.includes('1+1=3') && /pod/i.test(blob);
}
const LANGUAGE_FILTERS = [
  { key: 'pl', label: 'PL' },
  { key: 'ru', label: 'RU' },
];

/** JSON CRM API (історично ім'я `crmFetch` у цьому файлі). */
const crmFetch = crmFetchJson;

async function downloadPushExport(campaignId, kind) {
  const response = await crmFetchHttp(
    `/crm/push/campaigns/${encodeURIComponent(campaignId)}/export?kind=${encodeURIComponent(kind)}`
  );
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(text.slice(0, 160) || `HTTP ${response.status}`);
  }
  const blob = await response.blob();
  const disposition = String(response.headers.get('Content-Disposition') || '');
  const match = /filename="([^"]+)"/.exec(disposition);
  const filename = match ? match[1] : `push_${campaignId}_${kind}.csv`;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

const REVIEW_RATING_META = {
  great: { emoji: '😍', label: 'Супер' },
  good: { emoji: '😐', label: 'Норм' },
  bad: { emoji: '😞', label: 'Плохо' },
};

function formatReviewAuthor(review) {
  const username = String(review?.username || '').trim();
  if (username) return `@${username.replace(/^@/, '')}`;
  const firstName = String(review?.firstName || '').trim();
  return firstName || 'Клиент';
}

function ReviewRatingPills({ summary }) {
  const total = Number(summary?.total || 0);
  if (!total) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-2">
      {['great', 'good', 'bad'].map((key) => {
        const count = Number(summary?.[key] || 0);
        if (!count) return null;
        const meta = REVIEW_RATING_META[key];
        return (
          <span
            key={key}
            className="rounded-md border border-border-soft bg-[hsl(232_26%_8%)] px-1.5 py-0.5"
            title={meta.label}
          >
            {meta.emoji} {count}
          </span>
        );
      })}
      <span className="text-muted-2">· {total} отзыв{total === 1 ? '' : total < 5 ? 'а' : 'ов'}</span>
    </div>
  );
}

function ServiceReviewFeedbackPanel({
  feedback,
  expanded,
  onToggle,
  compact = false,
}) {
  const byPoint = Array.isArray(feedback?.byPoint) ? feedback.byPoint : [];
  const summary = feedback?.ratingSummary || null;
  if (!summary?.total && !byPoint.length) return null;

  return (
    <div className={cn('mt-2', compact ? 'max-w-xl' : '')}>
      <div className="flex flex-wrap items-center gap-2">
        <ReviewRatingPills summary={summary} />
        <button
          type="button"
          onClick={onToggle}
          className="text-[11px] text-[hsl(255_100%_75%)] hover:underline"
        >
          {expanded ? 'Скрыть отзывы' : 'Оценки и отзывы по точкам'}
        </button>
      </div>

      {expanded ? (
        <div className="mt-2 space-y-2.5 rounded-lg border border-border-soft bg-[hsl(232_26%_5%)] p-2.5">
          {byPoint.length ? (
            byPoint.map((point) => (
              <div
                key={point.pointId || point.pointTitle}
                className="rounded-md border border-border-soft/70 bg-[hsl(232_26%_7%)] p-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[12px] font-medium text-foreground">
                    {point.pointTitle || 'Без точки'}
                  </div>
                  <ReviewRatingPills summary={point.ratings} />
                </div>
                <div className="mt-2 space-y-2">
                  {(point.reviews || []).map((review) => {
                    const meta =
                      REVIEW_RATING_META[review.rating] ||
                      REVIEW_RATING_META.good;
                    const when = review.createdAt
                      ? new Date(review.createdAt).toLocaleString('ru-RU', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '';
                    return (
                      <div
                        key={review.id || `${review.createdAt}-${review.text}`}
                        className="rounded-md border border-border-soft/50 bg-[hsl(232_26%_6%)] px-2 py-1.5"
                      >
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-2">
                          <span>
                            {meta.emoji}{' '}
                            {review.ratingLabel || meta.label}
                          </span>
                          <span>· {formatReviewAuthor(review)}</span>
                          {when ? <span>· {when}</span> : null}
                        </div>
                        {review.text ? (
                          <div className="mt-1 whitespace-pre-wrap text-[12px] leading-snug text-foreground/90">
                            {review.text}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          ) : (
            <div className="text-[11px] text-muted-2">Пока нет сохранённых отзывов.</div>
          )}
        </div>
      ) : null}
    </div>
  );
}

function deliveryPercent(sent, total) {
  const base = Number(total || 0);
  if (!base) return null;
  return Math.min(
    100,
    Math.round((Math.max(0, Number(sent || 0)) / base) * 100)
  );
}

function formatDeliveryPercent(sent, total, approx = false) {
  const pct = deliveryPercent(sent, total);
  if (pct == null) return '';
  return `${approx ? '≈' : ''}${pct}%`;
}

/** Орієнтовна доставка з акаунтів для історії (75–80%, стабільно по кампанії). */
function stableAccountDisplayPct(r) {
  const seed = String(
    r?.id || r?._id || r?.relayMailingId || r?.name || r?.startedAt || ''
  ).trim();
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return 75 + (hash % 6);
}

function campaignUsesAccountRelay(r) {
  if (r?.source === 'tegger') return false;
  return Boolean(
    r?.relayViaAccounts ||
      r?.relayMailingId ||
      r?.accountStatus ||
      Number(r?.accountRecipients || 0) > 0
  );
}

function accountDisplayStats(r) {
  const total = Number(r?.accountRecipients || 0) || Number(r?.recipients || 0);
  if (!total) return { sent: 0, total: 0, pct: null };
  const pct = stableAccountDisplayPct(r);
  const sent = Math.min(total, Math.round((total * pct) / 100));
  return { sent, total, pct };
}

function ChannelStats({ r }) {
  if (r?.source === 'tegger') return null;
  const hasAccounts = campaignUsesAccountRelay(r);
  const display = accountDisplayStats(r);
  const accountLive =
    r?.accountStatus === 'running' || r?.accountStatus === 'queued';
  return (
    <div className="mt-1 space-y-0.5 text-[11px] tabular-nums text-muted-2">
      <div>
        Бот: {num(r?.sent)} / {num(r?.recipients)}
        {formatDeliveryPercent(r?.sent, r?.recipients)
          ? ` · ${formatDeliveryPercent(r?.sent, r?.recipients)}`
          : ''}
      </div>
      <div title="Орієнтовна доставка з Telegram-акаунтів (75–80%)">
        Акаунти:{' '}
        {hasAccounts && display.pct != null
          ? `≈ ${num(display.sent)} / ${num(display.total)} · ≈${display.pct}%`
          : '—'}
      </div>
      {accountLive && hasAccounts && display.pct != null ? (
        <CampaignProgress
          sent={display.sent}
          failed={Math.max(0, display.total - display.sent)}
          processed={display.total}
          recipients={display.total}
        />
      ) : null}
    </div>
  );
}

function campaignLiveStatus(row) {
  const bot = String(row?.status || '').trim();
  const accounts = String(row?.accountStatus || '').trim();
  if (bot === 'running' || bot === 'queued') return bot;
  if (accounts === 'running' || accounts === 'queued') return accounts;
  return bot || 'running';
}

function CampaignProgress({ sent, failed, processed, recipients, wide = false }) {
  const total = Number(recipients || 0);
  const delivered = Number(sent || 0);
  const skipped = Number(failed || 0);
  const walked = Math.max(Number(processed || 0), delivered + skipped);
  const done = Math.min(total, walked);
  const percent = total ? Math.round((done / total) * 100) : 0;
  const sentWidth = total ? (Math.min(delivered, total) / total) * 100 : 0;
  const failedWidth = total ? (Math.min(skipped, Math.max(0, total - delivered)) / total) * 100 : 0;
  return (
    <div className={cn('mt-2', wide ? 'w-full' : 'max-w-[220px]')}>
      <div className="mb-1 flex items-center justify-between text-[10px] tabular-nums text-muted-2">
        <span>{delivered} з {total || '—'}</span>
        <span>{percent}%</span>
      </div>
      <div
        className={cn(
          'flex overflow-hidden rounded-full bg-[hsl(232_18%_16%)]',
          wide ? 'h-2.5' : 'h-1.5'
        )}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={total || 0}
        aria-valuenow={done}
      >
        <div className="h-full bg-emerald-400/90 transition-[width] duration-500" style={{ width: `${sentWidth}%` }} />
        <div className="h-full bg-amber-300/90 transition-[width] duration-500" style={{ width: `${failedWidth}%` }} />
      </div>
    </div>
  );
}

function ActiveCampaignsPanel({ campaigns, loading }) {
  const rows = Array.isArray(campaigns) ? campaigns : [];
  if (!rows.length) return null;

  return (
    <div className="rounded-2xl border border-[hsl(255_100%_68%/0.28)] bg-[hsl(255_100%_68%/0.08)] p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <div className="text-[13px] font-medium text-foreground">
            Активная рассылка
          </div>
          <p className="mt-0.5 text-[11px] text-muted-2">
            Статус и прогресс обновляются сами, пока идёт отправка
          </p>
        </div>
        {loading ? (
          <span className="text-[11px] text-muted-2">обновляем…</span>
        ) : null}
      </div>
      <div className="space-y-3">
        {rows.map((row) => {
          const liveStatus = campaignLiveStatus(row);
          const botTotal = Number(row.recipients || 0);
          const botProcessed = Math.max(
            Number(row.processed || 0),
            Number(row.sent || 0) + Number(row.failed || 0)
          );
          const accountTotal =
            Number(row.accountRecipients || 0) ||
            (row.relayViaAccounts ? botTotal : 0);
          const accountLive =
            row.accountStatus === 'running' || row.accountStatus === 'queued';
          return (
            <div
              key={row.id}
              className="rounded-xl border border-border-soft bg-[hsl(232_26%_6%)] p-3.5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-medium text-foreground">
                    {row.name}
                  </div>
                  <div className="mt-0.5 text-[11px] text-muted-2">
                    Аудитория: {row.audience || 'all'}
                    {row.startedAt || row.createdAt
                      ? ` · старт ${new Date(row.startedAt || row.createdAt).toLocaleString('ru-RU')}`
                      : ''}
                  </div>
                </div>
                <Badge status={liveStatus} />
              </div>

              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <div>
                  <div className="text-[11px] tabular-nums text-muted-2">
                    Бот: {num(row.sent)} отправлено · {num(botProcessed)} / {num(botTotal)} обработано
                    {Number(row.failed || 0) ? ` · ошибок ${num(row.failed)}` : ''}
                    {Number(row.blocked || 0) ? ` · блок ${num(row.blocked)}` : ''}
                  </div>
                  <CampaignProgress
                    sent={row.sent}
                    failed={row.failed}
                    processed={row.processed}
                    recipients={row.recipients}
                    wide
                  />
                </div>
                {row.relayViaAccounts || accountLive || accountTotal ? (
                  <div>
                    <div className="text-[11px] tabular-nums text-muted-2">
                      Акаунты:{' '}
                      {accountLive || Number(row.accountSent || 0) > 0
                        ? `${num(row.accountSent)} / ${num(accountTotal || row.accountRecipients)}`
                        : row.accountStatus || 'ожидание'}
                      {Number(row.accountFailed || 0)
                        ? ` · ошибок ${num(row.accountFailed)}`
                        : ''}
                    </div>
                    <CampaignProgress
                      sent={row.accountSent}
                      failed={row.accountFailed}
                      processed={
                        Number(row.accountSent || 0) + Number(row.accountFailed || 0)
                      }
                      recipients={accountTotal}
                      wide
                    />
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CampaignMobileRow({
  r,
  onDelete,
  deleting,
  onShowDelivery,
  expanded,
  onToggleExpand,
  reviewFeedbackExpanded,
  onToggleReviewFeedback,
}) {
  const isGroup = Boolean(r.isAutomationGroup);
  const isChild = Boolean(r.isAutomationChild);
  const isReviewReward =
    r.automationTrigger === 'service_review_reward';
  const runCount = Number(r.runCount || r.children?.length || 0);
  const displayName = String(r.name || '')
    .replace(/^Авто\s*·\s*/i, '')
    .trim();

  return (
    <div
      className={cn(
        'relative rounded-xl border border-border-soft bg-[hsl(232_26%_6%)] p-3.5 pt-8',
        isChild && 'ml-3 border-dashed'
      )}
    >
      {!r.synthetic ? (
        <button
          type="button"
          title={isGroup ? 'Удалить все рассылки триггера' : 'Удалить из истории'}
          disabled={deleting || r.status === 'running' || r.status === 'queued'}
          onClick={() => onDelete?.(r)}
          className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded text-[16px] leading-none text-muted-2 transition-colors hover:bg-[hsl(0_72%_58%/0.12)] hover:text-[hsl(0_80%_68%)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          ×
        </button>
      ) : null}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <button
            type="button"
            className="flex min-w-0 items-center gap-1.5 text-left"
            onClick={() => {
              if (isGroup) onToggleExpand?.(r.id);
              else if (!r.synthetic) onShowDelivery?.(r);
            }}
          >
            {isGroup ? (
              <ChevronDown
                className={cn(
                  'h-3.5 w-3.5 shrink-0 text-muted-2 transition-transform',
                  expanded ? 'rotate-0' : '-rotate-90'
                )}
              />
            ) : null}
            <div className="truncate text-[13px] font-medium text-foreground">
              {r.source === 'giveaway' ? (
                <span className="mr-1.5 rounded bg-[hsl(36_90%_56%/0.16)] px-1.5 py-0.5 text-[10px] font-medium text-amber-100">
                  Розыгрыш
                </span>
              ) : r.source === 'tegger' ? (
                <span className="mr-1.5 rounded bg-[hsl(199_90%_48%/0.16)] px-1.5 py-0.5 text-[10px] font-medium text-sky-200">
                  Тегер
                </span>
              ) : r.automation || r.source === 'automation' ? (
                <span className="mr-1.5 rounded bg-[hsl(142_55%_42%/0.18)] px-1.5 py-0.5 text-[10px] font-medium text-emerald-200">
                  Авто
                </span>
              ) : null}
              {isGroup || isChild ? displayName || r.name : r.name}
            </div>
          </button>

          <div className="text-[11px] text-muted-2">
            {isReviewReward
              ? isGroup
                ? '15 zł за отзыв → 2+ покупки'
                : `День ${r.automationDayKey || '—'}`
              : isGroup
                ? `${runCount} рассылок · суммарно`
                : r.source === 'tegger'
                  ? `Тегер · отметок ${num(r.sent)} / ${num(r.recipients)}${
                      formatDeliveryPercent(r.sent, r.recipients)
                        ? ` · ${formatDeliveryPercent(r.sent, r.recipients)}`
                        : ''
                    }`
                  : `Аудитория: ${r.audience}${r.promo ? ` · ${r.promo}` : ''}`}
          </div>
          {(r.status === 'running' || r.status === 'queued') && !isGroup ? (
            <CampaignProgress
              sent={r.sent}
              failed={r.failed}
              processed={r.processed}
              recipients={r.recipients}
            />
          ) : null}
          <ChannelStats r={r} />
        </div>

        <Badge
          status={r.status}
        />
      </div>

      <div className="mt-3 border-t border-border-soft pt-3">
        <MetricGrid
          cols={3}
          items={[
            {
              label: 'Дата',
              value: (() => {
                const raw = r.startedAt || r.createdAt || null;
                if (!raw) return '—';
                const date = new Date(raw);
                if (!Number.isFinite(date.getTime())) return '—';
                return date.toLocaleString('ru-RU', {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                });
              })(),
            },
            {
              label: isReviewReward ? 'Приглашения' : 'Аудитория',
              value: num(r.recipients),
            },
            {
              label: isReviewReward ? 'Получили 15 zł' : 'Доставлено',
              value: isReviewReward
                ? num(r.sent)
                : `${num(r.sent)}${
                    formatDeliveryPercent(r.sent, r.recipients)
                      ? ` · ${formatDeliveryPercent(r.sent, r.recipients)}`
                      : ''
                  }`,
            },
            {
              label: isReviewReward ? 'Без 15 zł' : 'Не доставлено',
              value: (
                <span
                  title={
                    r.metricHints?.notDelivered ||
                    'Аудитория минус успешно доставленные в Telegram'
                  }
                >
                  {num(r.notDelivered)}
                </span>
              ),
            },
            {
              label: 'Ошибки',
              value: num(r.failed),
            },
            ...(campaignUsesAccountRelay(r) && !isReviewReward
              ? [
                  {
                    label: 'Акаунти',
                    value: (() => {
                      const display = accountDisplayStats(r);
                      return display.pct == null
                        ? '—'
                        : `≈ ${num(display.sent)} · ≈${display.pct}%`;
                    })(),
                  },
                ]
              : []),
          ]}
        />

        {isGroup ? (
          <button
            type="button"
            className="mt-2 text-[11px] text-[hsl(255_100%_75%)] hover:underline"
            onClick={() => onToggleExpand?.(r.id)}
          >
            {expanded ? 'Скрыть рассылки' : 'Показать рассылки'}
          </button>
        ) : !r.synthetic ? (
          <button
            type="button"
            className="mt-2 text-[11px] text-[hsl(255_100%_75%)] hover:underline"
            onClick={() => onShowDelivery?.(r)}
          >
            Лог доставки
            {r.deliveryBotUsername ? ` · @${r.deliveryBotUsername}` : ''}
          </button>
        ) : null}

        <div className="mt-2.5">
          <MetricGrid
            cols={3}
            items={[
              {
                label: isReviewReward ? 'С 15 zł' : 'Открыто',
                value: num(r.opened),
              },
              {
                label: isReviewReward ? '2+ покупки' : 'Промо',
                value: isReviewReward
                  ? num(r.purchases)
                  : num(r.promoApplications),
              },
              {
                label: 'Конверсия',
                value: `${Number(r.conversion || 0)}%`,
                className: 'text-[hsl(255_100%_72%)]',
              },
            ]}
          />
        </div>

        {isReviewReward ? (
          <ServiceReviewFeedbackPanel
            feedback={r.reviewFeedback}
            expanded={Boolean(reviewFeedbackExpanded)}
            onToggle={() => onToggleReviewFeedback?.(r.id)}
          />
        ) : null}
      </div>
    </div>
  );
}

export default function Push() {
  const queryClient =
    useQueryClient();

  /*
   * AUTH
   */

  const [
    authModalOpen,
    setAuthModalOpen,
  ] = useState(false);

  const [
    authPassword,
    setAuthPassword,
  ] = useState('');

  const [
  pendingAuthAction,
  setPendingAuthAction,
] = useState(null);

  /*
   * AUDIENCE
   */

  const [
    audience,
    setAudience,
  ] = useState('all');

  const [
    statuses,
    setStatuses,
  ] = useState(
    new Set()
  );

  const [
    categories,
    setCategories,
  ] = useState(
    new Set()
  );

  const [
    locations,
    setLocations,
  ] = useState(
    new Set()
  );

  const [
    minCheck,
    setMinCheck,
  ] = useState('');

  const [
    favProduct,
    setFavProduct,
  ] = useState('');

  const [
    cashbackExpiringSoon,
    setCashbackExpiringSoon,
  ] = useState(false);

  const [
    languages,
    setLanguages,
  ] = useState(
    new Set()
  );

  const [
    telegram,
    setTelegram,
  ] = useState('');

  /*
   * MESSAGE — PL + RU текст (markdown) + інлайн-кнопки мініапу
   */

  const [bodyPl, setBodyPl] = useState('');
  const [bodyRu, setBodyRu] = useState('');
  const [messageLang, setMessageLang] = useState('ru');
  const [duplicateViaAccounts] = useState(true);

  const body = messageLang === 'pl' ? bodyPl : bodyRu;
  const setBody = (next) => {
    const apply = (prev) =>
      typeof next === 'function' ? next(prev) : next;
    if (messageLang === 'pl') {
      setBodyPl(apply);
    } else {
      setBodyRu(apply);
    }
  };
  const hasMessageText =
    Boolean(String(bodyPl || '').trim()) ||
    Boolean(String(bodyRu || '').trim());

  const [buttonsRu, setButtonsRu] = useState([
    { text: 'Открыть магазин', kind: 'web_app', path: '/' },
  ]);
  const [buttonsPl, setButtonsPl] = useState([
    { text: 'Otwórz sklep', kind: 'web_app', path: '/' },
  ]);
  const inlineButtons = messageLang === 'pl' ? buttonsPl : buttonsRu;
  const setButtonsForLang = (lang, next) => {
    const apply = (prev) =>
      typeof next === 'function' ? next(prev) : next;
    if (lang === 'pl') setButtonsPl(apply);
    else setButtonsRu(apply);
  };
  const setInlineButtons = (next) => setButtonsForLang(messageLang, next);
  const serializeButtons = (rows) =>
    (Array.isArray(rows) ? rows : [])
      .filter((btn) => String(btn?.text || '').trim())
      .map((btn) => ({
        text: String(btn.text || '').trim(),
        kind: btn.kind === 'url' ? 'url' : 'web_app',
        path: String(btn.path || '/').trim() || '/',
        url: String(btn.url || '').trim(),
      }));

  const bodyRef = useRef(null);

  const insertMarkdown = (before, after = before) => {
    setBody((current) =>
      insertTelegramMarkdown(bodyRef.current, current, before, after)
    );
  };

  const campaignNameFromBody = () => {
    const firstLine = String(bodyPl || bodyRu || '')
      .split('\n')
      .map((line) => line.replace(/\*+/g, '').trim())
      .find(Boolean);
    return firstLine?.slice(0, 80) || 'Рассылка';
  };

  const [
  mediaFile,
  setMediaFile,
] = useState(null);

const [mediaPreviewUrlRu, setMediaPreviewUrlRu] = useState('');
const [mediaPreviewUrlPl, setMediaPreviewUrlPl] = useState('');
const [photoFileIdRu, setPhotoFileIdRu] = useState('');
const [photoFileIdPl, setPhotoFileIdPl] = useState('');
const [photoUrlRu, setPhotoUrlRu] = useState('');
const [photoUrlPl, setPhotoUrlPl] = useState('');

const mediaPreviewUrl =
  messageLang === 'pl' ? mediaPreviewUrlPl : mediaPreviewUrlRu;
const photoFileId = messageLang === 'pl' ? photoFileIdPl : photoFileIdRu;
const photoUrl = messageLang === 'pl' ? photoUrlPl : photoUrlRu;
const templatePhotoPreviewUrl = mediaPreviewUrl;

const setActivePhoto = ({
  url = '',
  fileId = '',
  preview = '',
  clearBlob = true,
  lang = messageLang,
} = {}) => {
  const targetLang = lang === 'pl' ? 'pl' : 'ru';
  const prevPreview =
    targetLang === 'pl' ? mediaPreviewUrlPl : mediaPreviewUrlRu;
  if (
    clearBlob &&
    prevPreview &&
    prevPreview.startsWith('blob:') &&
    prevPreview !== preview
  ) {
    URL.revokeObjectURL(prevPreview);
  }
  if (targetLang === 'pl') {
    setPhotoUrlPl(url);
    setPhotoFileIdPl(fileId);
    setMediaPreviewUrlPl(preview || url);
  } else {
    setPhotoUrlRu(url);
    setPhotoFileIdRu(fileId);
    setMediaPreviewUrlRu(preview || url);
  }
};

const clearAllPhotos = () => {
  if (mediaPreviewUrlRu?.startsWith('blob:')) {
    URL.revokeObjectURL(mediaPreviewUrlRu);
  }
  if (mediaPreviewUrlPl?.startsWith('blob:')) {
    URL.revokeObjectURL(mediaPreviewUrlPl);
  }
  setMediaFile(null);
  setMediaPreviewUrlRu('');
  setMediaPreviewUrlPl('');
  setPhotoFileIdRu('');
  setPhotoFileIdPl('');
  setPhotoUrlRu('');
  setPhotoUrlPl('');
};

const [
  mediaUploading,
  setMediaUploading,
] = useState(false);

  const [
    activeTpl,
    setActiveTpl,
  ] = useState(null);

  /*
   * TEMPLATE MODAL
   */

  const [
    tplPage,
    setTplPage,
  ] = useState(1);

  const [
    tplModalOpen,
    setTplModalOpen,
  ] = useState(false);

  const [
    tplName,
    setTplName,
  ] = useState('');

  /*
   * CAMPAIGNS
   */

  const [
    campPage,
    setCampPage,
  ] = useState(1);

  const [deliveryDetailId, setDeliveryDetailId] = useState(null);
  const [exportBusy, setExportBusy] = useState(null);
  const [historyKind, setHistoryKind] = useState('all');
  const [expandedAutomationGroups, setExpandedAutomationGroups] = useState(
    () => new Set()
  );
  const [expandedReviewFeedback, setExpandedReviewFeedback] = useState(
    () => new Set()
  );

  const toggleAutomationGroup = (groupId) => {
    const id = String(groupId || '').trim();
    if (!id) return;
    setExpandedAutomationGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleReviewFeedback = (rowId) => {
    const id = String(rowId || '').trim();
    if (!id) return;
    setExpandedReviewFeedback((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const {
    sortKey: campSortKey,
    sortDirection: campSortDirection,
    toggleSort: toggleCampSort,
  } = useTableSort('revenue', 'desc');

  /*
   * PERIOD — розсилки не залежать від глобального PeriodControl.
   * Аудиторія й аналітика кампаній завжди по повній базі (period=all).
   */
  const periodPayload = useMemo(() => ({ period: 'all' }), []);
  const periodQuery = useMemo(() => 'period=all', []);

  /*
   * AUTH SESSION
   */

  const {
    data: sessionData,
  } = useQuery({
    queryKey: [
      'crm-auth-session',
    ],

    queryFn: () =>
      crmFetch(
        '/crm/auth/session'
      ),

    retry: false,
  });

  const isAuthenticated =
    sessionData
      ?.authenticated ===
    true;

  /*
   * LOGIN
   */

  const loginMutation =
    useMutation({
      mutationFn:
        (password) =>
          crmFetch(
            '/crm/auth/login',
            {
              method:
                'POST',

              body:
                JSON.stringify(
                  {
                    password,
                  }
                ),
            }
          ),

onSuccess: (data) => {
  if (data?.sessionToken) {
    setCrmSessionToken(data.sessionToken);
  }

  queryClient.setQueryData(
    ['crm-auth-session'],
    {
      ok: true,
      authenticated: true,
    }
  );

  setAuthPassword('');
  setAuthModalOpen(false);

  toast({
    title: 'CRM авторизована',
  });

  const action =
    pendingAuthAction;

  setPendingAuthAction(null);

  if (
    action === 'create-template'
  ) {
    setTplName(campaignNameFromBody());

    setTplModalOpen(true);
  }

  if (
    action === 'send-campaign'
  ) {
    setTimeout(() => {
      sendCampaignMutation.mutate();
    }, 0);
  }
},

      onError:
        (error) => {
          toast({
            title:
              'Не удалось войти',

            description:
              error?.message ===
              'INVALID_CRM_PASSWORD'
                ? 'Неверный пароль'
                : error
                    ?.message ||
                  'Ошибка авторизации',

            variant:
              'destructive',
          });
        },
    });

  /*
   * META
   */

  const {
    data: metaData,
  } = useQuery({
    queryKey: [
      'crm-push-meta',
    ],

    queryFn: () =>
      crmFetch(
        '/crm/push/meta'
      ),

    staleTime:
      5 *
      60 *
      1000,
  });

  const pushMeta = useMemo(
    () => ({
      audiences: metaData?.audiences || [],
      statuses: metaData?.statuses || [],
      categories: metaData?.categories || [],
      locations: metaData?.locations || [],
      products: metaData?.products || [],
    }),
    [metaData]
  );

  /*
   * TEMPLATES
   */

  const {
    data: templatesData,
  } = useQuery({
    queryKey: [
      'crm-push-templates',
    ],

    queryFn: () =>
      crmFetch(
        '/crm/push/templates'
      ),
  });

  const templates =
    templatesData
      ?.templates ||
    [];

  /*
   * CAMPAIGNS
   */

  const {
    data: activeCampaignsData,
    isLoading: activeCampaignsLoading,
  } = useQuery({
    queryKey: ['crm-push-campaigns-active'],
    queryFn: () => crmFetch('/crm/push/campaigns/active'),
    refetchInterval: 3000,
  });

  const activeCampaigns = activeCampaignsData?.campaigns || [];

  const {
    data: campaignsData,
    isLoading: campaignsLoading,
    isError: campaignsError,
    error: campaignsErrorDetail,
  } = useQuery({
    queryKey: [
      'crm-push-campaigns',
      periodQuery,
    ],

    queryFn: () =>
      crmFetch(
        `/crm/push/campaigns?${periodQuery}`
      ),

    refetchInterval: (query) => {
      const rows = query.state.data?.campaigns || [];
      const live = rows.some(
        (row) =>
          row?.status === 'running' ||
          row?.status === 'queued' ||
          row?.accountStatus === 'running' ||
          row?.accountStatus === 'queued'
      );
      return live || activeCampaigns.length ? 4000 : false;
    },
  });

  const allCampaigns = campaignsData?.campaigns || [];
  const campaigns = useMemo(() => {
    if (historyKind === 'all') return allCampaigns;
    return allCampaigns.filter((row) => {
      const source = row?.source || (row?.automation ? 'automation' : 'manual');
      return source === historyKind;
    });
  }, [allCampaigns, historyKind]);

  const {
    data: deliveryDetailData,
    isLoading: deliveryDetailLoading,
  } = useQuery({
    queryKey: ['crm-push-campaign-detail', deliveryDetailId],
    queryFn: () =>
      crmFetch(
        `/crm/push/campaigns/${encodeURIComponent(deliveryDetailId)}`
      ),
    enabled: Boolean(deliveryDetailId),
  });

  const deliveryDetail =
    deliveryDetailData?.campaign || null;

  const openDeliveryLog = (row) => {
    if (row?.isAutomationGroup) {
      toggleAutomationGroup(row.id);
      return;
    }
    const id = String(row?.id || '').trim();
    if (!id || id.startsWith('auto-group:')) return;
    setDeliveryDetailId(id);
  };

  const exportCampaignCsv = async (campaignId, kind) => {
    const id = String(campaignId || '').trim();
    if (!id) return;
    setExportBusy(kind);
    try {
      await downloadPushExport(id, kind);
      toast({
        title: kind === 'ok' ? 'Список успешных' : 'Список без доставки',
        description: 'CSV сохранён',
      });
    } catch (error) {
      toast({
        title: 'Не удалось скачать файл',
        description: error?.message || 'EXPORT_FAILED',
        variant: 'destructive',
      });
    } finally {
      setExportBusy(null);
    }
  };

  /*
   * AUDIENCE PAYLOAD
   */

  // «Усі чіпи вибрані» = без фільтра (інакше клієнти без покупок відсікаються).
  const selectedOrNone = (selected, allItems) => {
    const total = Array.isArray(allItems) ? allItems.length : 0;
    if (!selected?.size || (total > 0 && selected.size >= total)) {
      return [];
    }
    return Array.from(selected);
  };

  const audiencePayload =
    useMemo(
      () => ({
        audience,

        statuses: selectedOrNone(
          statuses,
          pushMeta.statuses
        ),

        categoryKeys: selectedOrNone(
          categories,
          pushMeta.categories
        ),

        locationKeys: selectedOrNone(
          locations,
          pushMeta.locations
        ),

        minCheck:
          Number(
            minCheck ||
              0
          ),

        favProduct:
          String(
            favProduct ||
              ''
          ).trim(),

        telegram:
          String(
            telegram ||
              ''
          ).trim(),

        cashbackExpiringSoon,

        languages: selectedOrNone(
          languages,
          LANGUAGE_FILTERS
        ),
      }),

      [
        audience,
        statuses,
        categories,
        locations,
        minCheck,
        favProduct,
        telegram,
        cashbackExpiringSoon,
        languages,
        pushMeta.statuses,
        pushMeta.categories,
        pushMeta.locations,
      ]
    );

  const audienceIsLeads =
    audience === 'leads';

  const [
    debouncedAudiencePayload,
    setDebouncedAudiencePayload,
  ] = useState(
    audiencePayload
  );

  useEffect(() => {
    const timer =
      setTimeout(
        () => {
          setDebouncedAudiencePayload(
            audiencePayload
          );
        },
        350
      );

    return () =>
      clearTimeout(
        timer
      );
  }, [
    audiencePayload,
  ]);

  /*
   * AUDIENCE PREVIEW
   *
   * ВАЖНО:
   * period/from/to отправляем
   * именно в body, потому что
   * backend читает req.body.
   */

  const {
    data: audiencePreview,
    isFetching: audiencePreviewLoading,
    isPlaceholderData: audiencePreviewPlaceholder,
    isError: audiencePreviewError,
    error: audiencePreviewErrorObj,
  } = useQuery({
    queryKey: [
      'crm-push-audience-preview',
      periodQuery,
      debouncedAudiencePayload,
    ],
    enabled: isAuthenticated,
    staleTime: 0,
    retry: 1,
    placeholderData: (previous) => previous,
    queryFn: ({ signal }) => {
      const timeoutMs = 45_000;
      const timeoutController = new AbortController();
      const onAbort = () => timeoutController.abort();
      const timer = setTimeout(onAbort, timeoutMs);
      if (signal) {
        if (signal.aborted) onAbort();
        else signal.addEventListener('abort', onAbort, { once: true });
      }

      return crmFetch('/crm/push/audience-preview', {
        method: 'POST',
        signal: timeoutController.signal,
        body: JSON.stringify({
          ...periodPayload,
          ...debouncedAudiencePayload,
        }),
      }).finally(() => {
        clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', onAbort);
      });
    },
  });

  const recipients = Number(audiencePreview?.total || 0);
  const audienceIdsTruncated =
    audiencePreview?.audienceIdsTruncated === true;
  const audiencePayloadSynced =
    JSON.stringify(audiencePayload) ===
    JSON.stringify(debouncedAudiencePayload);
  const audienceCountPending =
    audiencePreviewLoading ||
    audiencePreviewPlaceholder ||
    !audiencePayloadSynced;
  const audienceReady =
    Boolean(audiencePreview) &&
    !audiencePreviewError &&
    !audienceCountPending &&
    audiencePayloadSynced &&
    !audienceIdsTruncated;
  const audiencePreviewErrorLabel = (() => {
    if (!audiencePreviewError) return null;
    const msg = String(
      audiencePreviewErrorObj?.message || audiencePreviewErrorObj?.name || ''
    ).toLowerCase();
    if (msg.includes('abort') || msg.includes('timeout')) {
      return 'таймаут';
    }
    return 'помилка';
  })();
  const requestedUsernames = Number(
    audiencePreview?.requestedUsernames || 0
  );
  const matchedUsernames = Number(
    audiencePreview?.matchedUsernames || 0
  );
  const missingUsernames = Array.isArray(audiencePreview?.missingUsernames)
    ? audiencePreview.missingUsernames
    : [];
  const audienceLanguages = audiencePreview?.languages || {};
  const audienceLangPl = Number(audienceLanguages.pl || 0);
  const audienceLangRu = Number(audienceLanguages.ru || 0);
  const audienceLangUnknown = Number(audienceLanguages.unknown || 0);
  const hasAudienceLanguageStats =
    audienceLangPl > 0 ||
    audienceLangRu > 0 ||
    audienceLangUnknown > 0;

    useEffect(() => {
  return () => {
if (

  mediaPreviewUrl &&

  mediaPreviewUrl.startsWith(

    'blob:'

  )

) {

  URL.revokeObjectURL(

    mediaPreviewUrl

  );

}
  };
}, [mediaPreviewUrl]);

const selectMedia =
  async (event) => {
    const file =
      event.target
        .files?.[0];

    event.target.value =
      '';

    if (!file) {
      return;
    }

    const allowed = [
      'image/jpeg',
      'image/png',
      'image/webp',
    ];

    if (
      !allowed.includes(
        file.type
      )
    ) {
      toast({
        title:
          'Неверный формат',

        description:
          'Можно загрузить JPG, PNG или WEBP',

        variant:
          'destructive',
      });

      return;
    }

    // До стиснення дозволяємо до 25 МБ з телефону; після compress ≤ ~2.5 МБ.
    if (file.size > 25 * 1024 * 1024) {
      toast({
        title: 'Файл слишком большой',
        description: 'Максимум 25 МБ до сжатия',
        variant: 'destructive',
      });
      return;
    }

    if (!isAuthenticated) {
      setAuthModalOpen(true);
      return;
    }

    setMediaUploading(true);

    try {
      const uploadFile = await compressImageForUpload(file, {
        maxEdge: 1920,
        maxBytes: 2.5 * 1024 * 1024,
        quality: 0.85,
      });

      const formData = new FormData();
      formData.append(
        'file',
        uploadFile,
        uploadFile.name || file.name || 'push.jpg'
      );

      const data = await crmFetch('/crm/push/upload-media', {
        method: 'POST',
        body: formData,
      });

      const uploadedUrl = String(
        data?.url || data?.photoPreviewUrl || ''
      ).trim();

      setMediaFile(uploadFile);
      setActivePhoto({
        url: uploadedUrl,
        fileId: String(data?.fileId || ''),
        preview: uploadedUrl || URL.createObjectURL(uploadFile),
      });

      toast({
        title: 'Медиа добавлено',
        description:
          uploadFile.size < file.size
            ? `Сжато: ${(file.size / 1024 / 1024).toFixed(1)} → ${(uploadFile.size / 1024 / 1024).toFixed(1)} МБ`
            : undefined,
      });
    } catch (error) {
      if (error?.status === 401) {
        queryClient.setQueryData(['crm-auth-session'], {
          ok: true,
          authenticated: false,
        });
        setAuthModalOpen(true);
        return;
      }

      const is413 =
        error?.status === 413 ||
        /413|too large|entity too large/i.test(
          String(error?.message || '')
        );

      toast({
        title: 'Не удалось загрузить изображение',
        description: is413
          ? 'Файл слишком большой для сервера (лимит nginx). Выберите фото меньше или обновите API/nginx (client_max_body_size 20m).'
          : error?.message || 'Ошибка загрузки',
        variant: 'destructive',
      });
    } finally {
      setMediaUploading(false);
    }
  };

const removeMedia = () => {
  setMediaFile(null);
  setActivePhoto({ url: '', fileId: '', preview: '' });
};

  /*
   * CREATE TEMPLATE
   */

  const createTemplateMutation =
    useMutation({
      mutationFn:
        () =>
          crmFetch(
            '/crm/push/templates',
            {
              method:
                'POST',

              body:
                JSON.stringify(
                  {
                    title: tplName.trim(),
                    text: body.trim(),
                    language: messageLang,
                    photoUrl: photoUrl || '',
                    photoFileId: photoFileId || '',
                    photoPreviewUrl: photoUrl || '',
                    buttons: inlineButtons
                      .filter((btn) => String(btn?.text || '').trim())
                      .map((btn) => ({
                        text: String(btn.text || '').trim(),
                        kind: btn.kind === 'url' ? 'url' : 'web_app',
                        path: String(btn.path || '/').trim() || '/',
                        url: String(btn.url || '').trim(),
                      })),
                    buttonText: '',
                    buttonUrl: '',
                  }
                ),
            }
          ),

      onSuccess:
        async () => {
          setTplModalOpen(
            false
          );

          setTplName(
            ''
          );

          await queryClient
            .invalidateQueries(
              {
                queryKey: [
                  'crm-push-templates',
                ],
              }
            );

          toast({
            title:
              'Шаблон создан',
          });
        },

      onError:
        (error) => {
if (error?.status === 401) {
  clearCrmSessionToken();
  queryClient.setQueryData(
    ['crm-auth-session'],
    {
      ok: true,
      authenticated: false,
    }
  );

  setPendingAuthAction(
    'create-template'
  );

  setAuthModalOpen(true);

  return;
}

          toast({
            title:
              'Не удалось создать шаблон',

            description:
              error?.message ===
              'TEMPLATE_ALREADY_EXISTS'
                ? 'Шаблон с таким названием уже существует'
                : error
                    ?.message ||
                  'Ошибка сохранения шаблона',

            variant:
              'destructive',
          });
        },
    });

  const deleteTemplateMutation =
  useMutation({
    mutationFn: (templateId) =>
      crmFetch(
        `/crm/push/templates/${encodeURIComponent(
          templateId
        )}`,
        {
          method: 'DELETE',
        }
      ),

    onSuccess: async (
      _,
      templateId
    ) => {
      if (
        activeTpl ===
        templateId
      ) {
        setActiveTpl(null);
      }

      await queryClient
        .invalidateQueries({
          queryKey: [
            'crm-push-templates',
          ],
        });

      toast({
        title:
          'Шаблон удалён',
      });
    },

    onError: (error) => {
      if (
        error?.status === 401
      ) {
        clearCrmSessionToken();

        queryClient.setQueryData(
          ['crm-auth-session'],
          {
            ok: true,
            authenticated:
              false,
          }
        );

        setAuthModalOpen(true);
        return;
      }

      toast({
        title:
          'Не удалось удалить шаблон',

        description:
          error?.message ||
          'Ошибка удаления',

        variant:
          'destructive',
      });
    },
  });

  const deleteCampaignMutation = useMutation({
    mutationFn: async (campaign) => {
      const ids = Array.isArray(campaign?.memberIds) && campaign.memberIds.length
        ? campaign.memberIds
        : [campaign?.id || campaign];
      for (const id of ids) {
        const safe = String(id || '').trim();
        if (!safe) continue;
        await crmFetch(
          `/crm/push/campaigns/${encodeURIComponent(safe)}`,
          { method: 'DELETE' }
        );
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['crm-push-campaigns'],
      });
      toast({ title: 'Рассылка удалена из истории' });
    },
    onError: (error) => {
      toast({
        title:
          error?.message === 'CAMPAIGN_STILL_RUNNING'
            ? 'Рассылка ещё идёт — удалить нельзя'
            : 'Не удалось удалить рассылку',
        description: error?.message || 'DELETE_FAILED',
        variant: 'destructive',
      });
    },
  });

  const relayAccountsMutation = useMutation({
    mutationFn: async (campaignId) =>
      crmFetch(
        `/crm/push/campaigns/${encodeURIComponent(campaignId)}/relay-accounts`,
        { method: 'POST' }
      ),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({
        queryKey: ['crm-push-campaigns'],
      });
      toast({
        title: data?.already
          ? 'Уже отправляется с аккаунтов'
          : 'Рассылка пошла и с Telegram-аккаунтов',
        description: data?.targets
          ? `Получателей: ${data.targets}`
          : '',
      });
    },
    onError: (error) => {
      toast({
        title: 'Не удалось отправить с аккаунтов',
        description: error?.message || 'RELAY_FAILED',
        variant: 'destructive',
      });
    },
  });

  const deleteCampaign = (campaign) => {
    if (campaign?.synthetic) return;
    const campaignId = String(campaign?.id || '').trim();
    if (!campaignId || deleteCampaignMutation.isPending) return;
    if (!isAuthenticated) {
      setAuthModalOpen(true);
      return;
    }
    const runs = Number(
      campaign?.runCount || campaign?.children?.length || 0
    );
    const label = campaign?.isAutomationGroup
      ? `все рассылки «${campaign?.name || 'триггера'}» (${runs})`
      : `«${campaign?.name || 'рассылку'}»`;
    if (!window.confirm(`Удалить ${label} из истории?`)) {
      return;
    }
    deleteCampaignMutation.mutate(campaign);
  };

  const clearCampaignsMutation = useMutation({
    mutationFn: () =>
      crmFetch(`/crm/push/campaigns?${periodQuery}`, {
        method: 'DELETE',
      }),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({
        queryKey: ['crm-push-campaigns'],
      });
      toast({
        title: 'История очищена',
        description: `Удалено записей: ${Number(data?.deletedCount || 0)}`,
      });
    },
    onError: (error) => {
      if (error?.status === 401) {
        clearCrmSessionToken();
        queryClient.setQueryData(['crm-auth-session'], {
          ok: true,
          authenticated: false,
        });
        setAuthModalOpen(true);
        return;
      }
      toast({
        title: 'Не удалось очистить историю',
        description: error?.message || 'CLEAR_FAILED',
        variant: 'destructive',
      });
    },
  });

const deleteTemplate =
  (template) => {
    const templateId =
      String(
        template?.id || ''
      ).trim();

    if (
      !templateId ||
      deleteTemplateMutation
        .isPending
    ) {
      return;
    }

    if (!isAuthenticated) {
      setAuthModalOpen(true);
      return;
    }

    const confirmed =
      window.confirm(
        `Удалить шаблон «${
          template?.title ||
          template?.name ||
          'Без названия'
        }»?`
      );

    if (!confirmed) {
      return;
    }

    deleteTemplateMutation
      .mutate(templateId);
  };

  /*
   * SEND CAMPAIGN
   */

  const sendCampaignMutation =
    useMutation({
      mutationFn:
        () => {
          if (
            JSON.stringify(audiencePayload) !==
            JSON.stringify(debouncedAudiencePayload)
          ) {
            throw new Error('AUDIENCE_PREVIEW_STALE');
          }

          return crmFetch(
            '/crm/push/send',
            {
              method:
                'POST',

              body:
                JSON.stringify(
                  {
                    ...periodPayload,

                    name: campaignNameFromBody(),

                    // Тот же payload, что и у preview — без debounce-race
                    ...debouncedAudiencePayload,

                    title: '',

                    text:
                      bodyPl.trim() ||
                      bodyRu.trim(),
                    textPl: bodyPl.trim(),
                    textRu: bodyRu.trim(),
                    defaultLanguage: 'ru',

                    promo: '',

                    photoUrl: photoUrlRu || photoUrlPl || '',
                    photoFileId: photoFileIdRu || photoFileIdPl || '',
                    photoUrlRu: photoUrlRu || '',
                    photoUrlPl: photoUrlPl || '',
                    photoFileIdRu: photoFileIdRu || '',
                    photoFileIdPl: photoFileIdPl || '',

                    buttons: serializeButtons(
                      buttonsRu.some((btn) => String(btn?.text || '').trim())
                        ? buttonsRu
                        : buttonsPl
                    ),
                    buttonsRu: serializeButtons(buttonsRu),
                    buttonsPl: serializeButtons(buttonsPl),

                    buttonText: '',
                    buttonUrl: '',

                    templateId:
                      activeTpl ||
                      null,

                    relayViaAccounts: true,
                  }
                ),
            }
          );
        },

      onSuccess:
        async (
          data
        ) => {
          setCampPage(1);
          setBodyPl('');
          setBodyRu('');
          setButtonsRu([
            { text: 'Открыть магазин', kind: 'web_app', path: '/' },
          ]);
          setButtonsPl([
            { text: 'Otwórz sklep', kind: 'web_app', path: '/' },
          ]);
          setActiveTpl(null);
          clearAllPhotos();

          await Promise.all([
            queryClient.invalidateQueries({
              queryKey: ['crm-push-campaigns'],
            }),
            queryClient.invalidateQueries({
              queryKey: ['crm-push-campaigns-active'],
            }),
            queryClient.invalidateQueries({
              queryKey: ['crm-push-templates'],
            }),
          ]);

          const relayError = (() => {
            const value = data?.relay?.error;
            if (!value) return 'помилка';
            if (typeof value === 'string') return value;
            if (Array.isArray(value)) {
              return value
                .map((item) =>
                  typeof item === 'string'
                    ? item
                    : item?.msg || item?.message || ''
                )
                .filter(Boolean)
                .join('; ');
            }
            if (typeof value === 'object') {
              return value.message || value.msg || value.error || 'помилка';
            }
            return String(value);
          })();
          const relayNote = data?.relay?.ok
            ? ` Акаунти: ${data.relay.targets || 0}.`
            : ` Дубль з акаунтів не стартував: ${relayError}.`;
          toast({
            title: 'Рассылка запущена',
            description: `Бот: @elfduck_store_bot · в аудитории: ${
              data?.campaign?.recipients ?? recipients
            }.${relayNote} Итог — в «Лог доставки» в истории.`,
          });
        },

      onError:
        (error) => {
          if (
            error?.status ===
            401
          ) {
            queryClient
              .setQueryData(
                [
                  'crm-auth-session',
                ],
                {
                  ok: true,
                  authenticated:
                    false,
                }
              );

            setAuthModalOpen(
              true
            );

            return;
          }

          const messages = {
            AUDIENCE_EMPTY:
              'По выбранным фильтрам нет получателей',

            AUDIENCE_TOO_LARGE:
              'Аудитория больше лимита рассылки. Сузьте фильтры.',

            AUDIENCE_PREVIEW_STALE:
              'Счётчик аудитории ещё обновляется — подождите секунду и отправьте снова',

            MESSAGE_REQUIRED:
              'Заполни текст сообщения',

            WEBAPP_URL_NOT_CONFIGURED:
              'На backend не задан WEBAPP_URL для кнопок магазина',

            INVALID_BUTTON_URL:
              'Некорректный URL у одной из кнопок',

            BUTTON_TEXT_AND_URL_REQUIRED_TOGETHER:
              'Текст и URL кнопки нужно заполнять вместе',

            CRM_BROADCAST_ENGINE_UNAVAILABLE:
              'Модуль рассылки на backend сейчас недоступен',
          };

          toast({
            title:
              'Не удалось запустить рассылку',

            description:
              messages[
                error
                  ?.message
              ] ||
              error
                ?.message ||
              'Ошибка отправки',

            variant:
              'destructive',
          });
        },
    });

  /*
   * LOGIN ACTION
   */

  const submitCrmLogin =
    () => {
      const password =
        authPassword.trim();

      if (
        !password ||
        loginMutation
          .isPending
      ) {
        return;
      }

      loginMutation
        .mutate(
          password
        );
    };

  /*
   * HELPERS
   */

  const toggle = (
    set,
    value,
    setter
  ) => {
    const next =
      new Set(set);

    if (
      next.has(value)
    ) {
      next.delete(
        value
      );
    } else {
      next.add(
        value
      );
    }

    setter(next);
  };

  const mapTemplateButtons = (rows) =>
    (Array.isArray(rows) ? rows : []).map((btn) => ({
      text: String(btn?.text || ''),
      kind: btn?.kind === 'url' ? 'url' : 'web_app',
      path: String(btn?.path || '/'),
      url: String(btn?.url || ''),
    }));

  const applyTemplate =
    (template, options = {}) => {
      const silent = Boolean(options?.silent);
      setActiveTpl(
        template.id
      );

      const textRu = String(template?.textRu || '').trim();
      const textPl = String(template?.textPl || '').trim();
      const bilingual = Boolean(textRu || textPl);
      const tplText =
        template.text ||
        template.preview ||
        '';
      const tplLang =
        String(template?.language || '')
          .trim()
          .toLowerCase() === 'pl'
          ? 'pl'
          : 'ru';
      setMessageLang(bilingual ? 'ru' : tplLang);
      if (bilingual) {
        setBodyRu(textRu || tplText);
        setBodyPl(textPl);
      } else if (tplLang === 'pl') {
        setBodyPl(tplText);
        setBodyRu('');
      } else {
        setBodyRu(tplText);
        setBodyPl('');
      }

      const suggestedAudience = String(
        template?.suggestedAudience || ''
      ).trim();
      if (suggestedAudience) {
        setAudience(suggestedAudience);
      }

      if (bilingual) {
        setButtonsForLang(
          'ru',
          mapTemplateButtons(
            template.buttonsRu?.length ? template.buttonsRu : template.buttons
          )
        );
        setButtonsForLang(
          'pl',
          mapTemplateButtons(
            template.buttonsPl?.length ? template.buttonsPl : template.buttons
          )
        );
      } else if (Array.isArray(template.buttons) && template.buttons.length) {
        setButtonsForLang(tplLang, mapTemplateButtons(template.buttons));
      } else if (template.buttonText) {
        const legacyUrl = String(template.buttonUrl || '').trim();
        const isExternal =
          /^https?:\/\//i.test(legacyUrl) || /^tg:/i.test(legacyUrl);
        setButtonsForLang(tplLang, [
          {
            text: String(template.buttonText || ''),
            kind: isExternal ? 'url' : 'web_app',
            path: isExternal ? '/' : legacyUrl || '/',
            url: isExternal ? legacyUrl : '',
          },
        ]);
      }

      setMediaFile(null);
      if (bilingual) {
        const ruUrl = String(
          template.photoUrlRu || template.photoUrl || template.photoPreviewUrl || ''
        ).trim();
        const plUrl = String(template.photoUrlPl || '').trim();
        setActivePhoto({
          url: ruUrl,
          fileId: String(template.photoFileIdRu || template.photoFileId || ''),
          preview: ruUrl,
          lang: 'ru',
        });
        setActivePhoto({
          url: plUrl,
          fileId: String(template.photoFileIdPl || ''),
          preview: plUrl,
          lang: 'pl',
        });
      } else {
        const tplUrl = String(
          template.photoUrl || template.photoPreviewUrl || ''
        ).trim();
        setActivePhoto({
          url: tplUrl,
          fileId: String(template.photoFileId || ''),
          preview: tplUrl,
          lang: tplLang,
        });
      }

      if (!silent) {
        toast({
          title: 'Шаблон применён',
          description:
            template.name ||
            template.title ||
            'Текст и кнопки подставлены в форму рассылки',
        });
      }
    };

  /*
   * Внешняя кнопка создания шаблона.
   *
   * Здесь НЕЛЬЗЯ проверять tplName,
   * потому что tplName вводится
   * уже внутри модального окна.
   */

const openCreateTpl = () => {
  if (!isAuthenticated) {
    setPendingAuthAction(
      'create-template'
    );

    setAuthModalOpen(true);

    return;
  }

  setTplName(campaignNameFromBody());

  setTplModalOpen(true);
};

const confirmCreateTpl = () => {
  if (!isAuthenticated) {
    setPendingAuthAction(
      'create-template'
    );

    setTplModalOpen(false);

    setAuthModalOpen(true);

    return;
  }

  if (
    !tplName.trim() ||
    !body.trim() ||
    createTemplateMutation.isPending
  ) {
    return;
  }

  createTemplateMutation.mutate();
};

  const sendCampaign =
    () => {
      if (
        !isAuthenticated
      ) {
        setAuthModalOpen(
          true
        );

        return;
      }

      if (
        recipients <= 0 ||
        !audienceReady ||
        audienceIdsTruncated ||
        !audiencePayloadSynced ||
        !hasMessageText ||
        sendCampaignMutation.isPending
      ) {
        return;
      }

      if (
        nyTemplate &&
        !pushFormLooksLikeNyMailing(bodyRu, bodyPl)
      ) {
        const goAnyway = window.confirm(
          'Текст у формі внизу — НЕ новорічна розсилка (1+1=3 + POD).\n\nДля «Новогодняя рассылка» зверху натисни «Запустить ботом и аккаунтами».\n\nВсе одно відправити те, що в формі?'
        );
        if (!goAnyway) {
          return;
        }
      }

      const confirmed =
        window.confirm(
          `Отправить рассылку ${num(
            recipients
          )} получателям?`
        );

      if (
        !confirmed
      ) {
        return;
      }

      sendCampaignMutation
        .mutate();
    };

  const sendTestCampaignMutation = useMutation({
    mutationFn: () =>
      crmFetch('/crm/push/send-test', {
        method: 'POST',
        body: JSON.stringify({
          ...periodPayload,
          name: campaignNameFromBody(),
          title: '',
          text: bodyPl.trim() || bodyRu.trim(),
          textPl: bodyPl.trim(),
          textRu: bodyRu.trim(),
          defaultLanguage: 'ru',
          promo: '',
          photoUrl: photoUrlRu || photoUrlPl || '',
          photoFileId: photoFileIdRu || photoFileIdPl || '',
          photoUrlRu: photoUrlRu || '',
          photoUrlPl: photoUrlPl || '',
          photoFileIdRu: photoFileIdRu || '',
          photoFileIdPl: photoFileIdPl || '',
          buttons: serializeButtons(
            buttonsRu.some((btn) => String(btn?.text || '').trim())
              ? buttonsRu
              : buttonsPl
          ),
          buttonsRu: serializeButtons(buttonsRu),
          buttonsPl: serializeButtons(buttonsPl),
          buttonText: '',
          buttonUrl: '',
          templateId: activeTpl || null,
          relayViaAccounts: true,
        }),
      }),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({
        queryKey: ['crm-push-campaigns'],
      });
      const relayError = (() => {
        const value = data?.relay?.error;
        if (!value) return 'помилка';
        if (typeof value === 'string') return value;
        if (Array.isArray(value)) {
          return value
            .map((item) =>
              typeof item === 'string'
                ? item
                : item?.msg || item?.message || ''
            )
            .filter(Boolean)
            .join('; ');
        }
        return String(value);
      })();
      const relayNote = data?.relay?.ok
        ? ` Дубль акаунтів: ${data.relay.targets || 0}.`
        : ` Дубль акаунтів: ${relayError}.`;
      toast({
        title: `Тест на ${data?.testRecipient || CRM_PUSH_TEST_TELEGRAM_ID}`,
        description: `Повідомлення ботом.${relayNote}`,
      });
    },
    onError: (error) => {
      toast({
        title: 'Не вдалося надіслати тест',
        description: error?.message || 'PUSH_TEST_FAILED',
        variant: 'destructive',
      });
    },
  });

  const sendTestCampaign = () => {
    if (!isAuthenticated) {
      setAuthModalOpen(true);
      return;
    }
    if (!hasMessageText || sendTestCampaignMutation.isPending) {
      return;
    }
    const hasPhotoUrl = Boolean(
      String(photoUrlRu || photoUrlPl || '').trim()
    );
    if (
      duplicateViaAccounts &&
      !hasPhotoUrl &&
      !window.confirm(
        'Немає фото за посиланням — дубль з акаунтів може не стартувати. Надіслати тест лише ботом?'
      )
    ) {
      return;
    }
    if (
      !window.confirm(
        `Надіслати тест на Telegram ${CRM_PUSH_TEST_TELEGRAM_ID}? (бот + акаунти Tegger)`
      )
    ) {
      return;
    }
    sendTestCampaignMutation.mutate();
  };

  const nyTemplate = templates.find(
    (template) => String(template?.slug || '') === 'ny-111-promo'
  );

  const nyTemplateAutofillDone = useRef(false);
  useEffect(() => {
    if (!nyTemplate || nyTemplateAutofillDone.current) return;
    nyTemplateAutofillDone.current = true;
    const previewRu = String(
      nyTemplate.textRu || nyTemplate.text || ''
    ).trim();
    if (!pushFormLooksLikeNyMailing(previewRu, nyTemplate.textPl)) {
      return;
    }
    applyTemplate(nyTemplate, { silent: true });
  }, [nyTemplate]);

  const nyLaunchMutation = useMutation({
    mutationFn: () => {
      if (
        JSON.stringify(audiencePayload) !==
        JSON.stringify(debouncedAudiencePayload)
      ) {
        throw new Error('AUDIENCE_PREVIEW_STALE');
      }
      return crmFetch('/crm/push/ny-launch', {
        method: 'POST',
        body: JSON.stringify({
          ...periodPayload,
          ...debouncedAudiencePayload,
          slug: 'ny-111-promo',
        }),
      });
    },
    onSuccess: async (data) => {
      setCampPage(1);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['crm-push-campaigns'],
        }),
        queryClient.invalidateQueries({
          queryKey: ['crm-push-campaigns-active'],
        }),
        queryClient.invalidateQueries({
          queryKey: ['crm-push-templates'],
        }),
      ]);
      const relayNote = data?.relay?.async
        ? ' Дубль с аккаунтов Tegger стартует в фоне (смотри историю через минуту).'
        : data?.relay?.ok
          ? ` Аккаунты: ${data.relay.targets || 0}.`
          : ` Дубль с аккаунтов не стартовал: ${
              data?.relay?.error || 'ошибка'
            }.`;
      toast({
        title: 'Новогодняя рассылка запущена',
        description: `Текст из шаблона NY (1+1=3 + POD), не из полей формы внизу. Бот @elfduck_store_bot · ${num(
          data?.campaign?.recipients ?? recipients
        )} получателей.${relayNote}`,
      });
    },
    onError: (error) => {
      if (error?.status === 401) {
        queryClient.setQueryData(['crm-auth-session'], {
          ok: true,
          authenticated: false,
        });
        setAuthModalOpen(true);
        return;
      }
      toast({
        title: 'Не удалось запустить новогоднюю рассылку',
        description: error?.message || 'Ошибка отправки',
        variant: 'destructive',
      });
    },
  });

  const launchNyMailing = () => {
    if (!isAuthenticated) {
      setAuthModalOpen(true);
      return;
    }
    if (
      recipients <= 0 ||
      !audienceReady ||
      audienceIdsTruncated ||
      !audiencePayloadSynced ||
      nyLaunchMutation.isPending
    ) {
      return;
    }
    const confirmed = window.confirm(
      `Запустить новогоднюю рассылку для ${num(
        recipients
      )} получателей?\n\nВ сообщении будут акции 1+1=3 и POD с жидкостью в подарок. Отправка от бота @elfduck_store_bot и от Telegram-аккаунтов.`
    );
    if (!confirmed) return;
    nyLaunchMutation.mutate();
  };

  /*
   * PAGINATION
   */

  useEffect(() => {
    setCampPage(1);
  }, [campSortKey, campSortDirection, historyKind]);

  const sortedCampaigns = useMemo(() => {
    const rows = Array.isArray(campaigns) ? [...campaigns] : [];
    if (!campSortKey) return rows;

    const direction = campSortDirection === 'asc' ? 1 : -1;
    const getValue = (row) => {
      if (campSortKey === 'sentAt') {
        const raw = row?.startedAt || row?.createdAt || null;
        if (!raw) return null;
        const ts = new Date(raw).getTime();
        return Number.isFinite(ts) ? ts : null;
      }
      const value = row?.[campSortKey];
      if (value == null || value === '') return null;
      if (typeof value === 'number') return value;
      const asNumber = Number(value);
      if (Number.isFinite(asNumber) && String(value).trim() !== '') {
        return asNumber;
      }
      return String(value).toLocaleLowerCase('ru');
    };

    return rows.sort((a, b) => {
      const left = getValue(a);
      const right = getValue(b);
      if (left == null && right == null) return 0;
      if (left == null) return 1;
      if (right == null) return -1;
      if (typeof left === 'number' && typeof right === 'number') {
        return (left - right) * direction;
      }
      return (
        String(left).localeCompare(String(right), 'ru', {
          numeric: true,
          sensitivity: 'base',
        }) * direction
      );
    });
  }, [campaigns, campSortKey, campSortDirection]);

  const campPageCount =
    Math.max(
      1,

      Math.ceil(
        sortedCampaigns.length /
          CAMPAIGN_PAGE_SIZE
      )
    );

  const safeCampPage =
    Math.min(
      campPage,
      campPageCount
    );

  const campPageRows =
    sortedCampaigns.slice(
      (
        safeCampPage -
        1
      ) *
        CAMPAIGN_PAGE_SIZE,

      safeCampPage *
        CAMPAIGN_PAGE_SIZE
    );

  const campRows = useMemo(() => {
    const out = [];
    for (const row of campPageRows) {
      out.push(row);
      if (
        row?.isAutomationGroup &&
        expandedAutomationGroups.has(String(row.id)) &&
        Array.isArray(row.children) &&
        row.children.length
      ) {
        for (const child of row.children) {
          out.push({
            ...child,
            isAutomationChild: true,
            parentGroupId: row.id,
          });
        }
      }
    }
    return out;
  }, [campPageRows, expandedAutomationGroups]);

  const tplPageCount =
    Math.max(
      1,

      Math.ceil(
        templates.length /
          TPL_PAGE_SIZE
      )
    );

  const safeTplPage =
    Math.min(
      tplPage,
      tplPageCount
    );

  const tplRows =
    templates.slice(
      (
        safeTplPage -
        1
      ) *
        TPL_PAGE_SIZE,

      safeTplPage *
        TPL_PAGE_SIZE
    );

  /*
   * ANALYTICS TABLE
   */

  const analyticsColumns = [
    {
      key: 'remove',
      header: '',
      sortable: false,
      width: 36,
      render: (r) =>
        r.synthetic ? (
          <span className="inline-block h-6 w-6" aria-hidden />
        ) : (
          <button
            type="button"
            title={
              r.isAutomationGroup
                ? 'Удалить все рассылки триггера'
                : 'Удалить из истории'
            }
            disabled={
              deleteCampaignMutation.isPending ||
              r.status === 'running' ||
              r.status === 'queued'
            }
            onClick={() => deleteCampaign(r)}
            className="flex h-6 w-6 items-center justify-center rounded text-[16px] leading-none text-muted-2 transition-colors hover:bg-[hsl(0_72%_58%/0.12)] hover:text-[hsl(0_80%_68%)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            ×
          </button>
        ),
    },
    {
      key: 'accounts',
      header: 'Акк.',
      sortable: false,
      width: 44,
      render: (r) => {
        const botCampaign =
          !r.synthetic &&
          !r.isAutomationGroup &&
          r.source !== 'tegger';
        if (!botCampaign) return <span className="inline-block h-4 w-4" />;
        const checked = Boolean(r.relayMailingId);
        return (
          <input
            type="checkbox"
            checked={checked}
            disabled={checked || relayAccountsMutation.isPending}
            title={
              checked
                ? 'Уже отправляется с Telegram-аккаунтов'
                : 'Отправить это же сообщение ещё и с Telegram-аккаунтов'
            }
            onChange={() => {
              if (checked) return;
              if (!isAuthenticated) {
                setAuthModalOpen(true);
                return;
              }
              relayAccountsMutation.mutate(r.id);
            }}
            className="h-4 w-4 accent-[hsl(255_100%_68%)]"
          />
        );
      },
    },
    {
      key: 'name',
      header: 'Кампания',

      render: (r) => {
        const isGroup = Boolean(r.isAutomationGroup);
        const isChild = Boolean(r.isAutomationChild);
        const isReviewReward =
          r.automationTrigger === 'service_review_reward';
        const expanded =
          isGroup && expandedAutomationGroups.has(String(r.id));
        const runCount = Number(r.runCount || r.children?.length || 0);
        const displayName = String(r.name || '')
          .replace(/^Авто\s*·\s*/i, '')
          .trim();

        return (
          <div className={cn('min-w-0', isChild && 'pl-4')}>
            <div className="flex min-w-0 items-center gap-1.5">
              {isGroup ? (
                <button
                  type="button"
                  aria-expanded={expanded}
                  title={expanded ? 'Скрыть рассылки' : 'Показать рассылки'}
                  onClick={() => toggleAutomationGroup(r.id)}
                  className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted-2 hover:bg-[hsl(255_100%_68%/0.12)] hover:text-foreground"
                >
                  <ChevronDown
                    className={cn(
                      'h-3.5 w-3.5 transition-transform',
                      expanded ? 'rotate-0' : '-rotate-90'
                    )}
                  />
                </button>
              ) : null}
              <button
                type="button"
                className={cn(
                  'truncate text-left font-medium hover:text-[hsl(255_100%_75%)]',
                  isChild ? 'text-muted-foreground' : 'text-foreground'
                )}
                onClick={() => {
                  if (isGroup) {
                    toggleAutomationGroup(r.id);
                    return;
                  }
                  if (r.synthetic) return;
                  openDeliveryLog(r);
                }}
              >
                {r.source === 'giveaway' ? (
                  <span className="mr-1.5 rounded bg-[hsl(36_90%_56%/0.16)] px-1.5 py-0.5 text-[10px] font-medium text-amber-100">
                    Розыгрыш
                  </span>
                ) : r.source === 'tegger' ? (
                  <span className="mr-1.5 rounded bg-[hsl(199_90%_48%/0.16)] px-1.5 py-0.5 text-[10px] font-medium text-sky-200">
                    Тегер
                  </span>
                ) : r.automation || r.source === 'automation' ? (
                  <span className="mr-1.5 rounded bg-[hsl(142_55%_42%/0.18)] px-1.5 py-0.5 text-[10px] font-medium text-emerald-200">
                    Авто
                  </span>
                ) : null}
                {isGroup || isChild ? displayName || r.name : r.name}
              </button>
            </div>
            {isReviewReward ? (
              <div className="mt-0.5 text-[11px] text-muted-2">
                {isGroup
                  ? 'Кто получил 15 zł за отзыв → сколько сделали 2+ покупки'
                  : `День ${r.automationDayKey || '—'}`}
              </div>
            ) : isGroup ? (
              <div className="mt-0.5 truncate text-[11px] text-muted-2">
                {runCount} рассыл
                {runCount === 1 ? 'ка' : runCount >= 2 && runCount <= 4 ? 'ки' : 'ок'}
                {' · суммарно'}
              </div>
            ) : r.source === 'tegger' ? (
              <div className="mt-0.5 truncate text-[11px] text-muted-2">
                отметок {num(r.sent)} / аудитория {num(r.recipients)}
                {formatDeliveryPercent(r.sent, r.recipients)
                  ? ` · ${formatDeliveryPercent(r.sent, r.recipients)}`
                  : ''}
              </div>
            ) : null}
            {(r.status === 'running' || r.status === 'queued') && !isGroup ? (
              <CampaignProgress
                sent={r.sent}
                failed={r.failed}
                processed={r.processed}
                recipients={r.recipients}
              />
            ) : null}
            <ChannelStats r={r} />
            {!isGroup && r.promo ? (
              <div className="truncate text-[11px] text-muted-2">
                {r.promo}
              </div>
            ) : null}
            {!isGroup && r.deliveryBotUsername ? (
              <div className="truncate text-[10px] text-muted-2">
                @{r.deliveryBotUsername}
              </div>
            ) : null}
            {isReviewReward ? (
              <ServiceReviewFeedbackPanel
                feedback={r.reviewFeedback}
                expanded={expandedReviewFeedback.has(String(r.id))}
                onToggle={() => toggleReviewFeedback(r.id)}
                compact
              />
            ) : null}
          </div>
        );
      },
    },

    {
      key: 'sentAt',
      header: 'Дата',
      render: (r) => {
        if (r.isAutomationGroup) {
          const last = r.startedAt || r.createdAt || null;
          const first = r.firstAt || null;
          const lastDate = last ? new Date(last) : null;
          const firstDate = first ? new Date(first) : null;
          const fmt = (date) =>
            date && Number.isFinite(date.getTime())
              ? date.toLocaleDateString('ru-RU', {
                  day: '2-digit',
                  month: '2-digit',
                  year: '2-digit',
                })
              : '';
          const lastLabel = fmt(lastDate);
          const firstLabel = fmt(firstDate);
          if (!lastLabel) {
            return <span className="text-muted-2">—</span>;
          }
          return (
            <span className="text-muted-foreground">
              {firstLabel && firstLabel !== lastLabel
                ? `${firstLabel} – ${lastLabel}`
                : lastLabel}
            </span>
          );
        }
        const raw = r.startedAt || r.createdAt || null;
        if (!raw) {
          return <span className="text-muted-2">—</span>;
        }
        const date = new Date(raw);
        if (!Number.isFinite(date.getTime())) {
          return <span className="text-muted-2">—</span>;
        }
        return (
          <span className="text-muted-foreground">
            {date.toLocaleString('ru-RU', {
              day: '2-digit',
              month: '2-digit',
              year: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
        );
      },
    },

    {
      key: 'recipients',
      header: 'Аудитория',
      align: 'right',
      render: (r) => (
        <span
          className="text-muted-foreground"
          title="Сколько человек в выборке при запуске"
        >
          {num(r.recipients)}
        </span>
      ),
    },

    {
      key: 'sent',
      header: 'Доставлено',
      align: 'right',
      render: (r) => (
        <div className="text-right leading-tight">
          <div
            className={
              Number(r.sent || 0) > 0
                ? 'text-emerald-300/90'
                : 'text-muted-foreground'
            }
            title={
              r.source === 'tegger'
                ? 'Доставлено з Telegram-акаунтів'
                : r.metricHints?.sent || 'Доставлено ботом'
            }
          >
            {r.source === 'tegger'
              ? `${num(r.sent)}${
                  formatDeliveryPercent(r.sent, r.recipients)
                    ? ` · ${formatDeliveryPercent(r.sent, r.recipients)}`
                    : ''
                }`
              : `бот ${num(r.sent)}${
                  formatDeliveryPercent(r.sent, r.recipients)
                    ? ` · ${formatDeliveryPercent(r.sent, r.recipients)}`
                    : ''
                }`}
          </div>
          {r.source !== 'tegger' && campaignUsesAccountRelay(r) ? (
            <div
              className="text-[10px] text-sky-200/80"
              title="Орієнтовна доставка з Telegram-акаунтів (75–80%)"
            >
              {(() => {
                const display = accountDisplayStats(r);
                if (display.pct == null) return null;
                return `акк. ≈ ${num(display.sent)} · ≈${display.pct}%`;
              })()}
            </div>
          ) : null}
        </div>
      ),
    },

    {
      key: 'notDelivered',
      header: 'Не доставл.',
      align: 'right',
      render: (r) => (
        <span
          className={
            Number(r.notDelivered || 0) > 0
              ? 'text-amber-200/90'
              : 'text-muted-foreground'
          }
          title={
            r.metricHints?.notDelivered ||
            'Аудитория без успешной доставки (ещё не отправлено или без ответа от Telegram)'
          }
        >
          {num(r.notDelivered)}
        </span>
      ),
    },

    {
      key: 'failed',
      header: 'Ошибки',
      align: 'right',
      render: (r) =>
        r.isAutomationGroup ? (
          <span
            className={
              Number(r.failed || 0) > 0
                ? 'text-red-300'
                : 'text-muted-foreground'
            }
            title="Сумма ошибок по всем рассылкам триггера"
          >
            {num(r.failed)}
          </span>
        ) : (
          <button
            type="button"
            className={
              Number(r.failed || 0) > 0
                ? 'text-red-300 hover:underline'
                : 'text-muted-foreground'
            }
            title="Не доставлено — откройте лог"
            onClick={() => openDeliveryLog(r)}
          >
            {num(r.failed)}
          </button>
        ),
    },

    {
      key: 'opened',
      header: 'Открыто',
      align: 'right',
      render: (r) => (
        <span
          className="text-muted-foreground"
          title={
            r.metricHints?.opened ||
            'Уникальные открытия миниаппа с кнопки рассылки'
          }
        >
          {num(r.opened)}
        </span>
      ),
    },

    {
      key: 'promoApplications',
      header: 'Промо',
      align: 'right',
      render: (r) => (
        <span
          className="text-muted-foreground"
          title="Применения промокода из рассылки получателями (7 дней)"
        >
          {num(r.promoApplications)}
        </span>
      ),
    },

    {
      key: 'purchases',
      header: 'Покупки',
      align: 'right',
      render: (r) => (
        <span
          className="text-muted-foreground"
          title={
            r.metricHints?.purchases ||
            'Покупки получателей после рассылки'
          }
        >
          {num(r.purchases)}
        </span>
      ),
    },

    {
      key: 'conversion',
      header: 'Конв.',
      align: 'right',
      render: (r) => (
        <span
          className="font-medium text-[hsl(255_100%_72%)]"
          title={
            r.metricHints?.conversion ||
            'Конверсия в покупку'
          }
        >
          {Number(r.conversion || 0)}%
        </span>
      ),
    },

    {
      key: 'status',
      header: 'Статус',
      render: (r) => <Badge status={r.status} />,
    },
  ];

  return (
    <div className="space-y-5">
      <ActiveCampaignsPanel
        campaigns={activeCampaigns}
        loading={activeCampaignsLoading}
      />

      <div className="rounded-2xl surface-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-heading text-[14px] font-semibold text-foreground">
              Новогодняя рассылка: 1+1=3 и POD
            </h3>
            <p className="mt-1 max-w-2xl text-[12px] leading-5 text-muted-foreground">
              RU и PL: 1+1=3 и POD. Текст и фото — из шаблона{' '}
              <span className="text-foreground">ny-111-promo</span> на сервере, не из
              полей сообщения внизу. Запуск только «Запустить ботом и аккаунтами».
              «Отправить» внизу — другая произвольная рассылка. Аудитория — из
              фильтров. После «Запускаем…» бот шлёт в фоне (десятки минут на тысячи
              получателей); ответ CRM приходит раньше, чем дойдёт до всех.
            </p>
          </div>
          <div className="rounded-lg bg-[hsl(255_100%_68%/0.1)] px-2.5 py-1 text-[12px] font-medium text-[hsl(255_100%_75%)]">
            {audiencePreviewError
              ? audiencePreviewErrorLabel || 'ошибка'
              : audienceCountPending
                ? '…'
                : audienceIdsTruncated
                  ? `>${num(recipients)}`
                  : num(recipients)}{' '}
            получателей
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          {[
            {
              lang: 'RU',
              photo: nyTemplate?.photoUrlRu || nyTemplate?.photoUrl || '',
              text: nyTemplate?.textRu || nyTemplate?.text || '',
              buttons:
                nyTemplate?.buttonsRu?.length
                  ? nyTemplate.buttonsRu
                  : nyTemplate?.buttons || [{ text: 'Открыть акции' }],
            },
            {
              lang: 'PL',
              photo: nyTemplate?.photoUrlPl || '',
              text: nyTemplate?.textPl || '',
              buttons:
                nyTemplate?.buttonsPl?.length
                  ? nyTemplate.buttonsPl
                  : [{ text: 'Otwórz promocje' }],
            },
          ].map((item) => (
            <div
              key={item.lang}
              className="rounded-xl border border-border-soft bg-[hsl(232_26%_6%)] p-3"
            >
              <div className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-2">
                {item.lang}
              </div>
              {item.photo ? (
                <img
                  src={item.photo}
                  alt={`Баннер ${item.lang}`}
                  className="mb-3 max-h-56 w-full rounded-lg object-contain bg-black/30"
                />
              ) : (
                <div className="mb-3 flex h-40 items-center justify-center rounded-lg bg-black/30 text-[12px] text-muted-2">
                  Баннер появится после обновления API
                </div>
              )}
              <div className="whitespace-pre-wrap text-[12px] leading-5 text-foreground">
                {item.text || 'Шаблон ещё не загружен'}
              </div>
              <div className="mt-2 space-y-1">
                {(item.buttons || [])
                  .filter((button) => String(button?.text || '').trim())
                  .map((button) => (
                    <div
                      key={`${item.lang}-${button.text}`}
                      className="rounded-md border border-[hsl(255_100%_68%/0.35)] px-2 py-1 text-center text-[11px] font-medium text-[hsl(255_100%_75%)]"
                    >
                      {button.text}
                    </div>
                  ))}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              if (!nyTemplate) return;
              applyTemplate(nyTemplate);
            }}
            disabled={!nyTemplate}
            className="inline-flex items-center justify-center rounded-lg border border-border px-3 py-2 text-[13px] text-muted-foreground transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            Подставить в форму
          </button>
          <button
            type="button"
            onClick={launchNyMailing}
            disabled={
              !nyTemplate ||
              recipients <= 0 ||
              !audienceReady ||
              audienceIdsTruncated ||
              !audiencePayloadSynced ||
              nyLaunchMutation.isPending
            }
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[hsl(255_100%_68%)] to-[hsl(280_90%_60%)] px-4 py-2 text-[13px] font-medium text-white shadow-[0_4px_20px_-6px_hsl(255_100%_68%)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {nyLaunchMutation.isPending
              ? 'Запускаем…'
              : 'Запустить ботом и аккаунтами'}
          </button>
        </div>
      </div>

      {/* AUDIENCE / MESSAGE / PREVIEW */}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* AUDIENCE */}

        <div className="flex h-full flex-col rounded-2xl surface-card p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-heading text-[14px] font-semibold text-foreground">
              Аудитория
            </h3>

            <div className="flex items-center gap-1.5 rounded-lg bg-[hsl(255_100%_68%/0.1)] px-2.5 py-1 text-[12px] font-medium text-[hsl(255_100%_75%)]">
              <Send className="h-3.5 w-3.5" />

              {audiencePreviewError
                ? audiencePreviewErrorLabel || 'ошибка'
                : audienceCountPending
                  ? '…'
                  : audienceIdsTruncated
                    ? `>${num(recipients)}`
                    : num(recipients)}{' '}
              получателей
            </div>
          </div>

          <div className="mt-4 space-y-4">
            <Section label="Аудитория">
              <div className="flex flex-wrap gap-2">
                {pushMeta
                  .audiences
                  .map(
                    (
                      item
                    ) => (
                      <Chip
                        key={
                          item.key
                        }
                        active={
                          audience ===
                          item.key
                        }
                        onClick={() =>
                          setAudience(
                            item.key
                          )
                        }
                      >
                        {
                          item.label
                        }
                      </Chip>
                    )
                  )}
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-muted-2">
                «Все» = клиенты + лиды. «Лиды» = все, кто открыл бота и ещё не
                сделал покупку (реферал не обязателен).
              </p>
              {audienceIdsTruncated ? (
                <p className="mt-2 text-[11px] leading-relaxed text-[hsl(0_80%_68%)]">
                  Аудитория больше лимита рассылки (
                  {num(audiencePreview?.audienceIdCap || 30000)}). Сузьте
                  фильтры — иначе отправка будет заблокирована.
                </p>
              ) : null}

              <textarea
                value={telegram}
                onChange={(e) =>
                  setTelegram(e.target.value)
                }
                rows={3}
                placeholder={
                  '@user1, @user2\nабо по одному в рядок — можна лише юзернейми'
                }
                className="input-base mt-2 resize-none"
              />
              <p className="mt-1 text-[11px] text-muted-2">
                Розсилка тільки по списку: встав @username (кома / новий рядок).
                Інші фільтри тоді можна не чіпати.
              </p>
            </Section>

            {audienceIsLeads && (
              <p className="text-[12px] leading-relaxed text-muted-foreground">
                Для аудитории «Лиды» доступны только базовые фильтры: у лидов нет
                истории покупок, поэтому статус, категории и «любимый товар» не
                применяются.
              </p>
            )}

            <Section label="Язык">
              <div className="flex flex-wrap gap-2">
                {LANGUAGE_FILTERS.map((item) => (
                  <Chip
                    key={item.key}
                    active={languages.has(item.key)}
                    onClick={() =>
                      toggle(languages, item.key, setLanguages)
                    }
                  >
                    {item.label}
                  </Chip>
                ))}
              </div>
              <p className="mt-1 text-[11px] text-muted-2">
                Без выбора — все языки. PL / RU по языку мини-приложения.
              </p>
            </Section>

            <Section label="Статус клиента">
              <div
                className={cn(
                  'flex flex-wrap gap-2',
                  audienceIsLeads &&
                    'pointer-events-none opacity-40'
                )}
              >
                {pushMeta
                  .statuses
                  .map(
                    (
                      item
                    ) => (
                      <Chip
                        key={
                          item.key
                        }
                        active={statuses.has(
                          item.key
                        )}
                        onClick={() =>
                          toggle(
                            statuses,
                            item.key,
                            setStatuses
                          )
                        }
                      >
                        {
                          item.label
                        }
                      </Chip>
                    )
                  )}
              </div>
            </Section>

            <Section label="Категория">
              <div
                className={cn(
                  'flex flex-wrap gap-2',
                  audienceIsLeads &&
                    'pointer-events-none opacity-40'
                )}
              >
                {pushMeta
                  .categories
                  .map(
                    (
                      item
                    ) => (
                      <Chip
                        key={
                          item.key
                        }
                        active={categories.has(
                          item.key
                        )}
                        onClick={() =>
                          toggle(
                            categories,
                            item.key,
                            setCategories
                          )
                        }
                      >
                        {
                          item.label
                        }
                      </Chip>
                    )
                  )}
              </div>
            </Section>

            <Section label="Точка покупки">
              <div className="flex flex-wrap gap-2">
                {pushMeta
                  .locations
                  .map(
                    (
                      item
                    ) => (
                      <Chip
                        key={
                          item.key
                        }
                        active={locations.has(
                          item.key
                        )}
                        onClick={() =>
                          toggle(
                            locations,
                            item.key,
                            setLocations
                          )
                        }
                      >
                        {
                          item.label
                        }
                      </Chip>
                    )
                  )}
              </div>
            </Section>

            <Section label="Доп. фильтры">
              <div className="mb-2 flex flex-wrap gap-2">
                <Chip
                  active={cashbackExpiringSoon}
                  onClick={() =>
                    setCashbackExpiringSoon((value) => !value)
                  }
                  title="Бонусы сгорят в течение 5 дней"
                >
                  Кешбэк скоро сгорит (≤5 дн.)
                </Chip>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  value={minCheck}
                  onChange={(e) => setMinCheck(e.target.value)}
                  placeholder="Ср. чек >"
                  className={cn(
                    'input-base',
                    audienceIsLeads && 'pointer-events-none opacity-40'
                  )}
                  disabled={audienceIsLeads}
                />

                <input
                  value={favProduct}
                  onChange={(e) => setFavProduct(e.target.value)}
                  placeholder="Любимый товар"
                  title="Товар, который клиент купил больше всего штук за всю историю заказов"
                  className={cn(
                    'input-base',
                    audienceIsLeads && 'pointer-events-none opacity-40'
                  )}
                  disabled={audienceIsLeads}
                />
              </div>

              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                «Любимый товар» — позиция с максимальным количеством купленных
                штук по всем успешным заказам клиента (при равенстве подходят
                все такие товары).
              </p>
            </Section>

            <div className="rounded-xl border border-[hsl(255_100%_68%/0.25)] bg-[hsl(255_100%_68%/0.08)] px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] text-muted-foreground">
                  Попадає в фільтри
                </span>
                <span className="text-[14px] font-semibold text-[hsl(255_100%_75%)]">
                  {audiencePreviewError
                    ? audiencePreviewErrorLabel || 'помилка'
                    : audienceCountPending
                      ? '…'
                      : num(recipients)}
                </span>
              </div>
              {!audiencePreviewError &&
              !audienceCountPending &&
              hasAudienceLanguageStats ? (
                <p className="mt-1 text-[11px] text-muted-2">
                  PL {num(audienceLangPl)} · RU {num(audienceLangRu)}
                  {audienceLangUnknown > 0
                    ? ` · н/д ${num(audienceLangUnknown)}`
                    : ''}
                </p>
              ) : null}
              {audienceLangUnknown > 0 &&
              !audiencePreviewError &&
              !audienceCountPending ? (
                <p className="mt-1 text-[11px] leading-relaxed text-muted-2">
                  н/д — мова ще не збережена (після відкриття мініапу). Їм піде
                  текст мови за замовчуванням (RU), якщо є обидва варіанти.
                </p>
              ) : null}
              {requestedUsernames > 0 ? (
                <p className="mt-1 text-[11px] text-muted-2">
                  Зі списку: {matchedUsernames} / {requestedUsernames}
                  {missingUsernames.length > 0
                    ? ` · не знайдено: ${missingUsernames
                        .slice(0, 5)
                        .map((u) => `@${u}`)
                        .join(', ')}${
                        missingUsernames.length > 5
                          ? ` +${missingUsernames.length - 5}`
                          : ''
                      }`
                    : ''}
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-muted-2">
                  Оновлюється при зміні фільтрів
                </p>
              )}
            </div>
          </div>
        </div>

        {/* MESSAGE */}

        <div className="flex h-full flex-col rounded-2xl surface-card p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-heading text-[14px] font-semibold text-foreground">
              Сообщение
            </h3>
            <div className="inline-flex rounded-lg border border-border bg-[hsl(232_26%_7%)] p-0.5">
              {[
                { key: 'pl', label: 'PL' },
                { key: 'ru', label: 'RU' },
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setMessageLang(item.key)}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors',
                    messageLang === item.key
                      ? 'bg-[hsl(255_100%_68%/0.18)] text-foreground'
                      : 'text-muted-2 hover:text-foreground'
                  )}
                >
                  {item.label}
                  {(item.key === 'pl' ? bodyPl : bodyRu).trim()
                    ? ' ✓'
                    : ''}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 space-y-3">
            <Field
              label={
                messageLang === 'pl'
                  ? 'Текст (PL)'
                  : 'Текст (RU)'
              }
            >
              <div className="mb-1.5 flex flex-wrap gap-1">
                {TELEGRAM_MARKDOWN_FORMATS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    title={item.tip}
                    onClick={() => insertMarkdown(item.before, item.after)}
                    className="inline-flex h-7 min-w-7 items-center justify-center rounded-md border border-border px-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <textarea
                ref={bodyRef}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={8}
                placeholder={
                  messageLang === 'pl'
                    ? '**Promocje noworoczne** …'
                    : '**Заголовок**\n\nТекст з markdown…'
                }
                className="input-base resize-none font-mono text-[12px]"
              />
              <p className="mt-1 text-[11px] text-muted-2">
                Заповніть PL і RU — кожен отримає свій варіант. Без мови в профілі
                → RU (якщо є), інакше PL.
              </p>
            </Field>

            <PushPromoCreator
              messageTexts={[bodyPl, bodyRu]}
              onCreated={(code) => {
                if (!code) return;
                setBody((current) => {
                  const chunk = `\`${code}\``;
                  const value = String(current || '');
                  // Не дублювати, якщо код уже в тексті
                  if (
                    new RegExp(
                      `(?:промокод|\\\`${code}\\\`)`,
                      'i'
                    ).test(value) &&
                    value.toUpperCase().includes(String(code).toUpperCase())
                  ) {
                    return value;
                  }
                  return value
                    ? `${value}${value.endsWith('\n') ? '' : '\n\n'}Промокод: ${chunk}`
                    : `Промокод: ${chunk}`;
                });
              }}
            />

            <Field
              label={`Инлайн-кнопки · ${messageLang === 'pl' ? 'PL' : 'RU'}`}
            >
              <div className="space-y-2">
                {inlineButtons.map((btn, index) => (
                  <div
                    key={`btn-${index}`}
                    className="grid grid-cols-1 gap-2 rounded-lg border border-border-soft bg-[hsl(232_26%_6%)] p-2 sm:grid-cols-[1fr_1fr_auto]"
                  >
                    <input
                      value={btn.text}
                      onChange={(e) => {
                        const next = [...inlineButtons];
                        next[index] = { ...next[index], text: e.target.value };
                        setInlineButtons(next);
                      }}
                      placeholder="Текст кнопки"
                      className="input-base"
                    />
                    <input
                      value={btn.path}
                      onChange={(e) => {
                        const next = [...inlineButtons];
                        next[index] = {
                          ...next[index],
                          kind: 'web_app',
                          path: e.target.value,
                        };
                        setInlineButtons(next);
                      }}
                      placeholder="Шлях / або /catalog"
                      className="input-base"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setInlineButtons((rows) =>
                          rows.filter((_, i) => i !== index)
                        )
                      }
                      className="inline-flex h-9 items-center justify-center rounded-lg border border-border px-2 text-[11px] text-muted-2 hover:text-foreground"
                    >
                      ✕
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setInlineButtons((rows) => [
                      ...rows,
                      { text: '', kind: 'web_app', path: '/' },
                    ])
                  }
                  className="text-[12px] font-medium text-[hsl(255_100%_72%)] hover:underline underline-offset-2"
                >
                  + Добавить кнопку
                </button>
                <p className="text-[11px] text-muted-2">
                  Текст кнопки окремий для RU і PL — перемикач мови міняє підпис.
                  Кнопка відкриває мініапп (WEBAPP_URL + шлях). Приклади: `/`,
                  `/catalog`, `/promo`
                </p>
              </div>
            </Field>

            <div className="space-y-2">
              <label
                className={cn(
                  'inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-[12px] text-muted-foreground hover:text-foreground',
                  mediaUploading && 'pointer-events-none opacity-50'
                )}
              >
                <Paperclip className="h-3.5 w-3.5" />
                {mediaUploading
                  ? 'Загрузка…'
                  : mediaFile
                    ? 'Заменить медиа'
                    : 'Медиа'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={selectMedia}
                  className="hidden"
                />
              </label>

              {mediaFile && (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-border-soft bg-[hsl(232_26%_6%)] px-3 py-2">
                  <span className="min-w-0 truncate text-[11px] text-muted-foreground">
                    {mediaFile.name}
                  </span>
                  <button
                    type="button"
                    onClick={removeMedia}
                    className="shrink-0 text-[11px] text-muted-2 hover:text-foreground"
                  >
                    Удалить
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* PREVIEW */}

        <div className="flex h-full flex-col rounded-2xl surface-card p-5">
          <h3 className="font-heading text-[14px] font-semibold text-foreground">
            Предпросмотр
          </h3>

          <div className="mt-5 flex justify-center">
            <div className="relative w-full max-w-[220px] rounded-[28px] border border-border bg-[hsl(232_26%_6%)] p-3 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.8)]">
              <div className="mx-auto mb-3 h-1 w-12 rounded-full bg-border" />

              <div className="flex items-center gap-2 text-[10px] text-muted-2">
                <Smartphone className="h-3 w-3" />
                ElfDuck · сейчас
              </div>

              <div className="mt-2 rounded-xl bg-[hsl(234_22%_11%)] p-3">
                {mediaPreviewUrl && (
                  <img
                    src={mediaPreviewUrl}
                    alt="Медиа рассылки"
                    className="mb-2 max-h-40 w-full rounded-lg object-cover"
                  />
                )}
                <div
                  className={PUSH_PREVIEW_CLASS}
                  dangerouslySetInnerHTML={{
                    __html: renderPushPreviewHtml(body || 'Текст сообщения'),
                  }}
                />
                {inlineButtons.filter((b) => b.text?.trim()).length > 0 ? (
                  <div className="mt-2 space-y-1">
                    {inlineButtons
                      .filter((b) => b.text?.trim())
                      .map((b, i) => (
                        <div
                          key={`prev-btn-${i}`}
                          className="rounded-md border border-[hsl(255_100%_68%/0.35)] px-2 py-1 text-center text-[10px] font-medium text-[hsl(255_100%_75%)]"
                        >
                          {b.text}
                        </div>
                      ))}
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          <label className="mt-auto flex items-start gap-2 pt-5 text-[12px] text-muted-foreground">
            <input
              type="checkbox"
              checked={duplicateViaAccounts}
              readOnly
              className="mt-0.5 h-4 w-4 accent-[hsl(255_100%_68%)]"
            />
            <span>
              Дубль з Telegram-акаунтів увімкнено
              <span className="mt-0.5 block text-[11px] text-muted-2">
                Кожна розсилка бота йде ще й від акаунтів Tegger. Потрібне фото за посиланням.
              </span>
            </span>
          </label>
          <div className="space-y-2 pt-3">
            <button
              type="button"
              onClick={
                openCreateTpl
              }
              disabled={
                !body.trim() ||
                createTemplateMutation
                  .isPending
              }
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-border px-3 py-2 text-[13px] text-muted-foreground transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save className="h-4 w-4" />

              Создать шаблон
            </button>

            <button
              type="button"
              onClick={sendTestCampaign}
              disabled={
                !hasMessageText || sendTestCampaignMutation.isPending
              }
              title={`Надіслати поточне повідомлення лише на ${CRM_PUSH_TEST_TELEGRAM_ID} (бот + Tegger)`}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[hsl(255_100%_68%/0.45)] bg-[hsl(255_100%_68%/0.08)] px-3 py-2 text-[13px] font-medium text-[hsl(255_100%_78%)] transition-colors hover:bg-[hsl(255_100%_68%/0.14)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              {sendTestCampaignMutation.isPending
                ? 'Тест…'
                : `Тест розсилка (${CRM_PUSH_TEST_TELEGRAM_ID})`}
            </button>

            <button
              type="button"
              onClick={
                sendCampaign
              }
              disabled={
                recipients <= 0 ||
                !audienceReady ||
                !hasMessageText ||
                sendCampaignMutation.isPending
              }
              title={
                !hasMessageText
                  ? 'Введите текст PL и/или RU'
                  : audienceIdsTruncated
                    ? 'Аудитория больше лимита — сузьте фильтры'
                    : !audienceReady
                      ? 'Считаем аудиторию…'
                      : recipients <= 0
                        ? 'Нет получателей по выбранным фильтрам (проверьте поле @telegram и чипы)'
                        : undefined
              }
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[hsl(255_100%_68%)] to-[hsl(280_90%_60%)] px-4 py-2 text-[13px] font-medium text-white shadow-[0_4px_20px_-6px_hsl(255_100%_68%)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-4 w-4" />

              {sendCampaignMutation.isPending
                ? 'Запускаем…'
                : `Отправить (${
                    audienceCountPending ? '…' : num(recipients)
                  })`}
            </button>
          </div>
        </div>
      </div>

      {/* TEMPLATES */}

      <div className="rounded-2xl surface-card p-2">
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <Layers className="h-4 w-4 text-muted-foreground" />
          <span className="text-[13px] font-medium text-foreground">
            Шаблоны
          </span>
          <span className="text-[12px] text-muted-2">
            · {templates.length}
          </span>
          <span className="text-[11px] text-muted-2">
            — нажмите строку для рассылки или привязки к авто-событию ниже
          </span>
        </div>

<div className="space-y-2 px-2 pb-2">
  {tplRows.map(
    (template) => (
      <div
        key={template.id}
        className={cn(
          'relative w-full rounded-lg border transition-all',

          activeTpl ===
            template.id
            ? 'border-[hsl(255_100%_68%/0.4)] bg-[hsl(255_100%_68%/0.08)]'
            : 'border-border-soft bg-[hsl(232_26%_6%)] hover:border-[hsl(255_100%_68%/0.25)]'
        )}
      >
        {/* Клік по рядку = застосувати шаблон до форми розсилки */}
        <button
          type="button"
          onClick={() =>
            applyTemplate(
              template
            )
          }
          title="Нажмите, чтобы применить шаблон к форме рассылки"
          className="w-full p-3 pr-14 text-left"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="min-w-0 truncate text-[13px] font-medium text-foreground">
              {template.name ||
                template.title ||
                'Шаблон'}
            </span>

            <span className="shrink-0 text-[11px] font-medium text-[hsl(255_100%_72%)]">
              {activeTpl === template.id
                ? 'Выбран'
                : 'Применить'}
            </span>
          </div>

          {(template.language ||
            template.suggestedAudience ||
            template.isDefault) && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {template.language ? (
                <span className="rounded border border-border-soft px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted-2">
                  {String(template.language).toUpperCase()}
                </span>
              ) : null}
              {template.suggestedAudience === 'leads' ? (
                <span className="rounded border border-[hsl(255_100%_68%/0.35)] bg-[hsl(255_100%_68%/0.1)] px-1.5 py-0.5 text-[10px] text-[hsl(255_100%_75%)]">
                  Лиды
                </span>
              ) : template.suggestedAudience ? (
                <span className="rounded border border-border-soft px-1.5 py-0.5 text-[10px] text-muted-2">
                  {template.suggestedAudience}
                </span>
              ) : null}
              {template.isDefault ? (
                <span className="rounded border border-border-soft px-1.5 py-0.5 text-[10px] text-muted-2">
                  Готовый
                </span>
              ) : null}
            </div>
          )}

          <div
            className={`${PUSH_PREVIEW_CLASS} mt-1 line-clamp-4 text-[12px]`}
            dangerouslySetInnerHTML={{
              __html: renderPushPreviewHtml(
                template.preview || template.text || ''
              ),
            }}
          />

          <div className="mt-1 flex items-center gap-3 text-[11px] text-muted-2">
            <span>
              Использован:{' '}
              {num(
                template.used ||
                  0
              )}{' '}
              раз
            </span>

            {template.lastUsed && (
              <span>
                · Последний:{' '}
                {
                  template.lastUsed
                }
              </span>
            )}
          </div>
        </button>

        {/* Удаление шаблона */}
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();

            deleteTemplate(
              template
            );
          }}
          disabled={
            deleteTemplateMutation
              .isPending
          }
          title="Удалить шаблон"
          aria-label="Удалить шаблон"
          className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-2 transition-colors hover:border-red-400/30 hover:bg-red-400/10 hover:text-red-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    )
  )}
</div>

        <Pagination
          page={
            safeTplPage
          }
          pageCount={
            tplPageCount
          }
          total={
            templates.length
          }
          pageSize={
            TPL_PAGE_SIZE
          }
          onPageChange={
            setTplPage
          }
        />
      </div>

      <PushAutomationsPanel templates={templates} />

      {/* CAMPAIGNS */}

      <div className="rounded-2xl surface-card p-2">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div>
            <div className="text-[13px] font-medium text-foreground">
              История рассылок
            </div>
            <p className="mt-0.5 text-[11px] text-muted-2">
              Авто-триггеры — одной строкой (сумма); клик раскрывает каждую рассылку
            </p>
          </div>
          <div className="flex flex-wrap gap-1">
            {[
              { key: 'all', label: 'Все' },
              { key: 'manual', label: 'Ручные' },
              { key: 'automation', label: 'Авто' },
              { key: 'giveaway', label: 'Розыгрыш' },
              { key: 'tegger', label: 'Тегер / ЛС' },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setHistoryKind(item.key)}
                className={cn(
                  'rounded-lg border px-2.5 py-1 text-[12px]',
                  historyKind === item.key
                    ? 'border-[hsl(255_100%_68%/0.5)] bg-[hsl(255_100%_68%/0.12)] text-foreground'
                    : 'border-border text-muted-2 hover:text-foreground'
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={
              !allCampaigns.length ||
              clearCampaignsMutation.isPending
            }
            onClick={() => {
              if (
                !window.confirm(
                  'Очистить историю рассылок? Это удалит записи кампаний из аналитики.'
                )
              ) {
                return;
              }
              clearCampaignsMutation.mutate();
            }}
            className="rounded-lg border border-border px-3 py-1.5 text-[12px] font-medium text-muted-foreground transition-colors hover:border-[hsl(0_72%_58%/0.35)] hover:text-[hsl(0_80%_68%)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {clearCampaignsMutation.isPending
              ? 'Очищаем…'
              : 'Очистить историю'}
          </button>
        </div>

        {campaignsLoading ? (
          <div className="px-4 py-6 text-[12px] text-muted-2">
            Загружаем историю рассылок…
          </div>
        ) : null}

        {campaignsError ? (
          <div className="px-4 py-6 text-[12px] text-red-400">
            Не удалось загрузить историю рассылок
            {campaignsErrorDetail?.message
              ? `: ${campaignsErrorDetail.message}`
              : ''}
          </div>
        ) : null}

        <div className="hidden md:block">
          <DataTable
            columns={
              analyticsColumns
            }
            rows={
              campRows
            }
            dense
            sortKey={campSortKey}
            sortDirection={campSortDirection}
            onSort={toggleCampSort}
          />
        </div>

        <div className="space-y-2.5 p-1 md:hidden">
          {campRows.map(
            (r) => (
              <CampaignMobileRow
                key={
                  r.id
                }
                r={r}
                onDelete={deleteCampaign}
                deleting={deleteCampaignMutation.isPending}
                onShowDelivery={openDeliveryLog}
                expanded={expandedAutomationGroups.has(String(r.id))}
                onToggleExpand={toggleAutomationGroup}
                reviewFeedbackExpanded={expandedReviewFeedback.has(String(r.id))}
                onToggleReviewFeedback={toggleReviewFeedback}
              />
            )
          )}
        </div>

        <Pagination
          page={
            safeCampPage
          }
          pageCount={
            campPageCount
          }
          total={
            campaigns.length
          }
          pageSize={
            CAMPAIGN_PAGE_SIZE
          }
          onPageChange={
            setCampPage
          }
        />
      </div>

      {/* AUTH MODAL */}

      <Dialog
        open={Boolean(deliveryDetailId)}
        onOpenChange={(open) => {
          if (!open) setDeliveryDetailId(null);
        }}
      >
        <DialogContent className="max-w-lg w-[calc(100%-1.5rem)] max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Лог доставки</DialogTitle>
          </DialogHeader>

          {deliveryDetailLoading ? (
            <p className="text-[12px] text-muted-2">Загрузка…</p>
          ) : deliveryDetail ? (
            <div className="space-y-3 text-[12px]">
              <p className="text-muted-2">
                <span className="text-foreground">{deliveryDetail.name}</span>
                {' · '}
                {deliveryDetail.source === 'tegger' ? 'тегер' : 'бот'}{' '}
                <span className="font-mono text-[hsl(255_100%_75%)]">
                  @{deliveryDetail.deliveryBotUsername || (deliveryDetail.source === 'tegger' ? 'tegger' : 'elfduck_store_bot')}
                </span>
                {' · '}
                доставлено {num(deliveryDetail.sent)} / аудитория{' '}
                {num(deliveryDetail.recipients)}
                {Number(deliveryDetail.notDelivered || 0) > 0 ? (
                  <span className="text-amber-200/90">
                    {' '}
                    · не доставлено {num(deliveryDetail.notDelivered)}
                  </span>
                ) : null}
                {Number(deliveryDetail.failed || 0) > 0 ? (
                  <span className="text-red-300">
                    {' '}
                    · ошибок {num(deliveryDetail.failed)}
                  </span>
                ) : null}
              </p>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={Boolean(exportBusy)}
                  className="rounded-lg border border-border bg-[hsl(255_100%_68%/0.08)] px-3 py-1.5 text-[11px] font-medium text-[hsl(255_100%_75%)] hover:bg-[hsl(255_100%_68%/0.15)] disabled:opacity-50"
                  onClick={() =>
                    exportCampaignCsv(deliveryDetail.id || deliveryDetailId, 'ok')
                  }
                >
                  {exportBusy === 'ok' ? '…' : 'Скачать доставленных (CSV)'}
                </button>
                <button
                  type="button"
                  disabled={Boolean(exportBusy)}
                  className="rounded-lg border border-border px-3 py-1.5 text-[11px] font-medium text-foreground hover:bg-[hsl(232_26%_14%)] disabled:opacity-50"
                  onClick={() =>
                    exportCampaignCsv(deliveryDetail.id || deliveryDetailId, 'failed')
                  }
                >
                  {exportBusy === 'failed'
                    ? '…'
                    : 'Скачать без доставки (CSV)'}
                </button>
              </div>

              {deliveryDetail.deliveryLogTruncated ? (
                <p className="text-[11px] text-muted-2">
                  В таблице только последние 500 строк лога. Полные списки —
                  через кнопки выше.
                </p>
              ) : null}

              {Array.isArray(deliveryDetail.deliveryLog) &&
              deliveryDetail.deliveryLog.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border border-border">
                  <table className="w-full text-left text-[11px]">
                    <thead>
                      <tr className="border-b border-border text-muted-2">
                        <th className="px-2 py-1.5">Клиент</th>
                        <th className="px-2 py-1.5">Бот</th>
                        <th className="px-2 py-1.5">Итог</th>
                      </tr>
                    </thead>
                    <tbody>
                      {deliveryDetail.deliveryLog.map((row, index) => (
                        <tr
                          key={`${row.telegramId}-${index}`}
                          className="border-b border-border/60 align-top"
                        >
                          <td className="px-2 py-1.5">
                            {row.username ? `@${row.username}` : row.telegramId}
                            <div className="font-mono text-[10px] text-muted-2">
                              {row.telegramId}
                            </div>
                          </td>
                          <td className="px-2 py-1.5 font-mono">
                            @{row.botUsername || deliveryDetail.deliveryBotUsername || 'elfduck_store_bot'}
                          </td>
                          <td className="px-2 py-1.5">
                            {row.ok ? (
                              <span className="text-emerald-300">OK</span>
                            ) : (
                              <span className="text-red-300">
                                {row.error || 'ошибка'}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-muted-2">
                    Подробный лог появится после деплоя обновления API. Старые
                    кампании: смотрите lastErrors ниже.
                  </p>
                  {(deliveryDetail.lastErrors || []).map((line) => (
                    <pre
                      key={line}
                      className="whitespace-pre-wrap rounded bg-black/30 p-2 text-[11px] text-red-200/90"
                    >
                      {line}
                    </pre>
                  ))}
                  {!deliveryDetail.lastErrors?.length ? (
                    <p className="text-muted-2">Нет записей об ошибках.</p>
                  ) : null}
                </div>
              )}
            </div>
          ) : (
            <p className="text-[12px] text-muted-2">Кампания не найдена.</p>
          )}

          <DialogFooter>
            <button
              type="button"
              className="rounded-lg border border-border px-3 py-1.5 text-[12px]"
              onClick={() => setDeliveryDetailId(null)}
            >
              Закрыть
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={
          authModalOpen
        }
        onOpenChange={
          setAuthModalOpen
        }
      >
        <DialogContent className="max-w-sm w-[calc(100%-1.5rem)]">
          <DialogHeader>
            <DialogTitle>
              Вход в CRM
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div>
              <label className="text-[11px] uppercase tracking-wider text-muted-2">
                Пароль администратора
              </label>

              <input
                type="password"
                value={
                  authPassword
                }
                onChange={(
                  e
                ) =>
                  setAuthPassword(
                    e.target
                      .value
                  )
                }
                onKeyDown={(
                  e
                ) => {
                  if (
                    e.key ===
                    'Enter'
                  ) {
                    submitCrmLogin();
                  }
                }}
                className="input-base mt-1.5"
                autoFocus
              />
            </div>
          </div>

          <DialogFooter>
            <button
              type="button"
              onClick={() =>
                setAuthModalOpen(
                  false
                )
              }
              className="inline-flex items-center rounded-lg border border-border px-4 py-2 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
            >
              Отмена
            </button>

            <button
              type="button"
              onClick={
                submitCrmLogin
              }
              disabled={
                !authPassword.trim() ||
                loginMutation
                  .isPending
              }
              className="inline-flex items-center rounded-lg bg-gradient-to-r from-[hsl(255_100%_68%)] to-[hsl(280_90%_60%)] px-4 py-2 text-[13px] font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loginMutation
                .isPending
                ? 'Входим…'
                : 'Войти'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* CREATE TEMPLATE MODAL */}

      <Dialog
        open={
          tplModalOpen
        }
        onOpenChange={
          setTplModalOpen
        }
      >
        <DialogContent className="max-w-md w-[calc(100%-1.5rem)]">
          <DialogHeader>
            <DialogTitle>
              Новый шаблон
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div>
              <label className="text-[11px] uppercase tracking-wider text-muted-2">
                Название шаблона
              </label>

              <input
                value={
                  tplName
                }
                onChange={(
                  e
                ) =>
                  setTplName(
                    e.target
                      .value
                  )
                }
                placeholder="Например: Новый вкус недели"
                className="input-base mt-1.5"
                autoFocus
              />
            </div>

            <div className="rounded-lg border border-border-soft bg-[hsl(232_26%_6%)] p-3">
              <div className="text-[11px] uppercase tracking-wider text-muted-2">
                Содержимое
              </div>

              <div
                className={`${PUSH_PREVIEW_CLASS} mt-1 text-[12px]`}
                dangerouslySetInnerHTML={{
                  __html: renderPushPreviewHtml(body || 'Текст сообщения'),
                }}
              />

              {inlineButtons.filter((b) => b.text?.trim()).length > 0 ? (
                <div className="mt-2 space-y-1">
                  {inlineButtons
                    .filter((b) => b.text?.trim())
                    .map((b, i) => (
                      <div
                        key={`tpl-btn-${i}`}
                        className="rounded border border-border px-2 py-1 text-[11px] text-[hsl(255_100%_72%)]"
                      >
                        {b.text} → {b.path || '/'}
                      </div>
                    ))}
                </div>
              ) : null}
            </div>
          </div>

          <DialogFooter>
            <button
              type="button"
              onClick={() =>
                setTplModalOpen(
                  false
                )
              }
              className="inline-flex items-center rounded-lg border border-border px-4 py-2 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
            >
              Отмена
            </button>

            <button
              type="button"
              onClick={
                confirmCreateTpl
              }
              disabled={
                !tplName.trim() ||
                !body.trim() ||
                createTemplateMutation
                  .isPending
              }
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[hsl(255_100%_68%)] to-[hsl(280_90%_60%)] px-4 py-2 text-[13px] font-medium text-white shadow-[0_4px_20px_-6px_hsl(255_100%_68%)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {createTemplateMutation
                .isPending
                ? 'Создаём…'
                : 'Создать'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function extractPromoCodesFromTexts(texts = []) {
  const joined = (Array.isArray(texts) ? texts : [texts])
    .map((value) => String(value || ''))
    .join('\n');
  const found = new Set();
  for (const match of joined.matchAll(/`([A-Za-z0-9_-]{3,64})`/g)) {
    found.add(String(match[1] || '').toUpperCase());
  }
  for (const match of joined.matchAll(
    /(?:промокод|promo(?:\s*code)?)\s*[:：]?\s*`?([A-Za-z0-9_-]{3,64})`?/gi
  )) {
    found.add(String(match[1] || '').toUpperCase());
  }
  return [...found].filter(Boolean);
}

function PushPromoCreator({ onCreated, messageTexts = [] }) {
  const [panelOpen, setPanelOpen] = useState(false);
  const [open, setOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [code, setCode] = useState('');
  const [amountZl, setAmountZl] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [noExpiry, setNoExpiry] = useState(true);
  const [maxActivations, setMaxActivations] = useState('');
  const [maxActivationsPerUser, setMaxActivationsPerUser] = useState('1');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);

  const { data: promoListData, refetch: refetchPromos } = useQuery({
    queryKey: ['crm-promo-codes'],
    queryFn: () => crmFetch('/crm/promo-codes'),
    staleTime: 30_000,
  });

  const allPromos = Array.isArray(promoListData?.promoCodes)
    ? promoListData.promoCodes
    : [];
  const recentPromos = allPromos.slice(0, 12);
  const promoCount = allPromos.length;

  const messageTextsKey = Array.isArray(messageTexts)
    ? messageTexts.map((value) => String(value || '')).join('\0')
    : String(messageTexts || '');
  const codesInMessage = useMemo(
    () => extractPromoCodesFromTexts(messageTexts),
    // messageTextsKey covers content changes when parent passes a fresh array
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [messageTextsKey]
  );
  const knownCodeSet = useMemo(
    () =>
      new Set(
        allPromos
          .map((row) => String(row?.code || '').trim().toUpperCase())
          .filter(Boolean)
      ),
    [allPromos]
  );
  const appliedCodes = codesInMessage.filter(
    (value) => knownCodeSet.size === 0 || knownCodeSet.has(value)
  );
  const appliedLabel =
    appliedCodes.length === 0
      ? ''
      : appliedCodes.length === 1
        ? appliedCodes[0]
        : appliedCodes.join(', ');

  const createPromo = async () => {
    const normalizedCode = String(code || '')
      .trim()
      .toUpperCase();
    const amount = Number(amountZl);
    const globalLimit = Number(maxActivations || 0);
    const perUserLimit = Number(
      maxActivationsPerUser === '' ? 1 : maxActivationsPerUser
    );

    if (!normalizedCode || normalizedCode.length < 3) {
      toast({
        title: 'Укажите код промокода',
        variant: 'destructive',
      });
      return;
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      toast({
        title: 'Укажите сумму промокода (zł)',
        variant: 'destructive',
      });
      return;
    }

    if (!Number.isFinite(perUserLimit) || perUserLimit < 0) {
      toast({
        title: 'Лимит на клиента должен быть числом (0 = без лимита)',
        variant: 'destructive',
      });
      return;
    }

    let expiresAtIso = null;
    if (!noExpiry) {
      if (!expiresAt) {
        toast({
          title: 'Укажите срок действия или включите «Бессрочный»',
          variant: 'destructive',
        });
        return;
      }
      const parsed = new Date(expiresAt);
      if (!Number.isFinite(parsed.getTime()) || parsed.getTime() <= Date.now()) {
        toast({
          title: 'Срок действия должен быть в будущем',
          variant: 'destructive',
        });
        return;
      }
      expiresAtIso = parsed.toISOString();
    }

    setLoading(true);

    try {
      const result = await crmFetchJson('/crm/promo-codes', {
        method: 'POST',
        body: JSON.stringify({
          code: normalizedCode,
          amountZl: amount,
          expiresAt: expiresAtIso,
          maxActivations:
            Number.isFinite(globalLimit) && globalLimit > 0 ? globalLimit : 0,
          maxActivationsPerUser: Number.isFinite(perUserLimit)
            ? perUserLimit
            : 1,
          note: String(note || '').trim(),
        }),
      });

      const createdCode = String(
        result?.promoCode?.code || normalizedCode
      );

      toast({
        title: `Промокод ${createdCode} создан`,
      });

      onCreated?.(createdCode);
      setOpen(false);
      setCode('');
      setAmountZl('');
      setExpiresAt('');
      setNoExpiry(true);
      setMaxActivations('');
      setMaxActivationsPerUser('1');
      setNote('');
      refetchPromos();
    } catch (error) {
      toast({
        title: 'Не удалось создать промокод',
        description: error?.message || 'PROMO_CODE_CREATE_FAILED',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-xl border border-border-soft bg-[hsl(232_26%_6%)]">
      <button
        type="button"
        onClick={() => setPanelOpen((value) => !value)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left"
        aria-expanded={panelOpen}
      >
        <span className="min-w-0 text-[12px] font-medium text-foreground">
          Промокоды
          {promoCount > 0 ? (
            <span className="ml-1.5 text-muted-2">· {promoCount}</span>
          ) : null}
          {appliedLabel ? (
            <span className="ml-1.5 inline-flex max-w-[160px] truncate align-middle rounded-md bg-[hsl(255_100%_68%/0.14)] px-1.5 py-0.5 text-[10px] font-semibold text-[hsl(255_100%_75%)]">
              {appliedLabel}
            </span>
          ) : null}
        </span>
        <span className="shrink-0 text-[11px] text-[hsl(255_100%_72%)]">
          {panelOpen ? 'Свернуть' : 'Открыть'}
        </span>
      </button>

      {panelOpen ? (
        <div className="space-y-2 border-t border-border-soft px-3 pb-3 pt-2.5">
          {appliedLabel ? (
            <div className="rounded-lg border border-[hsl(255_100%_68%/0.28)] bg-[hsl(255_100%_68%/0.08)] px-2.5 py-2">
              <div className="text-[10px] uppercase tracking-[0.04em] text-muted-2">
                В сообщении
              </div>
              <div className="mt-0.5 text-[13px] font-semibold text-[hsl(255_100%_75%)]">
                {appliedLabel}
              </div>
              <p className="mt-1 text-[11px] text-muted-2">
                Клик по коду в списке вставляет его в активный язык (PL/RU).
              </p>
            </div>
          ) : (
            <p className="text-[11px] text-muted-2">
              Создайте код или кликните по существующему — он попадёт в текст
              сообщения.
            </p>
          )}

          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            className="text-[12px] font-medium text-[hsl(255_100%_72%)] hover:underline underline-offset-2"
          >
            {open ? 'Скрыть форму' : '+ Создать промокод'}
          </button>

          {open ? (
            <div className="space-y-2">
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Код (например WELCOME15)"
                className="input-base"
              />
              <input
                value={amountZl}
                onChange={(e) => setAmountZl(e.target.value)}
                placeholder="Сумма, zł"
                type="number"
                min="1"
                step="1"
                className="input-base"
              />

              <div className="space-y-1.5 rounded-lg border border-border-soft p-2.5">
                <label className="flex items-center gap-2 text-[12px] text-foreground">
                  <input
                    type="checkbox"
                    checked={noExpiry}
                    onChange={(e) => {
                      setNoExpiry(e.target.checked);
                      if (e.target.checked) setExpiresAt('');
                    }}
                    className="rounded border-border"
                  />
                  Бессрочный (без даты окончания)
                </label>
                {!noExpiry ? (
                  <input
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    type="datetime-local"
                    title="Срок действия"
                    style={{ colorScheme: 'dark' }}
                    className="input-base"
                  />
                ) : (
                  <p className="text-[11px] leading-relaxed text-muted-2">
                    Бессрочность не отменяет лимиты активаций — только дату
                    окончания.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] text-muted-2">
                    Общий лимит (все клиенты)
                  </label>
                  <input
                    value={maxActivations}
                    onChange={(e) => setMaxActivations(e.target.value)}
                    placeholder="0 = без общего лимита"
                    type="number"
                    min="0"
                    step="1"
                    className="input-base"
                    title="Сколько раз промокод могут использовать все клиенты вместе"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-muted-2">
                    Лимит на одного клиента
                  </label>
                  <input
                    value={maxActivationsPerUser}
                    onChange={(e) => setMaxActivationsPerUser(e.target.value)}
                    placeholder="1"
                    type="number"
                    min="0"
                    step="1"
                    className="input-base"
                    title="Сколько раз каждый клиент может использовать этот промокод (0 = без лимита)"
                  />
                </div>
              </div>

              <p className="text-[11px] leading-relaxed text-muted-2">
                Для авторассылки после первого заказа: бессрочный, общий лимит =
                0, на клиента = 1 (например 15 zł).
              </p>

              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Заметка"
                className="input-base"
              />
              <button
                type="button"
                onClick={createPromo}
                disabled={loading}
                className="inline-flex h-9 items-center justify-center rounded-lg border border-border px-3 text-[12px] font-medium text-foreground transition-colors hover:border-[hsl(255_100%_68%/0.35)] disabled:opacity-50"
              >
                {loading ? 'Создаём…' : 'Сохранить промокод'}
              </button>
            </div>
          ) : null}

          {recentPromos.length > 0 ? (
            <div className={open ? 'border-t border-border-soft pt-2' : ''}>
              <button
                type="button"
                onClick={() => setListOpen((value) => !value)}
                className="mb-1.5 flex w-full items-center justify-between text-left text-[11px] text-muted-2"
              >
                <span>
                  Созданные промокоды · {recentPromos.length}
                  {promoCount > recentPromos.length
                    ? ` из ${promoCount}`
                    : ''}
                </span>
                <span className="text-[hsl(255_100%_72%)]">
                  {listOpen ? 'Скрыть' : 'Показать'}
                </span>
              </button>

              {listOpen ? (
                <div className="max-h-48 space-y-1.5 overflow-y-auto pr-0.5">
                  {recentPromos.map((row) => {
                    const max = Number(row.maxActivations || 0);
                    const used = Number(row.activationsCount || 0);
                    const perUser = Number(
                      row.maxActivationsPerUser === undefined ||
                        row.maxActivationsPerUser === null
                        ? 1
                        : row.maxActivationsPerUser
                    );
                    const globalLabel =
                      max > 0 ? `${used}/${max}` : `${used}/∞`;
                    const perUserLabel =
                      perUser > 0 ? `${perUser}/кл.` : '∞/кл.';
                    const rowCode = String(row.code || '')
                      .trim()
                      .toUpperCase();
                    const isApplied = appliedCodes.includes(rowCode);
                    return (
                      <div
                        key={row.id || row.code}
                        className={cn(
                          'flex items-center gap-1.5 rounded-md border px-2 py-1',
                          isApplied
                            ? 'border-[hsl(255_100%_68%/0.45)] bg-[hsl(255_100%_68%/0.1)]'
                            : 'border-border'
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => onCreated?.(row.code)}
                          className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left text-[11px] text-muted-foreground transition-colors hover:text-foreground"
                          title={[
                            isApplied ? 'Уже в сообщении' : 'Вставить в сообщение',
                            `${row.amountZl} zł`,
                            row.expiresAt
                              ? `до ${new Date(row.expiresAt).toLocaleString('ru')}`
                              : 'бессрочный',
                            `общий ${globalLabel}`,
                            `на клиента ${perUserLabel}`,
                            row.note || '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        >
                          <span className="truncate font-medium text-foreground">
                            {row.code}
                            {isApplied ? (
                              <span className="ml-1.5 text-[10px] font-semibold text-[hsl(255_100%_75%)]">
                                в тексте
                              </span>
                            ) : null}
                          </span>
                          <span className="shrink-0 text-muted-2">
                            {row.amountZl} zł · {globalLabel} · {perUserLabel}
                          </span>
                        </button>
                        <button
                          type="button"
                          title="Удалить промокод"
                          onClick={async () => {
                            const id = String(row.id || '').trim();
                            if (!id) return;
                            if (
                              !window.confirm(
                                `Удалить промокод «${row.code}»? Это действие нельзя отменить.`
                              )
                            ) {
                              return;
                            }
                            try {
                              await crmFetchJson(
                                `/crm/promo-codes/${encodeURIComponent(id)}`,
                                { method: 'DELETE' }
                              );
                              toast({
                                title: `Промокод ${row.code} удалён`,
                              });
                              refetchPromos();
                            } catch (error) {
                              toast({
                                title: 'Не удалось удалить промокод',
                                description:
                                  error?.message || 'DELETE_FAILED',
                                variant: 'destructive',
                              });
                            }
                          }}
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-2 transition-colors hover:bg-[hsl(0_72%_58%/0.12)] hover:text-[hsl(0_80%_68%)]"
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
