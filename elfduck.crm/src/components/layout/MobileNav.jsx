import React from 'react';
import { NavLink } from 'react-router-dom';
import { X } from 'lucide-react';
import { useCrmNavGroups, useCrmSession } from '@/lib/crmMiniApp';
import { cn } from '@/lib/utils';
import { BRAND_LOGO_URL } from '@/lib/productImages';

export default function MobileNav({ open, onClose }) {
  const groups = useCrmNavGroups();
  const { data: session } = useCrmSession();
  const profileTitle = session?.labels?.length
    ? session.labels.join(', ')
    : 'Основатель';
  const profileRole = session?.pointScoped ? 'Точка' : 'Менеджер';

  return (
    <div className={cn('fixed inset-0 z-50 lg:hidden', open ? 'pointer-events-auto' : 'pointer-events-none')}>
      <div
        onClick={onClose}
        className={cn('absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity duration-300', open ? 'opacity-100' : 'opacity-0')}
      />
      <aside
        className={cn(
          'absolute left-0 top-0 flex h-full w-[280px] max-w-[85vw] flex-col border-r border-border bg-[hsl(232_28%_5%)] transition-transform duration-300',
          open ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        {/* Logo + close */}
        <div className="flex items-center justify-between px-5 py-5">
          <div className="flex items-center gap-2.5">
<div className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg">

  <img

    src={BRAND_LOGO_URL}

    alt="ElfDuck"

    className="h-full w-full object-cover"

  />

</div>
            <div className="font-heading text-[16px] font-semibold tracking-tight text-foreground">ELFDUCK</div>
          </div>
          <button
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:text-foreground"
            aria-label="Закрыть меню"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto scrollbar-thin px-3 pb-4">
          {groups.map((g) => (
            <div key={g.label} className="mb-5">
              <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-2">{g.label}</div>
              <div className="space-y-0.5">
                {g.items.map((it) =>
                  it.external && it.href ? (
                    <a
                      key={it.href}
                      href={it.href}
                      target="_blank"
                      rel="noreferrer"
                      onClick={onClose}
                      className="group flex min-h-[44px] items-center gap-3 rounded-lg px-3 py-2 text-[14px] text-muted-foreground transition-all hover:bg-[hsl(234_22%_11%/0.5)] hover:text-foreground"
                    >
                      <it.icon className="h-4 w-4 shrink-0 text-muted-2 group-hover:text-muted-foreground" />
                      <span className="font-medium">{it.label}</span>
                    </a>
                  ) : (
                    <NavLink
                      key={it.to}
                      to={it.to}
                      end={it.end}
                      onClick={onClose}
                      className={({ isActive }) =>
                        cn(
                          'group flex min-h-[44px] items-center gap-3 rounded-lg px-3 py-2 text-[14px] transition-all',
                          isActive
                            ? 'bg-[hsl(255_100%_68%/0.1)] text-foreground shadow-[inset_0_0_0_1px_hsl(255_100%_68%/0.18)]'
                            : 'text-muted-foreground hover:bg-[hsl(234_22%_11%/0.5)] hover:text-foreground'
                        )
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <it.icon className={cn('h-4 w-4 shrink-0', isActive ? 'text-[hsl(255_100%_72%)]' : 'text-muted-2 group-hover:text-muted-foreground')} />
                          <span className="font-medium">{it.label}</span>
                          {isActive && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[hsl(255_100%_72%)]" />}
                        </>
                      )}
                    </NavLink>
                  )
                )}
              </div>
            </div>
          ))}
        </nav>

        {/* Profile */}
        <div className="border-t border-border p-3">
          <div className="flex min-h-[44px] items-center gap-3 rounded-lg px-2 py-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[hsl(234_22%_18%)] to-[hsl(234_22%_12%)] text-[12px] font-semibold text-foreground">
              ED
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-medium text-foreground">{profileTitle}</div>
              <div className="truncate text-[11px] text-muted-2">{profileRole}</div>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}