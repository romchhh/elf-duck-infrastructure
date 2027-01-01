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
        className={cn('absolute inset-0 bg-black/65 backdrop-blur-sm transition-opacity duration-300', open ? 'opacity-100' : 'opacity-0')}
      />
      <aside
        className={cn(
          'absolute inset-x-0 bottom-0 flex max-h-[86dvh] flex-col rounded-t-[28px] border border-white/8 bg-[hsl(232_28%_6%)] pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-20px_60px_-24px_rgba(0,0,0,0.8)] transition-transform duration-300',
          open ? 'translate-y-0' : 'translate-y-full'
        )}
      >
        <div className="mx-auto mt-2 h-1.5 w-12 rounded-full bg-white/15" />
        <div className="flex items-center justify-between px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-2xl">
              <img
                src={BRAND_LOGO_URL}
                alt="ElfDuck"
                className="h-full w-full object-cover"
              />
            </div>
            <div>
              <div className="font-heading text-[16px] font-semibold tracking-tight text-foreground">ELFDUCK</div>
              <div className="text-[11px] text-muted-2">{profileRole} · {profileTitle}</div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-white/8 text-muted-foreground transition-colors hover:text-foreground"
            aria-label="Закрыть меню"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto scrollbar-thin px-4 pb-4">
          {groups.map((g) => (
            <div key={g.label} className="mb-4">
              <div className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-2">{g.label}</div>
              <div className="grid grid-cols-2 gap-2">
                {g.items.map((it) =>
                  it.external && it.href ? (
                    <a
                      key={it.href}
                      href={it.href}
                      target="_blank"
                      rel="noreferrer"
                      onClick={onClose}
                      className="flex min-h-[56px] items-center gap-3 rounded-2xl border border-white/6 bg-white/[0.03] px-3 py-2 text-[13px] text-muted-foreground"
                    >
                      <it.icon className="h-4 w-4 shrink-0 text-muted-2" />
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
                          'flex min-h-[56px] items-center gap-3 rounded-2xl border px-3 py-2 text-[13px] transition-all',
                          isActive
                            ? 'border-[hsl(255_100%_68%/0.28)] bg-[hsl(255_100%_68%/0.12)] text-foreground'
                            : 'border-white/6 bg-white/[0.03] text-muted-foreground'
                        )
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <it.icon className={cn('h-4 w-4 shrink-0', isActive ? 'text-[hsl(255_100%_74%)]' : 'text-muted-2')} />
                          <span className="font-medium">{it.label}</span>
                        </>
                      )}
                    </NavLink>
                  )
                )}
              </div>
            </div>
          ))}
        </nav>
      </aside>
    </div>
  );
}
