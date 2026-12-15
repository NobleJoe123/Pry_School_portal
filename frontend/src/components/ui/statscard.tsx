import type { ReactNode } from 'react';
import { TrendingUp, TrendingDown } from 'lucide-react';
import { AnimatedNumber } from './LayoutPrimitives';

interface StatsCardProps {
    label: string;
    value: number | string;
    icon: ReactNode;
    iconBg: string;
    iconColor: string;
    trend?: {
        value: number;
        label: string;
    };
    loading?: boolean;
}

export default function StatsCard({
    label, value, icon, iconBg, iconColor, trend, loading = false,
}: StatsCardProps) {
    const isPositive = (trend?.value ?? 0) >= 0;

    return (
        <div className="group rounded-2xl p-5 bg-card border border-border flex flex-col gap-4 hover:border-primary/35 hover-lift shadow-sm">
            <div className="flex items-start justify-between">
                <div className={`w-10 h-10 rounded-xl ${iconBg} ${iconColor} flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105`}>
                    {icon}
                </div>
                {trend && !loading && (
                    <div
                        className={`flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-lg tabular-nums ${
                            isPositive ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive'
                        }`}
                    >
                        {isPositive ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                        {Math.abs(trend.value)}%
                    </div>
                )}
            </div>

            {loading ? (
                <div className="space-y-2">
                    <div className="h-7 w-20 bg-muted rounded-lg animate-pulse" />
                    <div className="h-3 w-28 bg-muted rounded animate-pulse" />
                </div>
            ) : (
                <div>
                    <p className="text-foreground text-2xl font-bold leading-none mb-1.5 tabular-nums">
                        {typeof value === 'number' ? <AnimatedNumber value={value} /> : value}
                    </p>
                    <p className="text-muted-foreground text-xs font-medium">{label}</p>
                    {trend && (
                        <p className="text-muted-foreground/75 text-[11px] mt-1">{trend.label}</p>
                    )}
                </div>
            )}
        </div>
    );
}
