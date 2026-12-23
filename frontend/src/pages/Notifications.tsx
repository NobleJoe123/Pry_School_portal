import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCircle, MailOpen, RefreshCw, Send, Filter, Calendar, BookOpen, Wallet, GraduationCap, Trash2 } from 'lucide-react';
import { api, endpoints } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { useDialog } from '../context/DialogContext';
import type { Notification, User } from '../types';
import FilterDropdown from '../components/ui/FilterDropdown';
import { getList } from '../utils/helpers';

function NotificationComposer({ onSent }: { onSent: () => void }) {
    const [audience, setAudience] = useState('all_teachers');
    const [selectedRole, setSelectedRole] = useState<'parent' | 'teacher'>('parent');
    const [category, setCategory] = useState('general');
    const [title, setTitle] = useState('');
    const [message, setMessage] = useState('');
    const [users, setUsers] = useState<User[]>([]);
    const [selected, setSelected] = useState<string[]>([]);
    const [sending, setSending] = useState(false);

    useEffect(() => {
        if (audience !== 'selected') return;
        Promise.all([
            api.get<any>(endpoints.teachers.list),
            api.get<any>(endpoints.parents.list),
        ]).then(([teachers, parents]) => {
            setUsers([...getList<User>(teachers), ...getList<User>(parents)]);
        });
    }, [audience]);

    useEffect(() => {
        setSelected([]);
    }, [selectedRole, audience]);

    const toggleSelected = (id: string) => {
        setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
    };

    const sendNotice = async (event: FormEvent) => {
        event.preventDefault();
        setSending(true);
        try {
            await api.post(endpoints.auth.notifications, {
                audience,
                category,
                title,
                message,
                recipient_ids: audience === 'selected' ? selected : [],
            });
            setTitle('');
            setMessage('');
            setSelected([]);
            onSent();
        } finally {
            setSending(false);
        }
    };

    return (
        <form onSubmit={sendNotice} className="rounded-2xl border border-border p-5 space-y-4" data-card-surface="true">
            <div className="flex items-center justify-between">
                <div>
                    <h3 className="text-foreground font-bold text-sm">Send Notice</h3>
                    <p className="text-muted-foreground text-xs">Broadcast to a group or pick specific recipients.</p>
                </div>
                <Send size={18} className="text-sky-400" />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <FilterDropdown
                    value={audience}
                    options={[
                        { id: 'all_teachers', label: 'All teachers' },
                        { id: 'all_parents', label: 'All parents' },
                        { id: 'all_students', label: 'All students' },
                        { id: 'all_staff', label: 'All staff' },
                        { id: 'selected', label: 'Specific people' }
                    ]}
                    onChange={setAudience}
                    placeholder="Recipient Group"
                    colorTheme="amber"
                    fullWidth
                />
                <FilterDropdown
                    value={category}
                    options={[
                        { id: 'general', label: 'General' },
                        { id: 'attendance', label: 'Attendance' },
                        { id: 'academics', label: 'Academics' },
                        { id: 'finance', label: 'Finance' },
                        { id: 'enrollment', label: 'Enrollment' }
                    ]}
                    onChange={setCategory}
                    placeholder="Category"
                    colorTheme="amber"
                    fullWidth
                />
            </div>

            {audience === 'selected' && (
                <div className="space-y-3">
                    <FilterDropdown
                        value={selectedRole}
                        options={[
                            { id: 'parent', label: 'Parents' },
                            { id: 'teacher', label: 'Teachers' },
                        ]}
                        onChange={(value) => setSelectedRole(value as 'parent' | 'teacher')}
                        placeholder="Recipient Type"
                        colorTheme="amber"
                        fullWidth
                    />
                    <div className="max-h-44 overflow-y-auto rounded-xl border border-border bg-muted/40 p-2 space-y-1">
                        {users.filter((person) => person.role === selectedRole).map((person) => (
                            <label key={person.id} className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-muted/50 cursor-pointer">
                                <input type="checkbox" checked={selected.includes(person.id)} onChange={() => toggleSelected(person.id)} />
                                <span className="text-sm text-foreground">{person.full_name}</span>
                                <span className="text-[10px] uppercase text-muted-foreground ml-auto">{person.role}</span>
                            </label>
                        ))}
                        {users.filter((person) => person.role === selectedRole).length === 0 && (
                            <p className="px-3 py-4 text-center text-xs text-muted-foreground">No {selectedRole}s found.</p>
                        )}
                    </div>
                </div>
            )}

            <input value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="Title" className="w-full bg-background border border-border rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-sky-500/50" />
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} required rows={4} placeholder="Write the notice..." className="w-full bg-background border border-border rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-sky-500/50 resize-none" />

            <button disabled={sending || (audience === 'selected' && selected.length === 0)} className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-slate-950 text-sm font-black transition-all">
                <Send size={16} />
                {sending ? 'Sending...' : 'Send Notice'}
            </button>
        </form>
    );
}

