'use client';

import { Layers } from 'lucide-react';

export function ArchitectureView() {
  return (
    <section
      aria-label="System architecture"
      className="flex flex-1 items-center justify-center bg-[var(--bg-canvas)] p-6"
    >
      <div className="eaves-panel max-w-lg rounded-md p-6">
        <div className="flex items-center gap-2 text-[var(--text-primary)]">
          <Layers aria-hidden="true" className="h-4 w-4" />
          <h1 className="text-base font-semibold tracking-tight">
            Architecture
          </h1>
        </div>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          Deterministic solar geometry, shadow projection, and A* routing
          pipeline diagram and building-height transparency notes will be
          expanded in Phase 5.
        </p>
      </div>
    </section>
  );
}
