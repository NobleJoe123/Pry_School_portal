import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Palette, Upload, Save, CheckCircle2, AlertCircle,
  Sparkles, LayoutDashboard, Globe, ExternalLink
} from 'lucide-react';
import { platformApi, type School } from '../api';
import { SkulifyLoader, SkulifyMark } from '../components/SkulifyBrand';

const COLOR_PRESETS = [
  { key: 'royal', label: 'Royal & Emerald', primary: '#2563eb', accent: '#10b981' },
  { key: 'indigo', label: 'Indigo & Mint', primary: '#4f46e5', accent: '#14b8a6' },
  { key: 'emerald', label: 'Emerald & Cobalt', primary: '#059669', accent: '#2563eb' },
  { key: 'crimson', label: 'Crimson & Gold', primary: '#be123c', accent: '#d97706' },
  { key: 'violet', label: 'Violet & Cyan', primary: '#7c3aed', accent: '#06b6d4' },
];

const ALL_MODULES = [
  { key: 'academics', label: 'Academics & Classes' },
  { key: 'attendance', label: 'Attendance Registers' },
  { key: 'finance', label: 'Fee Billing & Paystack' },
  { key: 'payroll', label: 'Staff Payroll' },
  { key: 'reports', label: 'Report Cards & Print' },
  { key: 'enrollment', label: 'Public Enrollment & Exam' },
  { key: 'tickets', label: 'Parent Support Tickets' },
  { key: 'notifications', label: 'School Notices' },
];

