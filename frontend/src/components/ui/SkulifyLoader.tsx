import { useTenant } from '../../context/TenantContext';
import { SkulifyMark } from './SkulifyLogo';

interface SkulifyLoaderProps {
    size?: 'xs' | 'sm' | 'md' | 'lg';
    variant?: 'inline' | 'section' | 'fullscreen';
    label?: string;
    className?: string;
}

const SIZE_MAP = {
    xs: { box: 18, emblem: 10, ring: 'border-[1.5px]' },
    sm: { box: 36, emblem: 18, ring: 'border-2' },
    md: { box: 56, emblem: 28, ring: 'border-[2.5px]' },
    lg: { box: 72, emblem: 36, ring: 'border-[3px]' },
};

export default function SkulifyLoader({
    size = 'md',
    variant = 'section',
    label,
    className = '',
}: SkulifyLoaderProps) {
    const { tenant } = useTenant();
    const dims = SIZE_MAP[size];
    const customEmblem = tenant.spinnerLogoUrl || tenant.logoUrl;

    const spinner = (
        <div
            className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
            style={{ width: dims.box, height: dims.box }}
            role="status"
            aria-label={label || 'Loading'}
        >
            {/* Outer Royal Blue arc */}
            <span
                className={`absolute inset-0 rounded-full ${dims.ring} border-primary/15 border-t-primary animate-skulify-orbit`}
            />
            {/* Inner counter-rotating Emerald arc (for sm+) */}
            {size !== 'xs' && (
                <span
                    className="absolute inset-1 rounded-full border-[1.5px] border-success/15 border-b-success animate-skulify-orbit-reverse"
                />
            )}
            {/* Center Skulify / School emblem */}
            <span className="relative z-10 flex items-center justify-center animate-skulify-emblem">
                {customEmblem ? (
                    <img
                        src={customEmblem}
                        alt=""
                        style={{ width: dims.emblem, height: dims.emblem }}
                        className="rounded-md object-contain"
                    />
                ) : (
                    <SkulifyMark size={dims.emblem} framedInDark={false} />
                )}
            </span>
        </div>
    );

    if (variant === 'inline') {
        return (
            <span className="inline-flex items-center gap-2">
                {spinner}
                {label && <span className="text-xs font-medium text-muted-foreground">{label}</span>}
            </span>
        );
    }

    if (variant === 'fullscreen') {
        return (
            <div className="fixed inset-0 z-[120] bg-background/95 backdrop-blur-sm flex flex-col items-center justify-center gap-4 p-6">
                {spinner}
                <div className="text-center">
                    <p className="font-display font-bold text-base text-foreground">{tenant.platformName}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{label || `Preparing ${tenant.name}...`}</p>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-[45vh] w-full flex flex-col items-center justify-center gap-3 py-10">
            {spinner}
            {label && <p className="text-xs font-medium text-muted-foreground">{label}</p>}
        </div>
    );
}
