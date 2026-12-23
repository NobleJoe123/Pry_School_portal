import { useState, useEffect, useCallback, useRef } from 'react';
import {
    Wallet, Receipt, CreditCard, TrendingUp, Users,
    Plus, Search, Download, CheckCircle, Clock,
    AlertCircle, DollarSign, X, RefreshCw, FileText,
    ArrowUpRight, BarChart3, Banknote, Lock, ShieldCheck, RotateCcw,
    Eye, Edit2, UserCheck, User,
    Calendar, Printer,
    TrendingDown, Award,
    CircleDollarSign, FileBarChart2, BookOpen, CheckSquare, Square, ThumbsUp, ThumbsDown,
    History
} from 'lucide-react';
import { api, endpoints } from '../../utils/api';
import { useDialog } from '../../context/DialogContext';
import { useSession } from '../../context/SessionContext';
import SessionSelector from '../../components/ui/SessionSelector';
import { getList } from '../../utils/helpers';
import type {
    FeeType, StudentFee, PaymentRecord, Payroll, PayrollDetail,
    PayrollSummary, PayrollStaffDirectoryItem, Term,
    PayrollAuditLog, PayrollMonthlySummaryReport, PayrollSalaryRegisterReport,
    StudentDirectoryItem
} from '../../types';
import FilterDropdown from '../../components/ui/FilterDropdown';

type Tab = 'overview' | 'fees' | 'billing' | 'payments' | 'payroll' | 'pupil-directory';
type PayrollSubTab = 'dashboard' | 'directory' | 'records' | 'reports' | 'audit';



const formatCurrency = (amt: number | string | undefined | null) =>
    new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', minimumFractionDigits: 0 }).format(Number(amt ?? 0));

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const STATUS_COLORS: Record<string, string> = {
    draft: 'bg-slate-500/15 text-muted-foreground border-slate-500/20',
    preview: 'bg-sky-500/15 text-sky-400 border-sky-500/20',
    approved: 'bg-blue-500/15 text-blue-400 border-blue-500/20',
    locked: 'bg-violet-500/15 text-violet-400 border-violet-500/20',
    processing: 'bg-amber-500/15 text-amber-400 border-amber-500/20',
    paid: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/20',
    failed: 'bg-red-500/15 text-red-400 border-red-500/20',
    reversed: 'bg-orange-500/15 text-orange-400 border-orange-500/20',
    cancelled: 'bg-slate-500/15 text-muted-foreground border-slate-500/20',
    not_generated: 'bg-slate-700/30 text-muted-foreground border-slate-600/20',
};

const emptyPayrollSummary: PayrollSummary = {
    month: new Date().getMonth() + 1,
    year: new Date().getFullYear(),
    total_monthly_payroll: 0,
    total_basic_salary: 0,
    staff_paid: 0,
    total_staff: 0,
    pending_salary_payments: 0,
    payroll_completion: 0,
    payroll_due_date: null,
    total_deductions: 0,
    total_bonuses: 0,
    total_allowances: 0,
    payroll_processing_status: 'draft',
};

// ── Reusable Spinner ─────────────────────────────────────────────────────────
function Spinner({ size = 4 }: { size?: number }) {
    return <div className={`w-${size} h-${size} border-2 border-slate-950/30 border-t-slate-950 rounded-full animate-spin`} />;
}

// ── Payment Modal ─────────────────────────────────────────────────────────────
interface PaymentModalProps { fee: StudentFee | null; onClose: () => void; onSuccess: () => void; }
function PaymentModal({ fee, onClose, onSuccess }: PaymentModalProps) {
    const [amount, setAmount] = useState('');
    const [method, setMethod] = useState<'cash' | 'transfer' | 'card' | 'online'>('cash');
    const [txnId, setTxnId] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    if (!fee) return null;
    const balance = Number(fee.balance);
    const totalAmount = Number(fee.balance) + Number(fee.amount_paid);
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        if (!amount || Number(amount) <= 0) { setError('Enter a valid amount.'); return; }
        if (Number(amount) > balance) { setError(`Amount cannot exceed balance of ${formatCurrency(balance)}`); return; }
        setSubmitting(true);
        try {
            await api.post(`${endpoints.finance.studentFees}${fee.id}/record_payment/`, { amount: Number(amount), payment_method: method, transaction_id: txnId });
            onSuccess(); onClose();
        } catch (err: any) { setError(err.message || 'Payment failed.'); }
        finally { setSubmitting(false); }
    };
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="w-full max-w-md bg-card border border-border rounded-3xl shadow-2xl overflow-hidden">
                <div className="p-6 border-b border-border flex items-center justify-between">
                    <div><h2 className="text-lg font-bold text-foreground">Record Payment</h2><p className="text-xs text-muted-foreground mt-0.5">{fee.student_name} — {fee.fee_type_name}</p></div>
                    <button onClick={onClose} className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-xl transition-all"><X size={18} /></button>
                </div>
                <div className="p-6 bg-muted/40 border-b border-border">
                    <div className="grid grid-cols-3 gap-3 text-center">
                        <div><p className="text-[10px] text-muted-foreground uppercase tracking-widest mb-1">Total Fee</p><p className="font-bold text-foreground text-sm">{formatCurrency(totalAmount)}</p></div>
                        <div><p className="text-[10px] text-muted-foreground uppercase tracking-widest mb-1">Paid</p><p className="font-bold text-emerald-400 text-sm">{formatCurrency(fee.amount_paid)}</p></div>
                        <div><p className="text-[10px] text-muted-foreground uppercase tracking-widest mb-1">Balance</p><p className="font-bold text-amber-400 text-sm">{formatCurrency(balance)}</p></div>
                    </div>
                </div>
                <form onSubmit={handleSubmit} className="p-6 space-y-4">
                    {error && <div className="flex items-center gap-2 p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-sm"><AlertCircle size={14} />{error}</div>}
                    <div>
                        <label className="block text-xs font-semibold text-muted-foreground mb-2">Amount (₦)</label>
                        <div className="relative"><span className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground font-bold text-sm">₦</span>
                            <input type="number" min="1" max={balance} step="0.01" value={amount} onChange={e => setAmount(e.target.value)} placeholder={`Max: ${formatCurrency(balance)}`} className="w-full pl-8 pr-4 py-3 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500/50" /></div>
                        <div className="flex gap-2 mt-2">{[balance * 0.25, balance * 0.5, balance].map((v, i) => (<button key={i} type="button" onClick={() => setAmount(String(Math.round(v)))} className="flex-1 py-1.5 text-[10px] font-bold text-muted-foreground bg-muted/50 hover:bg-emerald-500/10 hover:text-emerald-400 border border-border rounded-lg transition-all">{i === 0 ? '25%' : i === 1 ? '50%' : 'Full'}</button>))}</div>
                    </div>
                    <div><label className="block text-xs font-semibold text-muted-foreground mb-2">Payment Method</label>
                        <div className="grid grid-cols-4 gap-2">{(['cash', 'transfer', 'card', 'online'] as const).map(m => (<button key={m} type="button" onClick={() => setMethod(m)} className={`py-2.5 text-xs font-bold rounded-xl border transition-all capitalize ${method === m ? 'bg-emerald-500 text-slate-950 border-emerald-500' : 'text-muted-foreground border-border bg-muted/50 hover:border-border'}`}>{m}</button>))}</div>
                    </div>
                    {(method === 'transfer' || method === 'online') && (<div><label className="block text-xs font-semibold text-muted-foreground mb-2">Transaction ID</label><input type="text" value={txnId} onChange={e => setTxnId(e.target.value)} placeholder="e.g. TXN-2025-0012" className="w-full px-4 py-3 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500/50" /></div>)}
                    <button type="submit" disabled={submitting} className="w-full py-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black rounded-xl transition-all flex items-center justify-center gap-2">
                        {submitting ? <><Spinner />Processing...</> : <><CheckCircle size={16} />Confirm Payment</>}
                    </button>
                </form>
            </div>
        </div>
    );
}

// ── Confirm Payment Modal ─────────────────────────────────────────────────────
interface ConfirmPaymentModalProps { payment: PaymentRecord | null; onClose: () => void; onSuccess: () => void; }
function ConfirmPaymentModal({ payment, onClose, onSuccess }: ConfirmPaymentModalProps) {
    const [notes, setNotes] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    if (!payment) return null;
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSubmitting(true);
        try {
            await api.post(endpoints.finance.confirmPayment(payment.id), { notes });
            onSuccess(); onClose();
        } catch (err: any) { setError(err.message || 'Failed to confirm payment.'); }
        finally { setSubmitting(false); }
    };
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="w-full max-w-md bg-card border border-border rounded-3xl shadow-2xl overflow-hidden">
                <div className="p-6 border-b border-border flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-emerald-500/10 rounded-xl text-emerald-400"><ThumbsUp size={18} /></div>
                        <div>
                            <h2 className="text-base font-bold text-foreground">Confirm Gateway Payment</h2>
                            <p className="text-xs text-muted-foreground">{payment.student_name}</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-xl transition-all"><X size={18} /></button>
                </div>
                <div className="p-5 bg-emerald-500/5 border-b border-emerald-500/10">
                    <div className="grid grid-cols-2 gap-3 text-xs">
                        <div><p className="text-muted-foreground mb-0.5">Amount</p><p className="text-foreground font-black text-lg">{formatCurrency(payment.amount)}</p></div>
                        <div><p className="text-muted-foreground mb-0.5">Method</p><p className="text-foreground font-semibold capitalize">{payment.payment_method}</p></div>
                        <div><p className="text-muted-foreground mb-0.5">Fee Item</p><p className="text-foreground/85">{payment.fee_type_name || '—'}</p></div>
                        <div><p className="text-muted-foreground mb-0.5">Ref</p><p className="text-muted-foreground font-mono text-[10px] truncate">{payment.transaction_id || '—'}</p></div>
                    </div>
                </div>
                <form onSubmit={handleSubmit} className="p-6 space-y-4">
                    {error && <div className="flex items-center gap-2 p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-sm"><AlertCircle size={14} />{error}</div>}
                    <div>
                        <label className="block text-xs font-semibold text-muted-foreground mb-2">Admin Note (optional)</label>
                        <input type="text" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Verified via bank statement..." className="w-full px-4 py-3 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500/50" />
                    </div>
                    <div className="flex gap-3">
                        <button type="button" onClick={onClose} className="flex-1 py-3 bg-muted/50 hover:bg-muted text-white font-bold rounded-xl border border-border transition-all">Cancel</button>
                        <button type="submit" disabled={submitting} className="flex-1 py-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black rounded-xl transition-all flex items-center justify-center gap-2">
                            {submitting ? <><Spinner />Confirming...</> : <><ThumbsUp size={15} />Confirm Payment</>}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

// ── Reject Payment Modal ──────────────────────────────────────────────────────
interface RejectPaymentModalProps { payment: PaymentRecord | null; onClose: () => void; onSuccess: () => void; }
function RejectPaymentModal({ payment, onClose, onSuccess }: RejectPaymentModalProps) {
    const [reason, setReason] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    if (!payment) return null;
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!reason.trim()) { setError('Rejection reason is required.'); return; }
        setSubmitting(true);
        try {
            await api.post(endpoints.finance.rejectPayment(payment.id), { reason: reason.trim() });
            onSuccess(); onClose();
        } catch (err: any) { setError(err.message || 'Failed to reject payment.'); }
        finally { setSubmitting(false); }
    };
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="w-full max-w-md bg-card border border-border rounded-3xl shadow-2xl overflow-hidden">
                <div className="p-6 border-b border-border flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-red-500/10 rounded-xl text-red-400"><ThumbsDown size={18} /></div>
                        <div>
                            <h2 className="text-base font-bold text-foreground">Reject Payment</h2>
                            <p className="text-xs text-muted-foreground">{payment.student_name} — {formatCurrency(payment.amount)}</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-xl transition-all"><X size={18} /></button>
                </div>
                <form onSubmit={handleSubmit} className="p-6 space-y-4">
                    {error && <div className="flex items-center gap-2 p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-sm"><AlertCircle size={14} />{error}</div>}
                    <div className="p-3 bg-amber-500/5 border border-amber-500/10 rounded-xl text-amber-400 text-xs">
                        <p className="font-bold mb-1">Note:</p>
                        <p>The payment record will be kept for audit purposes. The student's fee balance will NOT be credited. The student/parent will be notified.</p>
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-muted-foreground mb-2">Rejection Reason <span className="text-red-400">*</span></label>
                        <textarea value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Transaction reference not found in bank records..." rows={3} className="w-full px-4 py-3 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none focus:border-red-500/50 resize-none" />
                    </div>
                    <div className="flex gap-3">
                        <button type="button" onClick={onClose} className="flex-1 py-3 bg-muted/50 hover:bg-muted text-white font-bold rounded-xl border border-border transition-all">Cancel</button>
                        <button type="submit" disabled={submitting} className="flex-1 py-3 bg-red-500 hover:bg-red-400 disabled:opacity-50 text-white font-black rounded-xl transition-all flex items-center justify-center gap-2">
                            {submitting ? <><Spinner />Rejecting...</> : <><ThumbsDown size={15} />Reject Payment</>}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

// ── Reverse Payroll Modal ─────────────────────────────────────────────────────
interface ReversePayrollModalProps { payrollId: string | null; onClose: () => void; onSuccess: () => void; }
function ReversePayrollModal({ payrollId, onClose, onSuccess }: ReversePayrollModalProps) {
    const [reason, setReason] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    if (!payrollId) return null;
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!reason.trim()) { setError('Reversal reason is required.'); return; }
        setSubmitting(true);
        try {
            await api.post(endpoints.finance.payrollAction(payrollId, 'reverse'), { reason: reason.trim() });
            onSuccess(); onClose();
        } catch (err: any) { setError(err.message || 'Failed to reverse payroll.'); }
        finally { setSubmitting(false); }
    };
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="w-full max-w-md bg-card border border-border rounded-3xl shadow-2xl overflow-hidden">
                <div className="p-6 border-b border-border flex items-center justify-between">
                    <div><h2 className="text-base font-bold text-foreground">Reverse Payroll</h2><p className="text-xs text-muted-foreground mt-0.5">State the reason for this reversal</p></div>
                    <button onClick={onClose} className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-xl transition-all"><X size={18} /></button>
                </div>
                <form onSubmit={handleSubmit} className="p-6 space-y-4">
                    {error && <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-sm">{error}</div>}
                    <div><label className="block text-xs font-semibold text-muted-foreground mb-2">Reason <span className="text-red-400">*</span></label>
                        <textarea value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Duplicate payment, wrong amount..." rows={3} className="w-full px-4 py-3 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none focus:border-red-500/50 resize-none" />
                    </div>
                    <div className="flex gap-3">
                        <button type="button" onClick={onClose} className="flex-1 py-3 bg-muted/50 hover:bg-muted text-white font-bold rounded-xl border border-border transition-all">Cancel</button>
                        <button type="submit" disabled={submitting} className="flex-1 py-3 bg-red-500 hover:bg-red-400 disabled:opacity-50 text-white font-black rounded-xl transition-all flex items-center justify-center gap-2">{submitting ? <><Spinner />Reversing...</> : <><RotateCcw size={14} />Reverse</>}</button>
                    </div>
                </form>
            </div>
        </div>
    );
}

