/** The 7la2 symbol. Colours come from --logo-ink and --logo-a, so it follows light and dark mode.
    Pass `variant="reversed"` for use on the dark navy panels (white + amber). */
export default function Logo({ size = 28, variant }) {
  const style = variant === 'reversed' ? { '--logo-ink': '#ffffff', '--logo-a': '#ffc445' } : undefined;
  return (
    <svg className="logo" viewBox="0 0 120 120" width={size} height={size} aria-hidden="true" focusable="false" style={style}>
      <g transform="translate(2,-2)">
        <path d="M30 36C37 27 46 28 56 30H82C54 41 34 53 34 70C34 85 48 93 58 93" fill="none" stroke="var(--logo-ink)" strokeWidth="14" strokeLinejoin="round" />
        <polygon points="57.5,86 68,86 62,100 57.5,100" fill="var(--logo-ink)" />
        <polygon points="73,86 91,86 85,100 67,100" fill="var(--logo-a)" />
      </g>
    </svg>
  );
}
