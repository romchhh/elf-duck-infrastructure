import React, { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { resolveTelegramPhotoUrl } from '@/lib/crmMedia';

function initialsFromName(name) {
  return String(name || '—')
    .split(' ')
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('');
}

export default function CrmAvatar({
  name,
  photoUrl,
  size = 'md',
  className = '',
}) {
  const src = resolveTelegramPhotoUrl(photoUrl);
  const [status, setStatus] = useState(src ? 'loading' : 'empty');

  useEffect(() => {
    setStatus(src ? 'loading' : 'empty');
  }, [src]);

  const box =
    size === 'lg'
      ? 'h-14 w-14 text-[16px]'
      : size === 'sm'
        ? 'h-8 w-8 text-[11px]'
        : 'h-10 w-10 text-[12px]';

  return (
    <div
      className={cn(
        'relative shrink-0 overflow-hidden rounded-full bg-gradient-to-br from-[hsl(234_22%_18%)] to-[hsl(234_22%_10%)]',
        box,
        className
      )}
    >
      {status !== 'ready' ? (
        <div className="absolute inset-0 flex items-center justify-center font-semibold text-foreground">
          {status === 'loading' ? (
            <span className="absolute inset-0 animate-pulse bg-white/10" />
          ) : null}
          <span className={status === 'loading' ? 'opacity-0' : ''}>
            {initialsFromName(name)}
          </span>
        </div>
      ) : null}
      {src ? (
        <img
          src={src}
          alt=""
          className={cn(
            'h-full w-full object-cover transition-opacity duration-200',
            status === 'ready' ? 'opacity-100' : 'opacity-0'
          )}
          referrerPolicy="no-referrer"
          onLoad={() => setStatus('ready')}
          onError={() => setStatus('empty')}
        />
      ) : null}
    </div>
  );
}