// ── Bulk Pay Method Modal ─────────────────────────────────────────────────────
interface BulkPayMethodModalProps { count: number; ids: string[]; onClose: () => void; onSuccess: () => void; }
function BulkPayMethodModal({ count, ids, onClose, onSuccess }: BulkPayMethodModalProps) {
    const { showAlert } = useDialog();
    const [method, setMethod] = useState<'bank_transfer' | 'cash' | 'cheque' | 'gateway'>('bank_transfer');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault(); setSubmitting(true);
        try {
            const res: any = await api.post(endpoints.finance.payrollBulkPay, { ids, payment_method: method });
            await showAlert({ title: 'Bulk Payment', message: res.message || 'Bulk payment processed.', variant: 'success' });
            onSuccess(); onClose();
        } catch (err: any) { setError(err.message || 'Bulk pay failed.'); }
        finally { setSubmitting(false); }
    };
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="w-full max-w-sm bg-card border border-border rounded-3xl shadow-2xl overflow-hidden">
                <div className="p-6 border-b border-border flex items-center justify-between">
                    <div><h2 className="text-base font-bold text-foreground">Bulk Process Payment</h2><p className="text-xs text-muted-foreground mt-0.5">{count} payroll record{count !== 1 ? 's' : ''} selected</p></div>
                    <button onClick={onClose} className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-xl transition-all"><X size={18} /></button>
                </div>
                <form onSubmit={handleSubmit} className="p-6 space-y-4">
                    {error && <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-sm">{error}</div>}
                    <div><label className="block text-xs font-semibold text-muted-foreground mb-2">Payment Method</label>
                        <div className="grid grid-cols-2 gap-2">{(['bank_transfer', 'cash', 'cheque', 'gateway'] as const).map(m => (<button key={m} type="button" onClick={() => setMethod(m)} className={`py-2.5 text-xs font-bold rounded-xl border transition-all capitalize ${method === m ? 'bg-emerald-500 text-slate-950 border-emerald-500' : 'text-muted-foreground border-border bg-muted/50 hover:border-border'}`}>{m.replace('_', ' ')}</button>))}</div>
                    </div>
                    <div className="flex gap-3">
                        <button type="button" onClick={onClose} className="flex-1 py-3 bg-muted/50 hover:bg-muted text-white font-bold rounded-xl border border-border transition-all">Cancel</button>
                        <button type="submit" disabled={submitting} className="flex-1 py-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black rounded-xl transition-all flex items-center justify-center gap-2">{submitting ? <><Spinner />Processing...</> : <><CheckCircle size={14} />Pay All</>}</button>
                    </div>
                </form>
            </div>
        </div>
    );
}

// ── Add Fee Modal ─────────────────────────────────────────────────────────────
interface AddFeeModalProps { onClose: () => void; onSuccess: () => void; levels: { id: string; name: string }[]; }
function AddFeeModal({ onClose, onSuccess, levels }: AddFeeModalProps) {
    const [form, setForm] = useState({ name: '', amount: '', level: '', description: '' });
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.name || !form.amount || !form.level) { setError('All fields are required.'); return; }
        setSubmitting(true);
        try { await api.post(endpoints.finance.feeTypes, { name: form.name, amount: Number(form.amount), level: form.level, description: form.description }); onSuccess(); onClose(); }
        catch (err: any) { setError(err.message || 'Failed to create fee type.'); }
        finally { setSubmitting(false); }
    };
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="w-full max-w-md bg-card border border-border rounded-3xl shadow-2xl overflow-hidden">
                <div className="p-6 border-b border-border flex items-center justify-between"><h2 className="text-lg font-bold text-foreground">Create Fee Type</h2><button onClick={onClose} className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-xl transition-all"><X size={18} /></button></div>
                <form onSubmit={handleSubmit} className="p-6 space-y-4">
                    {error && <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-sm">{error}</div>}
                    <div><label className="block text-xs font-semibold text-muted-foreground mb-2">Fee Name</label><input type="text" value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Tuition Fee, Development Levy..." className="w-full px-4 py-3 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500/50" /></div>
                    <div className="grid grid-cols-2 gap-3">
                        <div><label className="block text-xs font-semibold text-muted-foreground mb-2">Amount (₦)</label><input type="number" min="0" value={form.amount} onChange={e => setForm(p => ({ ...p, amount: e.target.value }))} placeholder="0.00" className="w-full px-4 py-3 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500/50" /></div>
                        <div><label className="block text-xs font-semibold text-muted-foreground mb-2">Class Level</label><select value={form.level} onChange={e => setForm(p => ({ ...p, level: e.target.value }))} className="w-full px-4 py-3 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500/50"><option value="">Select level...</option>{levels.map(l => <option key={l.id} value={l.id} className="bg-card">{l.name}</option>)}</select></div>
                    </div>
                    <div><label className="block text-xs font-semibold text-muted-foreground mb-2">Description (optional)</label><textarea value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} placeholder="Brief description..." rows={2} className="w-full px-4 py-3 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500/50 resize-none" /></div>
                    <button type="submit" disabled={submitting} className="w-full py-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black rounded-xl transition-all flex items-center justify-center gap-2">{submitting ? <><Spinner />Saving...</> : <><Plus size={16} />Create Fee Type</>}</button>
                </form>
            </div>
        </div>
    );
}

// ── Edit Billing Row Modal ────────────────────────────────────────────────────
interface EditBillingModalProps { fee: StudentFee; onClose: () => void; onSuccess: () => void; terms: Term[]; levels: { id: string; name: string }[]; feeTypes: FeeType[]; }
function EditBillingModal({ fee, onClose, onSuccess, terms, feeTypes }: EditBillingModalProps) {
    const [form, setForm] = useState({
        fee_type: fee.fee_type,
        term: fee.term,
        status: fee.status,
        amount_paid: String(fee.amount_paid),
    });
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSubmitting(true);
        try {
            await api.patch<any>(endpoints.finance.studentFeeDetail(fee.id), {
                fee_type: form.fee_type,
                term: form.term,
                status: form.status,
                amount_paid: Number(form.amount_paid),
            });
            onSuccess(); onClose();
        } catch (err: any) { setError(err.message || 'Failed to update billing record.'); }
        finally { setSubmitting(false); }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="w-full max-w-md bg-card border border-border rounded-3xl shadow-2xl overflow-hidden">
                <div className="p-6 border-b border-border flex items-center justify-between">
                    <div>
                        <h2 className="text-lg font-bold text-foreground">Edit Billing Record</h2>
                        <p className="text-xs text-muted-foreground mt-0.5">{fee.student_name} — {fee.class_name || ''}</p>
                    </div>
                    <button onClick={onClose} className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-xl transition-all"><X size={18} /></button>
                </div>
                <form onSubmit={handleSubmit} className="p-6 space-y-4">
                    {error && <div className="flex items-center gap-2 p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-sm"><AlertCircle size={14} />{error}</div>}
                    <div>
                        <label className="block text-xs font-semibold text-muted-foreground mb-2">Fee Type</label>
                        <select value={form.fee_type} onChange={e => setForm(p => ({ ...p, fee_type: e.target.value }))} className="w-full px-4 py-3 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500/50">
                            {feeTypes.map(ft => <option key={ft.id} value={ft.id} className="bg-card">{ft.name} — {formatCurrency(ft.amount)}</option>)}
                        </select>
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-muted-foreground mb-2">Term</label>
                        <select value={form.term} onChange={e => setForm(p => ({ ...p, term: e.target.value }))} className="w-full px-4 py-3 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500/50">
                            {terms.map(t => <option key={t.id} value={t.id} className="bg-card">{t.name}{t.is_current ? ' (Active)' : ''}</option>)}
                        </select>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block text-xs font-semibold text-muted-foreground mb-2">Amount Paid (₦)</label>
                            <input type="number" min="0" step="0.01" value={form.amount_paid} onChange={e => setForm(p => ({ ...p, amount_paid: e.target.value }))} className="w-full px-4 py-3 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500/50" />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-muted-foreground mb-2">Status</label>
                            <select value={form.status} onChange={e => setForm(p => ({ ...p, status: e.target.value as any }))} className="w-full px-4 py-3 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500/50">
                                <option value="outstanding" className="bg-card">Outstanding</option>
                                <option value="partial" className="bg-card">Partial</option>
                                <option value="paid" className="bg-card">Paid</option>
                            </select>
                        </div>
                    </div>
                    <div className="flex gap-3">
                        <button type="button" onClick={onClose} className="flex-1 py-3 bg-muted/50 hover:bg-muted text-white font-bold rounded-xl border border-border transition-all">Cancel</button>
                        <button type="submit" disabled={submitting} className="flex-1 py-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black rounded-xl transition-all flex items-center justify-center gap-2">
                            {submitting ? <><Spinner />Saving...</> : <><CheckCircle size={15} />Save Changes</>}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

// ── Edit Fee Type Modal ───────────────────────────────────────────────────────
interface EditFeeTypeModalProps { feeType: FeeType; onClose: () => void; onSuccess: () => void; levels: { id: string; name: string }[]; }
function EditFeeTypeModal({ feeType, onClose, onSuccess, levels }: EditFeeTypeModalProps) {
    const [form, setForm] = useState({ name: feeType.name, amount: String(feeType.amount), level: feeType.level, description: feeType.description || '' });
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.name || !form.amount || !form.level) { setError('All required fields must be filled.'); return; }
        setSubmitting(true);
        try {
            await api.patch<any>(endpoints.finance.feeTypeDetail(feeType.id), { name: form.name, amount: Number(form.amount), level: form.level, description: form.description || null });
            onSuccess(); onClose();
        } catch (err: any) { setError(err.message || 'Failed to update fee type.'); }
        finally { setSubmitting(false); }
    };
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="w-full max-w-md bg-card border border-border rounded-3xl shadow-2xl overflow-hidden">
                <div className="p-6 border-b border-border flex items-center justify-between"><h2 className="text-lg font-bold text-foreground">Edit Fee Type</h2><button onClick={onClose} className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-xl transition-all"><X size={18} /></button></div>
                <form onSubmit={handleSubmit} className="p-6 space-y-4">
                    {error && <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-sm">{error}</div>}
                    <div><label className="block text-xs font-semibold text-muted-foreground mb-2">Fee Name <span className="text-red-400">*</span></label><input type="text" value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Tuition Fee" className="w-full px-4 py-3 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500/50" /></div>
                    <div className="grid grid-cols-2 gap-3">
                        <div><label className="block text-xs font-semibold text-muted-foreground mb-2">Amount (₦) <span className="text-red-400">*</span></label><input type="number" min="0" value={form.amount} onChange={e => setForm(p => ({ ...p, amount: e.target.value }))} className="w-full px-4 py-3 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500/50" /></div>
                        <div><label className="block text-xs font-semibold text-muted-foreground mb-2">Class Level <span className="text-red-400">*</span></label><select value={form.level} onChange={e => setForm(p => ({ ...p, level: e.target.value }))} className="w-full px-4 py-3 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500/50">{levels.map(l => <option key={l.id} value={l.id} className="bg-card">{l.name}</option>)}</select></div>
                    </div>
                    <div><label className="block text-xs font-semibold text-muted-foreground mb-2">Description</label><textarea value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} rows={2} placeholder="Optional description..." className="w-full px-4 py-3 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500/50 resize-none" /></div>
                    <div className="flex gap-3">
                        <button type="button" onClick={onClose} className="flex-1 py-3 bg-muted/50 hover:bg-muted text-white font-bold rounded-xl border border-border transition-all">Cancel</button>
                        <button type="submit" disabled={submitting} className="flex-1 py-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black rounded-xl transition-all flex items-center justify-center gap-2">{submitting ? <><Spinner />Saving...</> : <><CheckCircle size={15} />Save Changes</>}</button>
                    </div>
                </form>
            </div>
        </div>
    );
}

