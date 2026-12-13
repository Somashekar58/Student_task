import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronDown,
  CircleHelp,
  Clock3,
  Command,
  GraduationCap,
  LoaderCircle,
  LogOut,
  Menu,
  Plus,
  Sparkles,
  Target,
  Trash2,
  WandSparkles,
  X,
} from "lucide-react";

const API_BASE = (import.meta.env.VITE_API_URL || "/api").replace(/\/+$/, "");
const emptyTask = { title: "", subject: "General", due_date: "", priority: "medium", estimated_minutes: 60 };

async function parseApiResponse(response) {
  const contentType = response.headers.get("content-type") || "";
  const responseText = await response.text();
  let body = null;
  if (responseText) {
    try {
      body = JSON.parse(responseText);
    } catch {
      body = null;
    }
  }

  if (!response.ok) {
    const detail = body?.detail;
    const message = Array.isArray(detail)
      ? detail.map((item) => item.msg).filter(Boolean).join("; ")
      : typeof detail === "string" ? detail : null;
    if (message) throw new Error(message);
    if (!contentType.includes("application/json")) {
      throw new Error(`The API returned a non-JSON response (HTTP ${response.status}). Check the Nginx /api/ proxy and backend service.`);
    }
    throw new Error(`Request failed (HTTP ${response.status}).`);
  }
  if (response.status === 204) return null;
  if (!body) {
    throw new Error("The API returned an invalid response. Check the API URL and Nginx /api/ proxy.");
  }
  return body;
}

