/**
 * The RevPlan icon: three lines of notes with the middle one highlighted in lime.
 * Matches public/favicon.svg. Sized with `className` (e.g. "size-7").
 */
export function LogoMark({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="96 140 320 232" className={`shrink-0 ${className}`} aria-hidden="true">
      <path d="M118 226 L 402 212 L 396 298 L 124 306 Z" fill="var(--color-primary)" />
      <path d="M140 168 H 372" stroke="var(--color-foreground)" strokeWidth="26" strokeLinecap="round" />
      <path d="M140 258 H 344" stroke="var(--color-background)" strokeWidth="26" strokeLinecap="round" />
      <path d="M140 348 H 300" stroke="var(--color-foreground)" strokeWidth="26" strokeLinecap="round" />
    </svg>
  );
}

/**
 * RevPlan logo: the icon plus the wordmark ("rev" in white, "plan" in lime, Space Grotesk).
 * `className` sizes the text (e.g. "text-xl"); the icon scales with it.
 */
export function Logo({ className = "text-[22px]" }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-[0.35em] font-[family-name:var(--font-display)] font-bold leading-none tracking-[-0.03em] text-foreground ${className}`}
      aria-label="RevPlan"
      role="img"
    >
      <LogoMark className="h-[1.05em] w-auto" />
      <span>
        rev<span className="text-primary">plan</span>
      </span>
    </span>
  );
}

/** Same logo for headers and other dark panels. */
export function LogoOnDark({ className = "text-[19px]" }: { className?: string }) {
  return <Logo className={className} />;
}
