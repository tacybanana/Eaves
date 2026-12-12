'use client';

import { BarChart3 } from 'lucide-react';

export function BenchmarkView() {
  return (
    <section
      aria-label="Benchmark and validation"
      className="flex flex-1 items-center justify-center bg-[var(--bg-canvas)] p-6"
    >
      <div className="eaves-panel max-w-lg rounded-md p-6">
        <div className="flex items-center gap-2 text-[var(--text-primary)]">
          <BarChart3 aria-hidden="true" className="h-4 w-4" />
          <h1 className="text-base font-semibold tracking-tight">
            Benchmark &amp; Validation
          </h1>
        </div>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          Cross-city latency and shade-gain benchmark table across Singapore CBD,
          Tokyo Shinjuku, and Manhattan Midtown will be populated in Phase 5.
        </p>
      </div>
    </section>
  );
}
