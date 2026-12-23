import skulifyMarkImg from '../assets/skulify-mark.png';
import skulifyLogoImg from '../assets/skulify-logo.png';

export function SkulifyMark({
  size = 36,
  logoUrl,
}: {
  size?: number;
  primaryColor?: string;
  accentColor?: string;
  logoUrl?: string | null;
  framedInDark?: boolean;
}) {
  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt="School Emblem"
        style={{ width: size, height: size }}
        className="rounded-xl object-contain bg-card p-1 shadow-sm border border-border shrink-0"
      />
    );
  }
  return (
    <img
      src={skulifyMarkImg}
      alt="Skulify"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className="object-contain shrink-0 select-none"
    />
  );
}

export function SkulifyWordmark({ height = 28, className = '' }: { height?: number; className?: string }) {
  return (
    <img
      src={skulifyLogoImg}
      alt="Skulify"
      style={{ height }}
      className={`w-auto object-contain shrink-0 select-none ${className}`}
    />
  );
}

export function SkulifyLoader({
  size = 'md',
  label,
  logoUrl,
  primaryColor = '#1985e8',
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
  const markSize = Math.round(dims * 0.54);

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
          <SkulifyMark
            size={markSize}
            primaryColor={primaryColor}
            accentColor={accentColor}
            logoUrl={logoUrl}
          />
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
