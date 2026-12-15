import { Clock } from 'lucide-react';

interface EnrollmentPendingModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function EnrollmentPendingModal({ isOpen, onClose }: EnrollmentPendingModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 z-50">
      <div className="bg-card text-card-foreground border border-border rounded-t-2xl sm:rounded-2xl shadow-2xl max-w-md w-full overflow-hidden">
        <div className="px-6 py-4 bg-warning/10 border-b border-border flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-warning/15 text-warning flex items-center justify-center shrink-0">
            <Clock size={20} />
          </div>
          <div>
            <h2 className="text-base font-bold text-foreground">Enrolment Under Review</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Pending admission exam &amp; admin approval</p>
          </div>
        </div>

        <div className="px-6 py-6 space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            Your enrolment application is currently pending review. After your child completes the scheduled Admission Enrolment Exam, school administration will register your family and email your temporary login credentials.
          </p>
          <div className="bg-background border border-border rounded-xl p-4">
            <p className="text-xs font-semibold text-foreground mb-1">Next Step</p>
            <p className="text-xs text-muted-foreground">
              Watch your inbox for your temporary username, password, and Admission Number(s).
            </p>
          </div>
        </div>

        <div className="px-6 py-4 bg-muted/40 border-t border-border">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-sm rounded-xl transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
