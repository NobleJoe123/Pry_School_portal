import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
    Users, BarChart2, Shield, Bell, Calendar,
    BookOpen, CreditCard, ChevronRight, CheckCircle, ArrowRight,
    Menu, X, FileText, CalendarCheck, Globe,
    Clock, MapPin, Heart, Lock
} from 'lucide-react';
import { useTenant } from '../context/TenantContext';
import SkulifyLogo from '../components/ui/SkulifyLogo';
import ThemeToggle from '../components/ui/ThemeToggle';
import { RevealOnScroll } from '../components/ui/MotionPrimitives';
import CorePortalShowcase from '../components/landing/peeks/CoreDioramas';
import FeatureCarouselSection from '../components/landing/peeks/FeatureCarouselSection';
import heroStudents from '../assets/landing/hero-students.png';

type SectionId = 'hero' | 'features' | 'previews' | 'how-it-works' | 'portals' | 'contact';

const SECTIONS: { id: SectionId; label: string }[] = [
    { id: 'hero', label: 'Overview' },
    { id: 'features', label: 'Capabilities' },
    { id: 'previews', label: 'Live Portals' },
    { id: 'how-it-works', label: 'Admissions' },
    { id: 'portals', label: 'Roles' },
    { id: 'contact', label: 'Contact' },
];

/**
 * GroupNavRail – IntersectionObserver-driven floating section rail on desktop.
 */
function GroupNavRail({
    activeSection,
    onJump,
}: {
    activeSection: SectionId;
    onJump: (id: SectionId) => void;
}) {
    return (
        <nav
            aria-label="Section navigation"
            className="hidden 2xl:flex fixed right-6 top-1/2 -translate-y-1/2 z-40 flex-col gap-2 p-2.5 rounded-2xl glass shadow-lg"
        >
            {SECTIONS.map((s) => {
                const active = activeSection === s.id;
                return (
                    <a
                        key={s.id}
                        href={`#${s.id}`}
                        onClick={() => onJump(s.id)}
                        className={`group flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                            active
                                ? 'bg-primary text-primary-foreground shadow-sm'
                                : 'text-muted-foreground hover:text-foreground hover:bg-muted/70'
                        }`}
                    >
                        <span
                            className={`w-1.5 h-1.5 rounded-full transition-colors ${
                                active ? 'bg-primary-foreground' : 'bg-muted-foreground/40 group-hover:bg-primary'
                            }`}
                        />
                        <span>{s.label}</span>
                    </a>
                );
            })}
        </nav>
    );
}

