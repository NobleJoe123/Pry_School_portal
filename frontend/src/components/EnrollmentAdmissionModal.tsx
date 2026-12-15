import { useState } from 'react';
import { Check, AlertCircle, ChevronRight } from 'lucide-react';
import { api, endpoints } from '../utils/api';
import type { StudentAdmissionDetail } from '../types';
import SkulifyLoader from './ui/SkulifyLoader';

interface EnrollmentAdmissionModalProps {
  isOpen: boolean;
  parentId: string;
  onSuccess: () => void;
}

type Step = 'input' | 'confirm' | 'success';

export default function EnrollmentAdmissionModal({ isOpen, parentId, onSuccess }: EnrollmentAdmissionModalProps) {
  const [step, setStep] = useState<Step>('input');
  const [admissionNumber, setAdmissionNumber] = useState('');
  const [linkingPin, setLinkingPin] = useState('');
  const [studentDetails, setStudentDetails] = useState<StudentAdmissionDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSearch = async () => {
    setError('');

    if (!admissionNumber.trim() || !linkingPin.trim()) {
      setError('Please enter both the admission number and linking PIN.');
      return;
    }

    setLoading(true);
    try {
      const response = await api.get<StudentAdmissionDetail>(
        `/auth/student-by-admission/?admission_number=${encodeURIComponent(admissionNumber)}&linking_pin=${encodeURIComponent(linkingPin.trim())}`,
        { skipAuth: false }
      );
      setStudentDetails(response);
      setStep('confirm');
    } catch (err: any) {
      setError(err.message || 'Student not found. Please check the admission number and linking PIN.');
      setStudentDetails(null);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async () => {
    if (!studentDetails) return;

    setLoading(true);
    setError('');
    try {
      await api.post(endpoints.parents.linkStudents, {
        admission_numbers: [studentDetails.admission_number],
        linking_pin: linkingPin.trim().toUpperCase(),
        parent_id: parentId
      });
      setStep('success');

      // Redirect after success message
      setTimeout(() => {
        onSuccess();
      }, 2000);
    } catch (err: any) {
      setError(err.message || 'Failed to link student. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setStep('input');
    setAdmissionNumber('');
    setLinkingPin('');
    setStudentDetails(null);
    setError('');
  };

  // Step 1: Input
  if (step === 'input') {
    return (
      <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 z-50">
        <div className="bg-card text-card-foreground border border-border rounded-t-2xl sm:rounded-2xl shadow-2xl max-w-md w-full overflow-hidden">
          <div className="px-6 py-4 bg-primary/10 border-b border-border">
            <h2 className="text-lg font-bold text-foreground">Link Your Child</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Enter the admission number &amp; linking PIN</p>
          </div>

          <div className="px-6 py-6 space-y-4">
            <div>
              <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1.5">
                Admission Number
              </label>
              <input
                type="text"
                value={admissionNumber}
                onChange={(e) => setAdmissionNumber(e.target.value.toUpperCase())}
                onKeyPress={(e) => e.key === 'Enter' && handleSearch()}
                placeholder="e.g., ADM2026ABC123"
                disabled={loading}
                className="w-full px-4 py-3 bg-background border border-input rounded-xl text-base sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary disabled:opacity-50"
              />
              <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider mt-4 mb-1.5">
                Linking PIN
              </label>
              <input
                type="text"
                value={linkingPin}
                onChange={(e) => setLinkingPin(e.target.value.toUpperCase())}
                onKeyPress={(e) => e.key === 'Enter' && handleSearch()}
                placeholder="6-character PIN from approval email"
                disabled={loading}
                className="w-full px-4 py-3 bg-background border border-input rounded-xl text-base sm:text-sm font-mono text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary disabled:opacity-50"
              />
              <p className="text-xs text-muted-foreground mt-1.5">
                Both the Admission Number and Linking PIN are sent in your enrollment approval email.
              </p>
            </div>

            {error && (
              <div className="flex items-start gap-2.5 px-3.5 py-3 rounded-xl bg-destructive/10 border border-destructive/25">
                <AlertCircle size={16} className="text-destructive mt-0.5 shrink-0" />
                <p className="text-xs text-destructive">{error}</p>
              </div>
            )}
          </div>

          <div className="px-6 py-4 bg-muted/40 border-t border-border flex gap-2">
            <button
              type="button"
              onClick={handleReset}
              disabled={loading}
              className="flex-1 py-2.5 border border-border hover:bg-muted text-foreground font-semibold text-sm rounded-xl transition-colors disabled:opacity-50"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={handleSearch}
              disabled={loading || !admissionNumber.trim() || !linkingPin.trim()}
              className="flex-1 py-2.5 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-sm rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {loading ? <SkulifyLoader size="xs" variant="inline" label="Searching..." /> : (
                <>
                  Search <ChevronRight size={16} />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (step === 'confirm' && studentDetails) {
    return (
      <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 z-50">
        <div className="bg-card text-card-foreground border border-border rounded-t-2xl sm:rounded-2xl shadow-2xl max-w-md w-full overflow-hidden">
          <div className="px-6 py-4 bg-success/10 border-b border-border">
            <h2 className="text-lg font-bold text-foreground">Confirm Pupil</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Verify this is your child before linking</p>
          </div>

          <div className="px-6 py-6 space-y-5">
            <div className="p-4 bg-background rounded-xl border border-border space-y-3">
              <div>
                <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">Pupil Name</p>
                <p className="text-lg font-bold text-foreground mt-0.5">{studentDetails.full_name}</p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">Admission No.</p>
                  <p className="text-sm font-mono text-primary mt-0.5">{studentDetails.admission_number}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">Class</p>
                  <p className="text-sm font-semibold text-foreground mt-0.5">{studentDetails.class_name}</p>
                </div>
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2.5 px-3.5 py-3 rounded-xl bg-destructive/10 border border-destructive/25">
                <AlertCircle size={16} className="text-destructive mt-0.5 shrink-0" />
                <p className="text-xs text-destructive">{error}</p>
              </div>
            )}
          </div>

          <div className="px-6 py-4 bg-muted/40 border-t border-border flex gap-2">
            <button
              type="button"
              onClick={() => {
                setStep('input');
                setAdmissionNumber('');
                setLinkingPin('');
                setStudentDetails(null);
                setError('');
              }}
              disabled={loading}
              className="flex-1 py-2.5 border border-border hover:bg-muted text-foreground font-semibold text-sm rounded-xl transition-colors disabled:opacity-50"
            >
              Try Another
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={loading}
              className="flex-1 py-2.5 bg-success hover:bg-success/90 text-success-foreground font-semibold text-sm rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {loading ? <SkulifyLoader size="xs" variant="inline" label="Linking..." /> : (
                <>
                  Yes, Link Pupil <ChevronRight size={16} />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (step === 'success') {
    return (
      <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
        <div className="bg-card text-card-foreground border border-border rounded-2xl shadow-2xl max-w-md w-full p-8 text-center space-y-4">
          <div className="w-16 h-16 mx-auto bg-success/10 rounded-full flex items-center justify-center">
            <Check size={32} className="text-success" />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-foreground">Pupil Linked!</h2>
            <p className="text-sm text-muted-foreground mt-2">
              {studentDetails?.full_name} has been linked to your account. Redirecting...
            </p>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
