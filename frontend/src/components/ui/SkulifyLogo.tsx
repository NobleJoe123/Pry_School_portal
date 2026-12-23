import { useTenant } from '../../context/TenantContext';
import skulifyLogoImg from '../../assets/skulify-logo.png';
import skulifyMarkImg from '../../assets/skulify-mark.png';

interface SkulifyLogoProps {
    size?: number;
    showWordmark?: boolean;
    subtitle?: string;
    className?: string;
    preferSchoolLogo?: boolean;
}

/**
 * Single main Skulify icon mark (`skulify-mark.png`) — used for collapsed sidebar, loader & favicon.
 */
export function SkulifyMark({
    size = 36,
    className = '',
}: {
    size?: number;
    framedInDark?: boolean;
    className?: string;
}) {
    return (
        <img
            src={skulifyMarkImg}
            alt="Skulify"
            width={size}
            height={size}
            style={{ width: size, height: size }}
            className={`object-contain shrink-0 select-none ${className}`}
        />
    );
}

/**
 * Clean Skulify logo (`skulify-logo.png`) — no extra subtitle clutter.
 */
export default function SkulifyLogo({
    size = 36,
    showWordmark = true,
    className = '',
    preferSchoolLogo = true,
}: SkulifyLogoProps) {
    const { tenant } = useTenant();
    const customLogo = preferSchoolLogo ? tenant.logoUrl : null;
    const logoHeight = Math.max(24, Math.round(size * 0.85));

    if (!showWordmark) {
        return customLogo ? (
            <img
                src={customLogo}
                alt={`${tenant.name} logo`}
                style={{ width: size, height: size }}
                className={`rounded-xl object-contain shrink-0 bg-card border border-border p-0.5 ${className}`}
            />
        ) : (
            <SkulifyMark size={size} className={className} />
        );
    }

    if (customLogo) {
        return (
            <img
                src={customLogo}
                alt={`${tenant.name} logo`}
                style={{ height: size }}
                className={`w-auto max-w-full rounded-xl object-contain shrink-0 ${className}`}
            />
        );
    }

    return (
        <img
            src={skulifyLogoImg}
            alt="Skulify"
            style={{ height: logoHeight }}
            className={`w-auto max-w-full object-contain shrink-0 select-none ${className}`}
        />
    );
}