export default function Notifications() {
    const { user } = useAuth();
    const { confirm } = useDialog();
    const navigate = useNavigate();
    const [items, setItems] = useState<Notification[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (user?.role === 'admin') {
            navigate('/admin/tickets', { replace: true });
        }
    }, [user, navigate]);

    const fetchNotifications = async () => {
        setLoading(true);
        try {
            const data = await api.get<any>(endpoints.auth.notifications);
            setItems(getList<Notification>(data));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchNotifications(); }, []);

    const markRead = async (id: string) => {
        await api.post(`${endpoints.auth.notifications}${id}/mark_read/`, {});
        setItems((current) => current.map((item) => item.id === id ? { ...item, is_read: true } : item));
    };

    const markAllRead = async () => {
        await api.post(`${endpoints.auth.notifications}mark_all_read/`, {});
        fetchNotifications();
    };

    const clearNotification = async (id: string) => {
        try {
            await api.delete(`${endpoints.auth.notifications}${id}/`);
            setItems((current) => current.filter((item) => item.id !== id));
        } catch (error) {
            console.error('Error deleting notification:', error);
        }
    };

    const clearAllNotifications = async () => {
        if (await confirm({
            title: 'Clear All Notifications',
            message: 'Are you sure you want to clear all notifications? This cannot be undone.',
            confirmText: 'Clear All',
            variant: 'danger'
        })) {
            try {
                await api.delete(`${endpoints.auth.notifications}clear_all/`);
                setItems([]);
            } catch (error) {
                console.error('Error clearing notifications:', error);
            }
        }
    };

    const unreadCount = items.filter((item) => !item.is_read).length;

    return (
        <div className="space-y-6 max-w-screen-xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-black text-foreground font-serif">Notifications</h1>
                    <p className="text-muted-foreground text-sm">{unreadCount} unread notice{unreadCount === 1 ? '' : 's'}</p>
                </div>
                <div className="flex items-center gap-2">
                    <button onClick={fetchNotifications} className="p-2 rounded-xl bg-muted/50 border border-border text-muted-foreground hover:text-foreground transition-colors" title="Refresh">
                        <RefreshCw size={17} />
                    </button>
                    {items.length > 0 && (
                        <>
                            <button onClick={markAllRead} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-muted/50 border border-border text-foreground/85 hover:text-foreground text-sm transition-colors">
                                <CheckCircle size={16} />
                                Mark all read
                            </button>
                            <button onClick={clearAllNotifications} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/25 hover:text-red-300 text-sm transition-all">
                                <Trash2 size={16} />
                                Clear all
                            </button>
                        </>
                    )}
                </div>
            </div>

            {user?.role === 'admin' && <NotificationComposer onSent={fetchNotifications} />}

            <div className="rounded-2xl border border-border overflow-hidden" data-card-surface="true">
                {loading ? (
                    <div className="p-10 flex justify-center">
                        <div className="premium-spinner" />
                    </div>
                ) : items.length === 0 ? (
                    <div className="p-12 text-center">
                        <Bell size={34} className="mx-auto text-muted-foreground mb-3" />
                        <p className="text-muted-foreground text-sm">No notifications yet.</p>
                    </div>
                ) : (
                    <div className="divide-y divide-border">
                        {items.map((item) => (
                            <div key={item.id} className={`p-5 flex gap-4 ${item.is_read ? 'bg-transparent' : 'bg-sky-500/[0.04]'}`}>
                                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${item.is_read ? 'bg-muted/50 text-muted-foreground' : 'bg-sky-500/15 text-sky-400'}`}>
                                    {item.is_read ? <MailOpen size={18} /> : <Bell size={18} />}
                                </div>
                                <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2 mb-1">
                                        <h3 className="text-foreground text-sm font-bold">{item.title}</h3>
                                        <span className="text-[10px] uppercase text-sky-400 bg-sky-500/10 px-2 py-0.5 rounded-full">{item.category}</span>
                                    </div>
                                    <p className="text-muted-foreground text-sm leading-6">{item.message}</p>
                                    <p className="text-muted-foreground text-xs mt-3">
                                        From {item.sender_name || 'School'} - {new Date(item.created_at).toLocaleString()}
                                    </p>
                                </div>
                                <div className="flex flex-col sm:flex-row items-center gap-2 self-start shrink-0">
                                    {!item.is_read && (
                                        <button onClick={() => markRead(item.id)} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-muted/50 text-foreground/85 hover:text-foreground hover:bg-muted transition-colors">
                                            Mark read
                                        </button>
                                    )}
                                    <button
                                        onClick={() => clearNotification(item.id)}
                                        className="p-2 rounded-lg text-muted-foreground hover:text-red-400 hover:bg-red-500/10 transition-colors"
                                        title="Delete notification"
                                    >
                                        <Trash2 size={15} />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