export default function BrandingCustomizerPage() {
  const [searchParams] = useSearchParams();
  const [schools, setSchools] = useState<School[]>([]);
  const [selectedId, setSelectedId] = useState<string>(searchParams.get('school') || '');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [previewTab, setPreviewTab] = useState<'landing' | 'dashboard' | 'spinner'>('landing');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [form, setForm] = useState({
    platform_name: 'Skulify Academic Portal',
    primary_color: '#2563eb',
    accent_color: '#10b981',
    brand_accent_key: 'royal',
    hero_title: 'Where curious learners',
    hero_highlight: 'thrive together.',
    hero_subtitle: '',
    logo_url: '',
    spinner_logo_url: '',
    hero_image_url: '',
    exam_hall_default: 'Main Assembly Hall',
    exam_time_default: '09:00 AM',
  });
  const [enabledModules, setEnabledModules] = useState<string[]>(ALL_MODULES.map((m) => m.key));
  const [allowEnrollment, setAllowEnrollment] = useState(true);

  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [spinnerFile, setSpinnerFile] = useState<File | null>(null);
  const [heroFile, setHeroFile] = useState<File | null>(null);

  const syncFromSchool = (school: School) => {
    const b = school.branding;
    setForm({
      platform_name: b?.platform_name || 'Skulify Academic Portal',
      primary_color: b?.primary_color || '#2563eb',
      accent_color: b?.accent_color || '#10b981',
      brand_accent_key: b?.brand_accent_key || 'royal',
      hero_title: b?.hero_title || 'Where curious learners',
      hero_highlight: b?.hero_highlight || 'thrive together.',
      hero_subtitle: b?.hero_subtitle || '',
      logo_url: b?.resolved_logo_url || b?.logo_url || '',
      spinner_logo_url: b?.resolved_spinner_logo_url || b?.spinner_logo_url || '',
      hero_image_url: b?.resolved_hero_image_url || b?.hero_image_url || '',
      exam_hall_default: b?.exam_hall_default || 'Main Assembly Hall',
      exam_time_default: b?.exam_time_default || '09:00 AM',
    });
    setEnabledModules(school.settings?.enabled_modules || ALL_MODULES.map((m) => m.key));
    setAllowEnrollment(school.settings?.allow_public_enrollment ?? true);
    setLogoFile(null);
    setSpinnerFile(null);
    setHeroFile(null);
  };

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const list = await platformApi.listSchools();
        setSchools(list);
        const initial = list.find((s) => s.id === selectedId) || list[0];
        if (initial) {
          setSelectedId(initial.id);
          syncFromSchool(initial);
        }
      } catch (err: any) {
        setFeedback({ type: 'error', text: err.message || 'Failed to load schools.' });
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const currentSchool = schools.find((s) => s.id === selectedId);

  const handleSelectSchool = (id: string) => {
    setSelectedId(id);
    const found = schools.find((s) => s.id === id);
    if (found) syncFromSchool(found);
    setFeedback(null);
  };

  const toggleModule = (key: string) => {
    setEnabledModules((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentSchool) return;
    setSaving(true);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append('platform_name', form.platform_name);
      fd.append('primary_color', form.primary_color);
      fd.append('accent_color', form.accent_color);
      fd.append('brand_accent_key', form.brand_accent_key);
      fd.append('hero_title', form.hero_title);
      fd.append('hero_highlight', form.hero_highlight);
      fd.append('hero_subtitle', form.hero_subtitle);
      fd.append('exam_hall_default', form.exam_hall_default);
      fd.append('exam_time_default', form.exam_time_default);
      if (logoFile) fd.append('logo', logoFile);
      else if (form.logo_url) fd.append('logo_url', form.logo_url);
      if (spinnerFile) fd.append('spinner_logo', spinnerFile);
      else if (form.spinner_logo_url) fd.append('spinner_logo_url', form.spinner_logo_url);
      if (heroFile) fd.append('hero_image', heroFile);
      else if (form.hero_image_url) fd.append('hero_image_url', form.hero_image_url);

      await Promise.all([
        platformApi.updateSchoolBranding(currentSchool.id, fd),
        platformApi.updateSchoolSettings(currentSchool.id, {
          enabled_modules: enabledModules,
          allow_public_enrollment: allowEnrollment,
        }),
      ]);

      const updatedList = await platformApi.listSchools();
      setSchools(updatedList);
      const refreshed = updatedList.find((s) => s.id === currentSchool.id);
      if (refreshed) syncFromSchool(refreshed);
      setFeedback({ type: 'success', text: `Saved UI/UX theme & modules for ${currentSchool.name}. Live on portal now!` });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Failed to save branding.' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <SkulifyLoader label="Loading UI/UX Customizer..." />;

  const effectiveLogo = logoFile ? URL.createObjectURL(logoFile) : form.logo_url || null;
  const effectiveSpinner = spinnerFile ? URL.createObjectURL(spinnerFile) : form.spinner_logo_url || effectiveLogo;
  const effectiveHero = heroFile ? URL.createObjectURL(heroFile) : form.hero_image_url || null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-foreground tracking-tight">UI/UX & Theme Customizer</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            White-label each school's Landing Page, Dashboard palette, Logo, Animated Spinner, and active modules.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={selectedId}
            onChange={(e) => handleSelectSchool(e.target.value)}
            className="px-3.5 py-2.5 rounded-xl bg-card border border-border text-sm font-semibold text-foreground"
          >
            {schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.slug})
              </option>
            ))}
          </select>
          {currentSchool && (
            <a
              href={`http://localhost:5173/?school=${currentSchool.slug}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-card border border-border text-xs font-semibold text-primary hover:bg-muted"
            >
              Open Live <ExternalLink size={12} />
            </a>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2.5 p-4 rounded-2xl border text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-success/10 border-success/25 text-success'
              : 'bg-destructive/10 border-destructive/25 text-destructive'
          }`}
        >
          {feedback.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Controls */}
        <form onSubmit={handleSave} className="xl:col-span-7 space-y-5">
          {/* Palette */}
          <div className="rounded-2xl bg-card border border-border p-5 space-y-4 shadow-sm">
            <div className="flex items-center gap-2">
              <Palette size={16} className="text-primary" />
              <h2 className="text-sm font-bold text-foreground">Brand Colors & Presets</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {COLOR_PRESETS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setForm({ ...form, primary_color: p.primary, accent_color: p.accent, brand_accent_key: p.key })}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all ${
                    form.brand_accent_key === p.key ? 'border-primary bg-primary/10 text-foreground' : 'border-border bg-background text-muted-foreground'
                  }`}
                >
                  <span className="w-3 h-3 rounded-full" style={{ background: p.primary }} />
                  <span className="w-3 h-3 rounded-full" style={{ background: p.accent }} />
                  {p.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Primary Color</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={form.primary_color}
                    onChange={(e) => setForm({ ...form, primary_color: e.target.value })}
                    className="w-10 h-10 rounded-lg border border-border bg-transparent cursor-pointer"
                  />
                  <input
                    type="text"
                    value={form.primary_color}
                    onChange={(e) => setForm({ ...form, primary_color: e.target.value })}
                    className="flex-1 px-3 py-2 rounded-xl bg-background border border-input text-xs font-mono text-foreground"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Emerald / Accent Color</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={form.accent_color}
                    onChange={(e) => setForm({ ...form, accent_color: e.target.value })}
                    className="w-10 h-10 rounded-lg border border-border bg-transparent cursor-pointer"
                  />
                  <input
                    type="text"
                    value={form.accent_color}
                    onChange={(e) => setForm({ ...form, accent_color: e.target.value })}
                    className="flex-1 px-3 py-2 rounded-xl bg-background border border-input text-xs font-mono text-foreground"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Media Assets */}
          <div className="rounded-2xl bg-card border border-border p-5 space-y-4 shadow-sm">
            <div className="flex items-center gap-2">
              <Upload size={16} className="text-primary" />
              <h2 className="text-sm font-bold text-foreground">Logo, Animated Spinner Emblem & Hero Image</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { label: 'School Logo', file: logoFile, setFile: setLogoFile, urlKey: 'logo_url' as const },
                { label: 'Spinner Emblem', file: spinnerFile, setFile: setSpinnerFile, urlKey: 'spinner_logo_url' as const },
                { label: 'Landing Hero Image', file: heroFile, setFile: setHeroFile, urlKey: 'hero_image_url' as const },
              ].map((asset) => (
                <div key={asset.label} className="p-3 rounded-xl bg-background border border-border space-y-2">
                  <p className="text-xs font-semibold text-foreground">{asset.label}</p>
                  <label className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-primary/10 text-primary text-xs font-semibold cursor-pointer hover:bg-primary/20 transition-colors">
                    <Upload size={12} /> {asset.file ? asset.file.name.slice(0, 14) : 'Upload Image'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => asset.setFile(e.target.files?.[0] || null)}
                    />
                  </label>
                  <input
                    type="url"
                    placeholder="Or paste image URL"
                    value={form[asset.urlKey]}
                    onChange={(e) => setForm({ ...form, [asset.urlKey]: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-card border border-input text-[11px] text-foreground"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Landing Copy & Exam Defaults */}
          <div className="rounded-2xl bg-card border border-border p-5 space-y-3.5 shadow-sm">
            <h2 className="text-sm font-bold text-foreground">Landing Page Copy & Admissions Defaults</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Hero Headline</label>
                <input
                  type="text"
                  value={form.hero_title}
                  onChange={(e) => setForm({ ...form, hero_title: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Hero Gradient Highlight</label>
                <input
                  type="text"
                  value={form.hero_highlight}
                  onChange={(e) => setForm({ ...form, hero_highlight: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Hero Subtitle</label>
              <textarea
                rows={2}
                value={form.hero_subtitle}
                onChange={(e) => setForm({ ...form, hero_subtitle: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Default Admission Exam Hall</label>
                <input
                  type="text"
                  value={form.exam_hall_default}
                  onChange={(e) => setForm({ ...form, exam_hall_default: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Default Exam Time</label>
                <input
                  type="text"
                  value={form.exam_time_default}
                  onChange={(e) => setForm({ ...form, exam_time_default: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground"
                />
              </div>
            </div>
          </div>

          {/* Enabled Modules */}
          <div className="rounded-2xl bg-card border border-border p-5 space-y-3 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-foreground">Enabled Portal Modules</h2>
              <label className="inline-flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowEnrollment}
                  onChange={(e) => setAllowEnrollment(e.target.checked)}
                  className="rounded accent-primary"
                />
                Allow Public Enrollment
              </label>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {ALL_MODULES.map((m) => {
                const active = enabledModules.includes(m.key);
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => toggleModule(m.key)}
                    className={`px-3 py-2 rounded-xl border text-xs font-semibold text-left transition-all ${
                      active
                        ? 'border-success/40 bg-success/10 text-success'
                        : 'border-border bg-background text-muted-foreground'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-3.5 rounded-xl bg-primary hover:bg-primary/90 disabled:opacity-60 text-primary-foreground font-bold text-sm shadow-md shadow-primary/25 transition-all flex items-center justify-center gap-2"
          >
            <Save size={15} /> {saving ? 'Publishing Branding & Settings...' : 'Save & Publish to School Portal'}
          </button>
        </form>

        {/* Right: Real-Time Live Preview */}
        <div className="xl:col-span-5">
          <div className="sticky top-6 rounded-2xl bg-card border border-border overflow-hidden shadow-sm">
            <div className="px-4 py-3 border-b border-border flex items-center justify-between bg-muted/40">
              <span className="text-xs font-bold text-foreground">Live School Preview</span>
              <div className="flex gap-1">
                {[
                  { key: 'landing', label: 'Landing', icon: Globe },
                  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
                  { key: 'spinner', label: 'Spinner', icon: Sparkles },
                ].map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setPreviewTab(t.key as any)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                        previewTab === t.key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <Icon size={11} /> {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {previewTab === 'landing' && (
              <div className="p-5 space-y-4 bg-background animate-tab-in">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <div className="flex items-center gap-2">
                    <SkulifyMark
                      size={28}
                      primaryColor={form.primary_color}
                      accentColor={form.accent_color}
                      logoUrl={effectiveLogo}
                    />
                    <div>
                      <p className="text-xs font-extrabold text-foreground leading-tight">{currentSchool?.name}</p>
                      <p className="text-[10px] text-muted-foreground">{form.platform_name}</p>
                    </div>
                  </div>
                  <span
                    className="px-2.5 py-1 rounded-lg text-[10px] font-bold text-white"
                    style={{ background: form.primary_color }}
                  >
                    Portal Login
                  </span>
                </div>

                {effectiveHero && (
                  <img
                    src={effectiveHero}
                    alt="Hero Preview"
                    className="w-full h-36 object-cover rounded-xl border border-border"
                  />
                )}

                <div>
                  <h3 className="text-xl font-extrabold text-foreground leading-tight">
                    {form.hero_title}{' '}
                    <span
                      style={{
                        background: `linear-gradient(90deg, ${form.primary_color}, ${form.accent_color})`,
                        WebkitBackgroundClip: 'text',
                        WebkitTextFillColor: 'transparent',
                      }}
                    >
                      {form.hero_highlight}
                    </span>
                  </h3>
                  <p className="text-xs text-muted-foreground mt-2 leading-relaxed">{form.hero_subtitle}</p>
                </div>

                <div className="flex gap-2">
                  <span className="px-3.5 py-2 rounded-xl text-xs font-bold text-white" style={{ background: form.primary_color }}>
                    Enroll a Pupil
                  </span>
                  <span
                    className="px-3.5 py-2 rounded-xl text-xs font-bold text-white"
                    style={{ background: form.accent_color }}
                  >
                    Cleared Fees Badge
                  </span>
                </div>
              </div>
            )}

            {previewTab === 'dashboard' && (
              <div className="p-4 bg-background animate-tab-in">
                <div className="flex rounded-xl border border-border overflow-hidden bg-card min-h-[260px]">
                  <div className="w-36 border-r border-border p-3 space-y-2">
                    <div className="flex items-center gap-2 pb-2 border-b border-border">
                      <SkulifyMark
                        size={22}
                        primaryColor={form.primary_color}
                        accentColor={form.accent_color}
                        logoUrl={effectiveLogo}
                      />
                      <span className="text-[11px] font-bold text-foreground truncate">{currentSchool?.short_name}</span>
                    </div>
                    {enabledModules.slice(0, 6).map((mod, idx) => (
                      <div
                        key={mod}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold capitalize"
                        style={
                          idx === 0
                            ? { background: `${form.primary_color}22`, color: form.primary_color }
                            : undefined
                        }
                      >
                        {mod}
                      </div>
                    ))}
                  </div>
                  <div className="flex-1 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold text-foreground">Admin Workspace</p>
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                        style={{ background: `${form.accent_color}22`, color: form.accent_color }}
                      >
                        Active Term
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="p-3 rounded-xl bg-background border border-border">
                        <p className="text-[10px] text-muted-foreground">Attendance</p>
                        <p className="text-lg font-extrabold tabular-nums" style={{ color: form.accent_color }}>96.4%</p>
                      </div>
                      <div className="p-3 rounded-xl bg-background border border-border">
                        <p className="text-[10px] text-muted-foreground">Collection</p>
                        <p className="text-lg font-extrabold tabular-nums" style={{ color: form.primary_color }}>₦4.2M</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {previewTab === 'spinner' && (
              <div className="p-8 bg-background flex flex-col items-center justify-center min-h-[260px] animate-tab-in">
                <SkulifyLoader
                  size="lg"
                  primaryColor={form.primary_color}
                  accentColor={form.accent_color}
                  logoUrl={effectiveSpinner}
                  label={`Loading ${currentSchool?.name || 'Skulify'}...`}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
