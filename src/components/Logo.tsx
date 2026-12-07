/**
 * The RevPlan icon in its rounded box: three lines of notes with the middle one highlighted
 * in lime. Matches public/favicon.svg. Sized with `className` (e.g. "size-9").
 */
export function LogoMark({ className = "size-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" className={`shrink-0 ${className}`} aria-hidden="true">
      <rect width="512" height="512" rx="112" fill="var(--color-card)" />
      <rect
        x="6"
        y="6"
        width="500"
        height="500"
        rx="106"
        fill="none"
        stroke="var(--color-border)"
        strokeWidth="12"
      />
      <path d="M118 226 L 402 212 L 396 298 L 124 306 Z" fill="var(--color-primary)" />
      <path d="M140 168 H 372" stroke="var(--color-foreground)" strokeWidth="26" strokeLinecap="round" />
      <path d="M140 258 H 344" stroke="var(--color-card)" strokeWidth="26" strokeLinecap="round" />
      <path d="M140 348 H 300" stroke="var(--color-foreground)" strokeWidth="26" strokeLinecap="round" />
    </svg>
  );
}

/**
 * RevPlan logo: the boxed icon to the left of the wordmark ("rev" in white, "plan" in lime, Space Grotesk).
 * `className` sizes the text (e.g. "text-xl"); the icon scales with it.
 */
export function Logo({ className = "text-[22px]" }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-[0.4em] font-[family-name:var(--font-display)] font-bold leading-none tracking-[-0.03em] text-foreground ${className}`}
      aria-label="RevPlan"
      role="img"
    >
      <LogoMark className="size-[1.6em]" />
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
