export function SkulifyMark({
  size = 36,
  primaryColor = '#2563eb',
  accentColor = '#10b981',
  logoUrl,
}: {
  size?: number;
  primaryColor?: string;
  accentColor?: string;
  logoUrl?: string | null;
}) {
  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt="School Emblem"
        style={{ width: size, height: size }}
        className="rounded-xl object-contain bg-white/95 p-1 shadow-sm border border-border"
      />
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="skulifySuperGrad" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={primaryColor} />
          <stop offset="100%" stopColor={accentColor} />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="13" fill="url(#skulifySuperGrad)" />
      <path d="M24 11L38 18L24 25L10 18L24 11Z" fill="white" fillOpacity="0.96" />
      <path
        d="M15 22.5V29.5C15 32.8 19 35.5 24 35.5C29 35.5 33 32.8 33 29.5V22.5"
        stroke="white"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="38" cy="27" r="2.2" fill="white" />
      <path d="M38 18V25.5" stroke="white" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function SkulifyLoader({
  size = 'md',
  label,
  logoUrl,
  primaryColor = '#2563eb',
  accentColor = '#10b981',
  fullscreen = false,
}: {
  size?: 'sm' | 'md' | 'lg';
  label?: string;
  logoUrl?: string | null;
  primaryColor?: string;
  accentColor?: string;
  fullscreen?: boolean;
}) {
  const dims = size === 'sm' ? 36 : size === 'lg' ? 68 : 52;
  const markSize = Math.round(dims * 0.56);

  const spinner = (
    <div className="flex flex-col items-center justify-center gap-3">
      <div className="relative flex items-center justify-center" style={{ width: dims, height: dims }}>
        <span
          className="absolute inset-0 rounded-full border-2 border-transparent animate-skulify-orbit"
          style={{ borderTopColor: primaryColor, borderRightColor: primaryColor }}
        />
        <span
          className="absolute inset-1.5 rounded-full border-2 border-transparent animate-skulify-orbit-reverse opacity-85"
          style={{ borderBottomColor: accentColor, borderLeftColor: accentColor }}
        />
        <div className="animate-skulify-pulse flex items-center justify-center">
          <SkulifyMark size={markSize} primaryColor={primaryColor} accentColor={accentColor} logoUrl={logoUrl} />
        </div>
      </div>
      {label && <p className="text-xs font-medium text-muted-foreground">{label}</p>}
    </div>
  );

  if (fullscreen) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-background">
        {spinner}
      </div>
    );
  }
  return <div className="py-10 flex items-center justify-center">{spinner}</div>;
}