// ── Bill Parent's Wards Modal ─────────────────────────────────────────────────
interface BillParentModalProps { onClose: () => void; onSuccess: () => void; terms: Term[]; feeTypes: FeeType[]; }
function BillParentModal({ onClose, onSuccess, terms, feeTypes }: BillParentModalProps) {
    const { showAlert } = useDialog();
    const [parents, setParents] = useState<{ id: string; full_name: string; email: string }[]>([]);
    const [parentSearch, setParentSearch] = useState('');
    const [selectedParent, setSelectedParent] = useState<string>('');
    const [selectedFeeType, setSelectedFeeType] = useState(feeTypes[0]?.id || '');
    const [selectedTerm, setSelectedTerm] = useState(terms.find(t => t.is_current)?.id || terms[0]?.id || '');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    const [loadingParents, setLoadingParents] = useState(false);
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const searchParents = useCallback(async (q: string) => {
        if (!q.trim()) { setParents([]); return; }
        setLoadingParents(true);
        try {
            const res: any = await api.get(`/accounts/parents/?search=${encodeURIComponent(q)}&page_size=10`);
            const list = Array.isArray(res) ? res : (res.results || []);
            setParents(list.map((p: any) => ({ id: p.id, full_name: p.full_name || `${p.first_name} ${p.last_name}`, email: p.email })));
        } catch { setParents([]); }
        finally { setLoadingParents(false); }
    }, []);

    const handleParentSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
        const q = e.target.value;
        setParentSearch(q);
        setSelectedParent('');
        if (debounceRef.current) clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(() => searchParents(q), 400);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedParent) { setError('Please select a parent.'); return; }
        if (!selectedFeeType) { setError('Please select a fee type.'); return; }
        setSubmitting(true); setError('');
        try {
            const res: any = await api.post(endpoints.finance.studentFeeBill, {
                parent: selectedParent,
                fee_type: selectedFeeType,
                term: selectedTerm || undefined,
            });
            await showAlert({ title: 'Billing Complete', message: res.message || 'Wards billed successfully.', variant: 'success' });
            onSuccess(); onClose();
        } catch (err: any) { setError(err.message || 'Billing failed.'); }
        finally { setSubmitting(false); }
    };

    const currentTerm = terms.find(t => t.is_current);
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="w-full max-w-md bg-card border border-border rounded-3xl shadow-2xl overflow-hidden">
                <div className="p-6 border-b border-border flex items-center justify-between">
                    <div><h2 className="text-lg font-bold text-foreground">Bill Parent's Wards</h2><p className="text-xs text-muted-foreground mt-0.5">Assign a fee to all wards of a parent</p></div>
                    <button onClick={onClose} className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-xl transition-all"><X size={18} /></button>
                </div>
                <form onSubmit={handleSubmit} className="p-6 space-y-4">
                    {error && <div className="flex items-center gap-2 p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-sm"><AlertCircle size={14} />{error}</div>}
                    <div>
                        <label className="block text-xs font-semibold text-muted-foreground mb-2">Search Parent <span className="text-red-400">*</span></label>
                        <div className="relative">
                            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                            <input type="text" value={parentSearch} onChange={handleParentSearch} placeholder="Name, email..." className="w-full pl-9 pr-4 py-3 bg-muted/50 border border-border rounded-xl text-foreground text-sm focus:outline-none focus:border-emerald-500/50" />
                        </div>
                        {loadingParents && <p className="text-xs text-muted-foreground mt-1 animate-pulse">Searching...</p>}
                        {parents.length > 0 && (
                            <div className="mt-2 border border-border rounded-xl overflow-hidden">
                                {parents.map(p => (
                                    <button key={p.id} type="button" onClick={() => { setSelectedParent(p.id); setParentSearch(p.full_name); setParents([]); }}
                                        className={`w-full text-left px-4 py-3 text-sm transition-all border-b border-border last:border-0 ${
                                            selectedParent === p.id ? 'bg-emerald-500/20 text-white' : 'bg-muted/40 text-foreground/85 hover:bg-muted/50'
                                        }`}>
                                        <span className="font-semibold">{p.full_name}</span>
                                        <span className="text-muted-foreground text-xs ml-2">{p.email}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                        {selectedParent && parents.length === 0 && parentSearch && (
                            <p className="text-xs text-emerald-400 mt-1">✓ Selected: {parentSearch}</p>
                        )}
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-muted-foreground mb-2">Fee Type <span className="text-red-400">*</span></label>
                        <select value={selectedFeeType} onChange={e => setSelectedFeeType(e.target.value)} className="w-full px-4 py-3 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500/50">
                            {feeTypes.map(ft => <option key={ft.id} value={ft.id} className="bg-card">{ft.name} — {formatCurrency(ft.amount)}</option>)}
                        </select>
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-muted-foreground mb-2">Term</label>
                        <select value={selectedTerm} onChange={e => setSelectedTerm(e.target.value)} className="w-full px-4 py-3 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500/50">
                            {terms.map(t => <option key={t.id} value={t.id} className="bg-card">{t.name}{t.is_current ? ' (Active)' : ''}</option>)}
                        </select>
                        {currentTerm && <p className="text-[10px] text-muted-foreground mt-1">Defaults to active term: {currentTerm.name}</p>}
                    </div>
                    <div className="flex gap-3">
                        <button type="button" onClick={onClose} className="flex-1 py-3 bg-muted/50 hover:bg-muted text-white font-bold rounded-xl border border-border transition-all">Cancel</button>
                        <button type="submit" disabled={submitting || !selectedParent} className="flex-1 py-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black rounded-xl transition-all flex items-center justify-center gap-2">
                            {submitting ? <><Spinner />Billing...</> : <><DollarSign size={15} />Bill Wards</>}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

// ── Generate Payroll Modal ─────────────────────────────────────────────────────
interface GeneratePayrollModalProps { onClose: () => void; onSuccess: () => void; }
function GeneratePayrollModal({ onClose, onSuccess }: GeneratePayrollModalProps) {
    const { showAlert } = useDialog();
    const now = new Date();
    const [month, setMonth] = useState(now.getMonth() + 1);
    const [year, setYear] = useState(now.getFullYear());
    const [dueDate, setDueDate] = useState('');
    const [includeAdmin, setIncludeAdmin] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault(); setSubmitting(true);
        try {
            const res: any = await api.post(endpoints.finance.payrollGenerateMonthly, { month, year, due_date: dueDate || undefined, include_admin: includeAdmin });
            await showAlert({
                title: 'Payroll Generated',
                message: res.message || 'Payroll generated successfully!',
                variant: 'success'
            });
            onSuccess();
            onClose();
        } catch (err: any) { setError(err.message || 'Failed to generate payroll.'); }
        finally { setSubmitting(false); }
    };
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="w-full max-w-sm bg-card border border-border rounded-3xl shadow-2xl overflow-hidden">
                <div className="p-6 border-b border-border flex items-center justify-between"><h2 className="text-lg font-bold text-foreground">Generate Payroll</h2><button onClick={onClose} className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-xl transition-all"><X size={18} /></button></div>
                <form onSubmit={handleSubmit} className="p-6 space-y-4">
                    {error && <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-sm">{error}</div>}
                    <div className="grid grid-cols-2 gap-3">
                        <div><label className="block text-xs font-semibold text-muted-foreground mb-2">Month</label><select value={month} onChange={e => setMonth(Number(e.target.value))} className="w-full px-4 py-3 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none">{MONTH_NAMES.map((m, i) => <option key={i} value={i + 1} className="bg-card">{m}</option>)}</select></div>
                        <div><label className="block text-xs font-semibold text-muted-foreground mb-2">Year</label><input type="number" value={year} onChange={e => setYear(Number(e.target.value))} className="w-full px-4 py-3 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none" /></div>
                    </div>
                    <div><label className="block text-xs font-semibold text-muted-foreground mb-2">Due Date (optional)</label><input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} className="w-full px-4 py-3 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none" /></div>
                    <label className="flex items-center gap-3 cursor-pointer">
                        <input type="checkbox" checked={includeAdmin} onChange={e => setIncludeAdmin(e.target.checked)} className="w-4 h-4 rounded" />
                        <span className="text-xs text-muted-foreground">Include admin staff</span>
                    </label>
                    <button type="submit" disabled={submitting} className="w-full py-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black rounded-xl transition-all flex items-center justify-center gap-2">{submitting ? <><Spinner />Generating...</> : <><Users size={16} />Generate Payroll</>}</button>
                </form>
            </div>
        </div>
    );
}

// ── Edit Salary Modal ─────────────────────────────────────────────────────────
interface EditSalaryModalProps { payroll: Payroll; onClose: () => void; onSuccess: () => void; }
function EditSalaryModal({ payroll, onClose, onSuccess }: EditSalaryModalProps) {
    const [form, setForm] = useState({
        basic_salary: String(payroll.basic_salary),
        housing_allowance: String(payroll.housing_allowance),
        transport_allowance: String(payroll.transport_allowance),
        meal_allowance: String(payroll.meal_allowance),
        responsibility_allowance: String(payroll.responsibility_allowance),
        overtime: String(payroll.overtime),
        bonuses: String(payroll.bonuses),
        tax: String(payroll.tax),
        pension: String(payroll.pension),
        loans: String(payroll.loans),
        other_deductions: String(payroll.other_deductions),
        leave_adjustment: String(payroll.leave_adjustment),
        attendance_adjustment: String(payroll.attendance_adjustment),
        salary_grade: payroll.salary_grade || '',
        department: payroll.department || '',
        payment_schedule: payroll.payment_schedule,
        notes: payroll.notes || '',
    });
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');

    const n = (v: string) => Number(v) || 0;
    const totalAllowances = n(form.housing_allowance) + n(form.transport_allowance) + n(form.meal_allowance) + n(form.responsibility_allowance) + n(form.overtime);
    const gross = n(form.basic_salary) + totalAllowances + n(form.bonuses);
    const totalDeductions = n(form.tax) + n(form.pension) + n(form.loans) + n(form.other_deductions) + n(form.leave_adjustment) + n(form.attendance_adjustment);
    const net = gross - totalDeductions;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault(); setSubmitting(true);
        try {
            await api.post(endpoints.finance.payrollAction(payroll.id, 'recalculate'), form);
            onSuccess(); onClose();
        } catch (err: any) { setError(err.message || 'Failed to save salary.'); }
        finally { setSubmitting(false); }
    };

    const field = (label: string, key: keyof typeof form, color = 'text-white') => (
        <div>
            <label className="block text-[10px] font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">{label}</label>
            <input type="number" min="0" step="0.01" value={form[key] as string} onChange={e => setForm(p => ({ ...p, [key]: e.target.value }))}
                className={`w-full px-3 py-2.5 bg-muted/50 border border-border rounded-xl text-sm focus:outline-none focus:border-emerald-500/50 ${color}`} />
        </div>
    );

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overflow-y-auto">
            <div className="w-full max-w-2xl bg-card border border-border rounded-3xl shadow-2xl my-4">
                <div className="p-6 border-b border-border flex items-center justify-between">
                    <div><h2 className="text-lg font-bold text-foreground">Edit Salary Structure</h2><p className="text-xs text-muted-foreground mt-0.5">{payroll.teacher_name} · {MONTH_FULL[(payroll.month) - 1]} {payroll.year}</p></div>
                    <button onClick={onClose} className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-xl transition-all"><X size={18} /></button>
                </div>

                {/* Live Calculator */}
                <div className="px-6 pt-4 pb-2">
                    <div className="grid grid-cols-4 gap-3 p-4 bg-gradient-to-r from-emerald-500/10 to-sky-500/10 border border-emerald-500/20 rounded-2xl text-center">
                        <div><p className="text-[10px] text-muted-foreground mb-1">Gross</p><p className="text-foreground font-black text-sm">{formatCurrency(gross)}</p></div>
                        <div><p className="text-[10px] text-muted-foreground mb-1">Allowances</p><p className="text-emerald-400 font-bold text-sm">{formatCurrency(totalAllowances)}</p></div>
                        <div><p className="text-[10px] text-muted-foreground mb-1">Deductions</p><p className="text-red-400 font-bold text-sm">{formatCurrency(totalDeductions)}</p></div>
                        <div><p className="text-[10px] text-muted-foreground mb-1">Net Pay</p><p className="text-foreground font-black text-base">{formatCurrency(net)}</p></div>
                    </div>
                </div>

                <form onSubmit={handleSubmit} className="p-6 space-y-5">
                    {error && <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-sm">{error}</div>}

                    <div>
                        <p className="text-xs font-bold text-muted-foreground mb-3 uppercase tracking-widest flex items-center gap-2"><Banknote size={14} className="text-white" />Base Salary</p>
                        {field('Basic Salary (₦)', 'basic_salary', 'text-white font-bold')}
                    </div>

                    <div>
                        <p className="text-xs font-bold text-muted-foreground mb-3 uppercase tracking-widest flex items-center gap-2"><Award size={14} className="text-emerald-400" />Allowances</p>
                        <div className="grid grid-cols-2 gap-3">
                            {field('Housing Allowance', 'housing_allowance', 'text-emerald-400')}
                            {field('Transport Allowance', 'transport_allowance', 'text-emerald-400')}
                            {field('Meal Allowance', 'meal_allowance', 'text-emerald-400')}
                            {field('Responsibility Allowance', 'responsibility_allowance', 'text-emerald-400')}
                            {field('Overtime', 'overtime', 'text-emerald-400')}
                            {field('Bonuses', 'bonuses', 'text-sky-400')}
                        </div>
                    </div>

                    <div>
                        <p className="text-xs font-bold text-muted-foreground mb-3 uppercase tracking-widest flex items-center gap-2"><TrendingDown size={14} className="text-red-400" />Deductions</p>
                        <div className="grid grid-cols-2 gap-3">
                            {field('Tax (₦)', 'tax', 'text-red-400')}
                            {field('Pension (₦)', 'pension', 'text-red-400')}
                            {field('Loan Repayment (₦)', 'loans', 'text-red-400')}
                            {field('Other Deductions (₦)', 'other_deductions', 'text-red-400')}
                            {field('Leave Adjustment (₦)', 'leave_adjustment', 'text-amber-400')}
                            {field('Attendance Adjustment (₦)', 'attendance_adjustment', 'text-amber-400')}
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block text-[10px] font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">Salary Grade</label>
                            <input type="text" value={form.salary_grade} onChange={e => setForm(p => ({ ...p, salary_grade: e.target.value }))} placeholder="e.g. GL-08" className="w-full px-3 py-2.5 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500/50" />
                        </div>
                        <div>
                            <label className="block text-[10px] font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">Payment Schedule</label>
                            <select value={form.payment_schedule} onChange={e => setForm(p => ({ ...p, payment_schedule: e.target.value as any }))} className="w-full px-3 py-2.5 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500/50">
                                <option value="monthly" className="bg-card">Monthly</option>
                                <option value="bi_weekly" className="bg-card">Bi-weekly</option>
                                <option value="weekly" className="bg-card">Weekly</option>
                                <option value="contract" className="bg-card">Contract-Based</option>
                            </select>
                        </div>
                    </div>
                    <div>
                        <label className="block text-[10px] font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">Notes</label>
                        <textarea value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} rows={2} placeholder="Optional notes..." className="w-full px-3 py-2.5 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500/50 resize-none" />
                    </div>

                    <div className="flex gap-3 pt-2">
                        <button type="button" onClick={onClose} className="flex-1 py-3 bg-muted/50 hover:bg-muted text-white font-bold rounded-xl border border-border transition-all">Cancel</button>
                        <button type="submit" disabled={submitting} className="flex-2 flex-grow py-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black rounded-xl transition-all flex items-center justify-center gap-2">{submitting ? <><Spinner />Saving...</> : <><CheckCircle size={16} />Save & Recalculate</>}</button>
                    </div>
                </form>
            </div>
        </div>
    );
}

// ── Pay Modal ─────────────────────────────────────────────────────────────────
interface PayModalProps { payroll: Payroll | null; onClose: () => void; onSuccess: () => void; }
function PayModal({ payroll, onClose, onSuccess }: PayModalProps) {
    const [method, setMethod] = useState<'bank_transfer' | 'cash' | 'cheque' | 'gateway'>('bank_transfer');
    const [reference, setReference] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    if (!payroll) return null;
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault(); setSubmitting(true);
        try {
            await api.post(endpoints.finance.payrollAction(payroll.id, 'mark_paid'), { payment_method: method, payment_reference: reference });
            onSuccess(); onClose();
        } catch (err: any) { setError(err.message || 'Payment failed.'); }
        finally { setSubmitting(false); }
    };
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="w-full max-w-md bg-card border border-border rounded-3xl shadow-2xl overflow-hidden">
                <div className="p-6 border-b border-border flex items-center justify-between">
                    <div><h2 className="text-lg font-bold text-foreground">Process Payment</h2><p className="text-xs text-muted-foreground mt-0.5">{payroll.teacher_name} · {MONTH_FULL[payroll.month - 1]} {payroll.year}</p></div>
                    <button onClick={onClose} className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-xl transition-all"><X size={18} /></button>
                </div>
                <div className="p-6 bg-emerald-500/5 border-b border-emerald-500/10">
                    <div className="text-center"><p className="text-sm text-muted-foreground">Net Salary to Pay</p><p className="text-3xl font-black text-emerald-400 mt-1">{formatCurrency(payroll.net_salary)}</p></div>
                </div>
                <form onSubmit={handleSubmit} className="p-6 space-y-4">
                    {error && <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-sm">{error}</div>}
                    <div><label className="block text-xs font-semibold text-muted-foreground mb-2">Payment Method</label>
                        <div className="grid grid-cols-2 gap-2">{(['bank_transfer', 'cash', 'cheque', 'gateway'] as const).map(m => (<button key={m} type="button" onClick={() => setMethod(m)} className={`py-2.5 text-xs font-bold rounded-xl border transition-all capitalize ${method === m ? 'bg-emerald-500 text-slate-950 border-emerald-500' : 'text-muted-foreground border-border bg-muted/50 hover:border-border'}`}>{m.replace('_', ' ')}</button>))}</div>
                    </div>
                    <div><label className="block text-xs font-semibold text-muted-foreground mb-2">Payment Reference (optional)</label><input type="text" value={reference} onChange={e => setReference(e.target.value)} placeholder="Auto-generated if blank" className="w-full px-4 py-3 bg-muted/50 border border-border rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500/50" /></div>
                    <button type="submit" disabled={submitting} className="w-full py-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black rounded-xl transition-all flex items-center justify-center gap-2">{submitting ? <><Spinner />Processing...</> : <><CheckCircle size={16} />Confirm Payment</>}</button>
                </form>
            </div>
        </div>
    );
}

