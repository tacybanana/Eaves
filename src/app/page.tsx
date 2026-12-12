export default function Home() {
  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="flex h-12 shrink-0 items-center border-b border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] px-4">
        <span className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
          Eaves
        </span>
      </header>
      <main
        aria-label="Map workspace"
        className="relative flex-1 w-full bg-[var(--bg-canvas)]"
      />
    </div>
  );
}
