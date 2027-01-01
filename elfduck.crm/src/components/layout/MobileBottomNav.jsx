import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { LayoutDashboard, Menu, ShoppingCart, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { isMiniAppSession, useCrmSession } from '@/lib/crmMiniApp';

const tabs = [
  { to: '/', label: 'Дашборд', icon: LayoutDashboard, end: true },
  { to: '/sales/orders', label: 'Заказы', icon: ShoppingCart },
  { to: '/sales/customers', label: 'Клиенты', icon: Users },
];

function isTabActive(pathname, tab) {
  if (tab.end) return pathname === tab.to;
  return pathname === tab.to || pathname.startsWith(`${tab.to}/`);
}

export default function MobileBottomNav({ onMenu }) {
  const { data: session } = useCrmSession();
  const miniApp = isMiniAppSession(session);
  const { pathname } = useLocation();

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-white/5 bg-[hsl(232_28%_6%/0.92)] px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-xl lg:hidden">
      <div className={cn('mx-auto grid max-w-lg gap-1', miniApp ? 'grid-cols-3' : 'grid-cols-4')}>
        {tabs.map((tab) => {
          const active = isTabActive(pathname, tab);
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.end}
              className={cn(
                'flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-2xl px-2 text-[11px] font-medium transition-all duration-200 active:scale-[0.98]',
                active
                  ? 'bg-[hsl(255_100%_68%/0.14)] text-foreground shadow-[inset_0_0_0_1px_hsl(255_100%_68%/0.22)]'
                  : 'text-muted-foreground'
              )}
            >
              <tab.icon className={cn('h-5 w-5', active ? 'text-[hsl(255_100%_74%)]' : 'text-muted-2')} />
              <span>{tab.label}</span>
            </NavLink>
          );
        })}

        {!miniApp ? (
          <button
            type="button"
            onClick={onMenu}
            className="flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-2xl px-2 text-[11px] font-medium text-muted-foreground transition-all duration-200 active:scale-[0.98]"
          >
            <Menu className="h-5 w-5 text-muted-2" />
            <span>Меню</span>
          </button>
        ) : null}
      </div>
    </nav>
  );
}