// ── Payslip Drawer ────────────────────────────────────────────────────────────
interface PayslipDrawerProps { payrollId: string | null; onClose: () => void; }
function PayslipDrawer({ payrollId, onClose }: PayslipDrawerProps) {
    const [data, setData] = useState<PayrollDetail | null>(null);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!payrollId) return;
        setLoading(true);
        api.get<PayrollDetail>(endpoints.finance.payrollPayslip(payrollId))
            .then(setData).catch(console.error).finally(() => setLoading(false));
    }, [payrollId]);

    if (!payrollId) return null;
    const d = data;

    return (
        <div className="fixed inset-0 z-50 flex" onClick={onClose}>
            <div className="flex-1 bg-black/50 backdrop-blur-sm" />
            <div className="w-full max-w-lg bg-card border-l border-border overflow-y-auto shadow-2xl" onClick={e => e.stopPropagation()}>
                <div className="p-5 border-b border-border flex items-center justify-between sticky top-0 bg-card z-10">
                    <h2 className="font-bold text-foreground text-base">Payslip Detail</h2>
                    <button onClick={onClose} className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-xl transition-all"><X size={18} /></button>
                </div>
                {loading ? <div className="flex items-center justify-center py-20"><div className="premium-spinner" /></div> : d ? (
                    <div className="p-6 space-y-5">
                        {/* Header */}
                        <div className="p-4 bg-gradient-to-br from-emerald-500/15 to-sky-500/10 border border-emerald-500/20 rounded-2xl">
                            <p className="text-[10px] text-muted-foreground uppercase tracking-widest mb-1">{d.school_name}</p>
                            <h3 className="text-foreground font-black text-lg">{d.staff_name}</h3>
                            <p className="text-muted-foreground text-xs">{d.staff_id} · {d.staff_department}</p>
                            <p className="text-muted-foreground text-xs mt-1">{MONTH_FULL[(d.month) - 1]} {d.year}</p>
                        </div>

                        {/* Earnings */}
                        <div className="bg-muted/50 rounded-2xl border border-border overflow-hidden">
                            <p className="px-4 py-3 text-[10px] font-bold text-muted-foreground uppercase tracking-widest border-b border-border">Earnings</p>
                            <div className="p-4 space-y-2 text-sm">
                                {[
                                    ['Basic Salary', d.basic_salary],
                                    ['Housing Allowance', d.housing_allowance],
                                    ['Transport Allowance', d.transport_allowance],
                                    ['Meal Allowance', d.meal_allowance],
                                    ['Responsibility Allowance', d.responsibility_allowance],
                                    ['Overtime', d.overtime],
                                    ['Bonuses', d.bonuses],
                                ].filter(([, v]) => Number(v) > 0).map(([label, val]) => (
                                    <div key={label as string} className="flex justify-between text-xs">
                                        <span className="text-muted-foreground">{label as string}</span>
                                        <span className="text-emerald-400 font-mono font-bold">{formatCurrency(val as number)}</span>
                                    </div>
                                ))}
                                <div className="flex justify-between pt-2 border-t border-border font-bold">
                                    <span className="text-foreground">Gross Salary</span>
                                    <span className="text-foreground font-mono">{formatCurrency(d.gross_salary)}</span>
                                </div>
                            </div>
                        </div>

                        {/* Deductions */}
                        <div className="bg-muted/50 rounded-2xl border border-border overflow-hidden">
                            <p className="px-4 py-3 text-[10px] font-bold text-muted-foreground uppercase tracking-widest border-b border-border">Deductions</p>
                            <div className="p-4 space-y-2">
                                {[
                                    ['Tax', d.tax],
                                    ['Pension', d.pension],
                                    ['Loan Repayment', d.loans],
                                    ['Other Deductions', d.other_deductions],
                                    ['Leave Adjustment', d.leave_adjustment],
                                    ['Attendance Adjustment', d.attendance_adjustment],
                                ].filter(([, v]) => Number(v) > 0).map(([label, val]) => (
                                    <div key={label as string} className="flex justify-between text-xs">
                                        <span className="text-muted-foreground">{label as string}</span>
                                        <span className="text-red-400 font-mono font-bold">({formatCurrency(val as number)})</span>
                                    </div>
                                ))}
                                <div className="flex justify-between pt-2 border-t border-border font-bold text-xs">
                                    <span className="text-red-400">Total Deductions</span>
                                    <span className="text-red-400 font-mono">({formatCurrency(d.total_deductions)})</span>
                                </div>
                            </div>
                        </div>

                        {/* Net Pay */}
                        <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl flex items-center justify-between">
                            <span className="text-foreground font-bold">Net Salary</span>
                            <span className="text-2xl font-black text-emerald-400">{formatCurrency(d.net_salary)}</span>
                        </div>

                        {/* Status */}
                        <div className="grid grid-cols-2 gap-3 text-xs">
                            <div className="p-3 bg-muted/50 rounded-xl"><p className="text-muted-foreground mb-1">Status</p><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${STATUS_COLORS[d.status] || STATUS_COLORS.draft}`}>{d.status}</span></div>
                            <div className="p-3 bg-muted/50 rounded-xl"><p className="text-muted-foreground mb-1">Payment Date</p><p className="text-foreground font-bold">{d.payment_date ? new Date(d.payment_date).toLocaleDateString() : '—'}</p></div>
                            <div className="col-span-2 p-3 bg-muted/50 rounded-xl"><p className="text-muted-foreground mb-1">Reference</p><p className="text-foreground font-mono text-xs">{d.payment_reference || 'Not yet paid'}</p></div>
                        </div>

                        {/* Audit Log */}
                        {d.audit_logs?.length > 0 && (
                            <div>
                                <p className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-3">Audit Trail</p>
                                <div className="space-y-2 max-h-48 overflow-y-auto">
                                    {d.audit_logs.map(log => (
                                        <div key={log.id} className="flex items-start gap-3 p-3 bg-muted/50 rounded-xl border border-border">
                                            <div className="w-1.5 h-1.5 mt-1.5 rounded-full bg-emerald-500 shrink-0" />
                                            <div>
                                                <p className="text-foreground text-xs font-semibold capitalize">{log.action.replace(/_/g, ' ')}</p>
                                                <p className="text-muted-foreground text-[10px]">{log.user_name || 'System'} · {new Date(log.timestamp).toLocaleString()}</p>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                ) : <p className="text-center py-20 text-muted-foreground">Payslip not found.</p>}
            </div>
        </div>
    );
}

// ── Main Finance Component ────────────────────────────────────────────────────
export default function Finance() {
    const { showAlert } = useDialog();
    const { selectedYear, selectedTerm, isHistorical, allTerms } = useSession();
    const [activeTab, setActiveTab] = useState<Tab>('overview');
    const [payrollSubTab, setPayrollSubTab] = useState<PayrollSubTab>('dashboard');
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [stats, setStats] = useState({ total_outstanding: 0, total_paid: 0, collection_rate: 0 });
    const [feeTypes, setFeeTypes] = useState<FeeType[]>([]);
    const [studentFees, setStudentFees] = useState<StudentFee[]>([]);
    const [payments, setPayments] = useState<PaymentRecord[]>([]);
    const [payroll, setPayroll] = useState<Payroll[]>([]);
    const [payrollSummary, setPayrollSummary] = useState<PayrollSummary>(emptyPayrollSummary);
    const [staffDirectory, setStaffDirectory] = useState<PayrollStaffDirectoryItem[]>([]);
    const [studentDirectory, setStudentDirectory] = useState<StudentDirectoryItem[]>([]);
    const [levels, setLevels] = useState<{ id: string; name: string }[]>([]);

    // Payroll period filter
    const now = new Date();
    const [payrollMonth, setPayrollMonth] = useState(now.getMonth() + 1);
    const [payrollYear, setPayrollYear] = useState(now.getFullYear());

    // Report state
    const [report, setReport] = useState<any>(null);
    const [reportType, setReportType] = useState<string>('monthly_summary');
    const [reportLoading, setReportLoading] = useState(false);

    // Modals
    const [paymentFee, setPaymentFee] = useState<StudentFee | null>(null);
    const [editBillingFee, setEditBillingFee] = useState<StudentFee | null>(null);
    const [editFeeType, setEditFeeType] = useState<FeeType | null>(null);
    const [showBillParent, setShowBillParent] = useState(false);
    const [confirmingPayment, setConfirmingPayment] = useState<PaymentRecord | null>(null);
    const [rejectingPayment, setRejectingPayment] = useState<PaymentRecord | null>(null);
    const [showAddFee, setShowAddFee] = useState(false);
    const [showGenPayroll, setShowGenPayroll] = useState(false);
    const [editPayroll, setEditPayroll] = useState<Payroll | null>(null);
    const [payPayroll, setPayPayroll] = useState<Payroll | null>(null);
    const [reversePayrollId, setReversePayrollId] = useState<string | null>(null);
    const [showBulkPay, setShowBulkPay] = useState(false);
    const [payslipId, setPayslipId] = useState<string | null>(null);

    // Bulk selection
    const [selectedPayrollIds, setSelectedPayrollIds] = useState<Set<string>>(new Set());

    // Filters
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [classFilter, setClassFilter] = useState('');
    const [paymentSearch, setPaymentSearch] = useState('');
    const [paymentConfirmationFilter, setPaymentConfirmationFilter] = useState<'all' | 'pending' | 'confirmed'>('all');
    const [payrollSearch, setPayrollSearch] = useState('');
    const [payrollStatusFilter, setPayrollStatusFilter] = useState('');
    const [dirSearch, setDirSearch] = useState('');
    const [dirRoleFilter, setDirRoleFilter] = useState('');
    const [dirStatusFilter, setDirStatusFilter] = useState('');
    // Pupil directory filters
    const [pupilSearch, setPupilSearch] = useState('');
    const [pupilBillingFilter, setPupilBillingFilter] = useState('');
    const [pupilParentFilter, setPupilParentFilter] = useState<'' | 'linked' | 'unlinked'>('');

    const loadData = useCallback(async (silent = false) => {
        if (!silent) setLoading(true); else setRefreshing(true);
        try {
            // Build session-scoped query params
            const termParam = selectedTerm ? `&term=${selectedTerm.id}` : '';
            const yearParam = selectedYear ? `&academic_year=${selectedYear.id}` : '';
            const scopeParam = termParam || yearParam;

            const [summary, feeTypesRes, studentFeesRes, paymentsRes, payrollRes, payrollSummaryRes, staffDirectoryRes, levelsRes, studentDirectoryRes] = await Promise.all([
                api.get<any>(`${endpoints.finance.studentFees}summary/${termParam}`),
                api.get<any>(endpoints.finance.feeTypes),
                api.get<any>(`${endpoints.finance.studentFees}?${scopeParam}`),
                api.get<any>(`${endpoints.finance.payments}?${scopeParam}`),
                api.get<any>(`${endpoints.finance.payroll}?month=${payrollMonth}&year=${payrollYear}`),
                api.get<any>(`${endpoints.finance.payrollSummary}?month=${payrollMonth}&year=${payrollYear}`),
                api.get<any>(endpoints.finance.payrollStaffDirectory),
                api.get<any>(endpoints.academics.levels),
                api.get<any>(`${endpoints.finance.studentDirectory}?${scopeParam}`).catch(() => []),
            ]);
            setStats(summary);
            setFeeTypes(getList(feeTypesRes));
            setStudentFees(getList(studentFeesRes));
            setPayments(getList(paymentsRes));
            setPayroll(getList(payrollRes));
            setPayrollSummary(payrollSummaryRes || emptyPayrollSummary);
            setStaffDirectory(getList(staffDirectoryRes));
            setStudentDirectory(getList(studentDirectoryRes));
            setLevels(getList(levelsRes));
        } catch (err) { console.error('Failed to fetch finance data', err); }
        finally { setLoading(false); setRefreshing(false); }
    }, [payrollMonth, payrollYear, selectedTerm, selectedYear]);

    useEffect(() => { loadData(); }, [loadData]);

    const classOptions = Array.from(new Set(studentFees.map(f => f.class_name).filter(Boolean))) as string[];

    const filteredFees = studentFees.filter(f => {
        const matchSearch = !search || (f.student_name || '').toLowerCase().includes(search.toLowerCase()) || (f.fee_type_name || '').toLowerCase().includes(search.toLowerCase());
        const matchStatus = !statusFilter || f.status === statusFilter;
        const matchClass = !classFilter || f.class_name === classFilter;
        return matchSearch && matchStatus && matchClass;
    });

    const filteredPayroll = payroll.filter(p => {
        const matchSearch = !payrollSearch ||
            (p.teacher_name || '').toLowerCase().includes(payrollSearch.toLowerCase()) ||
            (p.staff_id || '').toLowerCase().includes(payrollSearch.toLowerCase());
        const matchStatus = !payrollStatusFilter || p.status === payrollStatusFilter;
        return matchSearch && matchStatus;
    });

    const filteredDirectory = staffDirectory.filter(s => {
        const matchSearch = !dirSearch || s.full_name.toLowerCase().includes(dirSearch.toLowerCase()) || s.staff_id.toLowerCase().includes(dirSearch.toLowerCase());
        const matchRole = !dirRoleFilter || s.role === dirRoleFilter;
        const matchStatus = !dirStatusFilter || s.payment_status === dirStatusFilter;
        return matchSearch && matchRole && matchStatus;
    });

    const handlePayrollAction = async (id: string, action: string) => {
        try { await api.post<any>(endpoints.finance.payrollAction(id, action), {}); loadData(true); }
        catch (err: any) { await showAlert({ title: 'Payroll Error', message: err.message || `Failed to ${action} payroll.`, variant: 'danger' }); }
    };

    const handleReversePayroll = (id: string) => {
        setReversePayrollId(id);
    };

    const handleBulkPay = () => {
        if (!selectedPayrollIds.size) return;
        setShowBulkPay(true);
    };

    const handleBulkApprove = async () => {
        if (!selectedPayrollIds.size) return;
        try {
            const res: any = await api.post(endpoints.finance.payrollBulkApprove, { ids: Array.from(selectedPayrollIds) });
            await showAlert({ title: 'Bulk Approval', message: res.message || 'Bulk approval processed.', variant: 'success' });
            setSelectedPayrollIds(new Set());
            loadData(true);
        } catch (err: any) { await showAlert({ title: 'Bulk Approve Failed', message: err.message || 'Bulk approve failed.', variant: 'danger' }); }
    };

    const toggleSelect = (id: string) => {
        setSelectedPayrollIds(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
    };

    const loadReport = async () => {
        setReportLoading(true);
        try {
            const res = await api.get<any>(`${endpoints.finance.payrollReports}?month=${payrollMonth}&year=${payrollYear}&type=${reportType}`);
            setReport(res);
        } catch (err: any) { await showAlert({ title: 'Report Error', message: err.message || 'Failed to load report.', variant: 'danger' }); }
        finally { setReportLoading(false); }
    };

    const pendingPaymentsCount = payments.filter(p => !p.is_confirmed && !p.is_rejected).length;

    const tabs = [
        { id: 'overview', label: 'Overview', icon: BarChart3 },
        { id: 'billing', label: 'Student Billing', icon: Receipt },
        { id: 'pupil-directory', label: 'Pupil Directory', icon: UserCheck },
        { id: 'payments', label: 'Payments', icon: CreditCard, badge: pendingPaymentsCount },
        { id: 'fees', label: 'Fee Structures', icon: TrendingUp },
        { id: 'payroll', label: 'Payroll', icon: Users },
    ];

    const payrollSubTabs: { id: PayrollSubTab; label: string; icon: any }[] = [
        { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
        { id: 'records', label: 'Payroll Records', icon: FileText },
        { id: 'directory', label: 'Staff Directory', icon: Users },
        { id: 'reports', label: 'Reports', icon: FileBarChart2 },
        { id: 'audit', label: 'Audit Log', icon: BookOpen },
    ];

    return (
        <div className="space-y-6 max-w-screen-xl">
            {/* Modals & Drawers */}
            {paymentFee && <PaymentModal fee={paymentFee} onClose={() => setPaymentFee(null)} onSuccess={() => loadData(true)} />}
            {editBillingFee && <EditBillingModal fee={editBillingFee} onClose={() => setEditBillingFee(null)} onSuccess={() => loadData(true)} terms={allTerms} feeTypes={feeTypes} levels={levels} />}
            {editFeeType && <EditFeeTypeModal feeType={editFeeType} onClose={() => setEditFeeType(null)} onSuccess={() => loadData(true)} levels={levels} />}
            {showBillParent && <BillParentModal onClose={() => setShowBillParent(false)} onSuccess={() => loadData(true)} terms={allTerms} feeTypes={feeTypes} />}
            {confirmingPayment && <ConfirmPaymentModal payment={confirmingPayment} onClose={() => setConfirmingPayment(null)} onSuccess={() => loadData(true)} />}
            {rejectingPayment && <RejectPaymentModal payment={rejectingPayment} onClose={() => setRejectingPayment(null)} onSuccess={() => loadData(true)} />}
            {showAddFee && <AddFeeModal onClose={() => setShowAddFee(false)} onSuccess={() => loadData(true)} levels={levels} />}
            {showGenPayroll && <GeneratePayrollModal onClose={() => setShowGenPayroll(false)} onSuccess={() => loadData(true)} />}
            {editPayroll && <EditSalaryModal payroll={editPayroll} onClose={() => setEditPayroll(null)} onSuccess={() => { loadData(true); setEditPayroll(null); }} />}
            {payPayroll && <PayModal payroll={payPayroll} onClose={() => setPayPayroll(null)} onSuccess={() => { loadData(true); setPayPayroll(null); }} />}
            {reversePayrollId && <ReversePayrollModal payrollId={reversePayrollId} onClose={() => setReversePayrollId(null)} onSuccess={() => loadData(true)} />}
            {showBulkPay && <BulkPayMethodModal count={selectedPayrollIds.size} ids={Array.from(selectedPayrollIds)} onClose={() => setShowBulkPay(false)} onSuccess={() => { setSelectedPayrollIds(new Set()); loadData(true); }} />}
            {payslipId && <PayslipDrawer payrollId={payslipId} onClose={() => setPayslipId(null)} />}

            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-black text-foreground font-serif">Finance Management</h1>
                    <p className="text-muted-foreground text-sm">Monitor revenue, billing, and staff payroll</p>
                    {isHistorical && (
                        <div className="mt-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-400 text-xs font-semibold">
                            <History size={13} />
                            Viewing historical session — data is read from a past period
                        </div>
                    )}
                </div>
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2">
                    <SessionSelector />
                    <div className="flex items-center gap-2">
                        <button onClick={() => loadData(true)} disabled={refreshing} className="p-2.5 text-muted-foreground hover:text-foreground bg-muted/50 hover:bg-muted border border-border rounded-xl transition-all disabled:opacity-50">
                            <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
                        </button>
                        <button className="flex items-center gap-2 px-4 py-2 bg-muted/50 border border-border text-white rounded-xl text-sm font-medium hover:bg-muted transition-all" onClick={() => window.print()}>
                            <Download size={16} /><span>Export</span>
                        </button>
                        {activeTab === 'fees' && <button onClick={() => setShowAddFee(true)} className="flex items-center gap-2 px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl font-bold text-sm transition-all shadow-lg shadow-emerald-500/20"><Plus size={16} /><span>Add Fee Type</span></button>}
                        {activeTab === 'billing' && <button onClick={() => setShowBillParent(true)} className="flex items-center gap-2 px-4 py-2.5 bg-violet-500 hover:bg-violet-400 text-white rounded-xl font-bold text-sm transition-all shadow-lg shadow-violet-500/20"><Users size={16} /><span>Bill Parent's Wards</span></button>}
                        {activeTab === 'payroll' && <button onClick={() => setShowGenPayroll(true)} className="flex items-center gap-2 px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl font-bold text-sm transition-all shadow-lg shadow-emerald-500/20"><Plus size={16} /><span>Generate Payroll</span></button>}
                    </div>
                </div>
            </div>

            {/* Stats Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-6 bg-gradient-to-br from-emerald-500/10 to-transparent border border-emerald-500/20 rounded-2xl">
                    <div className="flex items-center justify-between mb-4"><div className="p-2 bg-emerald-500/20 rounded-lg text-emerald-400"><CheckCircle size={20} /></div><span className="text-[10px] font-bold text-emerald-500 uppercase tracking-widest bg-emerald-500/10 px-2 py-1 rounded">Collection Rate</span></div>
                    <p className="text-3xl font-black text-foreground">{stats.collection_rate.toFixed(1)}%</p>
                    <p className="text-muted-foreground text-xs mt-1">Revenue collected this term</p>
                    <div className="mt-3 h-1.5 bg-muted/50 rounded-full overflow-hidden"><div className="h-full bg-gradient-to-r from-emerald-500 to-emerald-400 rounded-full transition-all duration-700" style={{ width: `${Math.min(stats.collection_rate, 100)}%` }} /></div>
                </div>
                <div className="p-6 bg-gradient-to-br from-amber-500/10 to-transparent border border-amber-500/20 rounded-2xl">
                    <div className="flex items-center justify-between mb-4"><div className="p-2 bg-amber-500/20 rounded-lg text-amber-400"><Clock size={20} /></div><ArrowUpRight size={14} className="text-amber-500" /></div>
                    <p className="text-3xl font-black text-foreground">{formatCurrency(stats.total_outstanding)}</p>
                    <p className="text-muted-foreground text-xs mt-1">Total outstanding balances</p>
                </div>
                <div className="p-6 bg-muted/50 border border-border rounded-2xl">
                    <div className="flex items-center justify-between mb-4"><div className="p-2 bg-muted rounded-lg text-muted-foreground"><TrendingUp size={20} /></div><ArrowUpRight size={14} className="text-muted-foreground" /></div>
                    <p className="text-3xl font-black text-foreground">{formatCurrency(stats.total_paid)}</p>
                    <p className="text-muted-foreground text-xs mt-1">Total cash collected (Termly)</p>
                </div>
            </div>

            {/* Main Tabs */}
            <div className="flex gap-2 p-1 bg-muted/50 rounded-2xl border border-border overflow-x-auto no-scrollbar">
                {tabs.map(tab => (
                    <button key={tab.id} id={`finance-tab-${tab.id}`} onClick={() => setActiveTab(tab.id as Tab)}
                        className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold transition-all whitespace-nowrap ${activeTab === tab.id ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/20' : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'}`}>
                        <tab.icon size={16} />{tab.label}
                        {Boolean(tab.badge && tab.badge > 0) && (
                            <span className="px-1.5 py-0.5 text-[10px] font-black rounded-full bg-amber-500 text-slate-950 animate-pulse">
                                {tab.badge}
                            </span>
                        )}
                    </button>
                ))}
            </div>

            {/* Content */}
            {loading ? (
                <div className="flex items-center justify-center py-24"><div className="premium-spinner" /></div>
            ) : (
                <div className="space-y-6">

                    {/* OVERVIEW */}
                    {activeTab === 'overview' && (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                            <div className="p-8 bg-muted/50 rounded-3xl border border-border relative overflow-hidden">
                                <div className="absolute top-0 right-0 p-8 text-emerald-500 opacity-5"><TrendingUp size={140} /></div>
                                <h3 className="text-xl font-bold text-foreground mb-6 flex items-center gap-2"><BarChart3 size={20} className="text-emerald-400" />Financial Summary</h3>
                                <div className="space-y-5">
                                    <div className="flex justify-between items-end border-b border-border pb-4">
                                        <div><p className="text-muted-foreground text-xs uppercase tracking-widest mb-1">Expected Revenue</p><p className="text-2xl font-black text-foreground">{formatCurrency(stats.total_paid + stats.total_outstanding)}</p></div>
                                        <div className="text-right"><p className="text-muted-foreground text-xs uppercase tracking-widest mb-1">Collected</p><p className="text-xl font-bold text-emerald-400">{formatCurrency(stats.total_paid)}</p></div>
                                    </div>
                                    <div className="flex justify-between items-end border-b border-border pb-4">
                                        <div><p className="text-muted-foreground text-xs uppercase tracking-widest mb-1">Pending Students</p><p className="text-lg font-bold text-amber-400">{studentFees.filter(f => f.status !== 'paid').length} students</p></div>
                                        <div className="text-right"><p className="text-muted-foreground text-xs uppercase tracking-widest mb-1">Deficit</p><p className="text-xl font-bold text-red-400">{formatCurrency(stats.total_outstanding)}</p></div>
                                    </div>
                                    <div className="flex justify-between items-center">
                                        <div><p className="text-muted-foreground text-xs uppercase tracking-widest mb-1">Total Transactions</p><p className="text-lg font-bold text-foreground">{payments.length}</p></div>
                                        <div className="text-right"><p className="text-muted-foreground text-xs uppercase tracking-widest mb-1">Monthly Payroll</p><p className="text-lg font-bold text-violet-400">{formatCurrency(payrollSummary.total_monthly_payroll)}</p></div>
                                    </div>
                                </div>
                            </div>
                            <div className="flex flex-col gap-4">
                                <div className="flex-1 bg-muted/50 rounded-3xl border border-border overflow-hidden">
                                    <div className="p-5 border-b border-border"><h3 className="font-bold text-foreground text-sm flex items-center gap-2"><CreditCard size={16} className="text-emerald-400" />Recent Payments</h3></div>
                                    <div className="p-4 space-y-2 max-h-60 overflow-y-auto">
                                        {payments.slice(0, 5).map(p => (
                                            <div key={p.id} className="flex items-center justify-between p-3 bg-muted/40 hover:bg-muted/40 rounded-xl transition-all">
                                                <div><p className="text-xs font-bold text-foreground">{p.student_name}</p><p className="text-[10px] text-muted-foreground mt-0.5 capitalize">{p.payment_method} • {new Date(p.date).toLocaleDateString()}</p></div>
                                                <p className="text-sm font-bold text-emerald-400">{formatCurrency(p.amount)}</p>
                                            </div>
                                        ))}
                                        {payments.length === 0 && <p className="text-muted-foreground text-xs text-center py-6">No payments recorded yet.</p>}
                                    </div>
                                </div>
                                <div className="bg-emerald-500 p-6 rounded-3xl relative overflow-hidden">
                                    <div className="absolute top-0 right-0 p-6 opacity-10 text-slate-900"><Wallet size={100} /></div>
                                    <h3 className="text-slate-950 font-black text-base mb-3">Payment Status</h3>
                                    <div className="grid grid-cols-3 gap-3">
                                        {[
                                            { label: 'Paid', value: studentFees.filter(f => f.status === 'paid').length },
                                            { label: 'Partial', value: studentFees.filter(f => f.status === 'partial').length },
                                            { label: 'Outstanding', value: studentFees.filter(f => f.status === 'outstanding').length },
                                        ].map(s => (
                                            <div key={s.label} className="bg-background rounded-2xl p-3 text-center"><p className="text-2xl font-black text-slate-950">{s.value}</p><p className="text-[10px] font-bold text-slate-950/70 uppercase tracking-wider">{s.label}</p></div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* PUPIL DIRECTORY */}
                    {activeTab === 'pupil-directory' && (() => {
                        const filtered = studentDirectory.filter(s => {
                            const q = pupilSearch.toLowerCase();
                            const matchSearch = !q ||
                                s.full_name.toLowerCase().includes(q) ||
                                (s.admission_number || '').toLowerCase().includes(q) ||
                                (s.class_name || '').toLowerCase().includes(q);
                            const matchBilling = !pupilBillingFilter || s.billing_status === pupilBillingFilter;
                            const matchParent =
                                pupilParentFilter === '' ? true :
                                pupilParentFilter === 'linked' ? s.parent_linked :
                                !s.parent_linked;
                            return matchSearch && matchBilling && matchParent;
                        });

                        const unbilledCount = studentDirectory.filter(s => s.billing_status === 'unbilled').length;
                        const unlinkedCount = studentDirectory.filter(s => !s.parent_linked).length;

                        const billingBadge = (status: StudentDirectoryItem['billing_status']) => {
                            const map: Record<string, string> = {
                                paid: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
                                outstanding: 'bg-red-500/10 text-red-400 border-red-500/20',
                                partial: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
                                unbilled: 'bg-slate-500/15 text-muted-foreground border-slate-500/20',
                                mixed: 'bg-violet-500/10 text-violet-400 border-violet-500/20',
                            };
                            return map[status] || map.unbilled;
                        };

                        return (
                            <div className="space-y-4">
                                {/* Alert banners */}
                                {(unbilledCount > 0 || unlinkedCount > 0) && (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        {unbilledCount > 0 && (
                                            <button
                                                onClick={() => { setPupilBillingFilter('unbilled'); setPupilParentFilter(''); }}
                                                className="flex items-center gap-3 p-4 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-left hover:bg-amber-500/15 transition-all"
                                            >
                                                <AlertCircle size={20} className="text-amber-400 shrink-0" />
                                                <div>
                                                    <p className="text-sm font-black text-amber-400">{unbilledCount} Unbilled Pupil{unbilledCount !== 1 ? 's' : ''}</p>
                                                    <p className="text-xs text-amber-400/60">No fee assigned this term — click to filter</p>
                                                </div>
                                            </button>
                                        )}
                                        {unlinkedCount > 0 && (
                                            <button
                                                onClick={() => { setPupilParentFilter('unlinked'); setPupilBillingFilter(''); }}
                                                className="flex items-center gap-3 p-4 bg-violet-500/10 border border-violet-500/30 rounded-2xl text-left hover:bg-violet-500/15 transition-all"
                                            >
                                                <User size={20} className="text-violet-400 shrink-0" />
                                                <div>
                                                    <p className="text-sm font-black text-violet-400">{unlinkedCount} Pupil{unlinkedCount !== 1 ? 's' : ''} Without Parent</p>
                                                    <p className="text-xs text-violet-400/60">No parent account linked — won't appear on parent portal</p>
                                                </div>
                                            </button>
                                        )}
                                    </div>
                                )}

                                {/* Filter bar */}
                                <div className="p-4 bg-muted/50 rounded-2xl border border-border flex flex-col sm:flex-row items-start sm:items-center gap-3">
                                    <div className="relative flex-1 max-w-xs">
                                        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                                        <input
                                            id="pupil-dir-search"
                                            type="text"
                                            value={pupilSearch}
                                            onChange={e => setPupilSearch(e.target.value)}
                                            placeholder="Name, admission no., class..."
                                            className="w-full pl-9 pr-4 py-2 bg-muted/50 border border-border rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500/50"
                                        />
                                    </div>
                                    <FilterDropdown
                                        value={pupilBillingFilter}
                                        options={[
                                            { id: '', label: 'All Billing Status' },
                                            { id: 'unbilled', label: 'Unbilled' },
                                            { id: 'outstanding', label: 'Outstanding' },
                                            { id: 'partial', label: 'Partial' },
                                            { id: 'paid', label: 'Paid' },
                                        ]}
                                        onChange={setPupilBillingFilter}
                                        placeholder="All Billing"
                                        colorTheme="amber"
                                    />
                                    <FilterDropdown
                                        value={pupilParentFilter}
                                        options={[
                                            { id: '', label: 'All Pupils' },
                                            { id: 'linked', label: 'Parent Linked' },
                                            { id: 'unlinked', label: 'No Parent' },
                                        ]}
                                        onChange={v => setPupilParentFilter(v as '' | 'linked' | 'unlinked')}
                                        placeholder="Parent"
                                        colorTheme="purple"
                                    />
                                    {(pupilBillingFilter || pupilParentFilter || pupilSearch) && (
                                        <button
                                            onClick={() => { setPupilSearch(''); setPupilBillingFilter(''); setPupilParentFilter(''); }}
                                            className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
                                        >
                                            <X size={12} /> Clear
                                        </button>
                                    )}
                                    <span className="text-xs text-muted-foreground ml-auto">{filtered.length} pupil{filtered.length !== 1 ? 's' : ''}</span>
                                </div>

                                {/* Table */}
                                <div className="bg-muted/50 rounded-2xl border border-border overflow-hidden">
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-left">
                                            <thead>
                                                <tr className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider border-b border-border bg-muted/40">
                                                    <th className="px-5 py-4">Pupil</th>
                                                    <th className="px-5 py-4">Class</th>
                                                    <th className="px-5 py-4">Billing Status</th>
                                                    <th className="px-5 py-4 text-right">Fees</th>
                                                    <th className="px-5 py-4 text-right">Total Amount</th>
                                                    <th className="px-5 py-4">Parent Account</th>
                                                </tr>
                                            </thead>
                                            <tbody className="text-xs">
                                                {filtered.map(pupil => (
                                                    <tr key={pupil.id} className="border-b border-border hover:bg-muted/40 transition-all">
                                                        <td className="px-5 py-3.5">
                                                            <div className="flex items-center gap-3">
                                                                {pupil.profile_photo_url ? (
                                                                    <img src={pupil.profile_photo_url} alt="" className="w-8 h-8 rounded-full object-cover" />
                                                                ) : (
                                                                    <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center text-muted-foreground font-bold text-xs">
                                                                        {pupil.full_name.charAt(0)}
                                                                    </div>
                                                                )}
                                                                <div>
                                                                    <p className="text-foreground font-semibold">{pupil.full_name}</p>
                                                                    {pupil.admission_number && (
                                                                        <p className="text-muted-foreground font-mono text-[10px]">{pupil.admission_number}</p>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </td>
                                                        <td className="px-5 py-3.5 text-muted-foreground">{pupil.class_name || '—'}</td>
                                                        <td className="px-5 py-3.5">
                                                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${billingBadge(pupil.billing_status)}`}>
                                                                {pupil.billing_status}
                                                            </span>
                                                        </td>
                                                        <td className="px-5 py-3.5 text-right">
                                                            {pupil.fee_count === 0 ? (
                                                                <span className="text-muted-foreground">—</span>
                                                            ) : (
                                                                <span className="text-foreground/85">
                                                                    <span className="text-emerald-400">{pupil.fees_paid}</span>
                                                                    <span className="text-muted-foreground">/{pupil.fee_count}</span>
                                                                    <span className="text-muted-foreground ml-1">paid</span>
                                                                </span>
                                                            )}
                                                        </td>
                                                        <td className="px-5 py-3.5 text-right font-mono text-foreground/85">
                                                            {pupil.total_fee_amount > 0 ? formatCurrency(pupil.total_fee_amount) : <span className="text-muted-foreground">—</span>}
                                                        </td>
                                                        <td className="px-5 py-3.5">
                                                            {pupil.parent_linked ? (
                                                                <div className="flex items-center gap-1.5 text-emerald-400">
                                                                    <UserCheck size={13} />
                                                                    <span className="text-[10px] font-bold">{pupil.parent_name || 'Linked'}</span>
                                                                </div>
                                                            ) : (
                                                                <div className="flex items-center gap-1.5 text-violet-400">
                                                                    <User size={13} />
                                                                    <span className="text-[10px] font-bold">No parent</span>
                                                                </div>
                                                            )}
                                                        </td>
                                                    </tr>
                                                ))}
                                                {filtered.length === 0 && (
                                                    <tr>
                                                        <td colSpan={6} className="text-center py-16 text-muted-foreground">
                                                            <Users size={32} className="mx-auto mb-2 opacity-30" />
                                                            No pupils match the current filters.
                                                        </td>
                                                    </tr>
                                                )}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            </div>
                        );
                    })()}

                    {/* BILLING */}
                    {activeTab === 'billing' && (
                        <div className="bg-muted/50 rounded-2xl border border-border overflow-hidden">
                            <div className="p-4 border-b border-border flex flex-col sm:flex-row items-start sm:items-center gap-3 bg-muted/40">
                                <div className="relative flex-1 max-w-xs"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><input id="billing-search" type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search pupil or fee..." className="w-full pl-9 pr-4 py-2 bg-muted/50 border border-border rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500/50" /></div>
                                <FilterDropdown value={classFilter} options={[{ id: '', label: 'All Classes' }, ...classOptions.map(cls => ({ id: cls, label: cls }))]} onChange={setClassFilter} placeholder="All Classes" colorTheme="amber" />
                                <FilterDropdown value={statusFilter} options={[{ id: '', label: 'All Status' }, { id: 'paid', label: 'Paid' }, { id: 'partial', label: 'Partial' }, { id: 'outstanding', label: 'Outstanding' }]} onChange={setStatusFilter} placeholder="All Status" colorTheme="amber" />
                                <span className="text-xs text-muted-foreground">{filteredFees.length} records</span>
                            </div>
                            <div className="overflow-x-auto">
                                <table className="w-full text-left">
                                    <thead><tr className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider border-b border-border bg-muted/40"><th className="px-6 py-4">Pupil</th><th className="px-6 py-4">Class</th><th className="px-6 py-4">Fee Type</th><th className="px-6 py-4">Term</th><th className="px-6 py-4">Total</th><th className="px-6 py-4">Paid</th><th className="px-6 py-4">Balance</th><th className="px-6 py-4">Status</th><th className="px-6 py-4">Actions</th></tr></thead>
                                    <tbody className="text-xs">
                                        {filteredFees.map(fee => (
                                            <tr key={fee.id} className="border-b border-border hover:bg-muted/40 transition-all">
                                                <td className="px-6 py-4 text-foreground font-semibold">{fee.student_name || '—'}</td>
                                                <td className="px-6 py-4 text-muted-foreground">{fee.class_name || '—'}</td>
                                                <td className="px-6 py-4 text-muted-foreground">{fee.fee_type_name || '—'}</td>
                                                <td className="px-6 py-4 text-muted-foreground">{fee.term_name || '—'}</td>
                                                <td className="px-6 py-4 text-foreground/85 font-mono">{formatCurrency(Number(fee.amount_paid) + Number(fee.balance))}</td>
                                                <td className="px-6 py-4 text-emerald-400 font-mono">{formatCurrency(fee.amount_paid)}</td>
                                                <td className="px-6 py-4 text-red-400 font-mono">{formatCurrency(fee.balance)}</td>
                                                <td className="px-6 py-4"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${fee.status === 'paid' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : fee.status === 'partial' ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20' : 'bg-red-500/10 text-red-400 border border-red-500/20'}`}>{fee.status}</span></td>
                                                <td className="px-6 py-4">
                                                    <div className="flex items-center gap-1.5">
                                                        {fee.status !== 'paid' && (<button onClick={() => setPaymentFee(fee)} className="flex items-center gap-1 px-2.5 py-1.5 bg-emerald-500/10 hover:bg-emerald-500 text-emerald-400 hover:text-slate-950 border border-emerald-500/20 rounded-lg text-[10px] font-bold transition-all"><DollarSign size={11} />Pay</button>)}
                                                        <button onClick={() => setEditBillingFee(fee)} className="flex items-center gap-1 px-2.5 py-1.5 bg-sky-500/10 hover:bg-sky-500 text-sky-400 hover:text-slate-950 border border-sky-500/20 rounded-lg text-[10px] font-bold transition-all" title="Edit billing record"><Edit2 size={11} />Edit</button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                        {filteredFees.length === 0 && <tr><td colSpan={9} className="text-center py-16 text-muted-foreground"><FileText size={32} className="mx-auto mb-2 opacity-30" />No billing records found.</td></tr>}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* PAYMENTS */}
                    {activeTab === 'payments' && (() => {
                        const filteredPayments = payments.filter(payment => {
                            const matchFilter =
                                paymentConfirmationFilter === 'all' ? true :
                                paymentConfirmationFilter === 'pending' ? !payment.is_confirmed :
                                payment.is_confirmed;
                            const q = paymentSearch.toLowerCase().trim();
                            const matchSearch = !q ||
                                (payment.student_name || '').toLowerCase().includes(q) ||
                                (payment.parent_name || '').toLowerCase().includes(q) ||
                                (payment.fee_type_name || '').toLowerCase().includes(q) ||
                                (payment.transaction_id || '').toLowerCase().includes(q) ||
                                (payment.receipt_number || '').toLowerCase().includes(q) ||
                                (payment.admission_number || '').toLowerCase().includes(q);
                            return matchFilter && matchSearch;
                        });
                        const confirmedCount = payments.filter(p => p.is_confirmed).length;

                        return (
                            <div className="space-y-4">
                                {/* Filter bar */}
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-muted/50 rounded-2xl border border-border">
                                    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                                        <button
                                            onClick={() => setPaymentConfirmationFilter('all')}
                                            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${paymentConfirmationFilter === 'all' ? 'bg-emerald-500 text-slate-950 shadow-md' : 'text-muted-foreground hover:text-foreground bg-muted/50'}`}
                                        >
                                            All Payments ({payments.length})
                                        </button>
                                        <button
                                            onClick={() => setPaymentConfirmationFilter('pending')}
                                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${paymentConfirmationFilter === 'pending' ? 'bg-amber-500 text-slate-950 shadow-md' : 'text-muted-foreground hover:text-foreground bg-muted/50'}`}
                                        >
                                            <Clock size={12} />
                                            Pending Review ({pendingPaymentsCount})
                                            {pendingPaymentsCount > 0 && (
                                                <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                                            )}
                                        </button>
                                        <button
                                            onClick={() => setPaymentConfirmationFilter('confirmed')}
                                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${paymentConfirmationFilter === 'confirmed' ? 'bg-emerald-500 text-slate-950 shadow-md' : 'text-muted-foreground hover:text-foreground bg-muted/50'}`}
                                        >
                                            <CheckCircle size={12} />
                                            Confirmed ({confirmedCount})
                                        </button>
                                    </div>
                                    <div className="relative sm:w-72">
                                        <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                                        <input
                                            type="text"
                                            value={paymentSearch}
                                            onChange={e => setPaymentSearch(e.target.value)}
                                            placeholder="Search student, parent, ref..."
                                            className="w-full pl-9 pr-4 py-2 bg-muted/50 border border-border rounded-xl text-white text-xs focus:outline-none focus:border-emerald-500/50"
                                        />
                                        {paymentSearch && (
                                            <button onClick={() => setPaymentSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                                                <X size={12} />
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {/* Payments list */}
                                <div className="space-y-3">
                                    {filteredPayments.map(payment => (
                                        <div
                                            key={payment.id}
                                            className={`p-5 rounded-2xl border transition-all ${
                                                !payment.is_confirmed
                                                    ? 'bg-amber-500/[0.04] border-amber-500/20 hover:border-amber-500/40'
                                                    : 'bg-muted/50 border-border hover:bg-muted/40'
                                            }`}
                                        >
                                            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                                                {/* Left details */}
                                                <div className="flex items-start gap-4">
                                                    <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                                                        !payment.is_confirmed ? 'bg-amber-500/10 text-amber-400' : 'bg-emerald-500/10 text-emerald-400'
                                                    }`}>
                                                        <Banknote size={22} />
                                                    </div>
                                                    <div>
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <p className="text-base font-bold text-foreground">{payment.student_name || 'Unknown Student'}</p>
                                                            {payment.admission_number && (
                                                                <span className="px-2 py-0.5 rounded-md bg-muted text-foreground/85 font-mono text-[10px]">
                                                                    {payment.admission_number}
                                                                </span>
                                                            )}
                                                            {payment.class_name && (
                                                                <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400 text-[10px] font-bold">
                                                                    {payment.class_name}
                                                                </span>
                                                            )}
                                                            {/* Confirmation badge */}
                                                            {payment.is_confirmed ? (
                                                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                                                                    <CheckCircle size={10} /> Confirmed
                                                                </span>
                                                            ) : (
                                                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/30 animate-pulse">
                                                                    <Clock size={10} /> Pending Confirmation
                                                                </span>
                                                            )}
                                                        </div>

                                                        {/* Metadata row */}
                                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs text-muted-foreground">
                                                            {payment.parent_name && (
                                                                <span className="flex items-center gap-1 text-foreground/85">
                                                                    <User size={11} className="text-muted-foreground" />
                                                                    <span className="text-muted-foreground">Parent:</span> {payment.parent_name}
                                                                </span>
                                                            )}
                                                            {payment.fee_type_name && (
                                                                <span className="text-muted-foreground">
                                                                    {payment.fee_type_name}
                                                                </span>
                                                            )}
                                                            <span className="text-muted-foreground">·</span>
                                                            <span className="capitalize text-muted-foreground">
                                                                {payment.payment_method}
                                                            </span>
                                                            <span className="text-muted-foreground">·</span>
                                                            <span className="text-muted-foreground">
                                                                {new Date(payment.date).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })}
                                                            </span>
                                                        </div>

                                                        {/* Transaction / Receipt & Notes */}
                                                        <div className="flex flex-wrap items-center gap-3 mt-2 text-[11px]">
                                                            {payment.receipt_number && (
                                                                <span className="text-emerald-400/90 font-mono">
                                                                    Receipt: {payment.receipt_number}
                                                                </span>
                                                            )}
                                                            {payment.transaction_id && (
                                                                <span className="text-muted-foreground font-mono">
                                                                    Ref: {payment.transaction_id}
                                                                </span>
                                                            )}
                                                            {payment.confirmed_by_name && (
                                                                <span className="text-muted-foreground">
                                                                    Confirmed by {payment.confirmed_by_name}
                                                                </span>
                                                            )}
                                                            {payment.notes && (
                                                                <span className="text-amber-400/80 italic">
                                                                    Note: {payment.notes}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* Right: Amount & Actions */}
                                                <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-border">
                                                    <div className="text-right">
                                                        <p className="text-lg font-black text-emerald-400 font-mono">
                                                            {formatCurrency(payment.amount)}
                                                        </p>
                                                        {payment.balance_after !== undefined && (
                                                            <p className="text-[10px] text-muted-foreground">
                                                                Balance after: {formatCurrency(payment.balance_after)}
                                                            </p>
                                                        )}
                                                    </div>

                                                    {/* Admin actions for pending payments */}
                                                    {!payment.is_confirmed && (
                                                        <div className="flex items-center gap-2">
                                                            <button
                                                                onClick={() => setConfirmingPayment(payment)}
                                                                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-xl transition-all shadow-md shadow-emerald-500/20"
                                                                title="Verify and confirm payment"
                                                            >
                                                                <ThumbsUp size={13} />
                                                                <span>Confirm</span>
                                                            </button>
                                                            <button
                                                                onClick={() => setRejectingPayment(payment)}
                                                                className="flex items-center gap-1.5 px-3 py-1.5 bg-red-500/10 hover:bg-red-500 text-red-400 hover:text-foreground border border-red-500/20 font-bold text-xs rounded-xl transition-all"
                                                                title="Reject payment"
                                                            >
                                                                <ThumbsDown size={13} />
                                                                <span>Reject</span>
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    ))}

                                    {filteredPayments.length === 0 && (
                                        <div className="flex flex-col items-center justify-center py-20 bg-muted/50 rounded-3xl border border-dashed border-border">
                                            <CreditCard size={32} className="text-muted-foreground mb-3" />
                                            <p className="text-muted-foreground text-sm font-semibold">
                                                {paymentConfirmationFilter === 'pending'
                                                    ? 'No payments pending review'
                                                    : paymentConfirmationFilter === 'confirmed'
                                                    ? 'No confirmed payments found'
                                                    : 'No payments found'}
                                            </p>
                                            <p className="text-muted-foreground text-xs mt-1">
                                                {paymentSearch
                                                    ? 'Try adjusting your search query'
                                                    : paymentConfirmationFilter === 'pending'
                                                    ? 'All gateway and online payments have been reviewed!'
                                                    : 'Payments recorded in the system will appear here.'}
                                            </p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })()}

                    {/* FEE STRUCTURES */}
                    {activeTab === 'fees' && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                            {feeTypes.map(ft => (
                                <div key={ft.id} className="p-5 bg-muted/50 border border-border rounded-2xl hover:border-border transition-all group relative">
                                    <div className="flex items-start justify-between mb-3">
                                        <div className="p-2 bg-emerald-500/10 rounded-lg text-emerald-400"><Receipt size={18} /></div>
                                        <div className="flex items-center gap-2">
                                            <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest bg-muted/50 px-2 py-1 rounded">{ft.level_name || 'All Levels'}</span>
                                            <button
                                                onClick={() => setEditFeeType(ft)}
                                                className="p-1.5 bg-sky-500/10 hover:bg-sky-500 text-sky-400 hover:text-slate-950 border border-sky-500/20 rounded-lg transition-all"
                                                title="Edit fee type"
                                            >
                                                <Edit2 size={12} />
                                            </button>
                                        </div>
                                    </div>
                                    <p className="font-bold text-foreground text-base">{ft.name}</p>
                                    <p className="text-muted-foreground text-xs mt-1 mb-3">{ft.description || 'No description'}</p>
                                    <p className="text-2xl font-black text-emerald-400">{formatCurrency(ft.amount)}</p>
                                </div>
                            ))}
                            {feeTypes.length === 0 && <div className="col-span-3 flex flex-col items-center justify-center py-20 bg-muted/50 rounded-3xl border border-dashed border-border"><TrendingUp size={32} className="text-muted-foreground mb-3" /><p className="text-muted-foreground text-sm">No fee types created yet.</p><button onClick={() => setShowAddFee(true)} className="mt-3 flex items-center gap-2 px-4 py-2 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-xl text-sm font-bold hover:bg-emerald-500/20 transition-all"><Plus size={14} />Create First Fee Type</button></div>}
                        </div>
                    )}

                    {/* ── PAYROLL ───────────────────────────────────────────────────────────── */}
                    {activeTab === 'payroll' && (
                        <div className="space-y-5">
                            {/* Period Picker */}
                            <div className="flex items-center gap-3">
                                <div className="flex items-center gap-2 p-1 bg-muted/50 rounded-xl border border-border">
                                    {payrollSubTabs.map(st => (
                                        <button key={st.id} onClick={() => setPayrollSubTab(st.id)}
                                            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${payrollSubTab === st.id ? 'bg-emerald-500 text-slate-950' : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'}`}>
                                            <st.icon size={13} />{st.label}
                                        </button>
                                    ))}
                                </div>
                                <div className="ml-auto flex items-center gap-2">
                                    <select value={payrollMonth} onChange={e => setPayrollMonth(Number(e.target.value))} className="px-3 py-2 bg-muted/50 border border-border rounded-xl text-white text-xs focus:outline-none">
                                        {MONTH_NAMES.map((m, i) => <option key={i} value={i + 1} className="bg-card">{m}</option>)}
                                    </select>
                                    <input type="number" value={payrollYear} onChange={e => setPayrollYear(Number(e.target.value))} className="w-20 px-3 py-2 bg-muted/50 border border-border rounded-xl text-white text-xs focus:outline-none" />
                                </div>
                            </div>

                            {/* ── Dashboard ── */}
                            {payrollSubTab === 'dashboard' && (
                                <div className="space-y-5">
                                    {/* 8 Metric Cards */}
                                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                                        {[
                                            { label: 'Monthly Payroll', value: formatCurrency(payrollSummary.total_monthly_payroll), icon: Wallet, color: 'from-emerald-500/15 border-emerald-500/20', iconColor: 'text-emerald-400' },
                                            { label: 'Staff Paid', value: `${payrollSummary.staff_paid} / ${payrollSummary.total_staff}`, icon: UserCheck, color: 'from-sky-500/15 border-sky-500/20', iconColor: 'text-sky-400' },
                                            { label: 'Pending Payments', value: String(payrollSummary.pending_salary_payments), icon: Clock, color: 'from-amber-500/15 border-amber-500/20', iconColor: 'text-amber-400' },
                                            { label: 'Completion', value: `${payrollSummary.payroll_completion}%`, icon: ShieldCheck, color: 'from-violet-500/15 border-violet-500/20', iconColor: 'text-violet-400' },
                                            { label: 'Total Allowances', value: formatCurrency(payrollSummary.total_allowances), icon: Award, color: 'from-teal-500/15 border-teal-500/20', iconColor: 'text-teal-400' },
                                            { label: 'Total Bonuses', value: formatCurrency(payrollSummary.total_bonuses), icon: CircleDollarSign, color: 'from-pink-500/15 border-pink-500/20', iconColor: 'text-pink-400' },
                                            { label: 'Total Deductions', value: formatCurrency(payrollSummary.total_deductions), icon: TrendingDown, color: 'from-red-500/15 border-red-500/20', iconColor: 'text-red-400' },
                                            { label: 'Payroll Due Date', value: payrollSummary.payroll_due_date ? new Date(payrollSummary.payroll_due_date).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' }) : 'Not set', icon: Calendar, color: 'from-orange-500/15 border-orange-500/20', iconColor: 'text-orange-400' },
                                        ].map(card => (
                                            <div key={card.label} className={`p-5 bg-gradient-to-br ${card.color} border rounded-2xl`}>
                                                <card.icon size={18} className={`${card.iconColor} mb-3`} />
                                                <p className="text-xl font-black text-foreground">{card.value}</p>
                                                <p className="text-muted-foreground text-xs mt-1">{card.label}</p>
                                            </div>
                                        ))}
                                    </div>

                                    {/* Status + Processing */}
                                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                                        <div className="lg:col-span-2 bg-muted/50 border border-border rounded-2xl p-5">
                                            <h3 className="text-foreground font-bold text-sm mb-4 flex items-center gap-2"><BarChart3 size={15} className="text-emerald-400" />Payroll Breakdown · {MONTH_FULL[payrollMonth - 1]} {payrollYear}</h3>
                                            <div className="space-y-3">
                                                {[
                                                    { label: 'Basic Salary', value: payrollSummary.total_basic_salary, color: 'bg-white' },
                                                    { label: 'Total Allowances', value: payrollSummary.total_allowances, color: 'bg-emerald-500' },
                                                    { label: 'Total Bonuses', value: payrollSummary.total_bonuses, color: 'bg-sky-500' },
                                                    { label: 'Total Deductions', value: payrollSummary.total_deductions, color: 'bg-red-500' },
                                                    { label: 'Net Payroll', value: payrollSummary.total_monthly_payroll, color: 'bg-violet-500' },
                                                ].map(row => {
                                                    const max = Math.max(payrollSummary.total_monthly_payroll, payrollSummary.total_basic_salary, 1);
                                                    return (
                                                        <div key={row.label}>
                                                            <div className="flex justify-between text-xs mb-1"><span className="text-muted-foreground">{row.label}</span><span className="text-foreground font-mono font-bold">{formatCurrency(row.value)}</span></div>
                                                            <div className="h-1.5 bg-muted/50 rounded-full overflow-hidden"><div className={`h-full ${row.color} rounded-full transition-all duration-700`} style={{ width: `${Math.min((row.value / max) * 100, 100)}%` }} /></div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                        <div className="bg-muted/50 border border-border rounded-2xl p-5">
                                            <h3 className="text-foreground font-bold text-sm mb-4 flex items-center gap-2"><ShieldCheck size={15} className="text-violet-400" />Processing Status</h3>
                                            <div className="space-y-2 text-xs">
                                                {(['draft', 'preview', 'approved', 'locked', 'paid', 'reversed'] as const).map(s => {
                                                    const count = payroll.filter(p => p.status === s).length;
                                                    return (
                                                        <div key={s} className="flex items-center justify-between p-2.5 bg-muted/40 rounded-xl border border-border">
                                                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${STATUS_COLORS[s]}`}>{s}</span>
                                                            <span className="text-foreground font-bold">{count}</span>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* ── Records ── */}
                            {payrollSubTab === 'records' && (
                                <div className="space-y-4">
                                    {/* Search & Filters */}
                                    <div className="flex flex-wrap gap-3 items-center">
                                        <div className="relative flex-1 min-w-[200px] max-w-xs"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><input type="text" value={payrollSearch} onChange={e => setPayrollSearch(e.target.value)} placeholder="Search staff..." className="w-full pl-9 pr-4 py-2 bg-muted/50 border border-border rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500/50" /></div>
                                        <FilterDropdown value={payrollStatusFilter} options={[{ id: '', label: 'All Status' }, ...(['draft', 'preview', 'approved', 'locked', 'processing', 'paid', 'failed', 'reversed']).map(s => ({ id: s, label: s.charAt(0).toUpperCase() + s.slice(1) }))]} onChange={setPayrollStatusFilter} placeholder="All Status" colorTheme="emerald" />

                                        {/* Bulk Actions */}
                                        {selectedPayrollIds.size > 0 && (
                                            <div className="flex items-center gap-2 ml-auto">
                                                <span className="text-xs text-muted-foreground">{selectedPayrollIds.size} selected</span>
                                                <button onClick={handleBulkApprove} className="flex items-center gap-1.5 px-3 py-2 bg-sky-500/10 hover:bg-sky-500 text-sky-400 hover:text-slate-950 border border-sky-500/20 rounded-xl text-xs font-bold transition-all"><ShieldCheck size={13} />Approve All</button>
                                                <button onClick={handleBulkPay} className="flex items-center gap-1.5 px-3 py-2 bg-emerald-500/10 hover:bg-emerald-500 text-emerald-400 hover:text-slate-950 border border-emerald-500/20 rounded-xl text-xs font-bold transition-all"><CheckCircle size={13} />Pay All</button>
                                            </div>
                                        )}
                                    </div>

                                    <div className="bg-muted/50 rounded-2xl border border-border overflow-hidden">
                                        <div className="overflow-x-auto">
                                            <table className="w-full text-left">
                                                <thead><tr className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider border-b border-border bg-muted/40">
                                                    <th className="px-4 py-4">
                                                        <button onClick={() => setSelectedPayrollIds(selectedPayrollIds.size === filteredPayroll.length ? new Set() : new Set(filteredPayroll.map(p => p.id)))} className="text-muted-foreground hover:text-foreground transition-colors">
                                                            {selectedPayrollIds.size === filteredPayroll.length && filteredPayroll.length > 0 ? <CheckSquare size={14} /> : <Square size={14} />}
                                                        </button>
                                                    </th>
                                                    <th className="px-4 py-4">Staff</th><th className="px-4 py-4">Period</th><th className="px-4 py-4">Basic</th><th className="px-4 py-4">Allowances</th><th className="px-4 py-4">Deductions</th><th className="px-4 py-4">Net Pay</th><th className="px-4 py-4">Status</th><th className="px-4 py-4 min-w-[220px]">Actions</th>
                                                </tr></thead>
                                                <tbody className="text-xs">
                                                    {filteredPayroll.map(p => (
                                                        <tr key={p.id} className={`border-b border-border hover:bg-muted/40 transition-all ${selectedPayrollIds.has(p.id) ? 'bg-emerald-500/5' : ''}`}>
                                                            <td className="px-4 py-4"><button onClick={() => toggleSelect(p.id)} className="text-muted-foreground hover:text-emerald-400 transition-colors">{selectedPayrollIds.has(p.id) ? <CheckSquare size={14} className="text-emerald-400" /> : <Square size={14} />}</button></td>
                                                            <td className="px-4 py-4">
                                                                <div className="flex items-center gap-2">
                                                                    {p.profile_photo_url ? <img src={p.profile_photo_url} alt="" className="w-7 h-7 rounded-lg object-cover border border-border" /> : <div className="w-7 h-7 rounded-lg bg-slate-700 flex items-center justify-center text-[10px] font-bold text-foreground">{(p.teacher_name || '?')[0]}</div>}
                                                                    <div><p className="text-foreground font-semibold">{p.teacher_name || '—'}</p><p className="text-muted-foreground text-[10px]">{p.staff_id || ''} · <span className="capitalize">{p.staff_role}</span></p></div>
                                                                </div>
                                                            </td>
                                                            <td className="px-4 py-4 text-muted-foreground">{MONTH_NAMES[p.month - 1]} {p.year}</td>
                                                            <td className="px-4 py-4 text-foreground/85 font-mono">{formatCurrency(p.basic_salary)}</td>
                                                            <td className="px-4 py-4 text-emerald-400 font-mono">{formatCurrency(p.total_allowances)}</td>
                                                            <td className="px-4 py-4 text-red-400 font-mono">{formatCurrency(p.total_deductions)}</td>
                                                            <td className="px-4 py-4 text-foreground font-black font-mono">{formatCurrency(p.net_salary)}</td>
                                                            <td className="px-4 py-4"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${STATUS_COLORS[p.status] || STATUS_COLORS.draft}`}>{p.status}</span></td>
                                                            <td className="px-4 py-4">
                                                                <div className="flex items-center gap-1.5">
                                                                    <button onClick={() => setPayslipId(p.id)} className="p-1.5 bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground border border-border rounded-lg transition-all" title="View payslip"><Eye size={12} /></button>
                                                                    {!['paid', 'locked', 'reversed', 'cancelled'].includes(p.status) && <button onClick={() => setEditPayroll(p)} className="p-1.5 bg-sky-500/10 hover:bg-sky-500 text-sky-400 hover:text-slate-950 border border-sky-500/20 rounded-lg transition-all" title="Edit salary"><Edit2 size={12} /></button>}
                                                                    {p.status === 'draft' && <button onClick={() => handlePayrollAction(p.id, 'preview')} className="p-1.5 bg-slate-500/10 hover:bg-slate-500 text-muted-foreground hover:text-foreground border border-slate-500/20 rounded-lg transition-all" title="Set to Preview"><Eye size={12} /></button>}
                                                                    {['draft', 'preview'].includes(p.status) && <button onClick={() => handlePayrollAction(p.id, 'approve')} className="p-1.5 bg-blue-500/10 hover:bg-blue-500 text-blue-400 hover:text-slate-950 border border-blue-500/20 rounded-lg transition-all" title="Approve"><ShieldCheck size={12} /></button>}
                                                                    {p.status === 'approved' && <button onClick={() => handlePayrollAction(p.id, 'lock')} className="p-1.5 bg-violet-500/10 hover:bg-violet-500 text-violet-400 hover:text-slate-950 border border-violet-500/20 rounded-lg transition-all" title="Lock payroll"><Lock size={12} /></button>}
                                                                    {['approved', 'locked', 'processing'].includes(p.status) && <button onClick={() => setPayPayroll(p)} className="flex items-center gap-1 px-2 py-1.5 bg-emerald-500/10 hover:bg-emerald-500 text-emerald-400 hover:text-slate-950 border border-emerald-500/20 rounded-lg transition-all text-[10px] font-bold" title="Process payment"><CheckCircle size={11} />Pay</button>}
                                                                    {['paid', 'failed'].includes(p.status) && <button onClick={() => handleReversePayroll(p.id)} className="p-1.5 bg-red-500/10 hover:bg-red-500 text-red-400 hover:text-foreground border border-red-500/20 rounded-lg transition-all" title="Reverse"><RotateCcw size={12} /></button>}
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    ))}
                                                    {filteredPayroll.length === 0 && <tr><td colSpan={9} className="text-center py-16"><Users size={32} className="mx-auto mb-2 text-slate-700" /><p className="text-muted-foreground text-sm">No payroll records found.</p><button onClick={() => setShowGenPayroll(true)} className="mt-3 inline-flex items-center gap-2 px-4 py-2 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-xl text-xs font-bold hover:bg-emerald-500/20 transition-all"><Plus size={12} />Generate This Month's Payroll</button></td></tr>}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* ── Staff Directory ── */}
                            {payrollSubTab === 'directory' && (
                                <div className="space-y-4">
                                    <div className="flex flex-wrap gap-3">
                                        <div className="relative flex-1 min-w-[200px] max-w-xs"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><input type="text" value={dirSearch} onChange={e => setDirSearch(e.target.value)} placeholder="Search staff..." className="w-full pl-9 pr-4 py-2 bg-muted/50 border border-border rounded-lg text-xs text-white focus:outline-none" /></div>
                                        <FilterDropdown value={dirRoleFilter} options={[{ id: '', label: 'All Roles' }, { id: 'teacher', label: 'Teaching Staff' }, { id: 'admin', label: 'Admin Staff' }]} onChange={setDirRoleFilter} placeholder="All Roles" colorTheme="emerald" />
                                        <FilterDropdown value={dirStatusFilter} options={[{ id: '', label: 'All Statuses' }, ...(['draft', 'approved', 'paid', 'not_generated']).map(s => ({ id: s, label: s.replace('_', ' ') }))]} onChange={setDirStatusFilter} placeholder="Payroll Status" colorTheme="emerald" />
                                        <span className="text-xs text-muted-foreground self-center">{filteredDirectory.length} staff</span>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                                        {filteredDirectory.map(staff => (
                                            <div key={staff.id} className="p-4 bg-muted/50 border border-border rounded-2xl hover:border-border transition-all">
                                                <div className="flex items-center gap-3 mb-3">
                                                    {staff.profile_photo_url ? <img src={staff.profile_photo_url} alt="" className="w-11 h-11 rounded-xl object-cover border border-border" /> : <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-slate-700 to-slate-800 flex items-center justify-center text-foreground font-black text-base">{staff.full_name[0]}</div>}
                                                    <div className="min-w-0">
                                                        <p className="text-foreground font-bold text-sm truncate">{staff.full_name}</p>
                                                        <p className="text-muted-foreground text-[10px]">{staff.staff_id} · {staff.department}</p>
                                                    </div>
                                                </div>
                                                <div className="grid grid-cols-2 gap-2 text-xs mb-3">
                                                    <div className="p-2 bg-muted/40 rounded-lg"><p className="text-muted-foreground text-[10px] mb-0.5">Role</p><p className="text-foreground capitalize font-semibold">{staff.role}</p></div>
                                                    <div className="p-2 bg-muted/40 rounded-lg"><p className="text-muted-foreground text-[10px] mb-0.5">Employment</p><p className="text-foreground capitalize font-semibold">{staff.employment_status?.replace('_', ' ')}</p></div>
                                                    <div className="p-2 bg-muted/40 rounded-lg"><p className="text-muted-foreground text-[10px] mb-0.5">Salary Grade</p><p className="text-foreground font-semibold">{staff.salary_grade || 'N/A'}</p></div>
                                                    <div className="p-2 bg-muted/40 rounded-lg"><p className="text-muted-foreground text-[10px] mb-0.5">Net Salary</p><p className="text-emerald-400 font-bold">{staff.net_salary != null ? formatCurrency(staff.net_salary) : '—'}</p></div>
                                                </div>
                                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${STATUS_COLORS[staff.payment_status] || STATUS_COLORS.not_generated}`}>{staff.payment_status.replace('_', ' ')}</span>
                                            </div>
                                        ))}
                                        {filteredDirectory.length === 0 && <div className="col-span-3 text-center py-16 text-muted-foreground"><Users size={32} className="mx-auto mb-2 opacity-30" />No staff records found.</div>}
                                    </div>
                                </div>
                            )}

                            {/* ── Reports ── */}
                            {payrollSubTab === 'reports' && (
                                <div className="space-y-5">
                                    <div className="flex flex-wrap gap-3 items-center">
                                        <FilterDropdown value={reportType} options={[
                                            { id: 'monthly_summary', label: 'Monthly Summary' },
                                            { id: 'salary_register', label: 'Salary Register' },
                                            { id: 'deduction_report', label: 'Deduction Report' },
                                            { id: 'allowance_report', label: 'Allowance Report' },
                                        ]} onChange={setReportType} placeholder="Report Type" colorTheme="emerald" />
                                        <button onClick={loadReport} disabled={reportLoading} className="flex items-center gap-2 px-4 py-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold rounded-xl text-sm transition-all">
                                            {reportLoading ? <Spinner /> : <FileBarChart2 size={15} />}Generate Report
                                        </button>
                                        {report && <button onClick={() => window.print()} className="flex items-center gap-2 px-4 py-2 bg-muted/50 hover:bg-muted border border-border text-white font-bold rounded-xl text-sm transition-all"><Printer size={15} />Print</button>}
                                    </div>

                                    {report && (
                                        <div className="bg-muted/50 rounded-2xl border border-border overflow-hidden">
                                            <div className="p-5 border-b border-border">
                                                <h3 className="text-foreground font-bold">
                                                    {report.report_type === 'monthly_summary' && 'Monthly Payroll Summary'}
                                                    {report.report_type === 'salary_register' && 'Salary Register'}
                                                    {report.report_type === 'deduction_report' && 'Deduction Report'}
                                                    {report.report_type === 'allowance_report' && 'Allowance Report'}
                                                    {' · '}{MONTH_FULL[report.month - 1]} {report.year}
                                                </h3>
                                            </div>

                                            {report.report_type === 'monthly_summary' && (
                                                <div className="p-5 grid grid-cols-2 md:grid-cols-4 gap-4">
                                                    {[
                                                        ['Total Staff', report.total_staff],
                                                        ['Staff Paid', report.staff_paid],
                                                        ['Basic Salary', formatCurrency(report.total_basic_salary)],
                                                        ['Allowances', formatCurrency(report.total_allowances)],
                                                        ['Bonuses', formatCurrency(report.total_bonuses)],
                                                        ['Total Tax', formatCurrency(report.total_tax)],
                                                        ['Total Pension', formatCurrency(report.total_pension)],
                                                        ['Deductions', formatCurrency(report.total_deductions)],
                                                        ['Net Payroll', formatCurrency(report.total_net_salary)],
                                                    ].map(([label, value]) => (
                                                        <div key={label as string} className="p-4 bg-muted/40 rounded-xl border border-border">
                                                            <p className="text-muted-foreground text-[10px] uppercase tracking-wider mb-1">{label}</p>
                                                            <p className="text-foreground font-black text-sm">{value}</p>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}

                                            {(report.records) && (
                                                <div className="overflow-x-auto">
                                                    <table className="w-full text-xs text-left">
                                                        <thead><tr className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider border-b border-border bg-muted/40">
                                                            {report.report_type === 'salary_register' && (<><th className="px-4 py-3">Staff ID</th><th className="px-4 py-3">Name</th><th className="px-4 py-3">Dept</th><th className="px-4 py-3">Basic</th><th className="px-4 py-3">Allowances</th><th className="px-4 py-3">Gross</th><th className="px-4 py-3">Deductions</th><th className="px-4 py-3">Net</th><th className="px-4 py-3">Status</th></>)}
                                                            {report.report_type === 'deduction_report' && (<><th className="px-4 py-3">Name</th><th className="px-4 py-3">Tax</th><th className="px-4 py-3">Pension</th><th className="px-4 py-3">Loans</th><th className="px-4 py-3">Other</th><th className="px-4 py-3">Leave</th><th className="px-4 py-3">Total</th></>)}
                                                            {report.report_type === 'allowance_report' && (<><th className="px-4 py-3">Name</th><th className="px-4 py-3">Housing</th><th className="px-4 py-3">Transport</th><th className="px-4 py-3">Meal</th><th className="px-4 py-3">Responsibility</th><th className="px-4 py-3">Overtime</th><th className="px-4 py-3">Total</th></>)}
                                                        </tr></thead>
                                                        <tbody>
                                                            {report.records.map((r: any, i: number) => (
                                                                <tr key={i} className="border-b border-border hover:bg-muted/40">
                                                                    {report.report_type === 'salary_register' && (<><td className="px-4 py-3 text-muted-foreground font-mono">{r.staff_id}</td><td className="px-4 py-3 text-foreground font-semibold">{r.full_name}</td><td className="px-4 py-3 text-muted-foreground">{r.department}</td><td className="px-4 py-3 font-mono text-foreground/85">{formatCurrency(r.basic_salary)}</td><td className="px-4 py-3 font-mono text-emerald-400">{formatCurrency(r.total_allowances)}</td><td className="px-4 py-3 font-mono text-foreground/85">{formatCurrency(r.gross_salary)}</td><td className="px-4 py-3 font-mono text-red-400">{formatCurrency(r.total_deductions)}</td><td className="px-4 py-3 font-black font-mono text-foreground">{formatCurrency(r.net_salary)}</td><td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${STATUS_COLORS[r.status] || STATUS_COLORS.draft}`}>{r.status}</span></td></>)}
                                                                    {report.report_type === 'deduction_report' && (<><td className="px-4 py-3 text-foreground font-semibold">{r.full_name}</td><td className="px-4 py-3 font-mono text-red-400">{formatCurrency(r.tax)}</td><td className="px-4 py-3 font-mono text-red-400">{formatCurrency(r.pension)}</td><td className="px-4 py-3 font-mono text-red-400">{formatCurrency(r.loans)}</td><td className="px-4 py-3 font-mono text-red-400">{formatCurrency(r.other_deductions)}</td><td className="px-4 py-3 font-mono text-amber-400">{formatCurrency(r.leave_adjustment)}</td><td className="px-4 py-3 font-black font-mono text-red-400">{formatCurrency(r.total_deductions)}</td></>)}
                                                                    {report.report_type === 'allowance_report' && (<><td className="px-4 py-3 text-foreground font-semibold">{r.full_name}</td><td className="px-4 py-3 font-mono text-emerald-400">{formatCurrency(r.housing_allowance)}</td><td className="px-4 py-3 font-mono text-emerald-400">{formatCurrency(r.transport_allowance)}</td><td className="px-4 py-3 font-mono text-emerald-400">{formatCurrency(r.meal_allowance)}</td><td className="px-4 py-3 font-mono text-emerald-400">{formatCurrency(r.responsibility_allowance)}</td><td className="px-4 py-3 font-mono text-emerald-400">{formatCurrency(r.overtime)}</td><td className="px-4 py-3 font-black font-mono text-emerald-400">{formatCurrency(r.total_allowances)}</td></>)}
                                                                </tr>
                                                            ))}
                                                        </tbody>
                                                    </table>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                    {!report && !reportLoading && <div className="flex flex-col items-center justify-center py-20 bg-muted/50 rounded-3xl border border-dashed border-border"><FileBarChart2 size={32} className="text-muted-foreground mb-3" /><p className="text-muted-foreground text-sm">Select a report type and click Generate Report.</p></div>}
                                </div>
                            )}

                            {/* ── Audit Log ── */}
                            {payrollSubTab === 'audit' && (
                                <div className="bg-muted/50 rounded-2xl border border-border overflow-hidden">
                                    <div className="p-5 border-b border-border"><h3 className="text-foreground font-bold text-sm flex items-center gap-2"><BookOpen size={15} className="text-muted-foreground" />Payroll Audit Trail · {MONTH_FULL[payrollMonth - 1]} {payrollYear}</h3></div>
                                    <div className="p-5 space-y-3">
                                        {payroll.flatMap(p => p.id ? [] : []).length === 0 && (
                                            <div className="text-center py-8 text-muted-foreground">
                                                <p className="text-sm">Audit logs are available per-payroll record.</p>
                                                <p className="text-xs mt-1">Click the eye icon on any payroll record to view its audit trail.</p>
                                            </div>
                                        )}
                                        <p className="text-muted-foreground text-xs text-center">To view a payroll's full audit trail, open any payroll record and click <Eye size={11} className="inline" /> to view its payslip.</p>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
