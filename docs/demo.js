/* EduTrack browser demo.
 * Same screens and rules as the Flask app (app.py, controllers/, models/),
 * but data lives in localStorage instead of SQLite and EduBot uses the app's
 * offline answers instead of the Groq API. */
(function () {
'use strict';

const STORE_KEY = 'edutrack-demo-v1';
const SESSION_KEY = 'edutrack-demo-session';
const SEMESTERS = ['Semester 1', 'Semester 2', 'Semester 3', 'Semester 4'];
const app = document.getElementById('app');
let chart = null;
let flash = [];

/* ── storage ─────────────────────────────────────────────── */
function safeGet(storage, key) { try { return storage.getItem(key); } catch (e) { return null; } }
function safeSet(storage, key, val) { try { storage.setItem(key, val); } catch (e) { /* private mode */ } }
function safeDel(storage, key) { try { storage.removeItem(key); } catch (e) { /* ignore */ } }

let db = null;
function save() { safeSet(localStorage, STORE_KEY, JSON.stringify(db)); }
function nextId(list) { return list.reduce((m, r) => Math.max(m, r.id), 0) + 1; }
function now() {
    const d = new Date(), p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

async function sha256(text) {
    if (window.crypto && crypto.subtle) {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
        return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    return 'plain:' + text; // very old browsers only
}

async function seed() {
    const users = [
        { id: 1, username: 'admin', name: 'Administrator', email: 'admin@edutrack.demo', role: 'admin', pw: 'admin123', created_at: '2026-11-01 09:00' },
        { id: 2, username: 'demo', name: 'Aarav Sharma', email: 'aarav@example.com', role: 'student', pw: 'demo123', created_at: '2026-11-12 10:15' },
        { id: 3, username: 'priya', name: 'Priya Verma', email: 'priya@example.com', role: 'student', pw: 'demo123', created_at: '2026-11-14 16:40' },
        { id: 4, username: 'rohan', name: 'Rohan Mehta', email: 'rohan@example.com', role: 'student', pw: 'demo123', created_at: '2026-11-18 11:05' },
        { id: 5, username: 'simran', name: 'Simran Kaur', email: 'simran@example.com', role: 'student', pw: 'demo123', created_at: '2026-11-27 18:20' },
    ];
    for (const u of users) { u.password = await sha256(u.pw); delete u.pw; }
    const marks = [], add = (uid, sem, list) => list.forEach(([s, m]) =>
        marks.push({ id: marks.length + 1, user_id: uid, subject: s, marks: m, semester: sem, created_at: '2026-11-20 12:00' }));
    add(2, 'Semester 1', [['Python Programming', 82], ['Mathematics', 74], ['Digital Electronics', 68], ['Communication Skills', 88]]);
    add(2, 'Semester 2', [['Data Structures', 79], ['DBMS', 85], ['Operating Systems', 71], ['Mathematics', 77]]);
    add(2, 'Semester 3', [['Machine Learning', 91], ['Computer Networks', 66], ['Web Development', 89], ['Software Engineering', 38]]);
    add(3, 'Semester 1', [['Python Programming', 94], ['Mathematics', 90], ['Digital Electronics', 86]]);
    add(3, 'Semester 2', [['Data Structures', 92], ['DBMS', 88]]);
    add(4, 'Semester 1', [['Python Programming', 61], ['Mathematics', 35], ['Digital Electronics', 58]]);
    db = {
        users, marks,
        targets: [
            { id: 1, user_id: 2, subject: 'Machine Learning', target: 90, semester: 'Semester 3' },
            { id: 2, user_id: 2, subject: 'Computer Networks', target: 75, semester: 'Semester 3' },
            { id: 3, user_id: 2, subject: 'Software Engineering', target: 60, semester: 'Semester 3' },
            { id: 4, user_id: 2, subject: 'Cloud Computing', target: 80, semester: 'Semester 4' },
        ],
        notes: [{ id: 1, user_id: 2, subject: 'Computer Networks', note: 'Revise the OSI model and subnetting before 15 Dec.', created_at: '2026-11-28 19:30' }],
        exams: [
            { id: 1, user_id: 2, subject: 'Computer Networks', exam_date: '2026-12-15', exam_time: '10:00', venue: 'Room 204' },
            { id: 2, user_id: 2, subject: 'Software Engineering', exam_date: '2026-12-18', exam_time: '14:00', venue: 'Room 108' },
        ],
    };
    save();
}

async function loadDb() {
    const raw = safeGet(localStorage, STORE_KEY);
    if (raw) { try { db = JSON.parse(raw); return; } catch (e) { /* fall through */ } }
    await seed();
}

function currentUser() {
    const id = Number(safeGet(sessionStorage, SESSION_KEY) || 0);
    return db.users.find(u => u.id === id) || null;
}

/* ── rules copied from models/marks_model.py ─────────────── */
const grade = m => m >= 90 ? 'A+' : m >= 80 ? 'A' : m >= 70 ? 'B+' : m >= 60 ? 'B' : m >= 50 ? 'C' : m >= 40 ? 'D' : 'F';
const gpa = m => m >= 90 ? 10 : m >= 80 ? 9 : m >= 70 ? 8 : m >= 60 ? 7 : m >= 50 ? 6 : m >= 40 ? 5 : 0;
const r2 = n => Math.round(n * 100) / 100;
const fmt = n => Number.isInteger(n) ? n.toFixed(1) : String(n);
const g = n => String(Number(n));

function stats(list) {
    if (!list.length) return { avg: 0, grade: 'N/A', cgpa: 0, highest: 0, lowest: 0, passed: 0, failed: 0 };
    const s = list.map(m => Number(m.marks));
    const avg = r2(s.reduce((a, b) => a + b, 0) / s.length);
    const passed = s.filter(x => x >= 40).length;
    return { avg, grade: grade(avg), cgpa: r2(s.map(gpa).reduce((a, b) => a + b, 0) / s.length),
             highest: r2(Math.max(...s)), lowest: r2(Math.min(...s)), passed, failed: s.length - passed };
}
function badge(avg) {
    if (avg >= 90) return { icon: '🥇', name: 'Gold Scholar', color: '#FFD700' };
    if (avg >= 80) return { icon: '🥈', name: 'Silver Star', color: '#C0C0C0' };
    if (avg >= 70) return { icon: '🥉', name: 'Bronze Achiever', color: '#CD7F32' };
    if (avg >= 60) return { icon: '📘', name: 'Steady Learner', color: '#4e54c8' };
    if (avg >= 40) return { icon: '💪', name: 'Keep Going', color: '#f39c12' };
    return { icon: '🚨', name: 'Needs Attention', color: '#e74c3c' };
}
function tip(subject, m) {
    if (m >= 80) return `Excellent in ${subject}! Keep it up.`;
    if (m >= 60) return `Good in ${subject}. Practice more to reach excellence.`;
    if (m >= 40) return `Average in ${subject}. Focus on core concepts.`;
    return `Need improvement in ${subject}. Seek teacher help immediately.`;
}
function targetStatus(target, m) {
    if (m === null || m === undefined) return { label: 'Marks pending', css: 'status-pending', gap: null };
    const gap = Math.round((target - m) * 10) / 10;
    return gap <= 0 ? { label: 'Achieved', css: 'status-good', gap } : { label: `Need +${gap}`, css: 'status-bad', gap };
}
const cleanSubject = s => (s || '').split(/\s+/).filter(Boolean).join(' ');
function subjectError(s) {
    if (s.length < 2) return 'Subject name must be at least 2 characters.';
    if (!/^[A-Za-z0-9 \-]+$/.test(s)) return 'Subject name can only contain letters, numbers, spaces, hyphens.';
    return null;
}
const key = (subject, sem) => subject.toLowerCase() + '|' + sem;

/* EduBot offline answers, same as offline_reply() in dashboard_controller.py */
function offlineReply(msg, list) {
    const m = msg.toLowerCase();
    const avg = list.length ? list.reduce((a, x) => a + Number(x.marks), 0) / list.length : null;
    if (m.includes('python')) return 'Python ke liye pehle variables, conditions, loops aur functions samjho. Har concept ka ek chhota program likho, phir usme input validation aur error handling add karo.';
    if (m.includes('database') || m.includes('sql')) return 'Database padhte waqt tables, primary key, foreign key aur SQL CRUD queries se shuru karo. Practice ke liye students aur marks ki do tables bana kar JOIN query try karo.';
    if (m.includes('algorithm') || m.includes('dsa')) return 'DSA mein pehle problem ko input, output aur constraints mein tod do. Phir brute-force solution likho, uski time complexity nikalo, aur uske baad better approach dhoondo.';
    if (m.includes('study') || m.includes('exam') || m.includes('padh')) return 'Aaj ke liye 25-minute study session rakho: 15 minutes concept, 5 minutes bina notes recall, aur 5 minutes practice question. Har session ke end mein ek short summary likho.';
    if (m.includes('marks') || m.includes('score') || m.includes('result')) {
        if (avg !== null) return `Aapka current average ${avg.toFixed(1)}% hai. Sabse kam marks wale subject ko priority do, uske weak topics ki list banao aur roz kam se kam 30 minutes targeted practice karo.`;
        return 'Marks ka personalized advice dene ke liye pehle dashboard par apne subjects aur marks add kijiye.';
    }
    return 'Main abhi offline mode mein hoon. Aap Python, SQL, DSA, study plan, exam preparation ya marks ke baare mein pooch sakte hain.';
}

/* ── helpers ─────────────────────────────────────────────── */
function esc(v) {
    return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, c =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }
function flashHtml() {
    const html = flash.map(([type, text]) => type === 'error'
        ? `<div class="alert-box">⚠️ ${esc(text)}</div>` : `<div class="success-banner">✅ ${esc(text)}</div>`).join('');
    flash = [];
    return html;
}
const byUser = (list, uid) => list.filter(r => r.user_id === uid);
const semOptions = () => SEMESTERS.map(s => `<option>${s}</option>`).join('');
function setBodyView(auth) {
    document.body.className = auth ? 'auth-view' : 'dashboard-body';
}

/* ── auth screens ────────────────────────────────────────── */
function renderLogin(msg) {
    setBodyView(true);
    app.innerHTML = `
<div class="container"><div class="auth-box">
    <div class="logo">📚</div>
    <h1>EduTrack</h1>
    <p class="subtitle">Student Performance Analyzer</p>
    <div class="demo-accounts">
        <p>Try it with a demo account:</p>
        <div class="row">
            <button type="button" data-demo="demo">Student</button>
            <button type="button" data-demo="admin" class="alt">Teacher (admin)</button>
        </div>
        <small>Student: demo / demo123 · Admin: admin / admin123</small>
    </div>
    ${msg || ''}${flashHtml()}
    <form id="loginForm">
        <input type="text" name="username" placeholder="Username" required maxlength="50" autocomplete="username">
        <input type="password" name="password" placeholder="Password" required autocomplete="current-password">
        <button type="submit">Login</button>
    </form>
    <p class="link-text">New user? <a href="#/register">Register here</a></p>
</div></div>`;
    const form = document.getElementById('loginForm');
    form.addEventListener('submit', async e => {
        e.preventDefault();
        await login(form.username.value.trim(), form.password.value);
    });
    app.querySelectorAll('[data-demo]').forEach(b => b.addEventListener('click', () =>
        login(b.dataset.demo, b.dataset.demo === 'admin' ? 'admin123' : 'demo123')));
}

async function login(username, password) {
    const u = db.users.find(x => x.username.toLowerCase() === username.toLowerCase());
    if (!u || u.password !== await sha256(password)) {
        renderLogin('<div class="error-msg">Invalid username or password. Please try again.</div>');
        return;
    }
    safeSet(sessionStorage, SESSION_KEY, String(u.id));
    go(u.role === 'admin' ? '#/admin' : '#/dashboard');
}

function renderRegister(errors, data) {
    setBodyView(true);
    data = data || {};
    app.innerHTML = `
<div class="container"><div class="auth-box">
    <div class="logo">📚</div>
    <h1>EduTrack</h1>
    <p class="subtitle">Create Your Account</p>
    ${(errors || []).map(e => `<div class="error-msg">${esc(e)}</div>`).join('')}
    <form id="regForm">
        <input type="text" name="name" placeholder="Full Name" required maxlength="100" value="${esc(data.name)}">
        <input type="email" name="email" placeholder="Email Address" required maxlength="100" value="${esc(data.email)}">
        <input type="text" name="username" placeholder="Username (letters, numbers, _)" required maxlength="30" value="${esc(data.username)}">
        <input type="password" name="password" placeholder="Password (min 6 characters)" required>
        <button type="submit">Register</button>
    </form>
    <p class="link-text">Already registered? <a href="#/login">Login here</a></p>
</div></div>`;
    const form = document.getElementById('regForm');
    form.addEventListener('submit', async e => {
        e.preventDefault();
        const d = { name: form.name.value.trim(), email: form.email.value.trim(), username: form.username.value.trim(), password: form.password.value };
        const errs = [];
        if (d.username.length < 3) errs.push('Username must be at least 3 characters.');
        else if (!/^\w+$/.test(d.username)) errs.push('Username can only contain letters, numbers, underscores.');
        if (d.password.length < 6) errs.push('Password must be at least 6 characters.');
        if (d.name.length < 2) errs.push('Full name must be at least 2 characters.');
        if (!/^[^@]+@[^@]+\.[^@]+$/.test(d.email)) errs.push('Please enter a valid email address.');
        if (db.users.some(u => u.username.toLowerCase() === d.username.toLowerCase())) errs.push('Username already taken. Please choose another.');
        if (errs.length) { renderRegister(errs, d); return; }
        db.users.push({ id: nextId(db.users), username: d.username, name: d.name, email: d.email, role: 'student', password: await sha256(d.password), created_at: now() });
        save();
        renderLogin('<div class="success-msg">✅ Registration successful! Please login.</div>');
        history.replaceState(null, '', '#/login');
    });
}

/* ── student dashboard ───────────────────────────────────── */
function renderDashboard(user) {
    setBodyView(false);
    const marks = byUser(db.marks, user.id).slice().reverse();
    const targets = byUser(db.targets, user.id);
    const notes = byUser(db.notes, user.id).slice().reverse();
    const exams = byUser(db.exams, user.id).slice().sort((a, b) => a.exam_date.localeCompare(b.exam_date));
    const st = stats(marks);
    const bd = marks.length ? badge(st.avg) : null;
    const tLookup = Object.fromEntries(targets.map(t => [key(t.subject, t.semester), Number(t.target)]));
    const mLookup = Object.fromEntries(marks.map(m => [key(m.subject, m.semester), Number(m.marks)]));
    const known = [...new Set([...marks.map(m => m.subject), ...targets.map(t => t.subject)])].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    const alerts = marks.map(m => Number(m.marks) < 40
        ? `⚠️ FAIL ALERT: ${m.subject} (${m.semester}) — ${fmt(Number(m.marks))}/100. Immediate attention required!`
        : Number(m.marks) < 50 ? `🔔 WARNING: ${m.subject} (${m.semester}) — ${fmt(Number(m.marks))}/100 is below average.` : null).filter(Boolean);
    const targetRows = targets.map(t => ({ t, scored: mLookup[key(t.subject, t.semester)], status: targetStatus(Number(t.target), mLookup[key(t.subject, t.semester)]) }));
    const achieved = targetRows.filter(r => r.status.css === 'status-good').length;
    const listAttr = known.length ? 'list="subjectList"' : '';

    app.innerHTML = `
<nav class="navbar">
    <div class="nav-brand">📚 EduTrack</div>
    <div class="nav-right">
        <span>👋 ${esc(user.name)}</span>
        ${marks.length ? '<button type="button" class="pdf-btn" id="pdfBtn">📄 PDF Report</button>' : ''}
        <a href="#/logout" class="logout-btn">Logout</a>
    </div>
</nav>
<div class="dash-container">
    ${flashHtml()}
    ${alerts.map(a => `<div class="alert-box">${esc(a)}</div>`).join('')}
    ${bd ? `<div class="badge-banner" style="border-color:${bd.color}"><span class="badge-icon">${bd.icon}</span><div><h3 style="color:${bd.color}">${bd.name}</h3><p>Your current performance badge!</p></div></div>` : ''}
    <div class="stats-row">
        <div class="stat-card blue"><div class="stat-icon">📊</div><div class="stat-info"><h3>${marks.length}</h3><p>Subjects</p></div></div>
        <div class="stat-card green"><div class="stat-icon">🎯</div><div class="stat-info"><h3>${st.avg}%</h3><p>Average</p></div></div>
        <div class="stat-card purple"><div class="stat-icon">🏆</div><div class="stat-info"><h3>${st.grade}</h3><p>Grade</p></div></div>
        <div class="stat-card orange"><div class="stat-icon">⭐</div><div class="stat-info"><h3>${st.cgpa}</h3><p>CGPA/10</p></div></div>
        <div class="stat-card teal"><div class="stat-icon">✅</div><div class="stat-info"><h3>${st.passed}/${marks.length}</h3><p>Passed</p></div></div>
    </div>

    <div class="main-grid">
        <div class="card">
            <h2>➕ Add Subject Marks</h2>
            <form id="marksForm" class="marks-form">
                <label for="marksSemester">Semester</label>
                <select name="semester" id="marksSemester" required><option value="">-- Select Semester --</option>${semOptions()}</select>
                <label for="marksSubject">Subject</label>
                <input type="text" name="subject" id="marksSubject" placeholder="e.g. DBMS" ${listAttr} required maxlength="50">
                <label for="marksValue">Marks</label>
                <input type="number" name="marks" id="marksValue" placeholder="0 - 100" min="0" max="100" step="0.1" required>
                <button type="submit">Add Marks</button>
            </form>
        </div>
        <div class="card">
            <h2>🎯 Set Target Marks</h2>
            <p class="form-hint">Set a goal before the exam. Choose the semester, then pick an existing subject or type a new one — when you add its marks later, EduTrack compares them automatically.</p>
            <form id="targetForm" class="marks-form">
                <label for="targetSemester">Semester</label>
                <select name="semester" id="targetSemester" required><option value="">-- Select Semester --</option>${semOptions()}</select>
                <label for="targetSubject">Subject ${known.length ? '<small>(select from list or type new)</small>' : ''}</label>
                <input type="text" name="subject" id="targetSubject" placeholder="e.g. Cloud Computing" ${listAttr} required maxlength="50">
                <label for="targetValue">Target Marks</label>
                <input type="number" name="target" id="targetValue" placeholder="0 - 100" min="0" max="100" step="0.1" required>
                <button type="submit" class="btn-orange">Set Target</button>
            </form>
        </div>
    </div>
    <datalist id="subjectList">${known.map(s => `<option value="${esc(s)}">`).join('')}</datalist>

    <div class="card" style="margin-bottom:20px">
        <h2>🎯 My Targets ${targetRows.length ? `<span class="target-summary">${achieved}/${targetRows.length} achieved</span>` : ''}</h2>
        ${targetRows.length ? `<div class="table-scroll"><table class="marks-table">
            <thead><tr><th>Semester</th><th>Subject</th><th>Target</th><th>Scored</th><th>Status</th><th>Delete</th></tr></thead><tbody>
            ${targetRows.map(r => `<tr>
                <td><span class="sem-badge">${esc(r.t.semester)}</span></td><td><b>${esc(r.t.subject)}</b></td>
                <td><span class="target-badge">${g(r.t.target)}</span></td>
                <td>${r.scored !== undefined ? g(r.scored) + '/100' : '—'}</td>
                <td><span class="status-pill ${r.status.css}">${r.status.label}</span></td>
                <td><button type="button" class="delete-btn" title="Delete" data-del="targets" data-id="${r.t.id}">🗑</button></td></tr>`).join('')}
            </tbody></table></div>` : '<p class="no-data">No targets set yet. Set one above — you can do it even before adding marks.</p>'}
    </div>

    <div class="card" style="margin-bottom:20px">
        <h2>📋 Subject-wise Marks</h2>
        ${marks.length ? `<div class="table-scroll"><table class="marks-table">
            <thead><tr><th>Subject</th><th>Marks</th><th>Semester</th><th>Target</th><th>Gap</th><th>Grade</th><th>GPA</th><th>Delete</th></tr></thead><tbody>
            ${marks.map(m => {
                const mv = Number(m.marks), t = tLookup[key(m.subject, m.semester)];
                const s = t !== undefined ? targetStatus(t, mv) : null;
                return `<tr class="${mv < 40 ? 'row-fail' : ''}">
                <td><b>${esc(m.subject)}</b></td><td>${fmt(mv)}/100</td><td><span class="sem-badge">${esc(m.semester)}</span></td>
                <td>${t !== undefined ? `<span class="target-badge">${g(t)}</span>` : '<span class="no-target">—</span>'}</td>
                <td>${s ? (s.gap <= 0 ? '<span class="gap-good">✅</span>' : `<span class="gap-bad">+${s.gap}</span>`) : '—'}</td>
                <td><span class="grade-badge">${grade(mv)}</span></td><td>${gpa(mv).toFixed(1)}</td>
                <td><button type="button" class="delete-btn" title="Delete" data-del="marks" data-id="${m.id}">🗑</button></td></tr>`;
            }).join('')}
            </tbody></table></div>` : '<p class="no-data">No marks added yet!</p>'}
    </div>

    ${marks.length ? `
    <div class="card chart-card"><h2>📈 Performance vs Target</h2><canvas id="marksChart" height="80"></canvas></div>
    <div class="card gpa-card">
        <h2>⭐ GPA Summary</h2>
        <div class="gpa-grid">
            <div class="gpa-item"><h3>${st.avg}%</h3><p>Average</p></div>
            <div class="gpa-item"><h3>${st.grade}</h3><p>Grade</p></div>
            <div class="gpa-item"><h3>${st.highest}%</h3><p>Highest</p></div>
            <div class="gpa-item"><h3>${st.lowest}%</h3><p>Lowest</p></div>
            <div class="gpa-item highlight"><h3>${st.cgpa}/10</h3><p>CGPA</p></div>
        </div>
        <div class="gpa-scale"><p>A+(90+)=10 | A(80+)=9 | B+(70+)=8 | B(60+)=7 | C(50+)=6 | D(40+)=5 | F(&lt;40)=0</p></div>
    </div>
    <div class="card" style="margin-bottom:20px">
        <h2>🤖 AI Study Recommendations</h2>
        <div class="rec-grid">
            ${marks.map(m => {
                const mv = Number(m.marks), t = tLookup[key(m.subject, m.semester)];
                return `<div class="rec-item ${mv >= 80 ? 'rec-good' : mv >= 50 ? 'rec-avg' : 'rec-bad'}">
                <h4>${esc(m.subject)} <small>(${esc(m.semester)})</small></h4>
                <p class="rec-marks">Score: ${fmt(mv)}/100${t !== undefined ? ` | Target: ${g(t)}` : ''}</p>
                <p class="rec-tip">💡 ${esc(tip(m.subject, mv))}</p></div>`;
            }).join('')}
        </div>
    </div>` : ''}

    <div class="card" style="margin-bottom:20px">
        <h2>📅 Exam Timetable</h2>
        <form id="examForm" class="marks-form timetable-form"><div class="tt-grid">
            <input type="text" name="subject" placeholder="Subject" required maxlength="50">
            <input type="date" name="exam_date" required>
            <input type="time" name="exam_time">
            <input type="text" name="venue" placeholder="Venue (optional)" maxlength="100">
            <button type="submit" class="btn-teal">Add Exam</button>
        </div></form>
        ${exams.length ? `<div class="table-scroll" style="margin-top:15px"><table class="marks-table">
            <thead><tr><th>Subject</th><th>Date</th><th>Time</th><th>Venue</th><th>Delete</th></tr></thead><tbody>
            ${exams.map(x => `<tr><td><b>${esc(x.subject)}</b></td><td>${esc(x.exam_date)}</td><td>${esc(x.exam_time || '—')}</td><td>${esc(x.venue || '—')}</td>
                <td><button type="button" class="delete-btn" title="Delete" data-del="exams" data-id="${x.id}">🗑</button></td></tr>`).join('')}
            </tbody></table></div>` : '<p class="no-data">No exams added yet.</p>'}
    </div>

    <div class="card" style="margin-bottom:20px">
        <h2>📝 Study Notes</h2>
        <form id="noteForm" class="marks-form"><div class="note-inputs">
            <input type="text" name="subject" placeholder="Subject/Topic" required maxlength="50">
            <input type="text" name="note" placeholder="Write your note..." required maxlength="500">
            <button type="submit" class="btn-green">Add</button>
        </div></form>
        ${notes.length ? `<div class="notes-list">${notes.map(n => `<div class="note-item"><div class="note-content">
            <span class="note-subject">${esc(n.subject)}</span><span class="note-text">${esc(n.note)}</span><span class="note-date">${esc(n.created_at)}</span></div>
            <button type="button" class="delete-btn" title="Delete" data-del="notes" data-id="${n.id}">🗑</button></div>`).join('')}</div>`
            : '<p class="no-data">No notes added yet!</p>'}
    </div>

    ${passwordCard(user, '100px')}
</div>

<div class="chat-widget" id="chatWidget">
    <div class="chat-header" id="chatHeader">🤖 EduBot <span id="chatToggle">▲</span></div>
    <div class="chat-body" id="chatBody">
        <div class="chat-messages" id="chatMessages"><div class="bot-msg">👋 Hi ${esc(user.name)}! I'm EduBot. Ask me anything about your studies!</div></div>
        <div class="chat-note">Demo uses EduBot's offline answers. The full app answers with a Groq LLM.</div>
        <div class="chat-input-row"><input type="text" id="chatInput" placeholder="Ask a question..." maxlength="500"><button type="button" id="chatSend">Send</button></div>
    </div>
</div>`;

    bindDashboard(user, marks, tLookup);
}

function passwordCard(user, bottom) {
    return `<div class="card" style="margin-bottom:${bottom}">
        <h2>🔐 Change ${user.role === 'admin' ? 'Admin ' : ''}Password</h2>
        <form id="pwdForm" class="marks-form pwd-form">
            <input type="password" name="current_password" placeholder="Current Password" required>
            <input type="password" name="new_password" placeholder="New Password (min 6 chars)" required minlength="6">
            <input type="password" name="confirm_password" placeholder="Confirm New Password" required>
            <button type="submit" class="btn-red">Change Password</button>
        </form></div>`;
}

function bindPassword(user) {
    const f = document.getElementById('pwdForm');
    f.addEventListener('submit', async e => {
        e.preventDefault();
        if (user.password !== await sha256(f.current_password.value)) flash.push(['error', 'Current password is incorrect.']);
        else if (f.new_password.value.length < 6) flash.push(['error', 'New password must be at least 6 characters.']);
        else if (f.new_password.value !== f.confirm_password.value) flash.push(['error', 'Passwords do not match.']);
        else { user.password = await sha256(f.new_password.value); save(); flash.push(['success', 'Password changed successfully!']); }
        route(); window.scrollTo(0, 0);
    });
}

function bindDashboard(user, marks, tLookup) {
    const done = (type, text) => { flash.push([type, text]); save(); route(); window.scrollTo(0, 0); };

    document.getElementById('marksForm').addEventListener('submit', e => {
        e.preventDefault();
        const f = e.target, subject = cleanSubject(f.subject.value), sem = f.semester.value, val = Number(f.marks.value);
        const err = subjectError(subject) || (!SEMESTERS.includes(sem) && 'Please select a valid semester.') ||
            ((isNaN(val) || val < 0 || val > 100) && 'Marks must be between 0 and 100.');
        if (err) return done('error', err);
        if (db.marks.some(m => m.user_id === user.id && key(m.subject, m.semester) === key(subject, sem)))
            return done('error', `Marks for ${subject} in ${sem} are already added. Delete the old entry to change them.`);
        db.marks.push({ id: nextId(db.marks), user_id: user.id, subject, marks: val, semester: sem, created_at: now() });
        done('success', 'Marks added successfully!');
    });

    document.getElementById('targetForm').addEventListener('submit', e => {
        e.preventDefault();
        const f = e.target, subject = cleanSubject(f.subject.value), sem = f.semester.value, val = Number(f.target.value);
        const err = subjectError(subject) || (!SEMESTERS.includes(sem) && 'Please select a valid semester.') ||
            ((isNaN(val) || val < 0 || val > 100) && 'Target must be between 0 and 100.');
        if (err) return done('error', err);
        const existing = db.targets.find(t => t.user_id === user.id && key(t.subject, t.semester) === key(subject, sem));
        if (existing) existing.target = val;
        else db.targets.push({ id: nextId(db.targets), user_id: user.id, subject, target: val, semester: sem });
        done('success', `Target saved for ${subject} (${sem}).`);
    });

    document.getElementById('examForm').addEventListener('submit', e => {
        e.preventDefault();
        const f = e.target;
        db.exams.push({ id: nextId(db.exams), user_id: user.id, subject: f.subject.value.trim(), exam_date: f.exam_date.value, exam_time: f.exam_time.value, venue: f.venue.value.trim() });
        done('success', 'Exam added to timetable!');
    });

    document.getElementById('noteForm').addEventListener('submit', e => {
        e.preventDefault();
        const f = e.target;
        db.notes.push({ id: nextId(db.notes), user_id: user.id, subject: f.subject.value.trim(), note: f.note.value.trim(), created_at: now() });
        done('success', 'Note added!');
    });

    app.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => {
        if (!confirm('Delete?')) return;
        const list = b.dataset.del, id = Number(b.dataset.id);
        db[list] = db[list].filter(r => !(r.id === id && r.user_id === user.id));
        save(); flash.push(['success', {marks:'Marks entry deleted.',targets:'Target deleted.',notes:'Note deleted.',exams:'Exam removed from timetable.'}[list]]); route();
    }));

    bindPassword(user);

    const pdf = document.getElementById('pdfBtn');
    if (pdf) pdf.addEventListener('click', () => downloadPdf(user));

    if (marks.length && window.Chart) {
        const labels = marks.map(m => `${m.subject} (${m.semester.replace('Semester ', 'Sem ')})`);
        const targetData = marks.map(m => tLookup[key(m.subject, m.semester)] ?? null);
        const datasets = [{ label: 'Marks', data: marks.map(m => Number(m.marks)), backgroundColor: 'rgba(78,84,200,0.7)', borderColor: '#4e54c8', borderWidth: 2, borderRadius: 8 }];
        if (targetData.some(t => t !== null)) datasets.push({ label: 'Target', data: targetData, backgroundColor: 'rgba(243,156,18,0.5)', borderColor: '#f39c12', borderWidth: 2, borderRadius: 8 });
        chart = new Chart(document.getElementById('marksChart'), { type: 'bar', data: { labels, datasets }, options: { responsive: true, scales: { y: { beginAtZero: true, max: 100 } } } });
    }

    // EduBot
    const widget = document.getElementById('chatWidget');
    const setOpen = open => {
        widget.classList.toggle('open', open);
        document.getElementById('chatToggle').textContent = open ? '▼' : '▲';
        if (open) document.getElementById('chatInput').focus();
    };
    document.getElementById('chatHeader').addEventListener('click', () => setOpen(!widget.classList.contains('open')));
    document.addEventListener('click', e => { if (widget.isConnected && widget.classList.contains('open') && !widget.contains(e.target)) setOpen(false); });
    const input = document.getElementById('chatInput'), msgs = document.getElementById('chatMessages');
    const send = () => {
        const text = input.value.trim();
        if (!text) return;
        msgs.insertAdjacentHTML('beforeend', `<div class="user-msg">${esc(text)}</div><div class="bot-msg typing">EduBot is thinking... 💭</div>`);
        input.value = ''; msgs.scrollTop = msgs.scrollHeight;
        setTimeout(() => {
            const t = msgs.querySelector('.typing'); if (t) t.remove();
            msgs.insertAdjacentHTML('beforeend', `<div class="bot-msg">${esc(offlineReply(text, byUser(db.marks, user.id)))}</div>`);
            msgs.scrollTop = msgs.scrollHeight;
        }, 700);
    };
    document.getElementById('chatSend').addEventListener('click', send);
    input.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
}

/* ── PDF report (same layout as build_report_pdf) ────────── */
function downloadPdf(user) {
    if (!window.jspdf) { alert('PDF library did not load. Check your internet connection.'); return; }
    const { jsPDF } = window.jspdf;
    const marks = byUser(db.marks, user.id).slice().reverse();
    const st = stats(marks);
    const tLookup = Object.fromEntries(byUser(db.targets, user.id).map(t => [key(t.subject, t.semester), Number(t.target)]));
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const W = doc.internal.pageSize.getWidth();
    const date = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
    doc.setFont('helvetica', 'bold'); doc.setFontSize(22); doc.setTextColor('#1a1a2e'); doc.text('EduTrack', W / 2, 60, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(12); doc.setTextColor('#4e54c8'); doc.text('Student Performance Report', W / 2, 80, { align: 'center' });
    const grid = { lineColor: [221, 221, 221], lineWidth: 0.5 };
    doc.autoTable({ startY: 105, theme: 'grid', styles: { fontSize: 11, cellPadding: 7, ...grid },
        alternateRowStyles: { fillColor: [240, 244, 255] }, columnStyles: { 0: { fontStyle: 'bold', cellWidth: 150 } },
        body: [['Student Name', user.name], ['Username', user.username], ['Report Date', date], ['Overall Grade', st.grade],
               ['Average Score', st.avg + '%'], ['CGPA', st.cgpa + ' / 10'], ['Subjects Passed', String(st.passed)], ['Subjects Failed', String(st.failed)]] });
    let y = doc.lastAutoTable.finalY + 30;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor('#1a1a2e'); doc.text('Subject-wise Performance', 40, y);
    doc.autoTable({ startY: y + 10, theme: 'grid', styles: { fontSize: 10, cellPadding: 6, halign: 'center', ...grid },
        headStyles: { fillColor: [78, 84, 200], textColor: 255 }, alternateRowStyles: { fillColor: [240, 244, 255] }, columnStyles: { 0: { halign: 'left' } },
        head: [['Subject', 'Semester', 'Marks', 'Target', 'Grade', 'GPA', 'Status']],
        body: marks.map(m => { const mv = Number(m.marks), t = tLookup[key(m.subject, m.semester)];
            return [m.subject, m.semester, fmt(mv) + '/100', t !== undefined ? g(t) : '-', grade(mv), gpa(mv).toFixed(1), mv >= 40 ? 'Pass' : 'Fail']; }) });
    y = doc.lastAutoTable.finalY + 30;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text('AI Study Recommendations', 40, y); y += 18;
    doc.setFontSize(10);
    for (const m of marks) {
        if (y > 790) { doc.addPage(); y = 50; }
        doc.setFont('helvetica', 'bold'); const label = `• ${m.subject}: `; doc.text(label, 40, y);
        const lw = doc.getTextWidth(label);
        doc.setFont('helvetica', 'normal'); doc.text(tip(m.subject, Number(m.marks)), 40 + lw, y); y += 15;
    }
    doc.setFontSize(9); doc.setTextColor('#888888');
    doc.text(`Generated by EduTrack demo on ${date}`, W / 2, Math.min(y + 25, 815), { align: 'center' });
    doc.save(`EduTrack_Report_${user.username}.pdf`);
}

/* ── admin ───────────────────────────────────────────────── */
function renderAdmin(user) {
    setBodyView(false);
    const students = db.users.filter(u => u.role === 'student');
    const semScores = Object.fromEntries(SEMESTERS.map(s => [s, []]));
    const all = [];
    const data = students.map(s => {
        const ms = byUser(db.marks, s.id), st = stats(ms);
        ms.forEach(m => { all.push(Number(m.marks)); (semScores[m.semester] = semScores[m.semester] || []).push(Number(m.marks)); });
        return { s, subjects: ms.length, ...st };
    });
    const active = data.filter(d => d.subjects);
    const top = active.slice().sort((a, b) => b.avg - a.avg).slice(0, 5);
    app.innerHTML = `
<nav class="navbar">
    <div class="nav-brand">📚 EduTrack — Admin Panel</div>
    <div class="nav-right"><span>👋 ${esc(user.name)}</span><a href="#/logout" class="logout-btn">Logout</a></div>
</nav>
<div class="dash-container">
    ${flashHtml()}
    <div class="stats-row">
        <div class="stat-card blue"><div class="stat-icon">👥</div><div class="stat-info"><h3>${data.length}</h3><p>Total Students</p></div></div>
        <div class="stat-card green"><div class="stat-icon">📝</div><div class="stat-info"><h3>${active.length}</h3><p>Added Marks</p></div></div>
        <div class="stat-card purple"><div class="stat-icon">⏳</div><div class="stat-info"><h3>${data.length - active.length}</h3><p>No Marks Yet</p></div></div>
        <div class="stat-card orange"><div class="stat-icon">🎯</div><div class="stat-info"><h3>${all.length ? r2(all.reduce((a, b) => a + b, 0) / all.length) : 0}%</h3><p>Overall Average</p></div></div>
        <div class="stat-card teal"><div class="stat-icon">🚨</div><div class="stat-info"><h3>${data.filter(d => d.failed).length}</h3><p>With a Failed Subject</p></div></div>
    </div>
    <div class="main-grid">
        <div class="card"><h2>📚 Semester-wise Summary</h2><div class="table-scroll"><table class="marks-table">
            <thead><tr><th>Semester</th><th>Entries</th><th>Average</th><th>Failed</th></tr></thead><tbody>
            ${Object.entries(semScores).map(([sem, sc]) => { const f = sc.filter(x => x < 40).length;
                return `<tr><td><span class="sem-badge">${esc(sem)}</span></td><td>${sc.length}</td><td>${sc.length ? r2(sc.reduce((a, b) => a + b, 0) / sc.length) + '%' : '—'}</td><td>${f ? `<span class="gap-bad">${f}</span>` : 0}</td></tr>`; }).join('')}
            </tbody></table></div></div>
        <div class="card"><h2>🏆 Top Performers</h2>
            ${top.length ? `<div class="table-scroll"><table class="marks-table"><thead><tr><th>#</th><th>Name</th><th>Average</th><th>CGPA</th></tr></thead><tbody>
            ${top.map((d, i) => `<tr><td>${i + 1}</td><td><a href="#/admin/student/${d.s.id}" class="table-link"><b>${esc(d.s.name)}</b></a></td><td>${d.avg}%</td><td>${d.cgpa}</td></tr>`).join('')}
            </tbody></table></div>` : '<p class="no-data">No student has added marks yet.</p>'}
        </div>
    </div>
    <div class="card" style="margin-bottom:20px">
        <h2>👥 All Students Overview</h2>
        ${data.length ? `<input type="search" id="studentSearch" class="search-input" placeholder="🔍 Search by name, username or email...">
        <div class="table-scroll"><table class="marks-table" id="studentTable">
            <thead><tr><th>Name</th><th>Username</th><th>Email</th><th>Subjects</th><th>Average</th><th>Grade</th><th>CGPA</th><th>Joined</th><th>Actions</th></tr></thead><tbody>
            ${data.map(d => `<tr class="${d.failed ? 'row-fail' : ''}">
                <td><a href="#/admin/student/${d.s.id}" class="table-link"><b>${esc(d.s.name)}</b></a></td><td>${esc(d.s.username)}</td><td>${esc(d.s.email)}</td>
                <td>${d.subjects}</td><td>${d.subjects ? d.avg + '%' : '—'}</td><td><span class="grade-badge">${d.grade}</span></td><td>${d.cgpa}</td><td>${esc(d.s.created_at)}</td>
                <td class="actions-cell"><a href="#/admin/student/${d.s.id}" class="view-btn">View</a>
                <button type="button" class="delete-btn" title="Delete student" data-student="${d.s.id}">🗑</button></td></tr>`).join('')}
            </tbody></table></div><p class="no-data" id="noMatch" hidden>No student matches your search.</p>`
            : '<p class="no-data">No students have registered yet.</p>'}
    </div>
    ${passwordCard(user, '40px')}
</div>`;
    const search = document.getElementById('studentSearch');
    if (search) search.addEventListener('input', () => {
        const q = search.value.trim().toLowerCase(); let shown = 0;
        document.querySelectorAll('#studentTable tbody tr').forEach(row => { const m = row.textContent.toLowerCase().includes(q); row.hidden = !m; if (m) shown++; });
        document.getElementById('noMatch').hidden = shown > 0;
    });
    app.querySelectorAll('[data-student]').forEach(b => b.addEventListener('click', () => {
        const id = Number(b.dataset.student), s = db.users.find(u => u.id === id);
        if (!s || !confirm(`Delete ${s.username} and ALL their marks, targets, notes and exams? This cannot be undone.`)) return;
        db.users = db.users.filter(u => u.id !== id);
        ['marks', 'targets', 'notes', 'exams'].forEach(k => { db[k] = db[k].filter(r => r.user_id !== id); });
        flash.push(['success', `${s.name} and all their data were deleted.`]);
        save(); route();
    }));
    bindPassword(user);
}

function renderStudentDetail(user, id) {
    setBodyView(false);
    const s = db.users.find(u => u.id === id && u.role === 'student');
    if (!s) { go('#/admin'); return; }
    const marks = byUser(db.marks, id), targets = byUser(db.targets, id), st = stats(marks);
    const tLookup = Object.fromEntries(targets.map(t => [key(t.subject, t.semester), Number(t.target)]));
    const sems = [...new Set(marks.map(m => m.semester))].sort();
    const exams = byUser(db.exams, id), notes = byUser(db.notes, id);
    const n = st.passed + st.failed;
    app.innerHTML = `
<nav class="navbar">
    <div class="nav-brand">📚 EduTrack — Admin Panel</div>
    <div class="nav-right">
        <a href="#/admin" class="view-btn">← All Students</a>
        ${marks.length ? '<button type="button" class="pdf-btn" id="pdfBtn">📄 PDF Report</button>' : ''}
        <a href="#/logout" class="logout-btn">Logout</a>
    </div>
</nav>
<div class="dash-container">
    <div class="card" style="margin-bottom:20px"><h2>👤 ${esc(s.name)}</h2>
        <p class="form-hint" style="margin:0">@${esc(s.username)} · ${esc(s.email)} · Joined ${esc(s.created_at)}</p></div>
    <div class="stats-row">
        <div class="stat-card blue"><div class="stat-icon">📊</div><div class="stat-info"><h3>${n}</h3><p>Subjects</p></div></div>
        <div class="stat-card green"><div class="stat-icon">🎯</div><div class="stat-info"><h3>${st.avg}%</h3><p>Average</p></div></div>
        <div class="stat-card purple"><div class="stat-icon">🏆</div><div class="stat-info"><h3>${st.grade}</h3><p>Grade</p></div></div>
        <div class="stat-card orange"><div class="stat-icon">⭐</div><div class="stat-info"><h3>${st.cgpa}</h3><p>CGPA/10</p></div></div>
        <div class="stat-card teal"><div class="stat-icon">✅</div><div class="stat-info"><h3>${st.passed}/${n}</h3><p>Passed</p></div></div>
    </div>
    <div class="card" style="margin-bottom:20px"><h2>📋 Marks by Semester</h2>
        ${sems.length ? sems.map(sem => `<h3 class="sem-heading"><span class="sem-badge">${esc(sem)}</span></h3>
        <div class="table-scroll"><table class="marks-table"><thead><tr><th>Subject</th><th>Marks</th><th>Grade</th><th>Target</th><th>Status</th></tr></thead><tbody>
        ${marks.filter(m => m.semester === sem).map(m => { const mv = Number(m.marks), t = tLookup[key(m.subject, m.semester)], stt = t !== undefined ? targetStatus(t, mv) : null;
            return `<tr class="${mv < 40 ? 'row-fail' : ''}"><td><b>${esc(m.subject)}</b></td><td>${fmt(mv)}/100</td><td><span class="grade-badge">${grade(mv)}</span></td>
            <td>${t !== undefined ? `<span class="target-badge">${g(t)}</span>` : '<span class="no-target">—</span>'}</td>
            <td>${stt ? `<span class="status-pill ${stt.css}">${stt.label}</span>` : '—'}</td></tr>`; }).join('')}
        </tbody></table></div>`).join('') : '<p class="no-data">This student has not added any marks yet.</p>'}
    </div>
    <div class="main-grid">
        <div class="card"><h2>📅 Exam Timetable</h2>
            ${exams.length ? `<div class="table-scroll"><table class="marks-table"><thead><tr><th>Subject</th><th>Date</th><th>Time</th><th>Venue</th></tr></thead><tbody>
            ${exams.map(x => `<tr><td><b>${esc(x.subject)}</b></td><td>${esc(x.exam_date)}</td><td>${esc(x.exam_time || '—')}</td><td>${esc(x.venue || '—')}</td></tr>`).join('')}
            </tbody></table></div>` : '<p class="no-data">No exams added.</p>'}</div>
        <div class="card"><h2>🎯 Targets</h2>
            ${targets.length ? `<div class="table-scroll"><table class="marks-table"><thead><tr><th>Semester</th><th>Subject</th><th>Target</th></tr></thead><tbody>
            ${targets.map(t => `<tr><td><span class="sem-badge">${esc(t.semester)}</span></td><td><b>${esc(t.subject)}</b></td><td>${g(t.target)}</td></tr>`).join('')}
            </tbody></table></div>` : '<p class="no-data">No targets set.</p>'}</div>
    </div>
    <div class="card" style="margin-bottom:40px"><h2>📝 Study Notes</h2>
        ${notes.length ? `<div class="notes-list">${notes.map(x => `<div class="note-item"><div class="note-content"><span class="note-subject">${esc(x.subject)}</span><span class="note-text">${esc(x.note)}</span><span class="note-date">${esc(x.created_at)}</span></div></div>`).join('')}</div>`
            : '<p class="no-data">No notes added.</p>'}
    </div>
</div>`;
    const pdf = document.getElementById('pdfBtn');
    if (pdf) pdf.addEventListener('click', () => downloadPdf(s));
}

/* ── router ──────────────────────────────────────────────── */
function route() {
    if (chart) { chart.destroy(); chart = null; }
    const hash = location.hash || '#/login';
    const user = currentUser();
    if (hash === '#/logout') { safeDel(sessionStorage, SESSION_KEY); history.replaceState(null, '', '#/login'); renderLogin(); return; }
    if (hash === '#/register') { renderRegister(); return; }
    if (!user) { if (hash !== '#/login') history.replaceState(null, '', '#/login'); renderLogin(); return; }
    if (user.role === 'admin') {
        const m = hash.match(/^#\/admin\/student\/(\d+)$/);
        if (m) renderStudentDetail(user, Number(m[1]));
        else { if (hash !== '#/admin') history.replaceState(null, '', '#/admin'); renderAdmin(user); }
        return;
    }
    if (hash !== '#/dashboard') history.replaceState(null, '', '#/dashboard');
    renderDashboard(user);
}

document.getElementById('resetDemo').addEventListener('click', async () => {
    if (!confirm('Reset the demo? This removes everything you added and restores the sample students.')) return;
    safeDel(sessionStorage, SESSION_KEY);
    await seed();
    flash.push(['success', 'Demo data has been reset.']);
    go('#/login');
});

window.addEventListener('hashchange', route);
loadDb().then(route);
})();
