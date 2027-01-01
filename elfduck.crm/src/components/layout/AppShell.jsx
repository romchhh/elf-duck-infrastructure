import React, { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import TopHeader from './TopHeader';
import MobileNav from './MobileNav';
import MobileBottomNav from './MobileBottomNav';

const meta = {
  '/': { title: 'Дашборд', subtitle: 'Обзор бизнеса ElfDuck за период' },
  '/sales/orders': { title: 'Заказы', subtitle: 'Операционная таблица заказов' },
  '/sales/customers': { title: 'Клиенты', subtitle: 'База клиентов и сегментация' },
  '/sales/reviews': {
    title: 'Отзывы',
    subtitle: 'Отзывы клиентов и проверка истории покупок',
  },
  '/sales/leads': { title: 'Лиды', subtitle: 'Воронка продаж' },
  '/catalog': { title: 'Каталог', subtitle: 'Карточки товаров и категорий с превью' },
  '/marketing/partners': { title: 'Партнёры', subtitle: 'Партнёрская программа' },
  '/marketing/cashback': { title: 'Кэшбэк', subtitle: 'Программа лояльности' },
  '/marketing/promo-codes': {
    title: 'Промокоды',
    subtitle: 'Статистика и управление промокодами',
  },
  '/marketing/giveaway': {
    title: 'Розыгрыш 4 000 zł',
    subtitle: 'Участники, итоги, начисление и уведомления',
  },
  '/marketing/push': { title: 'Push-рассылки', subtitle: 'Создание и аналитика кампаний' },
  '/analytics/products': { title: 'Аналитика товаров', subtitle: 'Выручка и динамика продаж (не каталог)' },
  '/analytics/locations': { title: 'Точки', subtitle: 'Сравнение точек продаж' },
};

export default function AppShell() {
  const loc = useLocation();
  const customerCard = loc.pathname.startsWith('/sales/customers/');
  const orderCard = loc.pathname.startsWith('/sales/orders/');
  const m = customerCard
    ? { title: 'Клиент', subtitle: 'Карточка и история заказов' }
    : orderCard
      ? { title: 'Заказ', subtitle: 'Состав, оплата и клиент' }
      : meta[loc.pathname] || { title: 'ElfDuck', subtitle: '' };
  const [navOpen, setNavOpen] = useState(false);

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden">
      <Sidebar />
      <MobileNav open={navOpen} onClose={() => setNavOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopHeader title={m.title} subtitle={m.subtitle} onMenu={() => setNavOpen(true)} />
        <main className="flex-1 overflow-y-auto overflow-x-hidden scrollbar-thin px-3 py-3 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:px-6 lg:px-7 lg:py-6 lg:pb-6">
          <div className="min-w-0">
            <Outlet />
          </div>
        </main>
        <MobileBottomNav onMenu={() => setNavOpen(true)} />
      </div>
    </div>
  );
}
