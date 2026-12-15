import type { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import SkulifyLoader from './SkulifyLoader';

interface FieldProps {
    label: string;
    error?: string;
    required?: boolean;
    children: React.ReactNode;
}

export function Field({ label, error, required, children }: FieldProps) {
    return (
        <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                {label}
                {required && <span className="text-primary ml-1">*</span>}
            </label>
            {children}
            {error && <p className="text-destructive text-xs font-medium">{error}</p>}
        </div>
    );
}

// 16px on mobile (`text-base sm:text-sm`) prevents iOS Safari auto-zoom on focus
const inputClass = `w-full px-3.5 py-2.5 rounded-xl border border-input bg-card text-foreground text-base sm:text-sm
                    placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary
                    transition-colors`.trim();

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
    error?: boolean;
}

export function Input({ error, className = '', ...props }: InputProps) {
    return (
        <input
            className={`${inputClass} ${error ? 'border-destructive focus:ring-destructive/20 focus:border-destructive' : ''} ${className}`}
            {...props}
        />
    );
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
    error?: boolean;
    options: { value: string; label: string }[];
    placeholder?: string;
}

export function Select({ error, options, placeholder, className = '', ...props }: SelectProps) {
    return (
        <select
            className={`${inputClass} ${error ? 'border-destructive focus:ring-destructive/20' : ''} ${className}`}
            {...props}
        >
            {placeholder && (
                <option value="" disabled>
                    {placeholder}
                </option>
            )}
            {options.map((o) => (
                <option key={o.value} value={o.value}>
                    {o.label}
                </option>
            ))}
        </select>
    );
}

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
    error?: boolean;
}

export function Textarea({ error, className = '', ...props }: TextareaProps) {
    return (
        <textarea
            className={`${inputClass} resize-none ${error ? 'border-destructive focus:ring-destructive/20' : ''} ${className}`}
            rows={3}
            {...props}
        />
    );
}

export function FormSection({ title }: { title: string }) {
    return (
        <div className="flex items-center gap-3 py-1">
            <p className="text-muted-foreground text-xs font-semibold uppercase tracking-wider whitespace-nowrap">
                {title}
            </p>
            <div className="flex-1 h-px bg-border" />
        </div>
    );
}

interface SubmitBtnProps {
    loading: boolean;
    label: string;
    loadingLabel?: string;
    variant?: 'primary' | 'success' | 'destructive';
}

export function SubmitButton({
    loading,
    label,
    loadingLabel = 'Saving...',
    variant = 'primary',
}: SubmitBtnProps) {
    const variantClasses = {
        primary: 'bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm',
        success: 'bg-success hover:bg-success/90 text-success-foreground shadow-sm',
        destructive: 'bg-destructive hover:bg-destructive/90 text-destructive-foreground shadow-sm',
    }[variant];

    return (
        <button
            type="submit"
            disabled={loading}
            className={`btn-press w-full py-3 px-4 rounded-xl font-semibold text-sm disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2 ${variantClasses}`}
        >
            {loading ? <SkulifyLoader size="xs" variant="inline" label={loadingLabel} /> : label}
        </button>
    );
}
