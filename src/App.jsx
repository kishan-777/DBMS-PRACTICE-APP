import { useEffect, useMemo, useRef, useState } from 'react';
import { QUESTIONS, SECTIONS } from './data/questions';
import { parseQuestionTables } from './utils/schemaParser';

const ACTIVE_USER_KEY = 'dbms_v1_active_user';
const THEME_KEY = 'dbms_v1_theme';
const IMPORTANT_SECTION = 'Important Questions';
const ALL_MCQS_SECTION = 'All MCQs';
const NOT_DOING_SECTION = 'Not Doing';
const ALL_SECTION_OPTIONS = [...SECTIONS, IMPORTANT_SECTION, ALL_MCQS_SECTION, NOT_DOING_SECTION];
const IMPORTANT_IDS = new Set([
  // Set 1 ETE
  3, 15, 18, 20, 23, 27, 34, 36, 43, 44, 45,
  // Set 2 ETE
  117, 120, 123, 128, 129,
  // Set 3 ETE
  65, 67, 70, 72, 82, 87, 89,
  // Set 4 ETE
  132, 133, 136, 137, 146, 160,
  // Set 5 ETE
  276, 278, 281, 285, 287, 289,
  // Set 6 ETE
  233, 235, 237, 239, 242, 245,
]);

function sectionOrder(sec) {
  const idx = SECTIONS.indexOf(sec);
  return idx === -1 ? 999 : idx;
}

function shortSetLabel(sec) {
  const s = String(sec || '');
  const tp = s.match(/TestPad\s*Set\s*(\d+)/i);
  if (tp) return `TP${tp[1]}`;
  const m = s.match(/Set\s*(\d+)/i);
  return m ? `S${m[1]}` : s;
}

function userStorageKey(email, suffix) {
  return `dbms_v1_u_${email.toLowerCase()}_${suffix}`;
}

export default function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) || 'dark');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'));

  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem(ACTIVE_USER_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [loginName, setLoginName] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [otpStep, setOtpStep] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpMeta, setOtpMeta] = useState(null); // { token, expiresAt, mail_sent, demo_code }
  const [loadingOtp, setLoadingOtp] = useState(false);
  const [loginErr, setLoginErr] = useState('');
  const [loginInfo, setLoginInfo] = useState('');

  if (!user) {
    const handleSendOtp = async (e) => {
      e.preventDefault();
      setLoginErr('');
      setLoginInfo('');
      const cleanName = loginName.trim();
      const cleanEmail = loginEmail.trim().toLowerCase();
      if (!cleanName) {
        setLoginErr('Please enter your full name.');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        setLoginErr('Please enter a valid email address.');
        return;
      }
      setLoadingOtp(true);
      try {
        const res = await fetch('/api/auth/send-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: cleanName, email: cleanEmail }),
        });
        const data = await res.json();
        if (!data.ok) {
          setLoginErr(data.error || 'Failed to send verification code.');
        } else {
          setOtpMeta({ token: data.token, expiresAt: data.expiresAt });
          setOtpStep(true);
          if (data.mail_sent) {
            setLoginInfo(`A 4-digit code was sent to ${cleanEmail}.`);
          } else if (data.demo_code) {
            setLoginInfo(`Code: ${data.demo_code}`);
          }
        }
      } catch {
        setLoginErr('Could not reach authentication server. Try again.');
      } finally {
        setLoadingOtp(false);
      }
    };

    const handleVerifyOtp = async (e) => {
      e.preventDefault();
      setLoginErr('');
      const cleanEmail = loginEmail.trim().toLowerCase();
      if (!/^\d{4}$/.test(otpCode.trim())) {
        setLoginErr('Please enter the 4-digit code.');
        return;
      }
      setLoadingOtp(true);
      try {
        const res = await fetch('/api/auth/verify-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: cleanEmail,
            code: otpCode.trim(),
            token: otpMeta?.token,
            expiresAt: otpMeta?.expiresAt,
          }),
        });
        const data = await res.json();
        if (!data.ok) {
          setLoginErr(data.error || 'Invalid verification code.');
        } else {
          const profile = { name: loginName.trim(), email: cleanEmail };
          localStorage.setItem(ACTIVE_USER_KEY, JSON.stringify(profile));
          setUser(profile);
        }
      } catch {
        setLoginErr('Verification failed. Please try again.');
      } finally {
        setLoadingOtp(false);
      }
    };

    return (
      <div className="login-page">
        <div className="login-card">
          <div className="login-hero">
            <img src="/queryquest-hero.jpg" alt="QueryQuest — Practice Queries. Master Databases." />
          </div>

          {!otpStep ? (
            <form onSubmit={handleSendOtp} className="login-form">
              <div className="field">
                <label>Full Name</label>
                <input
                  type="text"
                  placeholder="Enter your full name"
                  value={loginName}
                  onChange={(e) => setLoginName(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Email Address</label>
                <input
                  type="email"
                  placeholder="you@example.com"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                />
              </div>
              {loginErr && <div className="login-err">{loginErr}</div>}
              <button type="submit" className="btn btn-run login-submit" disabled={loadingOtp}>
                {loadingOtp ? 'Sending Code...' : 'Send 4-Digit Code →'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="login-form">
              {loginInfo && <div className="login-info">{loginInfo}</div>}
              <div className="field">
                <label>4-Digit Verification Code</label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  className="otp-input"
                  placeholder="••••"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  autoFocus
                />
              </div>
              {loginErr && <div className="login-err">{loginErr}</div>}
              <button type="submit" className="btn btn-run login-submit" disabled={loadingOtp}>
                {loadingOtp ? 'Verifying...' : 'Verify & Sign In →'}
              </button>
              <div className="otp-actions">
                <button type="button" className="link-btn" onClick={handleSendOtp} disabled={loadingOtp}>
                  Resend Code
                </button>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => { setOtpStep(false); setOtpCode(''); setLoginErr(''); setLoginInfo(''); }}
                >
                  Change Email
                </button>
              </div>
            </form>
          )}

          <p className="login-note">
            You&rsquo;ll stay signed in on this device until you sign out. Your code &amp; progress are saved automatically.
          </p>
        </div>
      </div>
    );
  }

  return (
    <PracticeWorkspace
      user={user}
      theme={theme}
      onToggleTheme={toggleTheme}
      onLogout={() => {
        localStorage.removeItem(ACTIVE_USER_KEY);
        setUser(null);
      }}
    />
  );
}

