import { useTenant } from '../../context/TenantContext';

interface SkulifyLogoProps {
    size?: number;
    showWordmark?: boolean;
    subtitle?: string;
    className?: string;
    preferSchoolLogo?: boolean;
}

export function SkulifyMark({ size = 36, className = '' }: { size?: number; className?: string }) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 64 64"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className={`shrink-0 ${className}`}
            aria-hidden="true"
        >
            <defs>
                <linearGradient id="skulifyCrestGrad" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#2563eb" />
                    <stop offset="100%" stopColor="#10b981" />
                </linearGradient>
            </defs>
            <rect x="4" y="4" width="56" height="56" rx="16" fill="url(#skulifyCrestGrad)" />
            <path d="M32 16L15 24.5L32 33L49 24.5L32 16Z" fill="#ffffff" />
            <path
                d="M21 29.5V39.5C21 43.2 26 47 32 47C38 47 43 43.2 43 39.5V29.5L32 35L21 29.5Z"
                fill="#ffffff"
                fillOpacity="0.92"
            />
            <circle cx="48.5" cy="36.5" r="3" fill="#ffffff" />
        </svg>
    );
}

export default function SkulifyLogo({
    size = 36,
    showWordmark = true,
    subtitle,
    className = '',
    preferSchoolLogo = true,
}: SkulifyLogoProps) {
    const { tenant } = useTenant();
    const customLogo = preferSchoolLogo ? tenant.logoUrl : null;

    return (
        <div className={`inline-flex items-center gap-2.5 min-w-0 max-w-full ${className}`}>
            {customLogo ? (
                <img
                    src={customLogo}
                    alt={`${tenant.name} logo`}
                    style={{ width: size, height: size }}
                    className="rounded-xl object-contain shrink-0 bg-card border border-border p-0.5"
                />
            ) : (
                <SkulifyMark size={size} />
            )}
            {showWordmark && (
                <div className="min-w-0 text-left">
                    <div className="flex items-center gap-1.5">
                        <span className="font-display font-bold text-base leading-tight tracking-tight text-foreground truncate">
                            Skulify
                        </span>
                        <span className="hidden sm:inline-flex text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-primary/10 text-primary">
                            Portal
                        </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground truncate leading-tight">
                        {subtitle ?? tenant.name}
                    </p>
                </div>
            )}
        </div>
    );
}
