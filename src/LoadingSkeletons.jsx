import { useEffect, useState } from 'react';

/**
 * Mengembalikan true HANYA jika `isLoading` masih berlangsung setelah `delayMs` (default 1000ms).
 * Jika request selesai < 1 detik (mis. cache hit atau query cepat), skeleton tidak pernah
 * ditampilkan sehingga tidak terjadi kedipan layar (flash of loading state).
 */
export function useDelayedLoading(isLoading, delayMs = 1000) {
  const [showSkeleton, setShowSkeleton] = useState(false);

  useEffect(() => {
    if (!isLoading) {
      setShowSkeleton(false);
      return;
    }
    const timer = setTimeout(() => setShowSkeleton(true), delayMs);
    return () => clearTimeout(timer);
  }, [isLoading, delayMs]);

  return isLoading && showSkeleton;
}

/**
 * Preloader garis tipis di bagian atas layar untuk loading singkat (< 1 detik).
 */
export function TopPreloaderBar({ active }) {
  if (!active) return null;
  return (
    <div className="fixed top-0 left-0 right-0 z-[100] h-1 bg-indigo-100/60 dark:bg-slate-800/60 overflow-hidden pointer-events-none">
      <div className="h-full w-1/2 bg-gradient-to-r from-indigo-500 via-emerald-400 to-indigo-500 animate-pulse rounded-full" />
    </div>
  );
}

export function LogbookCardsSkeleton({ count = 3 }) {
  return (
    <div className="space-y-4">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={`sk-lb-${i}`}
          className="bg-white dark:bg-slate-800 p-5 rounded-[2rem] border border-slate-100 dark:border-slate-700 animate-pulse"
        >
          <div className="flex gap-4">
            <div className="bg-slate-100 dark:bg-slate-700 w-14 h-14 rounded-2xl shrink-0" />
            <div className="flex-1 min-w-0 flex flex-col justify-center gap-2">
              <div className="h-4 bg-slate-100 dark:bg-slate-700 rounded-lg w-2/3" />
              <div className="h-3 bg-slate-100 dark:bg-slate-700 rounded-lg w-1/2" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 pb-24 animate-pulse">
      <div className="bg-slate-900 dark:bg-slate-950 px-6 pt-10 pb-20 rounded-b-[2.5rem]">
        <div className="max-w-5xl mx-auto flex justify-between items-center">
          <div className="space-y-2">
            <div className="h-3 w-24 bg-white/15 rounded-lg" />
            <div className="h-7 w-48 bg-white/20 rounded-xl" />
          </div>
          <div className="flex gap-2">
            <div className="w-10 h-10 bg-white/10 rounded-2xl" />
            <div className="w-10 h-10 bg-white/10 rounded-2xl" />
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 -mt-12 space-y-6">
        <div className="bg-white dark:bg-slate-800 p-6 rounded-[2rem] border border-slate-100 dark:border-slate-700 shadow-sm space-y-4">
          <div className="h-4 w-40 bg-slate-100 dark:bg-slate-700 rounded-lg" />
          <div className="h-3 w-full bg-slate-100 dark:bg-slate-700 rounded-full" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-20 bg-slate-100 dark:bg-slate-700/60 rounded-2xl" />
            ))}
          </div>
        </div>
        <LogbookCardsSkeleton count={3} />
      </div>
    </div>
  );
}

export function ReviewerQueueSkeleton() {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 animate-pulse">
      <div className="bg-slate-900 px-6 pt-8 pb-8">
        <div className="max-w-7xl mx-auto flex justify-between items-center">
          <div className="space-y-2">
            <div className="h-3 w-28 bg-white/15 rounded-lg" />
            <div className="h-7 w-56 bg-white/20 rounded-xl" />
          </div>
          <div className="w-24 h-9 bg-white/10 rounded-xl" />
        </div>
      </div>
      <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 bg-white dark:bg-slate-800 rounded-2xl border border-slate-100 dark:border-slate-700" />
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-44 bg-white dark:bg-slate-800 rounded-3xl border border-slate-100 dark:border-slate-700 p-5 space-y-3">
              <div className="h-4 w-2/3 bg-slate-100 dark:bg-slate-700 rounded-lg" />
              <div className="h-3 w-1/2 bg-slate-100 dark:bg-slate-700 rounded-lg" />
              <div className="h-2.5 w-full bg-slate-100 dark:bg-slate-700 rounded-full mt-4" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AdminFakultasSkeleton() {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 animate-pulse">
      <div className="bg-slate-900 px-6 pt-8 pb-8">
        <div className="max-w-7xl mx-auto flex justify-between items-center">
          <div className="space-y-2">
            <div className="h-3 w-32 bg-white/15 rounded-lg" />
            <div className="h-7 w-52 bg-white/20 rounded-xl" />
          </div>
          <div className="flex gap-2">
            <div className="w-10 h-10 bg-white/10 rounded-2xl" />
            <div className="w-10 h-10 bg-white/10 rounded-2xl" />
          </div>
        </div>
      </div>
      <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 bg-white dark:bg-slate-800 rounded-2xl border border-slate-100 dark:border-slate-700" />
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-40 bg-white dark:bg-slate-800 rounded-3xl border border-slate-100 dark:border-slate-700 p-5 space-y-3">
              <div className="h-4 w-3/4 bg-slate-100 dark:bg-slate-700 rounded-lg" />
              <div className="h-3 w-1/2 bg-slate-100 dark:bg-slate-700 rounded-lg" />
              <div className="h-2.5 w-full bg-slate-100 dark:bg-slate-700 rounded-full mt-4" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function DetailModalSkeleton() {
  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6 animate-pulse">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-20 bg-white dark:bg-slate-800 rounded-2xl border border-slate-100 dark:border-slate-700" />
        ))}
      </div>
      <LogbookCardsSkeleton count={3} />
    </div>
  );
}

export function SuperAdminRingkasanSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-24 bg-white dark:bg-slate-800 rounded-2xl border border-slate-100 dark:border-slate-700" />
        ))}
      </div>
      {[0, 1].map((i) => (
        <div key={i} className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-100 dark:border-slate-700 p-5 space-y-3">
          <div className="h-4 w-44 bg-slate-100 dark:bg-slate-700 rounded-lg" />
          <div className="h-10 w-full bg-slate-100 dark:bg-slate-700/60 rounded-xl" />
          <div className="h-10 w-full bg-slate-100 dark:bg-slate-700/60 rounded-xl" />
          <div className="h-10 w-full bg-slate-100 dark:bg-slate-700/60 rounded-xl" />
        </div>
      ))}
    </div>
  );
}

export function SuperAdminTableSkeleton({ rows = 5 }) {
  return (
    <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-100 dark:border-slate-700 p-5 space-y-3 animate-pulse">
      <div className="h-5 w-40 bg-slate-100 dark:bg-slate-700 rounded-lg" />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-14 w-full bg-slate-100 dark:bg-slate-700/60 rounded-xl" />
      ))}
    </div>
  );
}