export default function LandingPage() {
    const { tenant } = useTenant();
    const [menuOpen, setMenuOpen] = useState(false);
    const [scrolled, setScrolled] = useState(false);
    const [activeSection, setActiveSection] = useState<SectionId>('hero');
    const [flaredSection, setFlaredSection] = useState<SectionId | null>(null);
    const observerRef = useRef<IntersectionObserver | null>(null);

    const handleRailJump = (id: SectionId) => {
        setFlaredSection(id);
        window.setTimeout(() => {
            setFlaredSection((curr) => (curr === id ? null : curr));
        }, 1150);
    };

    useEffect(() => {
        const onScroll = () => {
            setScrolled(window.scrollY > 20);
            if (window.scrollY < 120) {
                setActiveSection('hero');
            } else if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 80) {
                setActiveSection('contact');
            }
        };
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    useEffect(() => {
        observerRef.current = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) {
                        setActiveSection(entry.target.id as SectionId);
                    }
                });
            },
            { rootMargin: '-35% 0px -45% 0px', threshold: 0.05 }
        );

        SECTIONS.forEach(({ id }) => {
            const el = document.getElementById(id);
            if (el) observerRef.current?.observe(el);
        });

        return () => observerRef.current?.disconnect();
    }, []);

    const navLinks = [
        { label: 'Capabilities', href: '#features' },
        { label: 'Live Portals', href: '#previews' },
        { label: 'Admissions', href: '#how-it-works' },
        { label: 'Roles', href: '#portals' },
        { label: 'Contact', href: '#contact' },
    ];

    const features = [
        {
            icon: <CalendarCheck size={20} />,
            title: 'Smart Class Attendance',
            desc: 'Digital daily roll call with class submission locking, admin reopen overrides, and instant parent alerts.',
            tone: 'bg-success/10 text-success',
        },
        {
            icon: <BarChart2 size={20} />,
            title: 'Unified Grading & Reports',
            desc: 'CA and Exam entry grids calibrated to one school-wide grading scale with teacher/admin sign-off and A4 PDF export.',
            tone: 'bg-primary/10 text-primary',
        },
        {
            icon: <CreditCard size={20} />,
            title: 'Fee Billing & Paystack',
            desc: 'Automated term fee assignment, Paystack checkout + HMAC webhook verification, and admin payment confirmation.',
            tone: 'bg-success/10 text-success',
        },
        {
            icon: <Bell size={20} />,
            title: 'Instant School Broadcasts',
            desc: 'Target all parents, staff, or specific classes with announcements, calendar updates, and ticket notifications.',
            tone: 'bg-primary/10 text-primary',
        },
        {
            icon: <Calendar size={20} />,
            title: 'Admission Exam Scheduling',
            desc: 'Online enrolment automatically schedules an Admission Enrolment Exam 1 week ahead and emails hall, date, and time.',
            tone: 'bg-warning/15 text-warning',
        },
        {
            icon: <Shield size={20} />,
            title: 'Strict Role Boundaries',
            desc: 'Scoped permissions for Administrators, Teachers, Parents, and Pupils with first-login credential hardening.',
            tone: 'bg-primary/10 text-primary',
        },
    ];

    const admissionSteps = [
        {
            num: '01',
            title: 'Submit Online Enrolment',
            desc: 'Enter parent contact details, pupil records, and passport photos in a guided four-step application.',
            icon: <FileText size={18} />,
        },
        {
            num: '02',
            title: 'Admission Enrolment Exam',
            desc: `Exam date is scheduled 1 week from submission at ${tenant.examHallDefault} (${tenant.examTimeDefault}) and emailed to the parent.`,
            icon: <Calendar size={18} />,
        },
        {
            num: '03',
            title: 'Admin Registration & Credentials',
            desc: 'After the exam, administration verifies and registers the pupil, emailing a temporary username, password, and login link.',
            icon: <Lock size={18} />,
        },
        {
            num: '04',
            title: 'First-Login Account Setup',
            desc: 'Parents personalize their username and password on first sign-in before entering their live child dashboard.',
            icon: <CheckCircle size={18} />,
        },
    ];

    const portals = [
        {
            role: 'School Administrator',
            icon: <Shield size={24} />,
            accent: 'border-primary/30',
            badge: 'bg-primary/10 text-primary',
            features: [
                'Approve enrolments & issue temporary credentials',
                'Verify Paystack payments & manage staff payroll',
                'Moderate lesson materials & publish report cards',
                'Control school terms, classes & broadcasts',
            ],
            cta: 'Admin Sign In',
            to: '/admin/login',
        },
        {
            role: 'Class & Subject Teacher',
            icon: <BookOpen size={24} />,
            accent: 'border-success/30',
            badge: 'bg-success/10 text-success',
            features: [
                'Submit daily class attendance & track absentees',
                'Enter CA/Exam scores & conduct remarks',
                'Upload weekly lesson plans for admin review',
                'View monthly salary & downloadable payslips',
            ],
            cta: 'Teacher Sign In',
            to: '/login',
        },
        {
            role: 'Parent & Pupil Portals',
            icon: <Heart size={24} />,
            accent: 'border-primary/30',
            badge: 'bg-primary/10 text-primary',
            features: [
                'Monitor daily attendance & published report cards',
                'Pay school fees securely via Paystack',
                'Open support tickets directly with school staff',
                'Read-only pupil access for grades & calendar',
            ],
            cta: 'Parent / Pupil Sign In',
            to: '/login',
        },
    ];

    return (
        <div className="min-h-screen bg-background text-foreground transition-colors duration-200">
            {/* Floating Section Rail */}
            <GroupNavRail activeSection={activeSection} onJump={handleRailJump} />

            {/* Fixed Top Navigation */}
            <header
                className={`fixed top-0 inset-x-0 z-50 transition-all duration-200 ${
                    scrolled ? 'glass border-x-0 border-t-0 shadow-sm' : 'bg-transparent border-b border-transparent'
                }`}
            >
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between gap-3">
                    <Link to="/" className="min-w-0 flex-1 md:flex-none md:max-w-[280px]">
                        <SkulifyLogo size={34} className="max-w-full" subtitle={tenant.name} />
                    </Link>

                    <nav className="hidden md:flex items-center gap-6">
                        {navLinks.map((link) => (
                            <a
                                key={link.href}
                                href={link.href}
                                className="text-xs font-semibold text-muted-foreground hover:text-primary transition-colors"
                            >
                                {link.label}
                            </a>
                        ))}
                    </nav>

                    <div className="hidden md:flex items-center gap-2.5">
                        <ThemeToggle />
                        <Link
                            to="/login"
                            className="px-4 py-2 rounded-xl border border-border bg-card hover:border-primary/40 text-xs font-semibold text-foreground transition-colors"
                        >
                            Sign In
                        </Link>
                        <Link
                            to="/enrol"
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold shadow-sm transition-colors"
                        >
                            <span>Enrol Pupil</span>
                            <ArrowRight size={14} />
                        </Link>
                    </div>

                    <div className="flex md:hidden items-center gap-2 shrink-0">
                        <ThemeToggle />
                        <button
                            type="button"
                            onClick={() => setMenuOpen((v) => !v)}
                            aria-label="Toggle mobile menu"
                            className="p-2 rounded-xl bg-card border border-border text-foreground"
                        >
                            {menuOpen ? <X size={18} /> : <Menu size={18} />}
                        </button>
                    </div>
                </div>

                {menuOpen && (
                    <div className="md:hidden bg-card border-b border-border px-4 py-4 space-y-2 shadow-xl animate-fade-down origin-top">
                        {navLinks.map((link) => (
                            <a
                                key={link.href}
                                href={link.href}
                                onClick={() => setMenuOpen(false)}
                                className="block px-3 py-2.5 rounded-xl text-sm font-semibold text-foreground hover:bg-muted"
                            >
                                {link.label}
                            </a>
                        ))}
                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border">
                            <Link
                                to="/login"
                                onClick={() => setMenuOpen(false)}
                                className="py-2.5 text-center rounded-xl border border-border text-xs font-semibold text-foreground"
                            >
                                Sign In
                            </Link>
                            <Link
                                to="/enrol"
                                onClick={() => setMenuOpen(false)}
                                className="py-2.5 text-center rounded-xl bg-primary text-primary-foreground text-xs font-semibold"
                            >
                                Enrol Pupil
                            </Link>
                        </div>
                    </div>
                )}
            </header>

            {/* Hero Section */}
            <section id="hero" className="relative pt-28 sm:pt-32 pb-16 sm:pb-24 overflow-hidden">
                <div className="ambient-orb animate-orb-drift pointer-events-none absolute -top-32 -left-24 w-96 h-96 rounded-full bg-primary/15 blur-3xl" />
                <div className="ambient-orb animate-glow-pulse pointer-events-none absolute top-20 -right-24 w-96 h-96 rounded-full bg-success/15 blur-3xl" />

                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
                        <div className="lg:col-span-7 space-y-6 text-center lg:text-left">
                            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-primary/10 border border-primary/20 text-primary text-xs font-semibold animate-fade-up animate-pulse-glow">
                                <span className="w-2 h-2 rounded-full bg-success animate-pulse" />
                                <span>{tenant.platformName} · {tenant.name}</span>
                            </div>

                            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight leading-[1.08] text-foreground animate-fade-up stagger-1">
                                {tenant.heroTitle}{' '}
                                <span className="relative inline-block text-gradient-brand italic pb-1.5">
                                    {tenant.heroHighlight}
                                    <svg
                                        aria-hidden="true"
                                        viewBox="0 0 300 14"
                                        fill="none"
                                        preserveAspectRatio="none"
                                        className="absolute left-0 right-0 -bottom-0.5 w-full h-3 text-success/80"
                                    >
                                        <path
                                            d="M2 10.5C75 3.5 215 2.5 298 9.5"
                                            stroke="currentColor"
                                            strokeWidth="3.5"
                                            strokeLinecap="round"
                                            className="animate-underline-draw"
                                        />
                                    </svg>
                                </span>
                            </h1>

                            <p className="text-base sm:text-lg text-muted-foreground max-w-xl mx-auto lg:mx-0 leading-relaxed animate-fade-up stagger-2">
                                {tenant.heroSubtitle}
                            </p>

                            <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3 pt-1 animate-fade-up stagger-3">
                                <Link
                                    to="/enrol"
                                    className="btn-press group w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-2xl bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-semibold shadow-glow transition-all"
                                >
                                    <span>Start Enrolment</span>
                                    <ArrowRight size={16} className="transition-transform duration-200 group-hover:translate-x-1" />
                                </Link>
                                <Link
                                    to="/login"
                                    className="btn-press w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-card border border-border hover:border-primary/40 text-foreground text-sm font-semibold transition-colors"
                                >
                                    <span>Sign In to Portal</span>
                                    <ChevronRight size={16} />
                                </Link>
                            </div>

                            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-4 pt-2 text-xs text-muted-foreground">
                                <span className="inline-flex items-center gap-1.5">
                                    <CheckCircle size={14} className="text-success" />
                                    Unified A4 Report Cards
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                    <CheckCircle size={14} className="text-success" />
                                    Paystack Fee Checkout
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                    <CheckCircle size={14} className="text-success" />
                                    Role-Scoped Security
                                </span>
                            </div>
                        </div>

                        <div className="lg:col-span-5 relative flex justify-center">
                            <div className="relative w-full max-w-[440px]">
                                <div className="animate-float">
                                    <img
                                        src={tenant.heroImageUrl || heroStudents}
                                        alt={`${tenant.name} pupils`}
                                        className="w-full h-auto object-contain drop-shadow-2xl rounded-3xl"
                                    />
                                </div>

                                <div className="mt-4 sm:mt-0 sm:absolute sm:-bottom-4 sm:left-3 sm:right-3 rounded-2xl glass p-4 shadow-xl flex items-center justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="text-[10px] font-bold uppercase tracking-wider text-success flex items-center gap-1.5">
                                            <Clock size={12} /> Admission Enrolment Exam
                                        </p>
                                        <p className="text-xs sm:text-sm font-semibold text-foreground leading-snug mt-0.5">
                                            Auto-scheduled 1 week from registration · {tenant.examTimeDefault}
                                        </p>
                                    </div>
                                    <Link
                                        to="/enrol"
                                        className="px-3 py-1.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold shrink-0"
                                    >
                                        Apply
                                    </Link>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* Capabilities Grid + Live Feature Reels Carousel */}
            <section id="features" className="relative py-16 sm:py-20 border-t border-border bg-card/40">
                {flaredSection === 'features' && (
                    <div className="pointer-events-none absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-primary to-transparent animate-group-divider-flare" />
                )}
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
                    <div>
                        <div className="max-w-2xl mb-12">
                            <span className="inline-flex items-center px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-bold uppercase tracking-widest animate-pulse-glow">
                                Core Capabilities
                            </span>
                            <h2 className="font-display text-3xl sm:text-4xl font-bold text-foreground mt-3">
                                Built for clarity, speed, and accountability
                            </h2>
                            <p className="text-sm text-muted-foreground mt-2">
                                Every academic, attendance, and finance workflow lives in one cohesive workspace designed for Nigerian primary schools.
                            </p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                            {features.map((f, idx) => (
                                <RevealOnScroll key={f.title} delay={idx * 65}>
                                    <div className="group h-full p-6 rounded-2xl bg-card border border-border hover:border-primary/40 hover-lift flex flex-col gap-3">
                                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center transition-transform duration-200 group-hover:scale-110 ${f.tone}`}>
                                            {f.icon}
                                        </div>
                                        <h3 className="font-bold text-base text-foreground">{f.title}</h3>
                                        <p className="text-sm text-muted-foreground leading-relaxed">{f.desc}</p>
                                    </div>
                                </RevealOnScroll>
                            ))}
                        </div>
                    </div>

                    <RevealOnScroll>
                        <FeatureCarouselSection />
                    </RevealOnScroll>
                </div>
            </section>

            {/* Scripted Live Portal Dioramas */}
            <section id="previews" className="relative py-16 sm:py-20 border-t border-border">
                {flaredSection === 'previews' && (
                    <div className="pointer-events-none absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-primary to-transparent animate-group-divider-flare" />
                )}
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="text-center max-w-xl mx-auto mb-10">
                        <span className="inline-flex items-center px-3 py-1 rounded-full bg-success/10 text-success text-xs font-bold uppercase tracking-widest animate-pulse-glow">
                            Live Portals
                        </span>
                        <h2 className="font-display text-3xl sm:text-4xl font-bold text-foreground mt-3">
                            Watch every portal run in real time
                        </h2>
                        <p className="text-sm text-muted-foreground mt-2">
                            Viewport-gated live walkthroughs that pause automatically off-screen and respect reduced-motion preferences.
                        </p>
                    </div>

                    <RevealOnScroll>
                        <CorePortalShowcase schoolName={tenant.name} />
                    </RevealOnScroll>
                </div>
            </section>

            {/* Admissions Workflow */}
            <section id="how-it-works" className="py-16 sm:py-20 border-t border-border bg-card/40">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="text-center max-w-xl mx-auto mb-12">
                        <span className="text-xs font-bold uppercase tracking-widest text-primary">
                            Admissions Flow
                        </span>
                        <h2 className="font-display text-3xl sm:text-4xl font-bold text-foreground mt-2">
                            From application to portal onboarding
                        </h2>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
                        {admissionSteps.map((s, idx) => (
                            <RevealOnScroll key={s.num} delay={idx * 75}>
                                <div className="h-full p-6 rounded-2xl bg-card border border-border hover:border-primary/35 hover-lift flex flex-col gap-3">
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-primary/10 text-primary tabular-nums">
                                            Step {s.num}
                                        </span>
                                        <span className="text-muted-foreground">{s.icon}</span>
                                    </div>
                                    <h3 className="font-bold text-base text-foreground">{s.title}</h3>
                                    <p className="text-sm text-muted-foreground leading-relaxed">{s.desc}</p>
                                </div>
                            </RevealOnScroll>
                        ))}
                    </div>
                </div>
            </section>

            {/* Role Portals */}
            <section id="portals" className="py-16 sm:py-20 border-t border-border">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="text-center max-w-xl mx-auto mb-12">
                        <span className="text-xs font-bold uppercase tracking-widest text-success">
                            Dedicated Access
                        </span>
                        <h2 className="font-display text-3xl sm:text-4xl font-bold text-foreground mt-2">
                            Tailored workspaces for every role
                        </h2>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                        {portals.map((p, idx) => (
                            <RevealOnScroll key={p.role} delay={idx * 90}>
                                <div
                                    className={`h-full p-6 rounded-2xl bg-card border ${p.accent} hover-lift flex flex-col justify-between gap-6`}
                                >
                                    <div>
                                        <div className="flex items-center gap-3 mb-4">
                                            <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${p.badge}`}>
                                                {p.icon}
                                            </div>
                                            <h3 className="font-display font-bold text-xl text-foreground">{p.role}</h3>
                                        </div>
                                        <ul className="space-y-2.5">
                                            {p.features.map((feat) => (
                                                <li key={feat} className="flex items-start gap-2.5 text-sm text-muted-foreground">
                                                    <CheckCircle size={15} className="text-success shrink-0 mt-0.5" />
                                                    <span>{feat}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>

                                    <Link
                                        to={p.to}
                                        className="btn-press w-full py-3 text-center text-xs font-semibold rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground transition-colors"
                                    >
                                        {p.cta}
                                    </Link>
                                </div>
                            </RevealOnScroll>
                        ))}
                    </div>
                </div>
            </section>

            {/* Footer */}
            <footer id="contact" className="py-14 border-t border-border bg-card">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-10">
                        <div className="md:col-span-2 space-y-3">
                            <SkulifyLogo size={36} subtitle={`${tenant.name} · ${tenant.platformName}`} />
                            <p className="text-sm text-muted-foreground max-w-sm leading-relaxed">
                                {tenant.motto}. Connecting families, teachers, and administrators inside one dependable school portal.
                            </p>
                        </div>

                        <div>
                            <h4 className="font-semibold text-sm text-foreground mb-3">Quick Links</h4>
                            <ul className="space-y-2 text-xs text-muted-foreground">
                                <li><Link to="/enrol" className="hover:text-primary transition-colors">Apply for Enrolment</Link></li>
                                <li><Link to="/login" className="hover:text-primary transition-colors">Parent, Teacher & Pupil Login</Link></li>
                                <li><Link to="/admin/login" className="hover:text-primary transition-colors">Administrator Portal</Link></li>
                            </ul>
                        </div>

                        <div>
                            <h4 className="font-semibold text-sm text-foreground mb-3">School Contact</h4>
                            <ul className="space-y-2 text-xs text-muted-foreground">
                                <li className="flex items-center gap-2">
                                    <MapPin size={13} className="text-primary shrink-0" />
                                    <span>{tenant.address}</span>
                                </li>
                                <li className="flex items-center gap-2">
                                    <Globe size={13} className="text-primary shrink-0" />
                                    <span>{tenant.contactEmail}</span>
                                </li>
                                <li className="flex items-center gap-2">
                                    <Users size={13} className="text-success shrink-0" />
                                    <span>{tenant.contactPhone}</span>
                                </li>
                            </ul>
                        </div>
                    </div>

                    <div className="border-t border-border pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
                        <p>© {new Date().getFullYear()} {tenant.name}. Powered by {tenant.platformName}.</p>
                        <p>Royal Blue & Emerald Academic Design System</p>
                    </div>
                </div>
            </footer>
        </div>
    );
}
