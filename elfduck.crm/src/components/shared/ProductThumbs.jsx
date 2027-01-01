import React, { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { resolveCrmAssetUrl } from '@/lib/crmMedia';

function Thumb({ item, size }) {
  const src = resolveCrmAssetUrl(item?.image, item?.productKey);
  const [status, setStatus] = useState(src ? 'loading' : 'empty');

  useEffect(() => {
    setStatus(src ? 'loading' : 'empty');
  }, [src]);

  const box = size === 'lg' ? 'h-14 w-14 rounded-2xl' : 'h-9 w-9 rounded-xl';

  return (
    <div
      className={cn(
        'relative overflow-hidden border border-white/8 bg-[hsl(234_22%_12%)]',
        box
      )}
      title={item?.title || ''}
    >
      {status !== 'ready' ? (
        <span className="absolute inset-0 animate-pulse bg-white/10" />
      ) : null}
      {src ? (
        <img
          src={src}
          alt=""
          className={cn(
            'h-full w-full object-cover transition-opacity duration-200',
            status === 'ready' ? 'opacity-100' : 'opacity-0'
          )}
          onLoad={() => setStatus('ready')}
          onError={() => setStatus('empty')}
        />
      ) : null}
    </div>
  );
}

export default function ProductThumbs({
  items = [],
  max = 3,
  size = 'sm',
  className = '',
}) {
  const list = Array.isArray(items) ? items.filter(Boolean) : [];
  if (!list.length) return null;

  const visible = list.slice(0, max);
  const extra = list.length - visible.length;

  return (
    <div className={cn('flex items-center', className)}>
      {visible.map((item, index) => (
        <div
          key={`${item.productKey || item.image || index}`}
          className={index === 0 ? '' : '-ml-2'}
        >
          <Thumb item={item} size={size} />
        </div>
      ))}
      {extra > 0 ? (
        <div className="-ml-2 flex h-9 min-w-9 items-center justify-center rounded-xl border border-white/8 bg-[hsl(232_26%_8%)] px-1.5 text-[11px] font-medium text-muted-foreground">
          +{extra}
        </div>
      ) : null}
    </div>
  );
}
