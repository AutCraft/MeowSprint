import React from 'react';

export default function TabSkeletonLoader({ tab = 'schedule' }) {
  return (
    <div className="space-y-6 animate-pulse">
      {/* Top Stat Cards Skeleton */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="p-4 sm:p-5 rounded-md bg-canvas border border-hairline shadow-level-2 space-y-2.5"
          >
            <div className="h-3 w-24 bg-hairline-strong/40 rounded-xs" />
            <div className="h-7 w-16 bg-hairline-strong/50 rounded-xs" />
            <div className="h-2.5 w-32 bg-hairline-strong/30 rounded-xs" />
          </div>
        ))}
      </div>

      {/* Main Content Skeleton */}
      <div className="p-5 sm:p-6 rounded-md bg-canvas border border-hairline shadow-level-2 space-y-4">
        {/* Header Bar */}
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-hairline">
          <div className="space-y-1.5 flex-1">
            <div className="h-3 w-32 bg-hairline-strong/40 rounded-xs" />
            <div className="h-5 w-64 bg-hairline-strong/50 rounded-xs" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-8 w-24 bg-hairline-strong/30 rounded-sm" />
            <div className="h-8 w-20 bg-hairline-strong/30 rounded-sm" />
          </div>
        </div>

        {/* Rows Skeleton */}
        <div className="space-y-3 pt-2">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="h-12 w-full bg-canvas-soft border border-hairline rounded-sm flex items-center px-4 justify-between"
            >
              <div className="flex items-center gap-3">
                <div className="w-6 h-6 rounded-full bg-hairline-strong/40" />
                <div className="h-3.5 w-36 bg-hairline-strong/40 rounded-xs" />
              </div>
              <div className="flex items-center gap-2">
                <div className="h-4 w-12 bg-hairline-strong/30 rounded-xs" />
                <div className="h-4 w-16 bg-hairline-strong/30 rounded-xs" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
