import React from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Badge from '@/components/shared/Badge';
import CrmAvatar from '@/components/shared/CrmAvatar';
import ProductThumbs from '@/components/shared/ProductThumbs';
import { DetailSkeleton } from '@/components/shared/ListSkeletons';
import { crmFetchJson } from '@/lib/crmFetch';

const statusMap = {
  done: 'done',
  cancelled: 'cancelled',
  processing: 'processing',
};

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

function formatMoney(value) {
  return `${new Intl.NumberFormat('ru-RU', {
    maximumFractionDigits: 2,
  }).format(Number(value || 0))} zł`;
}

function paymentStatusLabel(value) {
  const map = {
    unpaid: 'Не оплачен',
    checking: 'Проверка',
    awaiting: 'Ожидает оплату',
    paid: 'Оплачен',
    refunded: 'Возврат',
  };
  return map[String(value || '')] || value || '—';
}

export default function OrderDetail() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const id = String(orderId || '').trim();

  const query = useQuery({
    queryKey: ['crm-order-detail', id],
    enabled: Boolean(id),
    queryFn: () => crmFetchJson(`/crm/orders/${encodeURIComponent(id)}`),
  });

  const order = query.data?.order;

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => navigate('/sales/orders')}
        className="inline-flex h-10 items-center gap-2 rounded-2xl border border-white/8 px-3 text-[13px] text-muted-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        К заказам
      </button>

      {query.isLoading ? <DetailSkeleton /> : null}

      {query.isError ? (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-[13px] text-amber-100">
          {query.error?.message || 'Не удалось загрузить заказ'}
        </div>
      ) : null}

      {order ? (
        <>
          <div className="rounded-2xl surface-card p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="font-mono text-[12px] text-muted-2">{order.orderNo}</div>
                <div className="mt-1 font-heading text-[22px] font-semibold tracking-tight">
                  {formatMoney(order.amount)}
                </div>
                <div className="mt-1 text-[12px] text-muted-2">
                  {formatDateTime(order.date || order.createdAt)}
                </div>
              </div>
              <Badge status={statusMap[order.status] || order.status} />
            </div>
          </div>

          <div className="rounded-2xl surface-card p-4">
            <div className="text-[12px] text-muted-2">Клиент</div>
            {order.customer?.telegramId ? (
              <Link
                to={`/sales/customers/${encodeURIComponent(order.customer.telegramId)}`}
                className="mt-2 flex items-center gap-3"
              >
                <CrmAvatar
                  name={order.customer.name}
                  photoUrl={order.customer.photoUrl}
                  size="lg"
                />
                <div className="min-w-0">
                  <div className="text-[16px] font-semibold text-foreground">
                    {order.customer.name}
                  </div>
                  <div className="text-[12px] text-muted-2">
                    {order.customer.handle}
                    {order.customer.telegramId ? ` · ID ${order.customer.telegramId}` : ''}
                  </div>
                </div>
              </Link>
            ) : (
              <div className="mt-1 text-[16px] font-semibold">—</div>
            )}
            {order.customer?.username ? (
              <a
                href={`https://t.me/${encodeURIComponent(order.customer.username)}`}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-flex text-[12px] text-[hsl(255_100%_74%)]"
              >
                Написать в Telegram
              </a>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl surface-card p-3.5">
              <div className="text-[11px] text-muted-2">Оплата</div>
              <div className="mt-1 text-[14px] font-medium">{order.payment || '—'}</div>
              <div className="mt-1 text-[11px] text-muted-2">
                {paymentStatusLabel(order.paymentStatus)}
              </div>
            </div>
            <div className="rounded-2xl surface-card p-3.5">
              <div className="text-[11px] text-muted-2">Точка</div>
              <div className="mt-1 text-[14px] font-medium">{order.location || '—'}</div>
              <div className="mt-1 text-[11px] text-muted-2">{order.delivery || '—'}</div>
            </div>
          </div>

          {(order.cashbackAppliedZl > 0 || order.promoCode) ? (
            <div className="rounded-2xl surface-card p-4 text-[13px]">
              {order.cashbackAppliedZl > 0 ? (
                <div>Кэшбэк: {formatMoney(order.cashbackAppliedZl)}</div>
              ) : null}
              {order.promoCode ? (
                <div className="mt-1">
                  Промокод {order.promoCode}
                  {order.promoDiscountZl
                    ? ` · −${formatMoney(order.promoDiscountZl)}`
                    : ''}
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="rounded-2xl surface-card p-4">
            <div className="mb-3 text-[13px] font-semibold">Состав заказа</div>
            {Array.isArray(order.items) && order.items.length > 0 ? (
              <ul className="space-y-3">
                {order.items.map((item, index) => (
                  <li
                    key={`${item.productKey}-${index}`}
                    className="rounded-2xl border border-white/6 bg-black/15 p-3"
                  >
                    <div className="flex items-center gap-3">
                      <ProductThumbs
                        items={[{
                          productKey: item.productKey,
                          title: item.title,
                          image: item.image,
                        }]}
                        max={1}
                        size="lg"
                      />
                      <div className="text-[13px] font-medium">
                        {item.title || item.productKey || 'Товар'}
                      </div>
                    </div>
                    <ul className="mt-2 space-y-1">
                      {(item.flavors || []).map((flavor, flavorIndex) => (
                        <li
                          key={`${flavor.label}-${flavorIndex}`}
                          className="flex items-start justify-between gap-3 text-[12px] text-muted-foreground"
                        >
                          <span>
                            {flavor.label || 'Позиция'} × {flavor.qty}
                            {flavor.giftQty ? ` · подарок ${flavor.giftQty}` : ''}
                          </span>
                          <span className="shrink-0 tabular-nums text-foreground">
                            {formatMoney(
                              Math.max(0, flavor.qty - (flavor.giftQty || 0)) *
                                Number(flavor.unitPrice || 0)
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="text-[13px] text-muted-2">
                {order.itemsLabel || 'Нет позиций'}
              </div>
            )}
          </div>

          {(order.comment ||
            order.arrivalTime ||
            order.courierDistrict ||
            order.inpostCity ||
            order.trackingNumber) ? (
            <div className="rounded-2xl surface-card space-y-2 p-4 text-[13px]">
              {order.arrivalTime ? <div>Время: {order.arrivalTime}</div> : null}
              {order.courierDistrict ? <div>Район: {order.courierDistrict}</div> : null}
              {order.inpostCity ? <div>Город: {order.inpostCity}</div> : null}
              {order.inpostLocker ? <div>Постамат: {order.inpostLocker}</div> : null}
              {order.trackingNumber ? <div>Трек: {order.trackingNumber}</div> : null}
              {order.comment ? (
                <div className="text-muted-foreground">Комментарий: {order.comment}</div>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
