import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
    isOpen: boolean;
    onClose: () => void;
    title: string;
    subtitle?: string;
    children: ReactNode;
    size?: 'sm' | 'md' | 'lg' | 'xl';
}

const SIZE_CLASSES = {
    sm: 'max-w-md',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
};

export default function Modal({
    isOpen, onClose, title, subtitle, children, size = 'md',
}: ModalProps) {
    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        if (isOpen) document.addEventListener('keydown', handler);
        return () => document.removeEventListener('keydown', handler);
    }, [isOpen, onClose]);

    useEffect(() => {
        document.body.style.overflow = isOpen ? 'hidden' : '';
        return () => { document.body.style.overflow = ''; };
    }, [isOpen]);

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
            {/* Backdrop */}
            <div className="fixed inset-0 bg-slate-950/65 backdrop-blur-sm animate-backdrop-in" onClick={onClose} />

            {/* Panel (bottom-sheet style on mobile, centered dialog on sm+) */}
            <div
                role="dialog"
                aria-modal="true"
                className={`relative w-full ${SIZE_CLASSES[size]} rounded-t-2xl sm:rounded-2xl bg-card text-card-foreground border border-border shadow-2xl overflow-hidden animate-sheet-up sm:animate-modal-in`}
            >
                <div className="sm:hidden flex justify-center pt-2.5 pb-1">
                    <span className="w-10 h-1 rounded-full bg-muted-foreground/30" />
                </div>

                <div className="flex items-start justify-between px-6 py-4 sm:py-5 border-b border-border">
                    <div>
                        <h2 className="font-display text-foreground font-bold text-lg leading-tight">
                            {title}
                        </h2>
                        {subtitle && (
                            <p className="text-muted-foreground text-xs mt-1">{subtitle}</p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        title="Close modal"
                        aria-label="Close modal"
                        className="text-muted-foreground hover:text-foreground transition-colors mt-0.5 ml-4 shrink-0 p-1.5 rounded-lg hover:bg-muted"
                    >
                        <X size={16} />
                    </button>
                </div>

                <div className="px-6 py-5 max-h-[80vh] sm:max-h-[75vh] overflow-y-auto">
                    {children}
                </div>
            </div>
        </div>
    );
}
