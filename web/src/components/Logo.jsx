/**
 * Ehlaqly symbol, drawn from the brand SVGs (web/public/brand).
 * The stroke and the small slash follow `currentColor`; the second slash uses --logo-accent
 * (red on light backgrounds, gold on dark ones), so one component works on every surface.
 */
export function LogoMark({ className, title }) {
  return (
    <svg className={className} viewBox="22 16 76 86" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : 'true'} focusable="false">
      <g transform="translate(2,-2)">
        <path d="M30 36C37 27 46 28 56 30H82C54 41 34 53 34 70C34 85 48 93 58 93" fill="none" stroke="currentColor" strokeWidth="14" strokeLinejoin="round" />
        <polygon points="57.5,86 68,86 62,100 57.5,100" fill="currentColor" />
        <polygon points="73,86 91,86 85,100 67,100" fill="var(--logo-accent, #CF3420)" />
      </g>
    </svg>
  );
}
