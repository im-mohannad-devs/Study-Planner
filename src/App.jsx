import React, { useState, useEffect, useMemo } from 'react';
import {
  Calendar,
  Check,
  Clock,
  Plus,
  Sparkles,
  Trash2,
  Edit3,
  AlertTriangle,
  BookOpen,
  GraduationCap,
  CheckSquare,
  Users,
  RefreshCw,
  X,
  Zap,
} from 'lucide-react';
import {
  computePriority,
  isItemMissed,
  smartReschedule,
  getInitialDemoItems,
  getTodayISO,
  formatTime12h,
} from './utils/scheduler';

const STORAGE_KEY = 'flowplan_items_v1';

const CATEGORY_META = {
  task: { label: 'Task', icon: CheckSquare, badgeClass: 'badge-task' },
  study: { label: 'Study Session', icon: BookOpen, badgeClass: 'badge-study' },
  exam: { label: 'Exam', icon: GraduationCap, badgeClass: 'badge-exam' },
  appointment: { label: 'Appointment', icon: Users, badgeClass: 'badge-appointment' },
};

export default function App() {
  const [items, setItems] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return getInitialDemoItems();
  });

  const [autoDynamic, setAutoDynamic] = useState(true);
  const [filterStatus, setFilterStatus] = useState('all'); // all | today | pending | completed | missed
  const [filterCategory, setFilterCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [scheduleLog, setScheduleLog] = useState([]);
  const [bannerMsg, setBannerMsg] = useState(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({
    title: '',
    category: 'task',
    date: getTodayISO(),
    startTime: '09:00',
    duration: 45,
    deadline: `${getTodayISO()}T18:00`,
    importance: 3,
    notes: '',
  });

  // Persist to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // ignore
    }
  }, [items]);

  // Periodically check for missed tasks and auto-reschedule if enabled
  useEffect(() => {
    if (!autoDynamic) return;
    const interval = setInterval(() => {
      setItems((prev) => {
        const now = new Date();
        const hasMissed = prev.some((it) => isItemMissed(it, now) && (it.category === 'task' || it.category === 'study'));
        if (!hasMissed) return prev;
        const { updatedItems, changes } = smartReschedule(prev, now);
        if (changes.length > 0) {
          setScheduleLog((logs) => [...changes, ...logs].slice(0, 8));
          setBannerMsg(`Auto-rescheduled ${changes.length} missed/pending item(s) based on priority & deadlines.`);
        }
        return updatedItems;
      });
    }, 60000);
    return () => clearInterval(interval);
  }, [autoDynamic]);

  const now = new Date();
  const todayISO = getTodayISO();

  // Enrich items with priority & missed status
  const enrichedItems = useMemo(() => {
    return items
      .map((it) => {
        const priority = computePriority(it, now);
        const missed = isItemMissed(it, now);
        return { ...it, priority, missed };
      })
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        if (a.startTime !== b.startTime) return (a.startTime || '').localeCompare(b.startTime || '');
        return b.priority.score - a.priority.score;
      });
  }, [items]);

  // Dashboard stats
  const stats = useMemo(() => {
    const todayItems = enrichedItems.filter((it) => it.date === todayISO);
    const todayCompleted = todayItems.filter((it) => it.completed).length;
    const upcomingExams = enrichedItems.filter((it) => it.category === 'exam' && !it.completed);
    const pendingAll = enrichedItems.filter((it) => !it.completed);
    const missedAll = enrichedItems.filter((it) => it.missed);
    const completedAll = enrichedItems.filter((it) => it.completed);

    const urgentDeadlines = enrichedItems.filter((it) => {
      if (it.completed || !it.deadline) return false;
      const hours = (new Date(it.deadline) - now) / (1000 * 60 * 60);
      return hours <= 48;
    });

    return {
      todayTotal: todayItems.length,
      todayCompleted,
      todayPct: todayItems.length ? Math.round((todayCompleted / todayItems.length) * 100) : 0,
      upcomingExams,
      urgentDeadlines,
      pendingCount: pendingAll.length,
      missedCount: missedAll.length,
      completedCount: completedAll.length,
    };
  }, [enrichedItems, todayISO]);

  // Filtered list for checklist
  const filteredItems = useMemo(() => {
    return enrichedItems.filter((it) => {
      if (filterStatus === 'today' && it.date !== todayISO) return false;
      if (filterStatus === 'pending' && it.completed) return false;
      if (filterStatus === 'completed' && !it.completed) return false;
      if (filterStatus === 'missed' && !it.missed) return false;
      if (filterCategory !== 'all' && it.category !== filterCategory) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        if (
          !it.title.toLowerCase().includes(q) &&
          !(it.notes || '').toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [enrichedItems, filterStatus, filterCategory, searchQuery, todayISO]);

  const runSmartReschedule = (currentItems = items, reason = 'Manual') => {
    const { updatedItems, changes } = smartReschedule(currentItems, new Date());
    setItems(updatedItems);
    if (changes.length > 0) {
      setScheduleLog((logs) => [...changes, ...logs].slice(0, 8));
      setBannerMsg(`${reason}: Reorganized ${changes.length} task(s) by priority & deadline.`);
    } else {
      setBannerMsg(`${reason}: Your schedule is already optimally organized!`);
    }
  };

  const toggleComplete = (id) => {
    const next = items.map((it) =>
      it.id === id ? { ...it, completed: !it.completed, rescheduled: false } : it
    );
    if (autoDynamic) {
      const { updatedItems, changes } = smartReschedule(next, new Date());
      setItems(updatedItems);
      if (changes.length > 0) {
        setScheduleLog((logs) => [...changes, ...logs].slice(0, 8));
      }
    } else {
      setItems(next);
    }
  };

  const handleDelete = (id) => {
    const next = items.filter((it) => it.id !== id);
    if (autoDynamic) {
      const { updatedItems } = smartReschedule(next, new Date());
      setItems(updatedItems);
    } else {
      setItems(next);
    }
  };

  const openAddModal = () => {
    setEditingId(null);
    setForm({
      title: '',
      category: 'task',
      date: todayISO,
      startTime: '10:00',
      duration: 45,
      deadline: `${todayISO}T18:00`,
      importance: 3,
      notes: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (item) => {
    setEditingId(item.id);
    setForm({
      title: item.title,
      category: item.category,
      date: item.date,
      startTime: item.startTime || '09:00',
      duration: item.duration || 45,
      deadline: item.deadline || `${item.date}T18:00`,
      importance: item.importance || 3,
      notes: item.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = (e) => {
    e.preventDefault();
    if (!form.title.trim()) return;

    let next;
    if (editingId) {
      next = items.map((it) =>
        it.id === editingId ? { ...it, ...form, importance: Number(form.importance), duration: Number(form.duration) } : it
      );
    } else {
      const newItem = {
        id: `item-${Date.now()}`,
        ...form,
        importance: Number(form.importance),
        duration: Number(form.duration),
        completed: false,
      };
      next = [...items, newItem];
    }

    if (autoDynamic) {
      const { updatedItems, changes } = smartReschedule(next, new Date());
      setItems(updatedItems);
      if (changes.length > 0) {
        setScheduleLog((logs) => [...changes, ...logs].slice(0, 8));
        setBannerMsg(`Dynamic Schedule updated: ${changes.length} item(s) adjusted.`);
      }
    } else {
      setItems(next);
    }
    setModalOpen(false);
  };

  const resetDemo = () => {
    const demo = getInitialDemoItems();
    setItems(demo);
    setScheduleLog([]);
    setBannerMsg('Demo schedule restored.');
  };

  return (
    <div className="app-shell">
      {/* Topbar */}
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon">
            <Sparkles size={20} />
          </div>
          <div>
            <h1>FlowPlan</h1>
            <span>Smart Productivity & Study Planner</span>
          </div>
        </div>

        <div className="topbar-actions">
          <button
            className={`toggle-pill ${autoDynamic ? 'active' : ''}`}
            onClick={() => setAutoDynamic((v) => !v)}
            title="Automatically reorganize remaining tasks when tasks are added, completed, or missed"
          >
            <Zap size={14} />
            Auto-Dynamic: {autoDynamic ? 'ON' : 'OFF'}
          </button>

          <button
            className="btn btn-smart"
            onClick={() => runSmartReschedule(items, 'Smart Reschedule')}
          >
            <RefreshCw size={15} />
            Smart Reschedule
          </button>

          <button className="btn btn-secondary" onClick={resetDemo}>
            Reset Demo
          </button>

          <button className="btn btn-primary" onClick={openAddModal}>
            <Plus size={16} />
            Add Activity
          </button>
        </div>
      </header>

      <main className="main-content">
        {/* Smart Notification Banner */}
        {(bannerMsg || stats.missedCount > 0) && (
          <div className="smart-banner">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              {stats.missedCount > 0 ? (
                <AlertTriangle size={18} color="#b85c52" />
              ) : (
                <Sparkles size={18} color="#467365" />
              )}
              <span>
                {stats.missedCount > 0
                  ? `${stats.missedCount} task(s) passed their scheduled time. Click "Smart Reschedule" to automatically reorganize your day.`
                  : bannerMsg}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              {stats.missedCount > 0 && (
                <button
                  className="btn btn-primary"
                  style={{ padding: '0.35rem 0.75rem', fontSize: '0.78rem' }}
                  onClick={() => runSmartReschedule(items, 'Missed Task Recovery')}
                >
                  Reschedule Now
                </button>
              )}
              {bannerMsg && (
                <button className="btn-icon" onClick={() => setBannerMsg(null)}>
                  <X size={15} />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Dashboard Stats */}
        <section className="stats-grid">
          <div className="stat-card">
            <div className="stat-header">
              <span>Today's Progress</span>
              <CheckSquare size={16} color="#467365" />
            </div>
            <div className="stat-value">
              {stats.todayCompleted}/{stats.todayTotal}
            </div>
            <div className="progress-bar">
              <div className="progress-fill" style={{ width: `${stats.todayPct}%` }} />
            </div>
            <div className="stat-sub">{stats.todayPct}% of today's schedule completed</div>
          </div>

          <div className="stat-card">
            <div className="stat-header">
              <span>Upcoming Exams</span>
              <GraduationCap size={16} color="#b85c52" />
            </div>
            <div className="stat-value">{stats.upcomingExams.length}</div>
            <div className="stat-sub">
              {stats.upcomingExams[0]
                ? `Next: ${stats.upcomingExams[0].title} (${stats.upcomingExams[0].date})`
                : 'No upcoming exams'}
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-header">
              <span>Urgent Deadlines (48h)</span>
              <Clock size={16} color="#c88a36" />
            </div>
            <div className="stat-value">{stats.urgentDeadlines.length}</div>
            <div className="stat-sub">Automatically prioritized at top</div>
          </div>

          <div className="stat-card">
            <div className="stat-header">
              <span>Pending / Completed</span>
              <Calendar size={16} color="#4a8b6f" />
            </div>
            <div className="stat-value">
              {stats.pendingCount} <span style={{ fontSize: '1rem', color: '#64748b', fontWeight: 500 }}>/ {stats.completedCount} done</span>
            </div>
            <div className="stat-sub">
              {stats.missedCount > 0 ? `${stats.missedCount} missed needing reschedule` : 'All on track'}
            </div>
          </div>
        </section>

        {/* Main Workspace: Checklist + Sidebar */}
        <section className="workspace-grid">
          {/* Interactive Checklist */}
          <div className="card">
            <div className="card-header">
              <div className="card-title">
                <CheckSquare size={18} color="#4f46e5" />
                Interactive Daily Schedule & Checklist
              </div>
              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                style={{
                  padding: '0.38rem 0.65rem',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  fontSize: '0.82rem',
                }}
              >
                <option value="all">All Categories</option>
                <option value="task">Tasks</option>
                <option value="study">Study Sessions</option>
                <option value="exam">Exams</option>
                <option value="appointment">Appointments</option>
              </select>
            </div>

            <div className="filter-bar">
              {[
                { id: 'all', label: 'All' },
                { id: 'today', label: 'Today' },
                { id: 'pending', label: 'Pending' },
                { id: 'missed', label: `Missed (${stats.missedCount})` },
                { id: 'completed', label: 'Completed' },
              ].map((f) => (
                <button
                  key={f.id}
                  className={`filter-chip ${filterStatus === f.id ? 'active' : ''}`}
                  onClick={() => setFilterStatus(f.id)}
                >
                  {f.label}
                </button>
              ))}

              <input
                type="text"
                className="search-input"
                placeholder="Search tasks, exams..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            {filteredItems.length === 0 ? (
              <div className="empty-state">
                <p>No activities match your current filter.</p>
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="checklist-table">
                  <thead>
                    <tr>
                      <th style={{ width: 44 }}>Done</th>
                      <th>Activity</th>
                      <th>Type</th>
                      <th>Schedule</th>
                      <th>Priority</th>
                      <th style={{ width: 80 }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredItems.map((item) => {
                      const cat = CATEGORY_META[item.category] || CATEGORY_META.task;
                      const CatIcon = cat.icon;
                      return (
                        <tr
                          key={item.id}
                          className={`checklist-row ${item.completed ? 'completed' : ''} ${
                            item.missed ? 'missed' : ''
                          }`}
                        >
                          <td>
                            <button
                              className={`check-btn ${item.completed ? 'checked' : ''}`}
                              onClick={() => toggleComplete(item.id)}
                              aria-label="Toggle complete"
                            >
                              {item.completed && <Check size={14} strokeWidth={3} />}
                            </button>
                          </td>
                          <td>
                            <span className="task-title">{item.title}</span>
                            <div className="task-meta">
                              {item.notes && <span>{item.notes} · </span>}
                              {item.deadline && (
                                <span>Due: {item.deadline.replace('T', ' ')}</span>
                              )}
                            </div>
                          </td>
                          <td>
                            <span className={`badge ${cat.badgeClass}`}>
                              <CatIcon size={12} />
                              {cat.label}
                            </span>
                          </td>
                          <td>
                            <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>
                              {item.date === todayISO ? 'Today' : item.date} ·{' '}
                              {formatTime12h(item.startTime)}
                            </div>
                            <div className="task-meta">
                              {item.duration} min
                              {item.missed && (
                                <span className="badge badge-missed" style={{ marginLeft: '0.4rem' }}>
                                  Missed
                                </span>
                              )}
                            </div>
                          </td>
                          <td>
                            <span className={`badge badge-${item.priority.level}`}>
                              {item.priority.level.toUpperCase()} ({item.priority.score})
                            </span>
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: '0.25rem' }}>
                              <button
                                className="btn-icon"
                                onClick={() => openEditModal(item)}
                                title="Edit"
                              >
                                <Edit3 size={15} />
                              </button>
                              <button
                                className="btn-icon danger"
                                onClick={() => handleDelete(item.id)}
                                title="Delete"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Right Sidebar */}
          <aside className="sidebar-stack">
            {/* Upcoming Exams */}
            <div className="card">
              <div className="card-header">
                <div className="card-title">
                  <GraduationCap size={17} color="#ef4444" />
                  Upcoming Exams
                </div>
              </div>
              <div className="card-body">
                {stats.upcomingExams.length === 0 ? (
                  <p className="stat-sub">No upcoming exams scheduled.</p>
                ) : (
                  <div className="mini-list">
                    {stats.upcomingExams.slice(0, 4).map((ex) => (
                      <div key={ex.id} className="mini-item">
                        <div>
                          <div className="mini-item-title">{ex.title}</div>
                          <div className="mini-item-sub">
                            {ex.date} at {formatTime12h(ex.startTime)}
                          </div>
                        </div>
                        <span className={`badge badge-${ex.priority.level}`}>
                          {ex.priority.level}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Urgent Deadlines */}
            <div className="card">
              <div className="card-header">
                <div className="card-title">
                  <Clock size={17} color="#f59e0b" />
                  Important Deadlines
                </div>
              </div>
              <div className="card-body">
                {stats.urgentDeadlines.length === 0 ? (
                  <p className="stat-sub">No urgent deadlines in the next 48 hours.</p>
                ) : (
                  <div className="mini-list">
                    {stats.urgentDeadlines.slice(0, 5).map((dl) => (
                      <div key={dl.id} className="mini-item">
                        <div>
                          <div className="mini-item-title">{dl.title}</div>
                          <div className="mini-item-sub">
                            Due {dl.deadline.replace('T', ' ')}
                          </div>
                        </div>
                        <span className={`badge badge-${dl.priority.level}`}>
                          {dl.priority.score}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Dynamic Schedule Log */}
            <div className="card">
              <div className="card-header">
                <div className="card-title">
                  <Sparkles size={17} color="#4f46e5" />
                  Dynamic Schedule Log
                </div>
              </div>
              <div className="card-body">
                {scheduleLog.length === 0 ? (
                  <p className="stat-sub">
                    Changes made by Smart Rescheduling will appear here automatically.
                  </p>
                ) : (
                  <div className="mini-list">
                    {scheduleLog.map((msg, idx) => (
                      <div key={idx} className="mini-item" style={{ fontSize: '0.78rem' }}>
                        {msg}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </aside>
        </section>
      </main>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 style={{ fontSize: '1.05rem', fontWeight: 700 }}>
                {editingId ? 'Edit Activity' : 'Add New Activity'}
              </h2>
              <button className="btn-icon" onClick={() => setModalOpen(false)}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSave}>
              <div className="modal-body">
                <div className="form-group">
                  <label>Title *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g., Study Calculus Chapter 4"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                  />
                </div>

                <div className="form-grid">
                  <div className="form-group">
                    <label>Category</label>
                    <select
                      value={form.category}
                      onChange={(e) => setForm({ ...form, category: e.target.value })}
                    >
                      <option value="task">Task</option>
                      <option value="study">Study Session</option>
                      <option value="exam">Exam</option>
                      <option value="appointment">Appointment</option>
                    </select>
                  </div>

                  <div className="form-group">
                    <label>Importance (1–5)</label>
                    <select
                      value={form.importance}
                      onChange={(e) => setForm({ ...form, importance: e.target.value })}
                    >
                      <option value={5}>5 — Critical</option>
                      <option value={4}>4 — High</option>
                      <option value={3}>3 — Medium</option>
                      <option value={2}>2 — Low</option>
                      <option value={1}>1 — Optional</option>
                    </select>
                  </div>
                </div>

                <div className="form-grid">
                  <div className="form-group">
                    <label>Scheduled Date</label>
                    <input
                      type="date"
                      value={form.date}
                      onChange={(e) => setForm({ ...form, date: e.target.value })}
                    />
                  </div>

                  <div className="form-group">
                    <label>Start Time</label>
                    <input
                      type="time"
                      value={form.startTime}
                      onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                    />
                  </div>
                </div>

                <div className="form-grid">
                  <div className="form-group">
                    <label>Duration (minutes)</label>
                    <input
                      type="number"
                      min={10}
                      max={480}
                      step={5}
                      value={form.duration}
                      onChange={(e) => setForm({ ...form, duration: e.target.value })}
                    />
                  </div>

                  <div className="form-group">
                    <label>Deadline</label>
                    <input
                      type="datetime-local"
                      value={form.deadline}
                      onChange={(e) => setForm({ ...form, deadline: e.target.value })}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label>Notes</label>
                  <textarea
                    rows={2}
                    placeholder="Optional details, room number, or study topics..."
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingId ? 'Save Changes' : 'Add to Schedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
