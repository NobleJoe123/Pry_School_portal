import { useState, useMemo, FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../utils/api';
import { useTheme } from '../context/ThemeContext';
import { useTenant } from '../context/TenantContext';
import SkulifyLogo from '../components/ui/SkulifyLogo';
import SkulifyLoader from '../components/ui/SkulifyLoader';
import {
  CheckCircle, Users, GraduationCap, Lock, Plus, Trash2,
  UserCircle, Camera, ArrowLeft, Calendar, Clock, MapPin, Mail, ShieldCheck, Sun, Moon
} from 'lucide-react';

const CLASS_OPTIONS = [
  'Primary 1', 'Primary 2', 'Primary 3',
  'Primary 4', 'Primary 5', 'Primary 6',
].map((c) => ({ value: c, label: c }));

type Step = 1 | 2 | 3 | 4 | 5;

const fileToBase64 = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = (error) => reject(error);
  });
};

const fieldClass =
  'w-full bg-card border border-input rounded-xl px-4 py-3 text-base sm:text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors';
const smallFieldClass =
  'w-full bg-card border border-input rounded-lg px-3 py-2.5 text-base sm:text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors';
const labelClass = 'block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5';

export default function Enrollment() {
  const navigate = useNavigate();
  const { isDark, toggleTheme } = useTheme();
  const { tenant } = useTenant();
  const [step, setStep] = useState<Step>(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const examHall = `${tenant.name} ${tenant.examHallDefault}`;
  const examTime = tenant.examTimeDefault;

  // Scheduled 1 week (7 days) from registration date
  const scheduledExamDate = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d;
  }, []);

  const scheduledExamDateLabel = scheduledExamDate.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const [parentData, setParentData] = useState({
    parent_first_name: '',
    parent_last_name: '',
    parent_email: '',
    parent_phone: '',
    parent_address: '',
    relationship: 'Father',
    employment_details: '',
    parent_profile_photo: '',
  });

  const [studentsData, setStudentsData] = useState([{
    first_name: '',
    middle_name: '',
    last_name: '',
    email: '',
    username: '',
    dob: '',
    gender: 'M',
    class: '',
    state_of_origin: '',
    place_of_birth: '',
    blood_group: '',
    emergency_contact_name: '',
    emergency_contact_phone: '',
    emergency_contact_relationship: '',
    medical_conditions: '',
    profile_photo: '',
  }]);

  const addStudent = () => {
    setStudentsData([
      ...studentsData,
      {
        first_name: '', middle_name: '', last_name: '', email: '', username: '', dob: '', gender: 'M',
        class: '', state_of_origin: '', place_of_birth: '', blood_group: '',
        emergency_contact_name: '', emergency_contact_phone: '', emergency_contact_relationship: '',
        medical_conditions: '', profile_photo: '',
      },
    ]);
  };

  const removeStudent = (index: number) => {
    setStudentsData(studentsData.filter((_, i) => i !== index));
  };

  const updateStudent = (index: number, field: string, value: string) => {
    const updated = [...studentsData];
    updated[index] = { ...updated[index], [field]: value };
    setStudentsData(updated);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const payload = {
        parent_first_name: parentData.parent_first_name,
        parent_last_name: parentData.parent_last_name,
        parent_email: parentData.parent_email,
        parent_phone: parentData.parent_phone,
        parent_address: parentData.parent_address,
        relationship_to_student: parentData.relationship,
        employment_details: parentData.employment_details,
        students_data: studentsData,
        parent_profile_photo: parentData.parent_profile_photo,
      };

      await api.post('/auth/enrollment/', payload, { skipAuth: true });
      setStep(5);
    } catch (err: any) {
      setError(err.message || 'Failed to submit enrollment request.');
    } finally {
      setLoading(false);
    }
  };

  const nextStep = () => {
    setError('');
    if (step === 1) {
      if (
        !parentData.parent_first_name.trim() ||
        !parentData.parent_last_name.trim() ||
        !parentData.parent_email.trim() ||
        !parentData.parent_phone.trim() ||
        !parentData.parent_address.trim()
      ) {
        setError('Please fill in all required parent details (First Name, Last Name, Email Address, Phone Number, and Residential Address).');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parentData.parent_email.trim())) {
        setError('Please enter a valid parent email address.');
        return;
      }
    } else if (step === 2) {
      const incomplete = studentsData.some((s) => !s.first_name || !s.last_name || !s.dob || !s.class);
      if (incomplete) {
        setError('Please fill in all required pupil details (First Name, Last Name, Date of Birth, and Proposed Class).');
        return;
      }
    }
    setStep((prev) => (prev + 1) as Step);
  };

  const prevStep = () => {
    setError('');
    setStep((prev) => (prev - 1) as Step);
  };

  return (
    <div className="min-h-screen bg-background text-foreground p-4 sm:p-6 flex flex-col items-center relative">
      <div className="w-full max-w-3xl flex items-center justify-between mb-6">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="text-muted-foreground hover:text-foreground transition-colors inline-flex items-center gap-2 text-sm font-semibold"
        >
          <ArrowLeft size={18} />
          <span>Back to Portal</span>
        </button>

        <div className="flex items-center gap-3">
          <div className="hidden sm:block">
            <SkulifyLogo size={30} subtitle={tenant.name} />
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="p-2 rounded-xl bg-card border border-border text-muted-foreground hover:text-foreground"
          >
            {isDark ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>
      </div>

      <div className="w-full max-w-3xl">
        {/* Progress Tracker */}
        {step < 5 && (
          <div className="grid grid-cols-4 gap-2 mb-6 px-1">
            {[
              { num: 1, label: 'Parent Details', icon: Users },
              { num: 2, label: 'Pupil Info', icon: GraduationCap },
              { num: 3, label: 'Admission Exam', icon: Calendar },
              { num: 4, label: 'Account Setup', icon: Lock },
            ].map((s) => {
              const active = step === s.num;
              const done = step > s.num;
              return (
                <div
                  key={s.num}
                  className={`flex flex-col items-center text-center gap-1.5 ${
                    done ? 'text-success' : active ? 'text-primary' : 'text-muted-foreground'
                  }`}
                >
                  <div
                    className={`w-10 h-10 rounded-full flex items-center justify-center border-2 transition-colors ${
                      done
                        ? 'border-success bg-success/10'
                        : active
                          ? 'border-primary bg-primary/10'
                          : 'border-border bg-card'
                    }`}
                  >
                    <s.icon size={17} />
                  </div>
                  <span className="text-[11px] font-bold uppercase tracking-wider">{s.label}</span>
                </div>
              );
            })}
          </div>
        )}

        <div className="auth-glass rounded-3xl p-6 sm:p-8 animate-modal-in">
          {error && (
            <div className="mb-6 p-4 rounded-xl bg-destructive/10 border border-destructive/25 text-destructive text-sm font-medium animate-fade-down">
              {error}
            </div>
          )}

          <div key={step} className="animate-tab-in">

          {/* STEP 1: Parent Details */}
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-2xl font-bold text-foreground">Parent / Guardian Information</h2>
                <p className="text-sm text-muted-foreground mt-1">
                  Enter parent contact details. Your admission exam schedule will be sent to this email.
                </p>
              </div>

              {/* Parent Passport Photo */}
              <div className="flex flex-col items-center gap-2.5 pb-2">
                <div
                  onClick={() => document.getElementById('parent-photo-input')?.click()}
                  className="relative w-24 h-24 rounded-2xl border-2 border-dashed border-primary/40 bg-primary/5 hover:border-primary cursor-pointer transition-colors group overflow-hidden"
                  title="Click to upload parent passport photo"
                >
                  {parentData.parent_profile_photo ? (
                    <img src={parentData.parent_profile_photo} alt="Parent Passport" className="w-full h-full object-cover" />
                  ) : (
                    <div className="flex flex-col items-center justify-center h-full gap-1 text-primary">
                      <UserCircle size={30} className="opacity-70" />
                      <p className="text-[10px] font-semibold">Photo</p>
                    </div>
                  )}
                  <div className="absolute inset-0 bg-slate-950/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <Camera size={20} className="text-white" />
                  </div>
                </div>
                <input
                  type="file"
                  id="parent-photo-input"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      if (file.size > 3 * 1024 * 1024) {
                        setError('Parent passport photo must be less than 3MB.');
                        return;
                      }
                      const b64 = await fileToBase64(file);
                      setParentData({ ...parentData, parent_profile_photo: b64 });
                      setError('');
                    }
                  }}
                  accept="image/*"
                  className="hidden"
                />
                <p className="text-muted-foreground text-[11px] text-center">
                  Parent Passport Photo (JPG, PNG, WEBP · Max 3MB)
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>First Name *</label>
                  <input required value={parentData.parent_first_name} onChange={(e) => setParentData({ ...parentData, parent_first_name: e.target.value })} className={fieldClass} />
                </div>
                <div>
                  <label className={labelClass}>Last Name *</label>
                  <input required value={parentData.parent_last_name} onChange={(e) => setParentData({ ...parentData, parent_last_name: e.target.value })} className={fieldClass} />
                </div>
                <div>
                  <label className={labelClass}>Email Address *</label>
                  <input
                    required
                    type="email"
                    placeholder="e.g. parent@example.com"
                    value={parentData.parent_email}
                    onChange={(e) => setParentData({ ...parentData, parent_email: e.target.value })}
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Phone Number *</label>
                  <input required type="tel" placeholder="e.g. +2348012345678" value={parentData.parent_phone} onChange={(e) => setParentData({ ...parentData, parent_phone: e.target.value })} className={fieldClass} />
                </div>
                <div>
                  <label className={labelClass}>Occupation &amp; Employer</label>
                  <input type="text" value={parentData.employment_details} onChange={(e) => setParentData({ ...parentData, employment_details: e.target.value })} className={fieldClass} />
                </div>
                <div>
                  <label className={labelClass}>Relationship</label>
                  <select value={parentData.relationship} onChange={(e) => setParentData({ ...parentData, relationship: e.target.value })} className={fieldClass}>
                    <option value="Father">Father</option>
                    <option value="Mother">Mother</option>
                    <option value="Guardian">Guardian</option>
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className={labelClass}>Residential Address *</label>
                  <textarea rows={2} required placeholder="123 Street Name, City, State" value={parentData.parent_address} onChange={(e) => setParentData({ ...parentData, parent_address: e.target.value })} className={`${fieldClass} resize-none`} />
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button type="button" onClick={nextStep} className="w-full sm:w-auto px-8 py-3 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-sm rounded-xl transition-colors">
                  Continue to Pupil Info
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: Pupil Information */}
          {step === 2 && (
            <div className="space-y-6">
              <div className="flex flex-wrap justify-between items-center gap-3">
                <div>
                  <h2 className="font-display text-2xl font-bold text-foreground">Pupil Information</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">Add one or more pupils for admission.</p>
                </div>
                <button type="button" onClick={addStudent} className="inline-flex items-center gap-1.5 px-4 py-2 bg-success/10 text-success border border-success/25 rounded-xl text-xs font-semibold hover:bg-success/15 transition-colors">
                  <Plus size={15} /> Add Another Pupil
                </button>
              </div>

              {studentsData.map((student, idx) => (
                <div key={idx} className="p-5 bg-card border border-border rounded-2xl space-y-4 relative">
                  {studentsData.length > 1 && (
                    <button type="button" onClick={() => removeStudent(idx)} aria-label="Remove pupil" className="absolute top-4 right-4 p-1.5 text-muted-foreground hover:text-destructive transition-colors">
                      <Trash2 size={16} />
                    </button>
                  )}

                  <div className="flex items-start gap-4 pb-3 border-b border-border">
                    <div
                      onClick={() => document.getElementById(`student-photo-${idx}`)?.click()}
                      className="relative w-16 h-16 rounded-xl border-2 border-dashed border-primary/40 bg-primary/5 hover:border-primary cursor-pointer transition-colors group overflow-hidden shrink-0 select-none"
                      title="Click to upload pupil passport photo"
                    >
                      {student.profile_photo ? (
                        <img src={student.profile_photo} alt="Pupil Passport" className="w-full h-full object-cover" />
                      ) : (
                        <div className="flex flex-col items-center justify-center h-full gap-1 text-primary">
                          <UserCircle size={20} className="opacity-70" />
                          <span className="text-[8px] font-bold">PASSPORT</span>
                        </div>
                      )}
                      <div className="absolute inset-0 bg-slate-950/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <Camera size={14} className="text-white" />
                      </div>
                    </div>
                    <input
                      type="file"
                      id={`student-photo-${idx}`}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          if (file.size > 3 * 1024 * 1024) {
                            setError('Pupil passport photo must be less than 3MB.');
                            return;
                          }
                          const b64 = await fileToBase64(file);
                          updateStudent(idx, 'profile_photo', b64);
                          setError('');
                        }
                      }}
                      accept="image/*"
                      className="hidden"
                    />
                    <div>
                      <h3 className="text-sm font-bold text-foreground uppercase tracking-wider">Pupil #{idx + 1}</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">Upload a clear passport photo (Max 3MB).</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                    <div>
                      <label className={labelClass}>First Name *</label>
                      <input required value={student.first_name} onChange={(e) => updateStudent(idx, 'first_name', e.target.value)} className={smallFieldClass} />
                    </div>
                    <div>
                      <label className={labelClass}>Middle Name</label>
                      <input value={student.middle_name} onChange={(e) => updateStudent(idx, 'middle_name', e.target.value)} className={smallFieldClass} />
                    </div>
                    <div>
                      <label className={labelClass}>Last Name *</label>
                      <input required value={student.last_name} onChange={(e) => updateStudent(idx, 'last_name', e.target.value)} className={smallFieldClass} />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                    <div>
                      <label className={labelClass}>Date of Birth *</label>
                      <input type="date" required value={student.dob} onChange={(e) => updateStudent(idx, 'dob', e.target.value)} className={smallFieldClass} />
                    </div>
                    <div>
                      <label className={labelClass}>Gender</label>
                      <select value={student.gender} onChange={(e) => updateStudent(idx, 'gender', e.target.value)} className={smallFieldClass}>
                        <option value="M">Male</option>
                        <option value="F">Female</option>
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>Proposed Class *</label>
                      <select required value={student.class} onChange={(e) => updateStudent(idx, 'class', e.target.value)} className={smallFieldClass}>
                        <option value="">Select class</option>
                        {CLASS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                    <div>
                      <label className={labelClass}>State of Origin</label>
                      <input value={student.state_of_origin} onChange={(e) => updateStudent(idx, 'state_of_origin', e.target.value)} className={smallFieldClass} />
                    </div>
                    <div>
                      <label className={labelClass}>Place of Birth</label>
                      <input value={student.place_of_birth} onChange={(e) => updateStudent(idx, 'place_of_birth', e.target.value)} className={smallFieldClass} />
                    </div>
                    <div>
                      <label className={labelClass}>Blood Group</label>
                      <select value={student.blood_group} onChange={(e) => updateStudent(idx, 'blood_group', e.target.value)} className={smallFieldClass}>
                        <option value="">Select</option>
                        {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((b) => <option key={b} value={b}>{b}</option>)}
                      </select>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-border">
                    <h4 className="text-[11px] font-bold text-primary uppercase tracking-wider mb-3">Emergency Contact (If different)</h4>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                      <div>
                        <label className={labelClass}>Contact Name</label>
                        <input value={student.emergency_contact_name} onChange={(e) => updateStudent(idx, 'emergency_contact_name', e.target.value)} className={smallFieldClass} />
                      </div>
                      <div>
                        <label className={labelClass}>Contact Phone</label>
                        <input value={student.emergency_contact_phone} onChange={(e) => updateStudent(idx, 'emergency_contact_phone', e.target.value)} className={smallFieldClass} />
                      </div>
                      <div>
                        <label className={labelClass}>Relationship</label>
                        <select value={student.emergency_contact_relationship} onChange={(e) => updateStudent(idx, 'emergency_contact_relationship', e.target.value)} className={smallFieldClass}>
                          <option value="">Select</option>
                          <option value="father">Father</option>
                          <option value="mother">Mother</option>
                          <option value="guardian">Guardian</option>
                          <option value="other">Other</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className={labelClass}>Medical Information</label>
                    <input placeholder="Allergies, conditions, etc." value={student.medical_conditions} onChange={(e) => updateStudent(idx, 'medical_conditions', e.target.value)} className={smallFieldClass} />
                  </div>
                </div>
              ))}

              <div className="flex flex-col-reverse sm:flex-row justify-between gap-3 pt-2">
                <button type="button" onClick={prevStep} className="px-6 py-3 border border-border hover:bg-muted text-foreground font-semibold text-sm rounded-xl transition-colors">
                  Back
                </button>
                <button type="button" onClick={nextStep} className="px-8 py-3 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-sm rounded-xl transition-colors">
                  Continue to Admission Exam
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: Admission Enrolment Exam */}
          {step === 3 && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-2xl font-bold text-foreground mb-1.5">Admission Enrolment Exam</h2>
                <p className="text-sm text-muted-foreground">
                  Your child&apos;s admission assessment is automatically scheduled <strong className="text-foreground">1 week from registration</strong> and will be sent to{' '}
                  <span className="text-primary font-mono font-semibold">{parentData.parent_email}</span>.
                </p>
              </div>

              <div className="p-5 sm:p-6 rounded-2xl border border-primary/25 bg-primary/5 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  <div className="p-4 rounded-xl bg-card border border-border">
                    <div className="flex items-center gap-1.5 text-primary text-xs font-bold uppercase tracking-wider mb-1">
                      <Calendar size={14} /> Exam Date
                    </div>
                    <p className="text-foreground font-bold text-sm">{scheduledExamDateLabel}</p>
                  </div>
                  <div className="p-4 rounded-xl bg-card border border-border">
                    <div className="flex items-center gap-1.5 text-success text-xs font-bold uppercase tracking-wider mb-1">
                      <Clock size={14} /> Exam Time
                    </div>
                    <p className="text-foreground font-bold text-sm tabular-nums">{examTime}</p>
                  </div>
                  <div className="p-4 rounded-xl bg-card border border-border">
                    <div className="flex items-center gap-1.5 text-warning text-xs font-bold uppercase tracking-wider mb-1">
                      <MapPin size={14} /> Exam Hall
                    </div>
                    <p className="text-foreground font-bold text-sm">{examHall}</p>
                  </div>
                </div>

                <div className="pt-3 border-t border-border space-y-2">
                  <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Candidate(s) Scheduled</p>
                  <div className="flex flex-wrap gap-2">
                    {studentsData.map((s, idx) => (
                      <span key={idx} className="px-3 py-1.5 rounded-lg bg-card border border-border text-xs text-foreground font-semibold">
                        {s.first_name} {s.last_name} — <span className="text-primary">{s.class}</span>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-card border border-border text-xs text-muted-foreground">
                  <Mail size={15} className="shrink-0 mt-0.5 text-primary" />
                  <span>
                    Please arrive 15 minutes early with writing materials. This exam invitation will be sent to{' '}
                    <strong className="text-foreground">{parentData.parent_email}</strong> upon submission.
                  </span>
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-between gap-3 pt-2">
                <button type="button" onClick={prevStep} className="px-6 py-3 border border-border hover:bg-muted text-foreground font-semibold text-sm rounded-xl transition-colors">
                  Back
                </button>
                <button type="button" onClick={nextStep} className="px-8 py-3 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-sm rounded-xl transition-colors">
                  Continue to Account Setup
                </button>
              </div>
            </div>
          )}

          {/* STEP 4: Account Setup */}
          {step === 4 && (
            <form onSubmit={handleSubmit} className="space-y-6">
              <div>
                <h2 className="font-display text-2xl font-bold text-foreground mb-1.5">Account Setup &amp; Submission</h2>
                <p className="text-sm text-muted-foreground">
                  Confirm how your portal credentials will be issued after the Admission Enrolment Exam.
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-card border border-border space-y-4">
                <div className="flex items-start gap-3">
                  <ShieldCheck size={20} className="text-success shrink-0 mt-0.5" />
                  <div className="space-y-1.5 text-sm">
                    <p className="text-foreground font-bold">Credentials Issued After Admin Registration</p>
                    <p className="text-muted-foreground text-xs leading-relaxed">
                      After the exam, administration will register your family and send a{' '}
                      <strong className="text-foreground">temporary generated username</strong>,{' '}
                      <strong className="text-foreground">temporary password</strong>, and <strong className="text-primary">portal login link</strong>{' '}
                      to <span className="text-foreground font-mono">{parentData.parent_email}</span>.
                    </p>
                    <p className="text-muted-foreground text-xs leading-relaxed">
                      When you sign in for the first time, an Account Setup dialog will prompt you to change your username and create a personal password before opening your dashboard.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-border text-xs">
                  <div className="p-3 rounded-xl bg-background border border-border">
                    <span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Parent Email</span>
                    <span className="text-foreground font-mono font-semibold">{parentData.parent_email}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-background border border-border">
                    <span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Scheduled Exam</span>
                    <span className="text-primary font-semibold">{scheduledExamDateLabel} · {examTime}</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-between gap-3 pt-2">
                <button type="button" onClick={prevStep} className="px-6 py-3 border border-border hover:bg-muted text-foreground font-semibold text-sm rounded-xl transition-colors">
                  Back
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-8 py-3 bg-success hover:bg-success/90 disabled:opacity-50 text-success-foreground font-semibold text-sm rounded-xl transition-colors shadow-sm flex items-center justify-center gap-2"
                >
                  {loading ? <SkulifyLoader size="xs" variant="inline" label="Submitting..." /> : 'Submit Enrolment Application'}
                </button>
              </div>
            </form>
          )}

          {/* STEP 5: Success */}
          {step === 5 && (
            <div className="text-center py-8 space-y-6">
              <div className="w-20 h-20 bg-success/10 text-success border border-success/25 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle size={40} />
              </div>
              <div>
                <h2 className="font-display text-3xl font-bold text-foreground mb-2">Application Submitted!</h2>
                <p className="text-muted-foreground max-w-md mx-auto leading-relaxed text-sm">
                  Your enrolment application is recorded and your Admission Enrolment Exam schedule has been emailed to{' '}
                  <span className="text-foreground font-mono font-semibold">{parentData.parent_email}</span>.
                </p>
              </div>

              <div className="max-w-md mx-auto text-left p-4 rounded-2xl bg-card border border-border space-y-1.5 text-xs">
                <p className="text-primary font-bold uppercase tracking-wider text-[10px]">Scheduled Admission Exam</p>
                <p className="text-foreground"><span className="text-muted-foreground">Date:</span> {scheduledExamDateLabel}</p>
                <p className="text-foreground"><span className="text-muted-foreground">Time:</span> {examTime}</p>
                <p className="text-foreground"><span className="text-muted-foreground">Hall:</span> {examHall}</p>
              </div>

              <button
                type="button"
                onClick={() => navigate('/login')}
                className="btn-press px-8 py-3 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-sm rounded-xl transition-colors"
              >
                Return to Sign In
              </button>
            </div>
          )}
          </div>
        </div>
      </div>
    </div>
  );
}
