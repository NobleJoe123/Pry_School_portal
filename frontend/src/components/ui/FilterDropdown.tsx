import { useState, useEffect, useRef } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface DropdownOption {
    id: string;
    label: string;
}

interface FilterDropdownProps {
    icon?: React.ReactNode;
    value: string;
    options: DropdownOption[];
    onChange: (id: string) => void;
    placeholder?: string;
    label?: string;
    fullWidth?: boolean;
    className?: string;
    colorTheme?: 'blue' | 'emerald' | 'amber' | 'sky' | 'indigo' | 'purple' | 'slate';
}

/**
 * FilterDropdown – touch-safe, theme-aware dropdown.
 * Opens strictly on click/tap (never on hover) so mobile scrolling never
 * accidentally opens menus. Adapts automatically to Light and Dark modes.
 */
export default function FilterDropdown({
    icon,
    value,
    options,
    onChange,
    placeholder = 'Select…',
    label,
    fullWidth = false,
    className = '',
    colorTheme = 'blue',
}: FilterDropdownProps) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleOutside = (e: MouseEvent | TouchEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setOpen(false);
        };
        document.addEventListener('mousedown', handleOutside);
        document.addEventListener('touchstart', handleOutside, { passive: true });
        document.addEventListener('keydown', handleKey);
        return () => {
            document.removeEventListener('mousedown', handleOutside);
            document.removeEventListener('touchstart', handleOutside);
            document.removeEventListener('keydown', handleKey);
        };
    }, []);

    const selected = options.find(o => o.id === value);

    const activeBadgeClass = {
        blue: 'bg-primary/10 text-primary font-semibold',
        sky: 'bg-primary/10 text-primary font-semibold',
        indigo: 'bg-primary/10 text-primary font-semibold',
        emerald: 'bg-success/10 text-success font-semibold',
        amber: 'bg-warning/15 text-warning font-semibold',
        purple: 'bg-primary/10 text-primary font-semibold',
        slate: 'bg-muted text-foreground font-semibold',
    }[colorTheme];

    return (
        <div className={`${fullWidth ? 'w-full' : 'inline-block'} ${className}`}>
            {label && (
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">
                    {label}
                </p>
            )}

            <div ref={ref} className={`relative ${fullWidth ? 'w-full' : 'inline-block'}`}>
                <button
                    type="button"
                    aria-expanded={open}
                    aria-haspopup="listbox"
                    onClick={() => setOpen(v => !v)}
                    className={`btn-press inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[42px] rounded-xl text-base sm:text-xs font-semibold
                               text-foreground bg-card border border-border
                               hover:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/40
                               transition-colors duration-150
                               ${open ? 'border-primary ring-2 ring-primary/30' : ''}
                               ${fullWidth ? 'w-full justify-between' : ''}`}
                >
                    {icon && <span className="text-muted-foreground shrink-0">{icon}</span>}
                    <span className="flex-1 text-left truncate max-w-[180px]">
                        {selected?.label ?? placeholder}
                    </span>
                    <ChevronDown
                        size={15}
                        className={`shrink-0 text-muted-foreground transition-transform duration-200 ${open ? 'rotate-180 text-primary' : ''}`}
                    />
                </button>

                {open && (
                    <div
                        role="listbox"
                        className="absolute start-0 z-[100] mt-1.5 min-w-[180px] rounded-xl bg-popover text-popover-foreground border border-border shadow-xl py-1 overflow-hidden animate-fade-down origin-top"
                        style={fullWidth ? { width: '100%' } : undefined}
                    >
                        <div className="max-h-60 overflow-y-auto">
                            {options.map(opt => {
                                const isSelected = opt.id === value;
                                return (
                                    <button
                                        key={opt.id}
                                        type="button"
                                        role="option"
                                        aria-selected={isSelected}
                                        onClick={() => {
                                            onChange(opt.id);
                                            setOpen(false);
                                        }}
                                        className={`flex items-center justify-between gap-2 w-full text-left px-3.5 py-2.5 sm:py-2 text-sm sm:text-xs whitespace-nowrap transition-colors ${
                                            isSelected
                                                ? activeBadgeClass
                                                : 'text-popover-foreground hover:bg-muted/70'
                                        }`}
                                    >
                                        <span className="truncate">{opt.label}</span>
                                        {isSelected && <Check size={13} className="shrink-0" />}
                                    </button>
                                );
                            })}
                            {options.length === 0 && (
                                <p className="px-3.5 py-2.5 text-xs text-muted-foreground italic">No options available</p>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