function PracticeWorkspace({ user, theme, onToggleTheme, onLogout }) {
  const ukey = user.email;
  const [activeSection, setActiveSection] = useState(() => {
    const savedSec = localStorage.getItem(userStorageKey(ukey, 'last_section'));
    if (savedSec && ALL_SECTION_OPTIONS.includes(savedSec)) return savedSec;
    const last = Number(localStorage.getItem(userStorageKey(ukey, 'last_qid')));
    const q = QUESTIONS.find((x) => x.id === last);
    if (q && q.section && SECTIONS.includes(q.section)) return q.section;
    return SECTIONS[0] || 'Set 1 ETE';
  });
  const [activeCategory, setActiveCategory] = useState('All');
  const [mcqChoice, setMcqChoice] = useState(null);
  const [mcqResult, setMcqResult] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mobilePane, setMobilePane] = useState('question');
  const [questionWidth, setQuestionWidth] = useState(44); // % width on desktop
  const [outputHeight, setOutputHeight] = useState(40); // % height of output panel
  const mainRef = useRef(null);
  const workspaceRef = useRef(null);

  const [currentId, setCurrentId] = useState(() => {
    const last = Number(localStorage.getItem(userStorageKey(ukey, 'last_qid')));
    return QUESTIONS.some((q) => q.id === last) ? last : QUESTIONS[0].id;
  });

  const [solved, setSolved] = useState(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(userStorageKey(ukey, 'solved')) || '[]'));
    } catch {
      return new Set();
    }
  });

  const [flagged, setFlagged] = useState(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(userStorageKey(ukey, 'flagged')) || '[]'));
    } catch {
      return new Set();
    }
  });

  function toggleFlag(qid) {
    setFlagged((prev) => {
      const next = new Set(prev);
      if (next.has(qid)) next.delete(qid);
      else next.add(qid);
      localStorage.setItem(userStorageKey(ukey, 'flagged'), JSON.stringify([...next]));
      return next;
    });
  }

  const [notDoing, setNotDoing] = useState(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(userStorageKey(ukey, 'not_doing')) || '[]'));
    } catch {
      return new Set();
    }
  });

  function toggleNotDoing(qid) {
    const isCurrentlyIn = notDoing.has(qid);
    const next = new Set(notDoing);
    if (isCurrentlyIn) next.delete(qid);
    else next.add(qid);
    setNotDoing(next);
    localStorage.setItem(userStorageKey(ukey, 'not_doing'), JSON.stringify([...next]));
    // When moving a question out of the current list, advance smoothly to a sibling question
    if (activeSection === NOT_DOING_SECTION && isCurrentlyIn) {
      const remaining = sectionQuestions.filter((q) => q.id !== qid);
      if (remaining.length > 0 && currentQ.id === qid) selectQuestion(remaining[0].id);
    } else if (activeSection !== NOT_DOING_SECTION && !isCurrentlyIn) {
      const remaining = sectionQuestions.filter((q) => q.id !== qid);
      if (remaining.length > 0 && currentQ.id === qid) {
        const curPos = sectionQuestions.findIndex((q) => q.id === qid);
        const nextQ = remaining[Math.min(curPos, remaining.length - 1)];
        selectQuestion(nextQ.id);
      }
    }
  }

  const [notesMap, setNotesMap] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(userStorageKey(ukey, 'notes')) || '{}') || {};
    } catch {
      return {};
    }
  });
  const [noteOpen, setNoteOpen] = useState(false);

  function updateNote(qid, text) {
    setNotesMap((prev) => {
      const next = { ...prev };
      if (text && text.trim() !== '') next[String(qid)] = text;
      else delete next[String(qid)];
      localStorage.setItem(userStorageKey(ukey, 'notes'), JSON.stringify(next));
      return next;
    });
  }

  const [code, setCode] = useState(() => {
    const last = Number(localStorage.getItem(userStorageKey(ukey, 'last_qid')));
    const qid = QUESTIONS.some((q) => q.id === last) ? last : QUESTIONS[0].id;
    const saved = localStorage.getItem(userStorageKey(ukey, `code_${qid}`));
    const q = QUESTIONS.find((x) => x.id === qid) || QUESTIONS[0];
    return saved !== null ? saved : q.starter_code;
  });

  const [showSchema, setShowSchema] = useState(false);
  const [showSetupSql, setShowSetupSql] = useState(true);
  const [showHint, setShowHint] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  const [liveSchemaHtml, setLiveSchemaHtml] = useState('');

  const [activeTab, setActiveTab] = useState('cases');
  const [cases, setCases] = useState([]);
  const [consoleHtml, setConsoleHtml] = useState('<p class="muted">Click <b>Run</b> to see query results or errors.</p>');
  const [diffHtml, setDiffHtml] = useState({ your: '', expected: '' });

  const [connStatus, setConnStatus] = useState({ checked: false, ok: false, label: 'Checking MySQL...' });
  const [modalOpen, setModalOpen] = useState(false);
  const [cfg, setCfg] = useState({ host: 'localhost', port: 3306, user: 'root', password: '' });
  const [cfgErr, setCfgErr] = useState('');

  const [solvedMenuOpen, setSolvedMenuOpen] = useState(false);
  const [submitModal, setSubmitModal] = useState(null); // null | { loading, passed, cases, error }
  const [busyAction, setBusyAction] = useState(null); // 'run' | 'check' | 'submit' | null
  const solvedMenuRef = useRef(null);
  const editorRef = useRef(null);
  const historyRef = useRef({});
  const cloudReadyRef = useRef(false);

  function ensureHistory(qid, initialCode) {
    if (!historyRef.current[qid]) {
      historyRef.current[qid] = {
        stack: [{ code: initialCode, start: initialCode.length, end: initialCode.length }],
        index: 0,
      };
    }
    return historyRef.current[qid];
  }

  function commitCodeChange(nextCode, nextStart, nextEnd, restoreSelection = false) {
    const entry = ensureHistory(currentQ.id, code);
    const currentSnap = entry.stack[entry.index];
    if (!currentSnap || currentSnap.code !== nextCode) {
      const sliced = entry.stack.slice(0, entry.index + 1);
      const startPos = typeof nextStart === 'number' ? nextStart : nextCode.length;
      const endPos = typeof nextEnd === 'number' ? nextEnd : startPos;
      sliced.push({ code: nextCode, start: startPos, end: endPos });
      if (sliced.length > 200) sliced.shift();
      entry.stack = sliced;
      entry.index = sliced.length - 1;
    }
    setCode(nextCode);
    if (restoreSelection) {
      requestAnimationFrame(() => {
        const ta = editorRef.current;
        if (ta) {
          ta.selectionStart = typeof nextStart === 'number' ? nextStart : nextCode.length;
          ta.selectionEnd = typeof nextEnd === 'number' ? nextEnd : ta.selectionStart;
        }
      });
    }
  }

  function collectLocalCodeMap(email) {
    const map = {};
    for (const q of QUESTIONS) {
      const saved = localStorage.getItem(userStorageKey(email, `code_${q.id}`));
      if (saved !== null && saved !== q.starter_code) {
        map[String(q.id)] = saved;
      }
    }
    return map;
  }

  async function pushProgressToCloud(solvedOverride, qidOverride) {
    try {
      const solvedList = [...(solvedOverride || solved)];
      const codeMap = collectLocalCodeMap(ukey);
      await fetch('/api/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: ukey,
          name: user.name,
          solved: solvedList,
          codeMap,
          lastQid: qidOverride || currentId,
        }),
      });
    } catch {}
  }

  const currentQ = useMemo(() => QUESTIONS.find((q) => q.id === currentId) || QUESTIONS[0], [currentId]);
  const parsedTables = useMemo(() => parseQuestionTables(currentQ), [currentQ]);
  const displayNumMap = useMemo(() => {
    const counts = {};
    const m = new Map();
    for (const q of QUESTIONS) {
      const sec = q.section || 'Set 1 ETE';
      counts[sec] = (counts[sec] || 0) + 1;
      m.set(q.id, counts[sec]);
    }
    return m;
  }, []);

  useEffect(() => {
    if (!solvedMenuOpen) return;
    const onDocClick = (e) => {
      if (solvedMenuRef.current && !solvedMenuRef.current.contains(e.target)) {
        setSolvedMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [solvedMenuOpen]);

  function startVerticalResize(e) {
    e.preventDefault();
    const onMove = (ev) => {
      if (!mainRef.current) return;
      const rect = mainRef.current.getBoundingClientRect();
      const clientX = ev.touches ? ev.touches[0].clientX : ev.clientX;
      const pct = ((clientX - rect.left) / rect.width) * 100;
      setQuestionWidth(Math.min(72, Math.max(26, pct)));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchmove', onMove);
    window.addEventListener('touchend', onUp);
  }

  function startHorizontalResize(e) {
    e.preventDefault();
    const onMove = (ev) => {
      if (!workspaceRef.current) return;
      const rect = workspaceRef.current.getBoundingClientRect();
      const clientY = ev.touches ? ev.touches[0].clientY : ev.clientY;
      const pct = ((rect.bottom - clientY) / rect.height) * 100;
      setOutputHeight(Math.min(72, Math.max(20, pct)));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchmove', onMove);
    window.addEventListener('touchend', onUp);
  }

  const sectionQuestions = useMemo(() => {
    const sortBySetAndNum = (arr) =>
      [...arr].sort((a, b) => {
        const sDiff = sectionOrder(a.section) - sectionOrder(b.section);
        if (sDiff !== 0) return sDiff;
        return (displayNumMap.get(a.id) || 0) - (displayNumMap.get(b.id) || 0);
      });
    if (activeSection === NOT_DOING_SECTION) {
      return sortBySetAndNum(QUESTIONS.filter((q) => notDoing.has(q.id)));
    }
    if (activeSection === ALL_MCQS_SECTION) {
      return sortBySetAndNum(QUESTIONS.filter((q) => q.type === 'mcq' && !notDoing.has(q.id)));
    }
    if (activeSection === IMPORTANT_SECTION) {
      return sortBySetAndNum(QUESTIONS.filter((q) => (IMPORTANT_IDS.has(q.id) || q.important) && !notDoing.has(q.id)));
    }
    return QUESTIONS.filter((q) => (q.section || 'Set 1 ETE') === activeSection && !notDoing.has(q.id));
  }, [activeSection, flagged, notDoing, displayNumMap]);

  function getQuestionsForSection(sec) {
    const sortBySetAndNum = (arr) =>
      [...arr].sort((a, b) => {
        const sDiff = sectionOrder(a.section) - sectionOrder(b.section);
        if (sDiff !== 0) return sDiff;
        return (displayNumMap.get(a.id) || 0) - (displayNumMap.get(b.id) || 0);
      });
    if (sec === NOT_DOING_SECTION) return sortBySetAndNum(QUESTIONS.filter((q) => notDoing.has(q.id)));
    if (sec === ALL_MCQS_SECTION) return sortBySetAndNum(QUESTIONS.filter((q) => q.type === 'mcq' && !notDoing.has(q.id)));
    if (sec === IMPORTANT_SECTION) return sortBySetAndNum(QUESTIONS.filter((q) => (IMPORTANT_IDS.has(q.id) || q.important) && !notDoing.has(q.id)));
    return QUESTIONS.filter((q) => (q.section || 'Set 1 ETE') === sec && !notDoing.has(q.id));
  }

  function handleSectionChange(sec, openSidebar = false) {
    setActiveSection(sec);
    setActiveCategory('All');
    if (openSidebar) setSidebarOpen(true);
    const list = getQuestionsForSection(sec);
    if (list.length > 0 && !list.some((q) => q.id === currentQ.id)) {
      selectQuestion(list[0].id);
    }
  }

  const sectionIdx = useMemo(
    () => sectionQuestions.findIndex((q) => q.id === currentQ.id),
    [sectionQuestions, currentQ.id]
  );

  const sectionSolvedQuestions = useMemo(
    () => sectionQuestions.filter((q) => solved.has(q.id)),
    [sectionQuestions, solved]
  );

  const categories = useMemo(() => {
    const flaggedCount = sectionQuestions.filter((q) => flagged.has(q.id)).length;
    const cats = ['All', 'Flagged', ...new Set(sectionQuestions.map((q) => q.category))];
    return cats.map((c) => ({
      name: c,
      count:
        c === 'All'
          ? sectionQuestions.length
          : c === 'Flagged'
          ? flaggedCount
          : sectionQuestions.filter((q) => q.category === c).length,
    }));
  }, [sectionQuestions, flagged]);

  const filteredQuestions = useMemo(() => {
    if (activeCategory === 'All') return sectionQuestions;
    if (activeCategory === 'Flagged') return sectionQuestions.filter((q) => flagged.has(q.id));
    return sectionQuestions.filter((q) => q.category === activeCategory);
  }, [activeCategory, sectionQuestions, flagged]);

  const filteredIdx = useMemo(
    () => filteredQuestions.findIndex((q) => q.id === currentQ.id),
    [filteredQuestions, currentQ.id]
  );

  useEffect(() => {
    localStorage.setItem(userStorageKey(ukey, 'last_section'), activeSection);
  }, [activeSection, ukey]);

  useEffect(() => {
    localStorage.setItem(userStorageKey(ukey, `code_${currentId}`), code);
    localStorage.setItem(userStorageKey(ukey, 'last_qid'), String(currentId));
    if (!cloudReadyRef.current) return;
    const t = setTimeout(() => {
      pushProgressToCloud();
    }, 1200);
    return () => clearTimeout(t);
  }, [code, currentId, solved, ukey]);

  useEffect(() => {
    checkConnection();
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/progress?email=${encodeURIComponent(ukey)}`);
        const data = await res.json();
        if (cancelled || !data?.ok) {
          cloudReadyRef.current = true;
          return;
        }
        const localSolved = new Set(JSON.parse(localStorage.getItem(userStorageKey(ukey, 'solved')) || '[]'));
        const cloudSolved = Array.isArray(data.solved) ? data.solved.map(Number) : [];
        const mergedSolved = new Set([...localSolved, ...cloudSolved]);
        localStorage.setItem(userStorageKey(ukey, 'solved'), JSON.stringify([...mergedSolved]));
        setSolved(mergedSolved);

        const cloudCode = data.codeMap || {};
        for (const [qidStr, sql] of Object.entries(cloudCode)) {
          if (typeof sql !== 'string') continue;
          const qObj = QUESTIONS.find((x) => x.id === Number(qidStr));
          const existing = localStorage.getItem(userStorageKey(ukey, `code_${qidStr}`));
          if (existing === null || (qObj && existing === qObj.starter_code) || existing.trim() === '') {
            localStorage.setItem(userStorageKey(ukey, `code_${qidStr}`), sql);
          }
        }

        const activeQid = Number(localStorage.getItem(userStorageKey(ukey, 'last_qid'))) || Number(data.lastQid) || 1;
        const activeQ = QUESTIONS.find((x) => x.id === activeQid) || QUESTIONS[0];
        const savedForActive = localStorage.getItem(userStorageKey(ukey, `code_${activeQ.id}`));
        const savedSecLocal = localStorage.getItem(userStorageKey(ukey, 'last_section'));
        const resolvedSec = (savedSecLocal && ALL_SECTION_OPTIONS.includes(savedSecLocal))
          ? savedSecLocal
          : (activeQ.section && SECTIONS.includes(activeQ.section) ? activeQ.section : (SECTIONS[0] || 'Set 1 ETE'));
        if (savedForActive !== null) {
          setActiveSection(resolvedSec);
          setCurrentId(activeQ.id);
          setCode(savedForActive);
          historyRef.current[activeQ.id] = {
            stack: [{ code: savedForActive, start: savedForActive.length, end: savedForActive.length }],
            index: 0,
          };
        } else if (data.found && data.lastQid) {
          setActiveSection(resolvedSec);
          setCurrentId(activeQ.id);
        }

        cloudReadyRef.current = true;
        // Push local progress up if local had anything cloud didn't have yet
        const localCodeMap = collectLocalCodeMap(ukey);
        if (mergedSolved.size > cloudSolved.length || Object.keys(localCodeMap).length > Object.keys(cloudCode).length || !data.found) {
          await pushProgressToCloud(mergedSolved, activeQ.id);
        }
      } catch {
        cloudReadyRef.current = true;
      }
    })();
    return () => { cancelled = true; };
  }, [ukey]);

  useEffect(() => {
    loadLiveSchema(currentQ.id);
  }, [currentQ.id]);

  async function checkConnection() {
    try {
      const res = await fetch('/api/test-connection', { method: 'POST', body: '{}' });
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (data.ok) {
        setConnStatus({ checked: true, ok: true, label: 'MySQL 8.0 Connected' });
      } else {
        setConnStatus({ checked: true, ok: false, label: 'MySQL Config' });
      }
    } catch {
      setConnStatus({ checked: true, ok: false, label: 'View Mode' });
    }
  }

  async function openConnModal() {
    try {
      const res = await fetch('/api/config');
      if (res.ok) {
        const c = await res.json();
        setCfg((prev) => ({ ...prev, host: c.host, port: c.port, user: c.user }));
      }
    } catch {}
    setModalOpen(true);
  }

  async function saveConfig() {
    setCfgErr('');
    try {
      const res = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cfg),
      });
      const data = await res.json();
      if (data.ok) {
        setModalOpen(false);
        setConnStatus({ checked: true, ok: true, label: 'MySQL 8.0 Connected' });
        loadLiveSchema(currentQ.id);
      } else {
        setCfgErr(data.error || 'Connection failed');
      }
    } catch {
      setCfgErr('Local MySQL backend not running (only needed locally; on Vercel set MYSQL_URL).');
    }
  }

  async function loadLiveSchema(id) {
    setLiveSchemaHtml('<span class="muted">Loading live tables...</span>');
    try {
      const res = await fetch('/api/schema', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setLiveSchemaHtml(data.ok ? data.html : `<span class="muted">${data.error || ''}</span>`);
    } catch {
      setLiveSchemaHtml('<span class="muted">Connect MySQL 8.0 to preview live tables.</span>');
    }
  }

  function selectQuestion(id) {
    if (currentQ.type !== 'mcq') {
      localStorage.setItem(userStorageKey(ukey, `code_${currentQ.id}`), code);
    }
    const next = QUESTIONS.find((q) => q.id === id);
    setCurrentId(id);
    const saved = localStorage.getItem(userStorageKey(ukey, `code_${id}`));
    const nextCode = saved !== null ? saved : (next.starter_code || '');
    setCode(nextCode);
    ensureHistory(id, nextCode);
    setMcqChoice(null);
    setMcqResult(null);
    setShowHint(false);
    setShowSolution(false);
    setCases([]);
    setSidebarOpen(false);
  }

  function checkMcq(markSolvedOnPass = false) {
    if (mcqChoice === null) return;
    const isCorrect = mcqChoice === currentQ.answer;
    setMcqResult({ correct: isCorrect, selected: mcqChoice });
    if (isCorrect) {
      const nextSolved = new Set(solved);
      nextSolved.add(currentQ.id);
      setSolved(nextSolved);
      localStorage.setItem(userStorageKey(ukey, 'solved'), JSON.stringify([...nextSolved]));
      pushProgressToCloud(nextSolved, currentQ.id);
      if (markSolvedOnPass && filteredIdx >= 0 && filteredIdx < filteredQuestions.length - 1) {
        setTimeout(() => selectQuestion(filteredQuestions[filteredIdx + 1].id), 650);
      }
    }
  }

  function replaceEditorCode(newText) {
    commitCodeChange(newText, newText.length, newText.length, true);
    if (editorRef.current) editorRef.current.focus();
  }

  function handleReset() {
    localStorage.removeItem(userStorageKey(ukey, `code_${currentQ.id}`));
    replaceEditorCode(currentQ.starter_code || '');
  }

  function markSolvedAndClose(goToNext) {
    const nextSolved = new Set(solved);
    nextSolved.add(currentQ.id);
    setSolved(nextSolved);
    localStorage.setItem(userStorageKey(ukey, 'solved'), JSON.stringify([...nextSolved]));
    pushProgressToCloud(nextSolved, currentQ.id);
    setSubmitModal(null);
    if (goToNext && filteredIdx >= 0 && filteredIdx < filteredQuestions.length - 1) {
      selectQuestion(filteredQuestions[filteredIdx + 1].id);
    }
  }

  async function handleOpenSubmit() {
    setBusyAction('submit');
    setActiveTab('cases');
    setSubmitModal({ loading: true, passed: false, cases: [], error: '' });
    try {
      const res = await fetch('/api/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: currentQ.id, code }),
      });
      const data = await res.json();
      setCases(data.cases || []);
      if (data.error) setConsoleHtml(`<div class="console-err">${escapeHtml(data.error)}</div>`);
      else if (data.your_html) setConsoleHtml(data.your_html);
      setDiffHtml({ your: data.your_html || '', expected: data.expected_html || '' });
      setSubmitModal({
        loading: false,
        passed: !!data.passed,
        cases: data.cases || [],
        error: data.error || '',
      });
    } catch {
      setSubmitModal({
        loading: false,
        passed: false,
        cases: [],
        error: 'Could not reach MySQL backend to verify submission.',
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function runSQL() {
    setBusyAction('run');
    setActiveTab('console');
    setConsoleHtml('<p class="muted">Running in MySQL 8.0...</p>');
    try {
      const res = await fetch('/api/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: currentQ.id, code }),
      });
      const data = await res.json();
      let html = '';
      if (data.error) html += `<div class="console-err">${escapeHtml(data.error)}</div>`;
      if (data.html) html += data.html;
      if (!data.error && !data.html) {
        html = '<p style="color:#2e7d32;font-weight:600;">Query executed successfully (no result rows).</p>';
      }
      setConsoleHtml(html);
    } catch {
      setConsoleHtml('<div class="console-err">MySQL backend unavailable. Configure MYSQL_URL on Vercel or run `npm run dev:full` locally.</div>');
    } finally {
      setBusyAction(null);
    }
  }

  async function checkSQL() {
    setBusyAction('check');
    setActiveTab('cases');
    setCases([]);
    try {
      const res = await fetch('/api/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: currentQ.id, code }),
      });
      const data = await res.json();
      if (data.passed) {
        const nextSolved = new Set(solved);
        nextSolved.add(currentQ.id);
        setSolved(nextSolved);
        localStorage.setItem(userStorageKey(ukey, 'solved'), JSON.stringify([...nextSolved]));
        pushProgressToCloud(nextSolved, currentQ.id);
      }
      setCases(data.cases || []);
      if (data.error) setConsoleHtml(`<div class="console-err">${escapeHtml(data.error)}</div>`);
      else if (data.your_html) setConsoleHtml(data.your_html);
      setDiffHtml({ your: data.your_html || '', expected: data.expected_html || '' });
    } catch {
      setCases([{ name: 'Backend Unavailable', passed: false, detail: 'Configure MYSQL_URL on Vercel or run `npm run dev:full` locally.' }]);
    } finally {
      setBusyAction(null);
    }
  }

  function handleKeyDown(e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        const entry = ensureHistory(currentQ.id, code);
        if (entry.index > 0) {
          entry.index -= 1;
          const snap = entry.stack[entry.index];
          setCode(snap.code);
          requestAnimationFrame(() => {
            const ta = editorRef.current;
            if (ta) {
              ta.selectionStart = snap.start;
              ta.selectionEnd = snap.end;
            }
          });
        }
        return;
      }
      if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        const entry = ensureHistory(currentQ.id, code);
        if (entry.index < entry.stack.length - 1) {
          entry.index += 1;
          const snap = entry.stack[entry.index];
          setCode(snap.code);
          requestAnimationFrame(() => {
            const ta = editorRef.current;
            if (ta) {
              ta.selectionStart = snap.start;
              ta.selectionEnd = snap.end;
            }
          });
        }
        return;
      }
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const ta = e.target;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      if (e.shiftKey) {
        const lineStart = code.lastIndexOf('\n', start - 1) + 1;
        const linePrefix = code.slice(lineStart, start);
        const removeLen = Math.min(4, (linePrefix.match(/^ +/) || [''])[0].length);
        if (removeLen > 0) {
          const next = code.slice(0, lineStart) + code.slice(lineStart + removeLen);
          const pos = Math.max(lineStart, start - removeLen);
          commitCodeChange(next, pos, pos, true);
        }
        return;
      }
      const next = code.substring(0, start) + '    ' + code.substring(end);
      commitCodeChange(next, start + 4, start + 4, true);
    } else if (e.key === '(' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const ta = e.target;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const nextChar = code[end] || '';
      if (start === end && (!nextChar || /[\s;)]/.test(nextChar))) {
        e.preventDefault();
        const next = code.slice(0, start) + '()' + code.slice(end);
        commitCodeChange(next, start + 1, start + 1, true);
      }
    } else if (e.key === ')' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const ta = e.target;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      if (start === end && code[start] === ')') {
        e.preventDefault();
        requestAnimationFrame(() => {
          ta.selectionStart = ta.selectionEnd = start + 1;
        });
      }
    } else if (e.key === '/' && (e.ctrlKey || e.metaKey) && !e.altKey) {
      e.preventDefault();
      const ta = e.target;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const blockStart = code.lastIndexOf('\n', start - 1) + 1;
      const rawEnd = code.indexOf('\n', end > start && code[end - 1] === '\n' ? end - 1 : end);
      const blockEnd = rawEnd === -1 ? code.length : rawEnd;
      const block = code.slice(blockStart, blockEnd);
      const lines = block.split('\n');
      const nonEmpty = lines.filter((l) => l.trim() !== '');
      const allCommented = nonEmpty.length > 0 && nonEmpty.every((l) => /^\s*--(\s|$)/.test(l));
      const updatedLines = lines.map((line) => {
        if (allCommented) {
          return line.replace(/^(\s*)--\s?/, '$1');
        }
        return line.trim() === '' ? line : line.replace(/^(\s*)/, '$1-- ');
      });
      const updatedBlock = updatedLines.join('\n');
      const next = code.slice(0, blockStart) + updatedBlock + code.slice(blockEnd);
      if (start === end) {
        const delta = updatedBlock.length - block.length;
        const pos = Math.max(blockStart, start + delta);
        commitCodeChange(next, pos, pos, true);
      } else {
        commitCodeChange(next, blockStart, blockStart + updatedBlock.length, true);
      }
    } else if (e.key === 'Enter' && e.ctrlKey && e.shiftKey) {
      e.preventDefault();
      checkSQL();
    } else if (e.key === 'Enter' && e.ctrlKey) {
      e.preventDefault();
      runSQL();
    } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const ta = e.target;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const before = code.slice(0, start);
      const after = code.slice(end);
      const lineStart = before.lastIndexOf('\n') + 1;
      const currentLine = before.slice(lineStart);
      const baseIndent = (currentLine.match(/^[ \t]*/) || [''])[0];
      const trimmedBefore = before.replace(/[ \t]+$/, '');
      const trimmedAfter = after.replace(/^[ \t]+/, '');
      const lastCharBefore = trimmedBefore.slice(-1);
      const firstCharAfter = trimmedAfter.slice(0, 1);

      if (lastCharBefore === '(' && firstCharAfter === ')') {
        const innerIndent = baseIndent + '    ';
        const insert = '\n' + innerIndent + '\n' + baseIndent;
        const next = before + insert + trimmedAfter;
        const cursorPos = before.length + 1 + innerIndent.length;
        commitCodeChange(next, cursorPos, cursorPos, true);
      } else {
        const shouldIndent =
          lastCharBefore === '(' || /\b(BEGIN|THEN|ELSE|LOOP)\s*$/i.test(trimmedBefore);
        const nextIndent = shouldIndent ? baseIndent + '    ' : baseIndent;
        const next = before + '\n' + nextIndent + after;
        const cursorPos = before.length + 1 + nextIndent.length;
        commitCodeChange(next, cursorPos, cursorPos, true);
      }
    }
  }

  return (
    <div className="app-shell">
      <header>
        <div className="brand">
          <button
            className={`menu-btn ${sidebarOpen ? 'is-open' : ''}`}
            onClick={() => setSidebarOpen(!sidebarOpen)}
            aria-label="Toggle Questions List"
            title="Show / Hide Questions List"
          >
            <span className="menu-icon">&#9776;</span> <span className="hide-sm">Questions</span>
          </button>
          <div className="section-select-wrap">
            <label htmlFor="sectionSelect" className="section-label hide-sm">Sections:</label>
            <select
              id="sectionSelect"
              className="section-select"
              value={activeSection}
              onChange={(e) => handleSectionChange(e.target.value, true)}
            >
              <optgroup label="ETE Sets">
                {SECTIONS.filter((s) => !s.startsWith('TestPad')).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </optgroup>
              <optgroup label="TestPad Assignments">
                {SECTIONS.filter((s) => s.startsWith('TestPad')).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </optgroup>
              <optgroup label="Revision">
                <option value={IMPORTANT_SECTION}>{IMPORTANT_SECTION}</option>
                <option value={ALL_MCQS_SECTION}>{ALL_MCQS_SECTION}</option>
                <option value={NOT_DOING_SECTION}>{NOT_DOING_SECTION} ({notDoing.size})</option>
              </optgroup>
            </select>
          </div>
          <img src="/queryquest-hero.jpg" alt="QueryQuest" className="brand-logo" />
          <span className="brand-wordmark">Query<span className="brand-blue">Quest</span></span>
          <span className="tag hide-sm">MySQL 8.0</span>
        </div>
        <div className="header-right">
          <div className="solved-dropdown-wrap" ref={solvedMenuRef}>
            <button
              type="button"
              className={`progress-pill progress-btn ${solvedMenuOpen ? 'is-open' : ''}`}
              onClick={() => setSolvedMenuOpen((o) => !o)}
              title="View solved questions"
            >
              <span>{sectionSolvedQuestions.length}/{sectionQuestions.length} Solved</span>
              <span className="chev">&#9662;</span>
            </button>
            {solvedMenuOpen && (
              <div className="solved-dropdown">
                <div className="solved-dropdown-head">
                  {activeSection} Completed ({sectionSolvedQuestions.length}/{sectionQuestions.length})
                </div>
                {sectionSolvedQuestions.length === 0 ? (
                  <div className="solved-dropdown-empty">
                    No questions solved yet. Pass <b>Check</b> or <b>Submit</b> to track progress!
                  </div>
                ) : (
                  <div className="solved-dropdown-list">
                    {sectionSolvedQuestions.map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        className={`solved-dropdown-item ${q.id === currentQ.id ? 'active' : ''}`}
                        onClick={() => {
                          selectQuestion(q.id);
                          setSolvedMenuOpen(false);
                        }}
                      >
                        <span className="sd-num">{displayNumMap.get(q.id)}</span>
                        <span className="sd-title">{q.title}</span>
                        <span className="sd-check">&#10003;</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            className={`all-mcqs-btn ${activeSection === ALL_MCQS_SECTION ? 'active' : ''}`}
            onClick={() => handleSectionChange(ALL_MCQS_SECTION, true)}
            title="Practice all MCQs from all sets in one place"
          >
            All MCQs ({QUESTIONS.filter((q) => q.type === 'mcq').length})
          </button>
          <button
            className="theme-btn"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label="Toggle Light/Dark Theme"
          >
            {theme === 'dark' ? '☀ Light' : '🌙 Dark'}
          </button>
          <button className={`conn-btn hide-sm ${connStatus.ok ? 'conn-ok' : 'conn-err'}`} onClick={openConnModal}>
            {connStatus.label}
          </button>
          <div className="user-pill">
            <span className="hide-sm" title={user.email}>Hi, {user.name.split(' ')[0]}</span>
            <button className="logout-btn" onClick={onLogout}>Sign Out</button>
          </div>
        </div>
      </header>

      <div className="mobile-switcher">
        <button className={mobilePane === 'question' ? 'active' : ''} onClick={() => setMobilePane('question')}>
          Question &amp; Schema
        </button>
        <button className={mobilePane === 'editor' ? 'active' : ''} onClick={() => setMobilePane('editor')}>
          SQL Editor &amp; Output
        </button>
      </div>

      <div className="main" ref={mainRef}>
        {sidebarOpen && <div className="drawer-backdrop" onClick={() => setSidebarOpen(false)} />}
        <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
          <div className="sidebar-head">
            <span>{activeSection} ({sectionQuestions.length})</span>
            <button className="sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Close">&times;</button>
          </div>
          <div className="sidebar-section-row">
            <span className="sidebar-sec-lbl">Section</span>
            <select
              className="section-select section-select-full"
              value={activeSection}
              onChange={(e) => handleSectionChange(e.target.value, false)}
            >
              <optgroup label="ETE Sets">
                {SECTIONS.filter((s) => !s.startsWith('TestPad')).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </optgroup>
              <optgroup label="TestPad Assignments">
                {SECTIONS.filter((s) => s.startsWith('TestPad')).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </optgroup>
              <optgroup label="Revision">
                <option value={IMPORTANT_SECTION}>{IMPORTANT_SECTION}</option>
                <option value={ALL_MCQS_SECTION}>{ALL_MCQS_SECTION}</option>
                <option value={NOT_DOING_SECTION}>{NOT_DOING_SECTION} ({notDoing.size})</option>
              </optgroup>
            </select>
          </div>
          <div className="filters">
            {categories.map((c) => (
              <button
                key={c.name}
                className={`filter-btn ${c.name === activeCategory ? 'active' : ''}`}
                onClick={() => setActiveCategory(c.name)}
              >
                {c.name} ({c.count})
              </button>
            ))}
          </div>
          <div className="q-list">
            {filteredQuestions.map((q) => (
              <div
                key={q.id}
                className={`q-item ${q.id === currentQ.id ? 'active' : ''} ${solved.has(q.id) ? 'solved' : ''} ${flagged.has(q.id) ? 'flagged' : ''}`}
                onClick={() => selectQuestion(q.id)}
              >
                <div className="q-left">
                  <span className="q-num">
                    {activeSection === IMPORTANT_SECTION || activeSection === ALL_MCQS_SECTION || activeSection === NOT_DOING_SECTION
                      ? `${shortSetLabel(q.section)}·Q${displayNumMap.get(q.id)}`
                      : displayNumMap.get(q.id)}
                  </span>
                  <span className="q-title" title={q.title}>
                    {(q.important || IMPORTANT_IDS.has(q.id)) && (
                      <span className="star-imp" title="Important Question">&#9733; </span>
                    )}
                    {q.title}
                  </span>
                </div>
                <div className="q-badges">
                  {notesMap[String(q.id)] && <span className="badge-note" title="Has personal note">&#128221;</span>}
                  {flagged.has(q.id) && <span className="badge-flag" title="Flagged for review">&#9873;</span>}
                  {solved.has(q.id) && <span className="badge-solved">&#10003;</span>}
                </div>
              </div>
            ))}
          </div>
        </aside>

        <section
          className={`question-pane ${mobilePane === 'question' ? 'mobile-active' : ''}`}
          style={{ width: `${questionWidth}%` }}
        >
          <div className="q-header">
            <div className="q-header-left">
              <h2>
                {(currentQ.important || IMPORTANT_IDS.has(currentQ.id)) && (
                  <span className="star-imp" title="Important Question">&#9733; </span>
                )}
                {displayNumMap.get(currentQ.id)}. {currentQ.title}
              </h2>
              <span className={`pill ${currentQ.difficulty}`}>{currentQ.difficulty}</span>
              {solved.has(currentQ.id) && (
                <span className="solved-header-badge" title="Question Completed">
                  &#10003; Solved
                </span>
              )}
              <button
                type="button"
                className={`flag-btn ${flagged.has(currentQ.id) ? 'flagged' : ''}`}
                onClick={() => toggleFlag(currentQ.id)}
                title={flagged.has(currentQ.id) ? 'Remove review flag' : 'Flag question for later review'}
              >
                &#9873; {flagged.has(currentQ.id) ? 'Flagged' : 'Flag'}
              </button>
              <button
                type="button"
                className={`note-btn ${notesMap[String(currentQ.id)] ? 'has-note' : ''} ${noteOpen ? 'is-open' : ''}`}
                onClick={() => setNoteOpen((o) => !o)}
                title={notesMap[String(currentQ.id)] ? 'View / edit note for this question' : 'Add a note for this question'}
              >
                &#128221; {notesMap[String(currentQ.id)] ? 'Notes •' : 'Notes'}
              </button>
              <button
                type="button"
                className={`nono-btn ${notDoing.has(currentQ.id) ? 'active' : ''}`}
                onClick={() => toggleNotDoing(currentQ.id)}
                title={notDoing.has(currentQ.id) ? 'Move back from Not Doing' : 'Move this question to Not Doing'}
              >
                {notDoing.has(currentQ.id) ? '↩ Restore' : 'NO-NO'}
              </button>
            </div>
            <button
              className="btn-expand hide-sm"
              onClick={() => setQuestionWidth(questionWidth > 54 ? 44 : 62)}
              title={questionWidth > 54 ? 'Restore default width' : 'Expand question pane'}
            >
              {questionWidth > 54 ? '⤡ Restore' : '⤢ Expand'}
            </button>
          </div>

          {noteOpen && (
            <div className="note-box">
              <div className="note-box-head">
                <span>My Note &mdash; Question {displayNumMap.get(currentQ.id)}</span>
                <div className="note-box-actions">
                  {notesMap[String(currentQ.id)] && (
                    <button
                      type="button"
                      className="note-action-btn"
                      onClick={() => updateNote(currentQ.id, '')}
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    className="note-action-btn"
                    onClick={() => setNoteOpen(false)}
                  >
                    Close
                  </button>
                </div>
              </div>
              <textarea
                className="note-textarea"
                rows={4}
                value={notesMap[String(currentQ.id)] || ''}
                onChange={(e) => updateNote(currentQ.id, e.target.value)}
                placeholder="Write important logic, syntax tips, or edge cases to remember for this question..."
              />
            </div>
          )}

          <div className="statement" dangerouslySetInnerHTML={{ __html: currentQ.statement }} />

          {currentQ.type !== 'mcq' && (
            <>
              <div className="box">
                <div className="box-head" onClick={() => setShowSchema(!showSchema)}>
                  <span>Table Schema &amp; Sample Data</span>
                  <span className="muted">{showSchema ? 'Hide' : 'Show'}</span>
                </div>
            {showSchema && (
              <div className="schema-content">
                {parsedTables.length > 0 ? (
                  parsedTables.map((tbl) => (
                    <div key={tbl.name} className="parsed-table-block">
                      <div className="parsed-table-title">Relation &mdash; <code>{tbl.name}</code></div>
                      {tbl.columns.some((c) => c.type) && (
                        <div className="table-scroll">
                          <table className="clean-table">
                            <thead>
                              <tr>
                                <th>Column Name</th>
                                <th>Data Type</th>
                                <th>{tbl.hasDescriptions ? 'Description' : 'Constraints'}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {tbl.columns.map((col) => (
                                <tr key={col.name}>
                                  <td><code>{col.name}</code></td>
                                  <td><code>{col.type}</code></td>
                                  <td>{col.constraints || '—'}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                      {tbl.rows.length > 0 && (
                        <>
                          <div className="sample-sublabel">Sample Records ({tbl.rows.length} rows):</div>
                          <div className="table-scroll">
                            <table className="clean-table">
                              <thead>
                                <tr>
                                  {tbl.columns.map((c) => (
                                    <th key={c.name}>{c.name}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {tbl.rows.map((r, rIdx) => (
                                  <tr key={rIdx}>
                                    {r.map((cell, cIdx) => (
                                      <td key={cIdx}>{cell}</td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </>
                      )}
                    </div>
                  ))
                ) : (
                  <pre>{currentQ.schema_display}</pre>
                )}
                {liveSchemaHtml && !liveSchemaHtml.includes('Loading live tables') && !liveSchemaHtml.includes('No pre-existing') && (
                  <details className="live-preview-details">
                    <summary>Live MySQL Table Preview</summary>
                    <div className="schema-tables" dangerouslySetInnerHTML={{ __html: liveSchemaHtml }} />
                  </details>
                )}
              </div>
            )}
          </div>

          <div className="box">
            <div className="box-head" onClick={() => setShowHint(!showHint)}>
              <span>Hint</span>
              <span className="muted">{showHint ? 'Hide' : 'Show'}</span>
            </div>
            {showHint && <div className="hint-body">{currentQ.hint}</div>}
          </div>

          {currentQ.solution && currentQ.solution.trim() && (
            <div className="box">
              <div className="box-head" onClick={() => setShowSolution(!showSolution)}>
                <span>Reference Solution</span>
                <button className="btn-sm" onClick={(e) => { e.stopPropagation(); replaceEditorCode(currentQ.solution); setMobilePane('editor'); }}>
                  Load into Editor
                </button>
              </div>
              {showSolution && <pre>{currentQ.solution}</pre>}
            </div>
          )}
            </>
          )}

          <div className="q-nav-footer">
            <button
              className="q-nav-btn"
              disabled={filteredIdx <= 0}
              onClick={() => selectQuestion(filteredQuestions[filteredIdx - 1].id)}
            >
              &larr; Previous
            </button>
            <span className="q-nav-count">
              Question {filteredIdx >= 0 ? filteredIdx + 1 : 0} of {filteredQuestions.length}
            </span>
            <button
              className="q-nav-btn"
              disabled={filteredIdx < 0 || filteredIdx >= filteredQuestions.length - 1}
              onClick={() => selectQuestion(filteredQuestions[filteredIdx + 1].id)}
            >
              Next &rarr;
            </button>
          </div>
        </section>

        <div
          className="resizer-v hide-sm"
          onMouseDown={startVerticalResize}
          onTouchStart={startVerticalResize}
          title="Drag to resize Question & Editor width"
        />

        <section className={`workspace ${mobilePane === 'editor' ? 'mobile-active' : ''}`} ref={workspaceRef}>
          {currentQ.type === 'mcq' ? (
            <div className="mcq-panel">
              <div className="mcq-head">
                <div>
                  <span className="engine-tag">Multiple Choice</span>
                  <h3 className="mcq-prompt">Choose any one</h3>
                </div>
                <button
                  type="button"
                  className="btn btn-reset"
                  onClick={() => { setMcqChoice(null); setMcqResult(null); }}
                >
                  Clear Selection
                </button>
              </div>
              <div className="mcq-options">
                {(currentQ.options || []).map((opt, idx) => {
                  const isSel = mcqChoice === idx;
                  const stateCls = mcqResult
                    ? idx === currentQ.answer
                      ? 'mcq-correct'
                      : isSel
                      ? 'mcq-wrong'
                      : ''
                    : isSel
                    ? 'mcq-selected'
                    : '';
                  return (
                    <button
                      key={idx}
                      type="button"
                      className={`mcq-option ${stateCls}`}
                      onClick={() => { setMcqChoice(idx); setMcqResult(null); }}
                    >
                      <span className="mcq-radio">{String.fromCharCode(65 + idx)}</span>
                      <span className="mcq-opt-text">{opt}</span>
                    </button>
                  );
                })}
              </div>
              <div className="mcq-actions">
                <button
                  type="button"
                  className="btn btn-check"
                  disabled={mcqChoice === null}
                  onClick={() => checkMcq(false)}
                >
                  &#10004; Check Answer
                </button>
                <button
                  type="button"
                  className="btn btn-submit"
                  disabled={mcqChoice === null}
                  onClick={() => checkMcq(true)}
                >
                  Submit &amp; Next
                </button>
              </div>
              {mcqResult && (
                <div className={`case-card ${mcqResult.correct ? 'case-pass' : 'case-fail'}`} style={{ marginTop: 14 }}>
                  <strong>{mcqResult.correct ? '✓ Correct Answer!' : '✗ Incorrect Answer'}</strong>
                  <div style={{ marginTop: 6 }}>{currentQ.explanation}</div>
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="editor-toolbar">
            <div className="left">
              <span className="engine-tag">MySQL 8.0</span>
              <span className="hide-sm"><code>Ctrl+Enter</code> Run &bull; <code>Ctrl+Shift+Enter</code> Check &bull; <code>Ctrl+/</code> Comment</span>
            </div>
            <div className="actions">
              <button className="btn btn-reset" onClick={handleReset} title="Reset to starter code (Ctrl+Z to undo)">Reset</button>
              <button className={`btn btn-run ${busyAction === 'run' ? 'is-busy' : ''}`} onClick={runSQL} disabled={!!busyAction}>
                {busyAction === 'run' ? <><span className="btn-spinner" /> Running...</> : <>&#9654; Run</>}
              </button>
              <button className={`btn btn-check ${busyAction === 'check' ? 'is-busy' : ''}`} onClick={checkSQL} disabled={!!busyAction}>
                {busyAction === 'check' ? <><span className="btn-spinner" /> Checking...</> : <>&#10004; Check</>}
              </button>
              <button className={`btn btn-submit ${busyAction === 'submit' ? 'is-busy' : ''}`} onClick={handleOpenSubmit} disabled={!!busyAction}>
                {busyAction === 'submit' ? <><span className="btn-spinner" /> Submitting...</> : 'Submit'}
              </button>
            </div>
          </div>

          {currentQ.setup_sql && currentQ.setup_sql.trim() && (
            <div className="setup-sql-box">
              <div className="setup-sql-head" onClick={() => setShowSetupSql((v) => !v)}>
                <span>{currentQ.footer_sql ? 'Head SQL (Pre-loaded, Read-Only)' : 'Pre-loaded Table Setup SQL (Read-Only)'}</span>
                <span className="muted">{showSetupSql ? 'Hide' : 'Show'}</span>
              </div>
              {showSetupSql && <pre className="setup-sql-pre">{currentQ.setup_sql.trim()}</pre>}
            </div>
          )}

          <textarea
            ref={editorRef}
            id="sqlEditor"
            spellCheck={false}
            value={code}
            onChange={(e) => commitCodeChange(e.target.value, e.target.selectionStart, e.target.selectionEnd)}
            onKeyDown={handleKeyDown}
            placeholder="Write your MySQL query here..."
          />

          {currentQ.footer_sql && currentQ.footer_sql.trim() && (
            <div className="setup-sql-box footer-sql-box">
              <div className="setup-sql-head" onClick={() => setShowSetupSql((v) => !v)}>
                <span>Footer SQL (Auto-run After Your Code, Read-Only)</span>
                <span className="muted">{showSetupSql ? 'Hide' : 'Show'}</span>
              </div>
              {showSetupSql && <pre className="setup-sql-pre">{currentQ.footer_sql.trim()}</pre>}
            </div>
          )}

          <div
            className="resizer-h"
            onMouseDown={startHorizontalResize}
            onTouchStart={startHorizontalResize}
            title="Drag to resize Editor & Output height"
          />

          <div className="output-panel" style={{ height: `${outputHeight}%` }}>
            <div className="tabs">
              <div className={`tab ${activeTab === 'cases' ? 'active' : ''}`} onClick={() => setActiveTab('cases')}>Test Cases</div>
              <div className={`tab ${activeTab === 'console' ? 'active' : ''}`} onClick={() => setActiveTab('console')}>Console</div>
              <div className={`tab ${activeTab === 'diff' ? 'active' : ''}`} onClick={() => setActiveTab('diff')}>Diff</div>
            </div>

            {activeTab === 'cases' && (
              <div className="tab-body">
                {cases.length === 0 ? (
                  <p className="muted">Click <b>Check</b> to verify your solution against hidden test cases.</p>
                ) : (
                  cases.map((c, idx) => (
                    <div key={idx} className={`case-card ${c.passed ? 'case-pass' : 'case-fail'}`}>
                      <strong>{c.passed ? '✓ PASS' : '✗ FAIL'} &mdash; {c.name}</strong><br />
                      <span>{c.detail}</span>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === 'console' && (
              <div className="tab-body" dangerouslySetInnerHTML={{ __html: consoleHtml }} />
            )}

            {activeTab === 'diff' && (
              <div className="tab-body">
                <div className="diff-grid">
                  <div className="diff-col">
                    <h4>Your Output</h4>
                    <div dangerouslySetInnerHTML={{ __html: diffHtml.your || '<p class="muted">No table output</p>' }} />
                  </div>
                  <div className="diff-col">
                    <h4>Expected Output</h4>
                    <div dangerouslySetInnerHTML={{ __html: diffHtml.expected || '<p class="muted">No table output</p>' }} />
                  </div>
                </div>
              </div>
            )}
          </div>
            </>
          )}
        </section>
      </div>

      {submitModal && (
        <div className="modal-bg open" onClick={() => !submitModal.loading && setSubmitModal(null)}>
          <div className="modal submit-modal" onClick={(e) => e.stopPropagation()}>
            <h3>Submit Question {displayNumMap.get(currentQ.id)}</h3>
            {submitModal.loading ? (
              <p className="muted" style={{ margin: '12px 0' }}>Verifying your SQL against MySQL 8.0 test cases...</p>
            ) : (
              <>
                <div className={`submit-status ${submitModal.passed ? 'pass' : 'fail'}`}>
                  {submitModal.passed
                    ? '✓ All Test Cases Passed! Ready to submit.'
                    : '✗ Some test cases did not pass yet.'}
                </div>
                {submitModal.error && (
                  <div className="console-err" style={{ marginBottom: 12 }}>{submitModal.error}</div>
                )}
                {submitModal.cases.length > 0 && (
                  <div className="submit-cases-summary">
                    {submitModal.cases.map((c, i) => (
                      <div key={i} className={`submit-case-row ${c.passed ? 'ok' : 'bad'}`}>
                        <span>{c.passed ? '✓' : '✗'} {c.name}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="submit-modal-actions">
                  <button className="btn btn-reset" onClick={() => setSubmitModal(null)}>Cancel</button>
                  <button
                    className="btn btn-run"
                    onClick={() => markSolvedAndClose(false)}
                    disabled={!submitModal.passed}
                    title={submitModal.passed ? 'Save as solved and stay on this question' : 'Pass all test cases first to submit'}
                  >
                    Submit &amp; Stay
                  </button>
                  {filteredIdx >= 0 && filteredIdx < filteredQuestions.length - 1 && (
                    <button
                      className="btn btn-check"
                      onClick={() => markSolvedAndClose(true)}
                      disabled={!submitModal.passed}
                      title={submitModal.passed ? 'Save as solved and open next question' : 'Pass all test cases first to submit'}
                    >
                      Submit &amp; Go to Next &rarr;
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="modal-bg open">
          <div className="modal">
            <h3>Local MySQL 8.0 Connection</h3>
            <p className="muted" style={{ marginTop: 0 }}>Saved locally in <code>.mysql_config.json</code> (gitignored).</p>
            <div className="field"><label>Host</label><input value={cfg.host} onChange={(e) => setCfg({ ...cfg, host: e.target.value })} /></div>
            <div className="field"><label>Port</label><input type="number" value={cfg.port} onChange={(e) => setCfg({ ...cfg, port: e.target.value })} /></div>
            <div className="field"><label>User</label><input value={cfg.user} onChange={(e) => setCfg({ ...cfg, user: e.target.value })} /></div>
            <div className="field"><label>Password</label><input type="password" value={cfg.password} onChange={(e) => setCfg({ ...cfg, password: e.target.value })} placeholder="Enter MySQL root password" /></div>
            {cfgErr && <div className="muted" style={{ color: '#c62828', marginBottom: 8 }}>{cfgErr}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="btn btn-reset" onClick={() => setModalOpen(false)}>Cancel</button>
              <button className="btn btn-run" onClick={saveConfig}>Connect &amp; Save</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
