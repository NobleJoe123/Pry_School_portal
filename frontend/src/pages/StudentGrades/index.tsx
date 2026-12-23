import { useState, useEffect } from 'react';
import { 
    GraduationCap, 
    BookOpen,
    Calendar,
    Award
} from 'lucide-react';
import { api, endpoints } from '../../utils/api';
import type { Term } from '../../types';
import FilterDropdown from '../../components/ui/FilterDropdown';
import { getList, calculateGrade, getGradeColor } from '../../utils/helpers';

interface ScoreData {
    id: string;
    score_obtained: string;
    remarks: string;
    assessment: {
        id: string;
        name: string;
        assessment_type: { id: string; name: string; max_score: number; weight: string };
        subject: { id: string; name: string };
        term: { id: string; name: string; is_current: boolean };
    };
}

export default function StudentGrades() {
    const [loading, setLoading] = useState(true);
    const [scores, setScores] = useState<ScoreData[]>([]);
    const [terms, setTerms] = useState<Term[]>([]);
    const [selectedTerm, setSelectedTerm] = useState<string>('');
    const [reports, setReports] = useState<any[]>([]);

    useEffect(() => {
        // Fetch terms, scores, and report cards
        Promise.all([
            api.get<any>(endpoints.academics.terms),
            api.get<any>(endpoints.academics.scores),
            api.get<any>(endpoints.academics.reportCards)
        ]).then(([termsRes, scoresRes, reportsRes]) => {
            const termList = getList<any>(termsRes);
            const scoreList = getList<any>(scoresRes);
            const reportList = getList<any>(reportsRes);
            
            setTerms(termList);
            setScores(scoreList);
            setReports(reportList);
            
            const currentTerm = termList.find((t: any) => t.is_current);
            if (currentTerm) {
                setSelectedTerm(currentTerm.id);
            } else if (termList.length > 0) {
                setSelectedTerm(termList[0].id);
            }
            
            setLoading(false);
        }).catch(err => {
            console.error("Failed to load grades data", err);
            setLoading(false);
        });
    }, []);

    // Group scores by subject for the selected term
    const getGroupedScores = () => {
        const filtered = scores.filter(s => s.assessment?.term?.id === selectedTerm);
        
        const grouped: Record<string, {
            subjectName: string;
            assessments: Record<string, { score: number, max: number, name: string }>;
            totalScore: number;
            totalMax: number;
        }> = {};

        filtered.forEach(s => {
            if (!s.assessment || !s.assessment.subject) return;
            const subjId = s.assessment.subject.id;
            
            if (!grouped[subjId]) {
                grouped[subjId] = {
                    subjectName: s.assessment.subject.name,
                    assessments: {},
                    totalScore: 0,
                    totalMax: 0
                };
            }
            
            const typeName = s.assessment.assessment_type?.name || s.assessment.name;
            const score = parseFloat(s.score_obtained) || 0;
            const max = s.assessment.assessment_type?.max_score || 100;
            
            grouped[subjId].assessments[typeName] = { score, max, name: typeName };
            grouped[subjId].totalScore += score;
            grouped[subjId].totalMax += max;
        });

        return Object.values(grouped);
    };

    const groupedScores = getGroupedScores();

    return (
        <div className="space-y-6 max-w-screen-xl mx-auto">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-black text-foreground font-serif">My Grades</h1>
                    <p className="text-muted-foreground text-sm">View your academic performance report</p>
                </div>
            </div>

            {/* Selection Bar */}
            <div className="p-4 bg-muted/50 border border-border rounded-2xl flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2">
                    <Calendar size={16} className="text-muted-foreground" />
                    <FilterDropdown
                        value={selectedTerm}
                        options={terms.map(t => ({ id: t.id, label: `${t.name} (${t.academic_year_name})` }))}
                        onChange={setSelectedTerm}
                        placeholder="Select Term"
                        colorTheme="sky"
                    />
                </div>
                
                <div className="ml-auto flex items-center gap-3 bg-amber-500/10 border border-amber-500/20 px-4 py-2 rounded-xl">
                    <Award size={18} className="text-amber-500" />
                    <span className="text-amber-500 font-bold text-sm">
                        Term Average: {
                            groupedScores.length > 0 
                            ? (groupedScores.reduce((acc, curr) => acc + (curr.totalScore / curr.totalMax) * 100, 0) / groupedScores.length).toFixed(1) + '%'
                            : 'N/A'
                        }
                    </span>
                </div>
            </div>

            {loading ? (
                <div className="flex items-center justify-center py-20">
                    <div className="premium-spinner" />
                </div>
            ) : (
                <div className="grid grid-cols-1 gap-6">
                    {groupedScores.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-20 bg-muted/50 rounded-3xl border border-border text-center">
                            <div className="w-16 h-16 rounded-full bg-muted/50 flex items-center justify-center text-muted-foreground mb-4">
                                <BookOpen size={32} />
                            </div>
                            <h3 className="text-lg font-bold text-foreground mb-2">Scores Pending Admin Publication</h3>
                            <p className="text-muted-foreground text-xs max-w-md leading-relaxed">
                                Individual student scores and terminal report cards for this term are currently under Admin review or pending official publication. Scores will be displayed here once approved and published by the administration.
                            </p>
                        </div>
                    ) : (
                        <div className="bg-muted/50 rounded-3xl border border-border overflow-hidden">
                            <table className="w-full text-left">
                                <thead>
                                    <tr className="border-b border-border bg-muted/40">
                                        <th className="px-6 py-4 text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Subject</th>
                                        <th className="px-6 py-4 text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Assessments</th>
                                        <th className="px-6 py-4 text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Total</th>
                                        <th className="px-6 py-4 text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Grade</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {groupedScores.map((row, idx) => {
                                        const percentage = row.totalMax > 0 ? (row.totalScore / row.totalMax) * 100 : 0;
                                        const grade = calculateGrade(percentage);
                                        const gradeCls = getGradeColor(grade);

                                        return (
                                            <tr key={idx} className="border-b border-border hover:bg-muted/40 transition-all">
                                                <td className="px-6 py-6">
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-10 h-10 rounded-xl bg-muted/50 flex items-center justify-center text-muted-foreground">
                                                            <BookOpen size={18} />
                                                        </div>
                                                        <p className="text-sm font-bold text-foreground">{row.subjectName}</p>
                                                    </div>
                                                </td>
                                                <td className="px-6 py-6">
                                                    <div className="flex flex-wrap gap-2">
                                                        {Object.values(row.assessments).map((a, i) => (
                                                            <div key={i} className="flex flex-col bg-card border border-border rounded-lg px-3 py-1.5">
                                                                <span className="text-[10px] text-muted-foreground uppercase font-bold">{a.name}</span>
                                                                <span className="text-sm font-mono text-foreground">{a.score}/{a.max}</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </td>
                                                <td className="px-6 py-6">
                                                    <div className="flex flex-col">
                                                        <span className="text-lg font-black text-foreground">{row.totalScore}</span>
                                                        <span className="text-[10px] text-muted-foreground">out of {row.totalMax}</span>
                                                    </div>
                                                </td>
                                                <td className="px-6 py-6">
                                                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-lg border shadow-lg ${gradeCls}`}>
                                                        {grade}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {/* Remarks Section */}
                    {(() => {
                        const currentReport = reports.find(r => r.term === selectedTerm);
                        if (!currentReport) return null;
                        return (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
                                {currentReport.teacher_remarks && (
                                    <div className="p-5 bg-muted/50 border border-border rounded-3xl">
                                        <p className="text-[10px] font-bold text-amber-500 uppercase tracking-widest mb-1.5">Class Teacher's Remark</p>
                                        <p className="text-foreground/85 text-xs italic leading-relaxed">"{currentReport.teacher_remarks}"</p>
                                    </div>
                                )}
                                {currentReport.admin_remarks && (
                                    <div className="p-5 bg-muted/50 border border-border rounded-3xl">
                                        <p className="text-[10px] font-bold text-sky-400 uppercase tracking-widest mb-1.5">Head Teacher's / School Feedback</p>
                                        <p className="text-foreground/85 text-xs italic leading-relaxed">"{currentReport.admin_remarks}"</p>
                                    </div>
                                )}
                            </div>
                        );
                    })()}
                </div>
            )}
        </div>
    );
}