function localDateTime() {
  const now = new Date();
  const pad = (number) => String(number).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}${now.getTimezoneOffset() <= 0 ? "+" : "-"}${pad(Math.floor(Math.abs(now.getTimezoneOffset()) / 60))}:${pad(Math.abs(now.getTimezoneOffset()) % 60)}`;
}

function App() {
  const [token, setToken] = useState(() => localStorage.getItem("studyflow_token"));
  const [email, setEmail] = useState(() => localStorage.getItem("studyflow_email") || "");
  const [authMode, setAuthMode] = useState("login");
  const [authForm, setAuthForm] = useState({ email: "", password: "" });
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(Boolean(token));
  const [authBusy, setAuthBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [quickText, setQuickText] = useState("");
  const [quickBusy, setQuickBusy] = useState(false);
  const [breakdownGoal, setBreakdownGoal] = useState("");
  const [breakdownBusy, setBreakdownBusy] = useState(false);
  const [breakdownItems, setBreakdownItems] = useState(null);
  const [aidTask, setAidTask] = useState(null);
  const [aid, setAid] = useState(null);
  const [aidBusy, setAidBusy] = useState(false);
  const [aidError, setAidError] = useState("");
  const [flipped, setFlipped] = useState({});
  const [schedule, setSchedule] = useState(null);
  const [scheduleBusy, setScheduleBusy] = useState(false);
  const [scheduleForm, setScheduleForm] = useState({ available_hours: "4", start_time: "18:00", fell_behind: false });
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState(emptyTask);
  const [createBusy, setCreateBusy] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);

  const api = useCallback(async (path, options = {}) => {
    let response;
    try {
      response = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers: {
          ...(options.body ? { "Content-Type": "application/json" } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...options.headers,
        },
      });
    } catch {
      throw new Error(`Cannot reach the API at ${API_BASE}. Check the Nginx /api/ proxy and backend service.`);
    }
    try {
      return await parseApiResponse(response);
    } catch (cause) {
      if (response.status === 401) signOut();
      throw cause;
    }
  }, [token]);

  const signOut = useCallback(() => {
    localStorage.removeItem("studyflow_token");
    localStorage.removeItem("studyflow_email");
    setToken(null);
    setEmail("");
    setTasks([]);
    setSchedule(null);
  }, []);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    api("/tasks")
      .then(setTasks)
      .catch((cause) => setError(cause.message))
      .finally(() => setLoading(false));
  }, [token, api]);

  const visibleTasks = useMemo(() => tasks.filter((task) => (
    (subjectFilter === "all" || task.subject === subjectFilter)
    && (priorityFilter === "all" || task.priority === priorityFilter)
  )), [tasks, subjectFilter, priorityFilter]);
  const subjects = useMemo(() => [...new Set(tasks.map((task) => task.subject))].sort(), [tasks]);
  const completedCount = tasks.filter((task) => task.is_complete).length;
  const remainingMinutes = tasks.filter((task) => !task.is_complete).reduce((sum, task) => sum + task.estimated_minutes, 0);

  function showMessage(message) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3200);
  }

  async function submitAuth(event) {
    event.preventDefault();
    setError("");
    setAuthBusy(true);
    try {
      const result = await fetch(`${API_BASE}/auth/${authMode === "register" ? "register" : "login"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(authForm),
      });
      const body = await parseApiResponse(result);
      setAuthSession(body);
    } catch (cause) {
      setError(cause instanceof TypeError ? `Cannot reach the API at ${API_BASE}. Check the Nginx /api/ proxy and backend service.` : cause.message);
    } finally {
      setAuthBusy(false);
    }
  }

  function setAuthSession(session) {
    localStorage.setItem("studyflow_token", session.access_token);
    localStorage.setItem("studyflow_email", session.email);
    setToken(session.access_token);
    setEmail(session.email);
    setError("");
  }

  async function demoLogin() {
    setAuthBusy(true);
    setError("");
    try {
      const response = await fetch(`${API_BASE}/auth/demo`, { method: "POST" });
      const body = await parseApiResponse(response);
      setAuthSession(body);
    } catch (cause) {
      setError(cause instanceof TypeError ? `Cannot reach the API at ${API_BASE}. Check the Nginx /api/ proxy and backend service.` : cause.message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function quickAdd(event) {
    event.preventDefault();
    if (!quickText.trim()) return;
    setQuickBusy(true);
    setError("");
    try {
      const task = await api("/tasks/quick-add", {
        method: "POST",
        body: JSON.stringify({ text: quickText.trim(), local_datetime: localDateTime() }),
      });
      setTasks((current) => [task, ...current]);
      setQuickText("");
      showMessage("Task added with AI.");
    } catch (cause) {
      setError(cause.message);
    } finally {
      setQuickBusy(false);
    }
  }

  async function createTask(event) {
    event.preventDefault();
    setCreateBusy(true);
    setError("");
    try {
      const task = await api("/tasks", {
        method: "POST",
        body: JSON.stringify({
          ...createForm,
          due_date: createForm.due_date ? new Date(createForm.due_date).toISOString() : null,
          estimated_minutes: Number(createForm.estimated_minutes),
        }),
      });
      setTasks((current) => [task, ...current]);
      setCreateForm(emptyTask);
      setShowCreate(false);
      showMessage("Task created.");
    } catch (cause) {
      setError(cause.message);
    } finally {
      setCreateBusy(false);
    }
  }

  async function toggleTask(task) {
    try {
      const updated = await api(`/tasks/${task.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_complete: !task.is_complete }),
      });
      setTasks((current) => current.map((item) => item.id === task.id ? updated : item));
    } catch (cause) {
      setError(cause.message);
    }
  }

  async function removeTask(task) {
    try {
      await api(`/tasks/${task.id}`, { method: "DELETE" });
      setTasks((current) => current.filter((item) => item.id !== task.id));
      showMessage("Task removed.");
    } catch (cause) {
      setError(cause.message);
    }
  }

  async function requestBreakdown(goal) {
    if (!goal.trim()) return;
    setBreakdownBusy(true);
    setError("");
    setBreakdownGoal(goal);
    try {
      const result = await api("/tasks/breakdown", {
        method: "POST",
        body: JSON.stringify({ goal: goal.trim() }),
      });
      setBreakdownItems(result.subtasks);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBreakdownBusy(false);
    }
  }

  async function addBreakdownTasks() {
    if (!breakdownItems?.length) return;
    try {
      const created = await api("/tasks/batch", {
        method: "POST",
        body: JSON.stringify({
          tasks: breakdownItems.map((item) => ({
            ...item,
            subject: "Study plan",
            notes: `Part of: ${breakdownGoal}`,
          })),
        }),
      });
      setTasks((current) => [...created, ...current]);
      setBreakdownItems(null);
      showMessage(`${created.length} tasks added.`);
    } catch (cause) {
      setError(cause.message);
    }
  }

  async function openStudyAid(task) {
    setAidTask(task);
    setAid(null);
    setAidError("");
    setFlipped({});
    setAidBusy(true);
    setError("");
    try {
      setAid(await api(`/tasks/${task.id}/study-aid`, { method: "POST" }));
    } catch (cause) {
      setAidError(cause.message);
    } finally {
      setAidBusy(false);
    }
  }

  async function generateSchedule(event) {
    event.preventDefault();
    setScheduleBusy(true);
    setError("");
    try {
      const result = await api("/schedule/generate", {
        method: "POST",
        body: JSON.stringify({
          available_hours: Number(scheduleForm.available_hours),
          start_time: scheduleForm.start_time,
          fell_behind: scheduleForm.fell_behind,
          local_datetime: localDateTime(),
        }),
      });
      setSchedule(result.sessions);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setScheduleBusy(false);
    }
  }

  if (!token) {
    return (
      <main className="login-shell">
        <div className="login-art">
          <div className="brand-lockup light"><div className="brand-icon"><GraduationCap size={22} /></div><span>studyflow</span></div>
          <div className="art-copy">
            <div className="eyebrow"><Sparkles size={14} /> YOUR AI STUDY COMPANION</div>
            <h1>Make room for<br /><em>your next big idea.</em></h1>
            <p>One calm space to plan your work, stay on top of deadlines, and keep learning.</p>
            <div className="art-stat"><div className="avatar-stack"><span>J</span><span>M</span><span>A</span><span>+</span></div><div><b>Built for curious minds</b><small>Plan smarter. Learn better.</small></div></div>
          </div>
          <div className="decor-orbit orbit-one" /><div className="decor-orbit orbit-two" />
        </div>
        <div className="login-panel">
          <div className="login-form-wrap">
            <div className="mobile-brand brand-lockup"><div className="brand-icon"><GraduationCap size={22} /></div><span>studyflow</span></div>
            <div className="login-heading"><span className="eyebrow">WELCOME {authMode === "login" ? "BACK" : "ABOARD"}</span><h2>{authMode === "login" ? "Let's get focused." : "Create your account."}</h2><p>{authMode === "login" ? "Your next productive day starts here." : "Set up your space and get moving."}</p></div>
            <form className="auth-form" onSubmit={submitAuth}>
              <label>Email address<input type="email" placeholder="you@university.edu" autoComplete="email" value={authForm.email} onChange={(event) => setAuthForm({ ...authForm, email: event.target.value })} required /></label>
              <label>Password<input type="password" placeholder="At least 8 characters" autoComplete={authMode === "login" ? "current-password" : "new-password"} value={authForm.password} onChange={(event) => setAuthForm({ ...authForm, password: event.target.value })} minLength={8} required /></label>
              {error && <ErrorBanner message={error} />}
              <button className="button primary full" disabled={authBusy}>{authBusy ? <LoaderCircle className="spin" size={17} /> : null}{authMode === "login" ? "Sign in" : "Create account"}<ArrowRight size={17} /></button>
            </form>
            <div className="auth-switch">{authMode === "login" ? "New to Studyflow?" : "Already have an account?"} <button onClick={() => { setError(""); setAuthMode(authMode === "login" ? "register" : "login"); }}> {authMode === "login" ? "Create an account" : "Sign in"}</button></div>
            {authMode === "login" && <><div className="separator"><span>OR TRY IT OUT</span></div><button className="button demo-button full" onClick={demoLogin} disabled={authBusy}><Sparkles size={17} /> Login as Demo User <ArrowRight size={16} /></button><div className="demo-hint">Instant access with a pre-loaded student workspace.</div></>}
          </div>
          <div className="login-footer"><span>© 2025 Studyflow</span><span><CircleHelp size={13} /> Made for students, with care</span></div>
        </div>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenu ? "sidebar-open" : ""}`}>
        <div className="brand-lockup"><div className="brand-icon"><GraduationCap size={21} /></div><span>studyflow</span></div>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="side-nav">
          <a className="nav-item active" href="#tasks" onClick={() => setMobileMenu(false)}><CheckCheck size={18} /> My tasks <span>{tasks.filter((task) => !task.is_complete).length}</span></a>
          <a className="nav-item" href="#schedule" onClick={() => setMobileMenu(false)}><CalendarDays size={18} /> Study planner</a>
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-tip"><div className="tip-icon"><Sparkles size={16} /></div><b>A little progress<br />goes a long way.</b><p>Keep showing up. Your future self will thank you.</p><div className="tip-dots"><i /><i /><i /></div></div>
          <button className="profile-button" onClick={signOut}><div className="profile-avatar">{(email || "S").slice(0, 1).toUpperCase()}</div><div className="profile-details"><b>{email === "demo@student.app" ? "Demo Student" : email.split("@")[0]}</b><small>{email}</small></div><LogOut size={16} /></button>
        </div>
      </aside>
      {mobileMenu && <button className="mobile-scrim" aria-label="Close menu" onClick={() => setMobileMenu(false)} />}
      <main className="main-area">
        <header className="topbar"><button className="mobile-menu-button" onClick={() => setMobileMenu(!mobileMenu)} aria-label="Toggle navigation"><Menu size={21} /></button><div className="breadcrumb">Workspace <span>/</span> <b>My tasks</b></div><div className="topbar-right"><span className="today-date"><CalendarDays size={15} />{new Date().toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</span><div className="top-avatar">{(email || "S").slice(0, 1).toUpperCase()}</div></div></header>
        <div className="content-wrap">
          {error && <ErrorBanner message={error} onClose={() => setError("")} />}
          <section className="welcome-row">
            <div><div className="eyebrow"><span className="eyebrow-dot" /> YOUR PERSONAL STUDY SPACE</div><h1>Good {new Date().getHours() < 12 ? "morning" : new Date().getHours() < 18 ? "afternoon" : "evening"}{email === "demo@student.app" ? ", Alex" : ""}<span className="wave">✦</span></h1><p>Small steps, steady progress. Let's make today count.</p></div>
            <button className="button outline hide-small" onClick={() => setShowCreate(true)}><Plus size={17} /> Add a task</button>
          </section>

          <section className="quick-add-card">
            <div className="quick-icon"><Command size={19} /></div>
            <form onSubmit={quickAdd} className="quick-form"><div className="quick-copy"><b>What do you need to get done?</b><span>Just type it naturally — AI will handle the details.</span></div><div className="quick-input-row"><input value={quickText} onChange={(event) => setQuickText(event.target.value)} placeholder="e.g. Submit DBMS lab record next Tuesday at 5 PM, high priority" /><button className="button primary" disabled={quickBusy || !quickText.trim()}>{quickBusy ? <LoaderCircle className="spin" size={17} /> : <Sparkles size={16} />}<span>Add with AI</span></button></div></form>
          </section>

          <section className="stats-row">
            <StatCard icon={<Target size={17} />} label="OPEN TASKS" value={tasks.length - completedCount} detail="Ready when you are" color="purple" />
            <StatCard icon={<Check size={17} />} label="COMPLETED" value={completedCount} detail={tasks.length ? `${Math.round(completedCount / tasks.length * 100)}% of your list` : "A fresh start"} color="green" />
            <StatCard icon={<Clock3 size={17} />} label="ESTIMATED STUDY TIME" value={formatDuration(remainingMinutes)} detail="Across open tasks" color="orange" />
          </section>

          <section className="tasks-section" id="tasks">
            <div className="section-heading"><div><div className="section-title-line"><h2>Your tasks</h2><span className="count-pill">{tasks.length}</span></div><p>A clear list is a clear mind.</p></div><button className="button ghost small-add" onClick={() => setShowCreate(true)}><Plus size={16} /> New task</button></div>
            <div className="task-toolbar"><div className="filter-label">FILTER BY</div><label className="select-wrap"><BookOpen size={14} /><select value={subjectFilter} onChange={(event) => setSubjectFilter(event.target.value)}><option value="all">All subjects</option>{subjects.map((subject) => <option key={subject}>{subject}</option>)}</select><ChevronDown size={13} /></label><label className="select-wrap"><Target size={14} /><select value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)}><option value="all">All priorities</option><option value="high">High priority</option><option value="medium">Medium priority</option><option value="low">Low priority</option></select><ChevronDown size={13} /></label></div>
            <div className="task-list">
              {loading ? <>{[1, 2, 3].map((number) => <div className="task-skeleton" key={number}><i /><div><i /><i /></div><i /></div>)}</> : visibleTasks.length ? visibleTasks.map((task) => <TaskCard key={task.id} task={task} onToggle={toggleTask} onBreakdown={requestBreakdown} onStudyAid={openStudyAid} onDelete={removeTask} busy={breakdownBusy} />) : <div className="empty-state"><div><CheckCheck size={23} /></div><b>{tasks.length ? "No tasks match those filters" : "Your task list is a blank canvas"}</b><p>{tasks.length ? "Try another subject or priority filter." : "Add a task above or create one to get started."}</p>{!tasks.length && <button className="button primary" onClick={() => setShowCreate(true)}><Plus size={16} /> Create your first task</button>}</div>}
            </div>
          </section>

          <section className="planner-section" id="schedule">
            <div className="section-heading"><div><div className="section-title-line"><div className="planner-heading-icon"><CalendarDays size={18} /></div><h2>Today's study plan</h2></div><p>Build a realistic rhythm around your day.</p></div><span className="ai-chip"><Sparkles size={13} /> AI PLANNER</span></div>
            <div className="planner-layout">
              <form className="planner-form" onSubmit={generateSchedule}>
                <div className="planner-form-title"><b>Set your study window</b><span>AI will fit your top priorities into the time you have.</span></div>
                <div className="planner-fields"><label>Available hours<input type="number" min="0.5" max="16" step="0.5" value={scheduleForm.available_hours} onChange={(event) => setScheduleForm({ ...scheduleForm, available_hours: event.target.value })} required /></label><label>Start time<input type="time" value={scheduleForm.start_time} onChange={(event) => setScheduleForm({ ...scheduleForm, start_time: event.target.value })} required /></label></div>
                <label className="check-label"><input type="checkbox" checked={scheduleForm.fell_behind} onChange={(event) => setScheduleForm({ ...scheduleForm, fell_behind: event.target.checked })} /><span className="custom-check"><Check size={12} /></span>I fell behind yesterday</label>
                <button className="button primary" disabled={scheduleBusy || !tasks.some((task) => !task.is_complete)}>{scheduleBusy ? <LoaderCircle className="spin" size={16} /> : <WandSparkles size={16} />}{scheduleBusy ? "Building your plan..." : "Generate today's plan"}<ArrowRight size={15} /></button>
              </form>
              <div className="schedule-result">
                {scheduleBusy ? <div className="schedule-loading"><div className="skeleton-line wide" /><div className="skeleton-line" /><div className="skeleton-line wide" /><div className="skeleton-line" /></div> : schedule?.length ? <div className="timeline">{schedule.map((block, index) => <div className="timeline-item" key={`${block.start_time}-${index}`}><div className="timeline-time">{block.start_time}<span>{block.end_time}</span></div><div className="timeline-track"><i /></div><div className="timeline-card"><b>{block.task_title}</b><p>{block.focus_tip}</p><small><Clock3 size={12} /> {block.start_time} – {block.end_time}{block.break_included && <span className="break-tag"> · break included</span>}</small></div></div>)}</div> : <div className="schedule-empty"><div className="calendar-art"><CalendarDays size={24} /><Sparkles size={15} /></div><b>Your plan will show up here</b><p>Choose your available time and let AI map out a focused study session.</p></div>}
              </div>
            </div>
          </section>
          <footer className="app-footer"><span>Made for your next big thing <span>✦</span></span><span>Stay curious. Keep going.</span></footer>
        </div>
      </main>

      {showCreate && <Modal title="Create a task" subtitle="Get it out of your head and onto your list." onClose={() => setShowCreate(false)}><form className="modal-form" onSubmit={createTask}><label>Task title<input autoFocus maxLength="240" value={createForm.title} onChange={(event) => setCreateForm({ ...createForm, title: event.target.value })} placeholder="What needs to get done?" required /></label><div className="modal-grid"><label>Subject<input value={createForm.subject} onChange={(event) => setCreateForm({ ...createForm, subject: event.target.value })} placeholder="e.g. Biology" /></label><label>Due date<input type="datetime-local" value={createForm.due_date} onChange={(event) => setCreateForm({ ...createForm, due_date: event.target.value })} /></label><label>Priority<select value={createForm.priority} onChange={(event) => setCreateForm({ ...createForm, priority: event.target.value })}><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></label><label>Estimate (minutes)<input type="number" min="5" max="1440" value={createForm.estimated_minutes} onChange={(event) => setCreateForm({ ...createForm, estimated_minutes: event.target.value })} /></label></div><div className="modal-actions"><button type="button" className="button outline" onClick={() => setShowCreate(false)}>Cancel</button><button className="button primary" disabled={createBusy}>{createBusy ? <LoaderCircle className="spin" size={16} /> : <Plus size={16} />}Create task</button></div></form></Modal>}

      {breakdownBusy && <Modal title="Breaking it down" subtitle={breakdownGoal} onClose={() => setBreakdownBusy(false)}><div className="ai-loading"><div className="ai-loading-icon"><Sparkles size={19} /></div><b>Turning a big goal into small wins...</b><p>Finding the right steps and estimating your focus time.</p><div className="skeleton-line wide" /><div className="skeleton-line" /><div className="skeleton-line wide" /></div></Modal>}
      {breakdownItems && <Modal title="A good place to start" subtitle={`Steps for “${breakdownGoal}”`} onClose={() => setBreakdownItems(null)}><div className="breakdown-list">{breakdownItems.map((item, index) => <div className="breakdown-item" key={`${item.title}-${index}`}><span className="step-number">{String(index + 1).padStart(2, "0")}</span><div><b>{item.title}</b><span><Clock3 size={12} /> {formatDuration(item.estimated_minutes)} <PriorityBadge priority={item.priority} /></span></div></div>)}</div><div className="modal-actions"><button className="button outline" onClick={() => setBreakdownItems(null)}>Not now</button><button className="button primary" onClick={addBreakdownTasks}><Plus size={16} /> Add all to task list</button></div></Modal>}

      {aidTask && <div className="drawer-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) setAidTask(null); }}><aside className="study-drawer"><div className="drawer-top"><div><span className="ai-chip"><Sparkles size={13} /> AI STUDY AID</span><h2>{aidTask.title}</h2><p>{aidTask.subject}</p></div><button className="icon-button" onClick={() => setAidTask(null)} aria-label="Close study aid"><X size={19} /></button></div>{aidBusy ? <div className="aid-loading"><div className="ai-loading-icon"><BookOpen size={20} /></div><b>Preparing your study aid...</b>{[1, 2, 3, 4].map((item) => <div className="skeleton-line wide" key={item} />)}</div> : aidError ? <ErrorBanner message={aidError} /> : aid && <div className="aid-content"><div className="aid-section"><div className="aid-section-label"><span>01</span> QUICK SUMMARY</div><ul className="summary-list">{aid.summary.map((point, index) => <li key={index}><span><Check size={12} /></span>{point}</li>)}</ul></div><div className="aid-section"><div className="aid-section-label"><span>02</span> KEY TAKEAWAYS</div><div className="takeaway-list">{aid.key_takeaways.map((point, index) => <div key={index}><i>{index + 1}</i>{point}</div>)}</div></div><div className="aid-section"><div className="aid-section-label"><span>03</span> FLASHCARDS <small>Tap a card to reveal</small></div><div className="flashcard-list">{aid.flashcards.map((card, index) => <button key={index} className={`flashcard ${flipped[index] ? "flipped" : ""}`} onClick={() => setFlipped({ ...flipped, [index]: !flipped[index] })}><small>{flipped[index] ? "ANSWER" : `QUESTION ${String(index + 1).padStart(2, "0")}`}</small><b>{flipped[index] ? card.answer : card.question}</b><span>{flipped[index] ? "Tap to see question" : "Tap to reveal answer"} <ArrowRight size={13} /></span></button>)}</div></div></div>}</aside></div>}
      {notice && <div className="toast"><Check size={15} />{notice}</div>}
    </div>
  );
}

function StatCard({ icon, label, value, detail, color }) {
  return <div className={`stat-card stat-${color}`}><div className="stat-top"><span className="stat-icon">{icon}</span><span className="stat-label">{label}</span></div><strong>{value}</strong><small>{detail}</small></div>;
}

function PriorityBadge({ priority }) {
  return <span className={`priority-badge priority-${priority}`}>{priority}</span>;
}

function TaskCard({ task, onToggle, onBreakdown, onStudyAid, onDelete, busy }) {
  const due = task.due_date ? new Date(task.due_date) : null;
  const overdue = due && due < new Date() && !task.is_complete;
  return <article className={`task-card ${task.is_complete ? "task-complete" : ""}`}>
    <button className={`task-check ${task.is_complete ? "checked" : ""}`} aria-label={task.is_complete ? "Mark task incomplete" : "Mark task complete"} onClick={() => onToggle(task)}>{task.is_complete && <Check size={14} />}</button>
    <div className="task-main"><div className="task-title-row"><h3>{task.title}</h3><PriorityBadge priority={task.priority} /></div><div className="task-meta"><span className="subject-tag"><BookOpen size={12} />{task.subject}</span><span><Clock3 size={12} />{formatDuration(task.estimated_minutes)}</span>{due && <span className={overdue ? "overdue" : ""}><CalendarDays size={12} />{overdue ? "Overdue · " : ""}{due.toLocaleDateString(undefined, { month: "short", day: "numeric" })} · {due.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</span>}</div><div className="task-actions"><button onClick={() => onBreakdown(task.title)} disabled={busy}><Sparkles size={13} />Break down with AI</button><button onClick={() => onStudyAid(task)}><BookOpen size={13} />AI study aid</button></div></div>
    <button className="task-delete" aria-label="Delete task" onClick={() => onDelete(task)}><Trash2 size={15} /></button>
  </article>;
}

function Modal({ title, subtitle, onClose, children }) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal-card" role="dialog" aria-modal="true" aria-label={title}><div className="modal-header"><div><span className="eyebrow">STUDYFLOW</span><h2>{title}</h2><p>{subtitle}</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button></div>{children}</section></div>;
}

function ErrorBanner({ message, onClose }) {
  return <div className="error-banner" role="alert"><CircleHelp size={16} /><span>{message}</span>{onClose && <button onClick={onClose} aria-label="Dismiss error"><X size={15} /></button>}</div>;
}

function formatDuration(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  return remaining ? `${hours}h ${remaining}m` : `${hours}h`;
}

export default App;
