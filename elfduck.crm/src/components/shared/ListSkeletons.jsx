import React from 'react';

export function CustomerListSkeleton() {
  return (
    <>
      <div className="space-y-2.5 p-2 md:hidden">
        {[0, 1, 2, 3].map((key) => (
          <div
            key={key}
            className="rounded-2xl border border-white/6 bg-white/[0.03] p-3.5"
          >
            <div className="flex items-center gap-2">
              <div className="h-7 w-7 animate-pulse rounded-md bg-white/10" />
              <div className="h-10 w-10 animate-pulse rounded-full bg-white/10" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="h-3 w-2/3 animate-pulse rounded bg-white/10" />
                <div className="h-2.5 w-1/3 animate-pulse rounded bg-white/8" />
              </div>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <div className="h-8 animate-pulse rounded-lg bg-white/8" />
              <div className="h-8 animate-pulse rounded-lg bg-white/8" />
              <div className="h-8 animate-pulse rounded-lg bg-white/8" />
            </div>
          </div>
        ))}
      </div>
      <div className="hidden space-y-2 p-3 md:block">
        {[0, 1, 2, 3, 4, 5].map((key) => (
          <div key={key} className="flex items-center gap-3 px-2 py-2">
            <div className="h-8 w-8 animate-pulse rounded-full bg-white/10" />
            <div className="h-3 flex-1 animate-pulse rounded bg-white/10" />
            <div className="h-3 w-16 animate-pulse rounded bg-white/8" />
            <div className="h-3 w-16 animate-pulse rounded bg-white/8" />
          </div>
        ))}
      </div>
    </>
  );
}

export function OrderListSkeleton() {
  return (
    <>
      <div className="space-y-2.5 p-2 md:hidden">
        {[0, 1, 2, 3].map((key) => (
          <div
            key={key}
            className="rounded-2xl border border-white/6 bg-white/[0.03] p-3.5"
          >
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 animate-pulse rounded-full bg-white/10" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="h-2.5 w-20 animate-pulse rounded bg-white/8" />
                <div className="h-3 w-2/3 animate-pulse rounded bg-white/10" />
                <div className="h-2.5 w-1/2 animate-pulse rounded bg-white/8" />
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              <div className="h-9 w-9 animate-pulse rounded-xl bg-white/10" />
              <div className="h-9 w-9 animate-pulse rounded-xl bg-white/10" />
              <div className="h-9 w-9 animate-pulse rounded-xl bg-white/8" />
            </div>
          </div>
        ))}
      </div>
      <div className="hidden space-y-2 p-3 md:block">
        {[0, 1, 2, 3, 4, 5].map((key) => (
          <div key={key} className="flex items-center gap-3 px-2 py-2">
            <div className="h-8 w-8 animate-pulse rounded-full bg-white/10" />
            <div className="h-3 w-28 animate-pulse rounded bg-white/10" />
            <div className="flex gap-1">
              <div className="h-8 w-8 animate-pulse rounded-lg bg-white/10" />
              <div className="h-8 w-8 animate-pulse rounded-lg bg-white/8" />
            </div>
            <div className="h-3 flex-1 animate-pulse rounded bg-white/8" />
          </div>
        ))}
      </div>
    </>
  );
}

export function DetailSkeleton() {
  return (
    <div className="space-y-4">
      <div className="rounded-2xl surface-card p-4">
        <div className="h-3 w-24 animate-pulse rounded bg-white/10" />
        <div className="mt-3 h-7 w-28 animate-pulse rounded bg-white/10" />
        <div className="mt-2 h-3 w-36 animate-pulse rounded bg-white/8" />
      </div>
      <div className="rounded-2xl surface-card flex items-center gap-3 p-4">
        <div className="h-14 w-14 animate-pulse rounded-full bg-white/10" />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="h-4 w-40 animate-pulse rounded bg-white/10" />
          <div className="h-3 w-28 animate-pulse rounded bg-white/8" />
        </div>
      </div>
      <div className="rounded-2xl surface-card space-y-3 p-4">
        {[0, 1].map((key) => (
          <div key={key} className="flex items-center gap-3">
            <div className="h-14 w-14 animate-pulse rounded-2xl bg-white/10" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-3 w-2/3 animate-pulse rounded bg-white/10" />
              <div className="h-3 w-1/3 animate-pulse rounded bg-white/8" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
