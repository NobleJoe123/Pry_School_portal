import React, { createContext, useContext, useState, useCallback, useEffect, ReactNode } from 'react';
import { AlertTriangle, Info, CheckCircle2, Trash2, X } from 'lucide-react';

export type DialogVariant = 'danger' | 'warning' | 'info' | 'success';

export interface ConfirmOptions {
    title?: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    variant?: DialogVariant;
}

export interface AlertOptions {
    title?: string;
    message: string;
    buttonText?: string;
    variant?: DialogVariant;
}

interface DialogContextType {
    confirm: (options: ConfirmOptions | string) => Promise<boolean>;
    showAlert: (options: AlertOptions | string) => Promise<void>;
}

const DialogContext = createContext<DialogContextType | undefined>(undefined);

export const DialogProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [confirmState, setConfirmState] = useState<{
        isOpen: boolean;
        title: string;
        message: string;
        confirmText: string;
        cancelText: string;
        variant: DialogVariant;
        resolve: ((value: boolean) => void) | null;
    }>({
        isOpen: false,
        title: 'Confirm Action',
        message: '',
        confirmText: 'Confirm',
        cancelText: 'Cancel',
        variant: 'warning',
        resolve: null,
    });

    const [alertState, setAlertState] = useState<{
        isOpen: boolean;
        title: string;
        message: string;
        buttonText: string;
        variant: DialogVariant;
        resolve: (() => void) | null;
    }>({
        isOpen: false,
        title: 'Notification',
        message: '',
        buttonText: 'OK',
        variant: 'info',
        resolve: null,
    });

    const confirm = useCallback((options: ConfirmOptions | string): Promise<boolean> => {
        return new Promise((resolve) => {
            const opts: ConfirmOptions = typeof options === 'string' ? { message: options } : options;
            setConfirmState({
                isOpen: true,
                title: opts.title || (opts.variant === 'danger' ? 'Confirm Deletion' : 'Are you sure?'),
                message: opts.message,
                confirmText: opts.confirmText || (opts.variant === 'danger' ? 'Delete' : 'Confirm'),
                cancelText: opts.cancelText || 'Cancel',
                variant: opts.variant || 'warning',
                resolve: () => resolve,
            });
        });
    }, []);

    const showAlert = useCallback((options: AlertOptions | string): Promise<void> => {
        return new Promise((resolve) => {
            const opts: AlertOptions = typeof options === 'string' ? { message: options } : options;
            setAlertState({
                isOpen: true,
                title: opts.title || (opts.variant === 'danger' ? 'Error' : opts.variant === 'success' ? 'Success' : 'Notice'),
                message: opts.message,
                buttonText: opts.buttonText || 'OK',
                variant: opts.variant || 'info',
                resolve: () => resolve,
            });
        });
    }, []);

    const handleConfirmClose = useCallback((result: boolean) => {
        if (confirmState.resolve) confirmState.resolve(result);
        setConfirmState((prev) => ({ ...prev, isOpen: false, resolve: null }));
    }, [confirmState]);

    const handleAlertClose = useCallback(() => {
        if (alertState.resolve) alertState.resolve();
        setAlertState((prev) => ({ ...prev, isOpen: false, resolve: null }));
    }, [alertState]);

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            if (confirmState.isOpen) handleConfirmClose(false);
            else if (alertState.isOpen) handleAlertClose();
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [confirmState.isOpen, alertState.isOpen, handleConfirmClose, handleAlertClose]);

    const getVariantStyles = (variant: DialogVariant) => {
        switch (variant) {
            case 'danger':
                return {
                    badgeBg: 'bg-destructive/10 text-destructive border-destructive/25',
                    icon: <Trash2 className="w-5 h-5 text-destructive" />,
                    btnClass: 'bg-destructive hover:bg-destructive/90 text-destructive-foreground',
                };
            case 'warning':
                return {
                    badgeBg: 'bg-warning/15 text-warning border-warning/25',
                    icon: <AlertTriangle className="w-5 h-5 text-warning" />,
                    btnClass: 'bg-warning hover:bg-warning/90 text-warning-foreground font-bold',
                };
            case 'success':
                return {
                    badgeBg: 'bg-success/10 text-success border-success/25',
                    icon: <CheckCircle2 className="w-5 h-5 text-success" />,
                    btnClass: 'bg-success hover:bg-success/90 text-success-foreground font-bold',
                };
            default:
                return {
                    badgeBg: 'bg-primary/10 text-primary border-primary/25',
                    icon: <Info className="w-5 h-5 text-primary" />,
                    btnClass: 'bg-primary hover:bg-primary/90 text-primary-foreground',
                };
        }
    };

    const confirmStyles = getVariantStyles(confirmState.variant);
    const alertStyles = getVariantStyles(alertState.variant);

    return (
        <DialogContext.Provider value={{ confirm, showAlert }}>
            {children}

            {confirmState.isOpen && (
                <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true">
                    <div
                        className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm animate-backdrop-in"
                        onClick={() => handleConfirmClose(false)}
                    />
                    <div className="relative w-full max-w-md rounded-t-2xl sm:rounded-2xl bg-card text-card-foreground border border-border p-6 shadow-2xl overflow-hidden animate-sheet-up sm:animate-modal-in">
                        <div className="sm:hidden flex justify-center -mt-2 mb-3">
                            <span className="w-10 h-1 rounded-full bg-muted-foreground/30" />
                        </div>
                        <button
                            type="button"
                            onClick={() => handleConfirmClose(false)}
                            aria-label="Close dialog"
                            className="absolute top-4 right-4 p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                        >
                            <X className="w-4 h-4" />
                        </button>
                        <div className="flex items-start gap-4 pr-6">
                            <div className={`p-3 rounded-xl border shrink-0 ${confirmStyles.badgeBg}`}>
                                {confirmStyles.icon}
                            </div>
                            <div className="flex-1 min-w-0">
                                <h3 className="text-base font-bold text-foreground leading-tight">
                                    {confirmState.title}
                                </h3>
                                <p className="text-muted-foreground text-sm mt-2 leading-relaxed whitespace-pre-line">
                                    {confirmState.message}
                                </p>
                            </div>
                        </div>

                        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 mt-6 pt-4 border-t border-border">
                            <button
                                type="button"
                                onClick={() => handleConfirmClose(false)}
                                className="px-4 py-2.5 sm:py-2 rounded-xl border border-border text-foreground hover:bg-muted text-sm font-semibold transition-colors"
                            >
                                {confirmState.cancelText}
                            </button>
                            <button
                                type="button"
                                onClick={() => handleConfirmClose(true)}
                                className={`px-4 py-2.5 sm:py-2 rounded-xl text-sm font-semibold shadow-sm transition-colors ${confirmStyles.btnClass}`}
                            >
                                {confirmState.confirmText}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {alertState.isOpen && (
                <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true">
                    <div
                        className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm animate-backdrop-in"
                        onClick={handleAlertClose}
                    />
                    <div className="relative w-full max-w-md rounded-t-2xl sm:rounded-2xl bg-card text-card-foreground border border-border p-6 shadow-2xl overflow-hidden animate-sheet-up sm:animate-modal-in">
                        <div className="sm:hidden flex justify-center -mt-2 mb-3">
                            <span className="w-10 h-1 rounded-full bg-muted-foreground/30" />
                        </div>
                        <button
                            type="button"
                            onClick={handleAlertClose}
                            aria-label="Close dialog"
                            className="absolute top-4 right-4 p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                        >
                            <X className="w-4 h-4" />
                        </button>
                        <div className="flex items-start gap-4 pr-6">
                            <div className={`p-3 rounded-xl border shrink-0 ${alertStyles.badgeBg}`}>
                                {alertStyles.icon}
                            </div>
                            <div className="flex-1 min-w-0">
                                <h3 className="text-base font-bold text-foreground leading-tight">
                                    {alertState.title}
                                </h3>
                                <p className="text-muted-foreground text-sm mt-2 leading-relaxed whitespace-pre-line">
                                    {alertState.message}
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center justify-end mt-6 pt-4 border-t border-border">
                            <button
                                type="button"
                                onClick={handleAlertClose}
                                className={`w-full sm:w-auto px-5 py-2.5 sm:py-2 rounded-xl text-sm font-semibold shadow-sm transition-colors ${alertStyles.btnClass}`}
                            >
                                {alertState.buttonText}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </DialogContext.Provider>
    );
};

export const useDialog = (): DialogContextType => {
    const context = useContext(DialogContext);
    if (!context) {
        throw new Error('useDialog must be used within a DialogProvider');
    }
    return context;
};
