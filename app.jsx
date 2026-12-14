const { useState, useEffect, useCallback, useMemo, useContext, createContext, useRef } = React;

/* ---------------------------------------------------------------------- */
/* Firebase setup                                                         */
/* These are public client config values, not secrets — Firebase's real   */
/* protection is the security rules deployed alongside this site.         */
/* ---------------------------------------------------------------------- */

const firebaseConfig = {
  apiKey: "AIzaSyBgIB9MNG-bW2OvtcAmoa2odagXzjQjMkk",
  authDomain: "preplist-pro-6c98d.firebaseapp.com",
  projectId: "preplist-pro-6c98d",
  storageBucket: "preplist-pro-6c98d.firebasestorage.app",
  messagingSenderId: "498768019855",
  appId: "1:498768019855:web:553e96725098d77497cbfa"
};

const FIREBASE_READY = !!(firebaseConfig.apiKey && firebaseConfig.apiKey.indexOf("YOUR_") !== 0);
let auth = null, db = null;
if (FIREBASE_READY) {
  firebase.initializeApp(firebaseConfig);
  auth = firebase.auth();
  db = firebase.firestore();
  // Keep a local copy so returning visitors re-download (and are billed for) only what changed.
  // Auto-switch to long-polling on networks (schools, some ISPs) that stall Firestore's default streaming.
  try { db.settings({ experimentalAutoDetectLongPolling: true, merge: true }); } catch { /* best-effort */ }
  // iPhone/iPad Safari can crash repeatedly when the offline cache (IndexedDB) grows large
  // with note photos, so only desktop and Android browsers keep an offline copy.
  const isAppleTouch = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (!isAppleTouch) db.enablePersistence({ synchronizeTabs: true }).catch(() => {});
}

// Resolves once the silent anonymous sign-in is done. Reading never waits on
// it (the rules allow public reads), only writes do.
let adminThisVisit = false;
const sessionPromise = new Promise((resolve) => {
  if (!FIREBASE_READY) { resolve(); return; }
  auth.onAuthStateChanged((u) => {
    if (u && !u.isAnonymous && !adminThisVisit) auth.signOut(); // admins type their password every visit
    else if (u) resolve();
    else auth.signInAnonymously().catch((e) => { console.error("[preplist] anonymous sign-in failed", e); resolve(); });
  });
});
if (FIREBASE_READY) {
  const F = firebase.firestore;
  const gate = (proto, name) => {
    if (!proto || !proto[name]) return;
    const orig = proto[name];
    proto[name] = function (...args) { return sessionPromise.then(() => orig.apply(this, args)); };
  };
  gate(F.CollectionReference && F.CollectionReference.prototype, "add");
  ["set", "update", "delete"].forEach((n) => gate(F.DocumentReference && F.DocumentReference.prototype, n));
  gate(F.WriteBatch && F.WriteBatch.prototype, "commit");
}

// Silently sign every visitor in "anonymously" — no fields, no prompt,
// nothing shown on screen. This exists purely so Firestore's rules can
// require request.auth != null instead of being wide open to anyone on
// the internet, while the app itself still has no login of any kind.
function useAnonymousSession() {
  const [ready, setReady] = useState(false);
  useEffect(() => { let live = true; sessionPromise.then(() => { if (live) setReady(true); }); return () => { live = false; }; }, []);
  return ready;
}

// Global toast for write failures — every db write surfaces a real,
// visible error instead of silently doing nothing (the previous bug).
const ToastContext = createContext(() => {});
function useToast() { return useContext(ToastContext); }
function friendlyDbError(e) {
  if (e && e.code === "permission-denied") return "The database refused that — the site's Firebase setup may need a step finished (ask whoever set it up).";
  if (e && e.code === "resource-exhausted") return "The site is very busy right now (its free daily limit was reached) — please try again later.";
  if (e && e.code === "unavailable") return "Couldn't reach the database — check your connection and try again.";
  return "Something went wrong saving that — try again.";
}
function Toast({ toast, onClose }) {
  if (!toast) return null;
  const isError = toast.kind === "error";
  const isInfo = toast.kind === "info";
  return (
    <div className="pp-pop" style={{
      position: "fixed", left: "50%", transform: "translateX(-50%)", bottom: 22, zIndex: 80,
      maxWidth: 420, background: isError ? "#F6DEDE" : isInfo ? "#E8E3D0" : "#DCEFD9", color: isError ? "#6E2A2A" : isInfo ? "#2C3F57" : "#254D22",
      border: `1.5px solid ${isError ? "#8A3434" : isInfo ? "#778D7A" : "#33662F"}`, borderRadius: 10, padding: "12px 14px",
      display: "flex", alignItems: "flex-start", gap: 10, fontSize: 13.5, lineHeight: 1.45, boxShadow: "0 6px 20px rgba(0,0,0,0.18)"
    }}>
      <span style={{ flex: 1 }}>{toast.text}</span>
      {toast.action && <button onClick={() => { toast.action.onClick(); onClose(); }} style={{ background: "none", border: "1.5px solid currentColor", borderRadius: 6, cursor: "pointer", color: "inherit", padding: "2px 10px", fontWeight: 700, fontSize: 13, flexShrink: 0 }}>{toast.action.label}</button>}
      <button onClick={onClose} aria-label="Dismiss" style={{ background: "none", border: "none", cursor: "pointer", color: "inherit", padding: 0, flexShrink: 0 }}><X size={14} /></button>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Icons — small hand-drawn set (24x24, stroke-based)                     */
/* ---------------------------------------------------------------------- */

const ICON_PATHS = {
  sun: <><circle cx="12" cy="12" r="4"/><line x1="12" y1="1.5" x2="12" y2="4.2"/><line x1="12" y1="19.8" x2="12" y2="22.5"/><line x1="1.5" y1="12" x2="4.2" y2="12"/><line x1="19.8" y1="12" x2="22.5" y2="12"/><line x1="4.6" y1="4.6" x2="6.5" y2="6.5"/><line x1="17.5" y1="17.5" x2="19.4" y2="19.4"/><line x1="4.6" y1="19.4" x2="6.5" y2="17.5"/><line x1="17.5" y1="6.5" x2="19.4" y2="4.6"/></>,
  moon: <path d="M20.5 14.8A8.5 8.5 0 1 1 9.7 4a7 7 0 0 0 10.8 10.8Z"/>,
  plus: <><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></>,
  x: <><line x1="5.5" y1="5.5" x2="18.5" y2="18.5"/><line x1="18.5" y1="5.5" x2="5.5" y2="18.5"/></>,
  search: <><circle cx="11" cy="11" r="6.5"/><line x1="20" y1="20" x2="15.3" y2="15.3"/></>,
  check: <polyline points="4.5,13 9.5,18 19.5,6.5"/>,
  star: <polygon points="12,2.8 14.7,9.1 21.6,9.6 16.3,14 18.1,20.7 12,17 5.9,20.7 7.7,14 2.4,9.6 9.3,9.1"/>,
  upload: <><line x1="12" y1="4" x2="12" y2="15.5"/><polyline points="7,9.2 12,4 17,9.2"/><path d="M4.5 16v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3"/></>,
  flag: <><line x1="5" y1="3" x2="5" y2="21"/><path d="M5 4.2h12l-2.7 4L17 12.2H5Z"/></>,
  user: <><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.6 3.6-7 8-7s8 2.4 8 7"/></>,
  logout: <><path d="M9.5 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3.5"/><polyline points="14,8 19,12 14,16"/><line x1="19" y1="12" x2="8.5" y2="12"/></>,
  messagesquare: <><rect x="3" y="4.2" width="18" height="12" rx="2.2"/><path d="M8.5 16.2l-2.3 3.4v-3.4"/></>,
  image: <><rect x="3" y="4.2" width="18" height="15.6" rx="2"/><circle cx="8.7" cy="9.6" r="1.7"/><path d="M4 18l5.2-5 4 3.8 3-2.8L20 18"/></>,
  bookopen: <><path d="M12 6.5c-2-1.6-5.2-2.1-8.3-1.1v13c3.1-1 6.3-.5 8.3 1.1 2-1.6 5.2-2.1 8.3-1.1v-13c-3.1-1-6.3-.5-8.3 1.1Z"/><line x1="12" y1="6.5" x2="12" y2="19.5"/></>,
  video: <><rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16.5 10l4.5-3v10l-4.5-3Z"/></>,
  loader2: <><circle cx="12" cy="12" r="9" opacity="0.25"/><path d="M21 12a9 9 0 0 0-9-9"/></>,
  filetext: <><path d="M6 2.3h8.5L19.5 7v14.7H6Z"/><line x1="9" y1="13.2" x2="15" y2="13.2"/><line x1="9" y1="17" x2="15" y2="17"/><line x1="9" y1="9.4" x2="11.5" y2="9.4"/></>,
  folder: <><path d="M3 7.2V5.4a1.8 1.8 0 0 1 1.8-1.8h4.1l2 2.1h7.3a1.8 1.8 0 0 1 1.8 1.8v12a1.8 1.8 0 0 1-1.8 1.8H4.8A1.8 1.8 0 0 1 3 19.3Z"/><path d="M3 9.6h18"/></>,
  download: <><line x1="12" y1="4" x2="12" y2="15.5"/><polyline points="7,10.8 12,15.8 17,10.8"/><path d="M4.5 16v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3"/></>,
  pencil: <><path d="M4 20l0.8-4.2L15.4 5.2l3.4 3.4L8.2 19Z"/><line x1="14" y1="6.6" x2="17.4" y2="10"/></>,
  sparkles: <><path d="M12 3.2l1.5 4.3 4.3 1.5-4.3 1.5-1.5 4.3-1.5-4.3-4.3-1.5 4.3-1.5Z"/><path d="M19 14.5l0.8 2.1 2.1 0.8-2.1 0.8-0.8 2.1-0.8-2.1-2.1-0.8 2.1-0.8Z"/></>,
  graduationcap: <><path d="M2 9.2 12 5l10 4.2-10 4.2Z"/><path d="M6.3 11.2v5c0 1.7 2.9 3 5.7 3s5.7-1.3 5.7-3v-5"/><path d="M20.5 10v5.4"/></>,
  listchecks: <><polyline points="3,6 4.4,7.4 6.8,5"/><line x1="9.8" y1="6" x2="20.5" y2="6"/><polyline points="3,12 4.4,13.4 6.8,11"/><line x1="9.8" y1="12" x2="20.5" y2="12"/><polyline points="3,18 4.4,19.4 6.8,17"/><line x1="9.8" y1="18" x2="20.5" y2="18"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><polyline points="12,7 12,12.3 15.8,14.3"/></>,
  briefcase: <><rect x="3" y="7.2" width="18" height="12.6" rx="2"/><path d="M8.2 7.2V5.4a2 2 0 0 1 2-2h3.6a2 2 0 0 1 2 2v1.8"/></>,
  shieldcheck: <><path d="M12 2.3l7.7 2.8v5.8c0 5-3.3 8.4-7.7 10.8-4.4-2.4-7.7-5.8-7.7-10.8V5.1Z"/><polyline points="8.7,12 10.8,14.1 15.3,9.6"/></>,
  layoutgrid: <><rect x="3" y="3" width="8" height="8" rx="1.6"/><rect x="13" y="3" width="8" height="8" rx="1.6"/><rect x="3" y="13" width="8" height="8" rx="1.6"/><rect x="13" y="13" width="8" height="8" rx="1.6"/></>,
  chevronright: <polyline points="9,5 16,12 9,19"/>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="8" y1="3" x2="8" y2="7"/><line x1="16" y1="3" x2="16" y2="7"/></>,
  users: <><circle cx="8.8" cy="8.3" r="3.1"/><path d="M3 19.8c0-3.4 2.6-5.3 5.8-5.3s5.8 1.9 5.8 5.3"/><circle cx="17" cy="9.2" r="2.5"/><path d="M14.6 14.4c2.5 0.4 4.1 2 4.4 5.1"/></>,
  megaphone: <><path d="M3 10.2v4.2h2.9l8.6 3.8V6.4Z"/><path d="M17.5 9a3.1 3.1 0 0 1 0 6.2"/></>,
  camera: <><path d="M4 8h3l1.4-1.9h7.2L17 8h3a1 1 0 0 1 1 1v10.2a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13.3" r="3.4"/></>,
  bookmark: <path d="M6.5 3.5h11a1 1 0 0 1 1 1V21l-6.5-4.2L5.5 21V4.5a1 1 0 0 1 1-1Z"/>,
  trash: <><path d="M3.5 6h17"/><path d="M18.5 6v13.5a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2V6"/><path d="M8.5 6V4.5a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2V6"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></>,
  helpcircle: <><circle cx="12" cy="12" r="9"/><path d="M9.4 9.3a2.7 2.7 0 0 1 5.2.9c0 1.8-2.6 2.2-2.6 4"/><line x1="12" y1="17.2" x2="12" y2="17.3"/></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2"/><polyline points="3.5,7 12,13 20.5,7"/></>,
  link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></>
};

function Icon({ name, size = 16, style, className, fill = "none", stroke = "currentColor", strokeWidth = 1.9, ...rest }) {
  const body = ICON_PATHS[name];
  if (!body) return null;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke={stroke} strokeWidth={strokeWidth}
      strokeLinecap="round" strokeLinejoin="round" style={style} className={className} {...rest}>
      {body}
    </svg>
  );
}
const makeIcon = (name) => (props) => <Icon name={name} {...props} />;
const Sun = makeIcon("sun"), Moon = makeIcon("moon"), Plus = makeIcon("plus"), X = makeIcon("x"),
  Search = makeIcon("search"), Check = makeIcon("check"), Star = makeIcon("star"), Upload = makeIcon("upload"),
  Flag = makeIcon("flag"), User = makeIcon("user"), LogOut = makeIcon("logout"), MessageSquare = makeIcon("messagesquare"),
  ImageIcon = makeIcon("image"), BookOpen = makeIcon("bookopen"), VideoIcon = makeIcon("video"), Loader2 = makeIcon("loader2"),
  FileText = makeIcon("filetext"), Pencil = makeIcon("pencil"), Sparkles = makeIcon("sparkles"),
  GraduationCap = makeIcon("graduationcap"), ListChecks = makeIcon("listchecks"), Clock = makeIcon("clock"),
  Briefcase = makeIcon("briefcase"), ShieldCheck = makeIcon("shieldcheck"), LayoutGrid = makeIcon("layoutgrid"),
  ChevronRight = makeIcon("chevronright"), Calendar = makeIcon("calendar"), Users = makeIcon("users"),
  Megaphone = makeIcon("megaphone"), Camera = makeIcon("camera"), Bookmark = makeIcon("bookmark"),
  Trash = makeIcon("trash"), HelpCircle = makeIcon("helpcircle"), LinkIcon = makeIcon("link"), Mail = makeIcon("mail"),
  Folder = makeIcon("folder"), Download = makeIcon("download");

/* ---------------------------------------------------------------------- */
/* Constants                                                              */
/* ---------------------------------------------------------------------- */

const SUBJECTS = [
  "Math", "Science", "Statistics", "Mechanics", "Physics", "Chemistry", "Biology",
  "English", "History", "Computer Science", "Computing", "Economics", "Business", "French", "Arabic", "Islamic", "Other"
];
const ALL_GRADES = "All grades";
const GRADES = ["6th Grade", "7th Grade", "8th Grade", "9th Grade", "10th Grade", "11th Grade", "12th Grade"];

// Past Papers has its own subject list and exam-type set (Cambridge-style),
// separate from the general SUBJECTS used by Notes/Videos.
const PAPER_SUBJECTS = [
  "Math", "Physics", "Chemistry", "Biology", "English", "History",
  "Computer Science", "Economics", "Business", "French", "Arabic", "Mandarin Chinese"
];
const EXAM_TYPES = ["IGCSE", "AS Level", "A Level", "SAT", "AP", "IB Diploma"];
const IB_SUBJECTS = [
  "Mathematics: Analysis and Approaches", "Mathematics: Applications and Interpretation", "Physics", "Chemistry", "Biology",
  "English A: Language and Literature", "English A: Literature", "History", "Economics", "Business Management",
  "Computer Science", "Psychology", "Geography", "French B", "Arabic A", "Arabic B", "Chinese B", "Theory of Knowledge"
];
const SAT_SECTIONS = ["Reading and Writing", "Math"];
const AP_COURSES = [
  "2-D Art and Design", "3-D Art and Design", "African American Studies", "Art History", "Biology",
  "Business with Personal Finance", "Calculus AB", "Calculus BC", "Chemistry", "Chinese Language and Culture",
  "Comparative Government and Politics", "Computer Science A", "Computer Science Principles", "Cybersecurity",
  "Drawing", "English Language and Composition", "English Literature and Composition", "Environmental Science",
  "European History", "French Language and Culture", "German Language and Culture", "Human Geography",
  "Italian Language and Culture", "Japanese Language and Culture", "Latin", "Macroeconomics", "Microeconomics",
  "Music Theory", "Physics 1", "Physics 2", "Physics C: Electricity and Magnetism", "Physics C: Mechanics",
  "Precalculus", "Psychology", "Research", "Seminar", "Spanish Language and Culture", "Spanish Literature and Culture",
  "Statistics", "United States Government and Politics", "United States History", "World History: Modern"
];
function subjectsFor(board, examType) {
  if (examType === "IB Diploma" || (!examType && board === "IB")) return IB_SUBJECTS;
  if (examType === "SAT") return SAT_SECTIONS;
  if (examType === "AP") return AP_COURSES;
  if (examType) return PAPER_SUBJECTS;
  if (board === "College Board") return Array.from(new Set([...SAT_SECTIONS, ...AP_COURSES]));
  if (board) return PAPER_SUBJECTS;
  return Array.from(new Set([...PAPER_SUBJECTS, ...SAT_SECTIONS, ...AP_COURSES, ...IB_SUBJECTS]));
}

// Admins are real Google accounts. The list of allowed admin emails lives in Firestore
// (collection "admins", one document per user ID) and is enforced by firestore.rules, so
// nothing in this file can be used to become an admin.
// Looks the signed-in Google account up on the admin list. Refreshes the sign-in token first and retries, because the
// database can briefly still be using the previous (anonymous) sign-in right after a new one.
async function adminStatus() {
  const u = auth && auth.currentUser;
  if (!u || u.isAnonymous) return { ok: false, why: "none" };
  for (let i = 0; i < 3; i++) {
    try {
      await u.getIdToken(true);
      await db.collection("adminCheck").doc("ping").get({ source: "server" }); // readable only by admins (firestore.rules)
      return { ok: true };
    } catch (e) {
      if (e && e.code === "permission-denied" && i === 2) return { ok: false, why: "denied" };
      if (i === 2) return { ok: false, why: "error" };
      await new Promise((r) => setTimeout(r, 600));
    }
  }
  return { ok: false, why: "error" };
}
async function checkAdmin() { return (await adminStatus()).ok; }
// Admins type a plain username; Firebase wants an email-shaped id, so a username keeps only its letters and numbers and gets a private suffix.
function adminLoginId(name) { const n = name.trim().toLowerCase(); return n.includes("@") ? n : n.replace(/[^a-z0-9]/g, "") + "@admins.preplist.app"; }
async function signInAsAdmin(username, password) {
  adminThisVisit = true;
  try { await auth.signInWithEmailAndPassword(adminLoginId(username), password); }
  catch (e) { adminThisVisit = false; throw e; }
  const st = await adminStatus();
  if (st.ok) return { ok: true };
  adminThisVisit = false;
  await auth.signOut();
  return { ok: false, why: st.why };
}

/* ---------------------------------------------------------------------- */
/* Firestore + local-storage helpers                                      */
/* ---------------------------------------------------------------------- */

function useCollection(path, opts, enabled = true) {
  const [docs, setDocs] = useState([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    if (!db || !path) { setDocs([]); setReady(true); return; }
    setReady(false);
    let query = db.collection(path);
    if (opts && opts.orderBy) query = query.orderBy(opts.orderBy, opts.dir || "desc");
    const unsub = query.onSnapshot(
      (snap) => { setDocs(snap.docs.map((d) => ({ id: d.id, ...d.data() }))); setReady(true); },
      (err) => { console.error("[preplist]", path, err); setReady(true); }
    );
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, enabled, opts && opts.orderBy, opts && opts.dir]);
  return [docs, ready];
}

function readLocal(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw != null ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}
function useLocalState(key, fallback) {
  const [value, setValue] = useState(() => readLocal(key, fallback));
  const update = useCallback((updater) => {
    setValue((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      try {
        if (next === null || next === undefined) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify(next));
      } catch { /* best-effort */ }
      return next;
    });
  }, [key]);
  return [value, update];
}

// Big files (PDFs, scanned notes) live in their own "files" documents and are
// fetched only when someone opens them, so listing a collection stays light.
const fileCache = new Map();
const pendingUploads = [];
async function saveFile(dataUrl) {
  // Queue the upload and carry on; the write finishes in the background.
  const ref = db.collection("files").doc();
  fileCache.set(ref.id, dataUrl);
  const done = ref.set({ data: dataUrl, createdAt: Date.now() });
  done.catch(() => {});
  pendingUploads.push(done);
  return ref.id;
}
function useFileData(inline, fileId, enabled = true) {
  const [data, setData] = useState(inline || (fileId && fileCache.get(fileId)) || null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (inline) { setData(inline); return; }
    if (!fileId || !enabled) return;
    if (fileCache.has(fileId)) { setData(fileCache.get(fileId)); return; }
    let live = true;
    db.collection("files").doc(fileId).get().then((d) => {
      const v = d.exists ? d.data().data : null;
      if (v) fileCache.set(fileId, v);
      if (live) { setData(v); setFailed(!v); }
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [inline, fileId, enabled]);
  return [data, failed];
}

// Files tab: metadata lives in "libraryFiles" and the bytes are split into
// small "libraryFileChunks" documents, so a 25 MB upload stays under
// Firestore's 1 MiB per-document limit and is only fetched when opened.
const LIBRARY_CHUNK_BYTES = 512 * 1024;
const MAX_LIBRARY_FILE_BYTES = 25 * 1024 * 1024;
const MAX_TEXT_PREVIEW_BYTES = 2 * 1024 * 1024;

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB"];
  let v = n / 1024, i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v >= 10 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}
function libraryChunkId(fileId, index) { return `${fileId}__${index}`; }
function guessMimeType(file) {
  if (file && file.type) return file.type;
  const ext = String((file && file.name) || "").split(".").pop().toLowerCase();
  const types = {
    pdf: "application/pdf", txt: "text/plain", csv: "text/csv", md: "text/markdown", json: "application/json",
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml",
    doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    zip: "application/zip"
  };
  return types[ext] || "application/octet-stream";
}
function readBlobChunkBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || "");
      const comma = raw.indexOf(",");
      resolve(comma >= 0 ? raw.slice(comma + 1) : "");
    };
    reader.onerror = () => reject(reader.error || new Error("read-failed"));
    reader.readAsDataURL(blob);
  });
}
const libraryBlobCache = new Map();
async function fetchLibraryFileBlob(meta) {
  const cached = libraryBlobCache.get(meta.id);
  if (cached) {
    libraryBlobCache.delete(meta.id);
    libraryBlobCache.set(meta.id, cached);
    return cached;
  }
  const pending = (async () => {
    const count = Math.min(100, Math.max(1, Number(meta.chunkCount) || 1));
    const snaps = await Promise.all(Array.from({ length: count }, (_, i) =>
      db.collection("libraryFileChunks").doc(libraryChunkId(meta.id, i)).get()
    ));
    const parts = snaps.map((snap) => {
      if (!snap.exists) throw new Error("missing-file-chunk");
      const bin = atob(snap.data().data || "");
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes;
    });
    return new Blob(parts, { type: meta.mimeType || "application/octet-stream" });
  })();
  libraryBlobCache.set(meta.id, pending);
  try {
    const blob = await pending;
    while (libraryBlobCache.size > 3) {
      const oldest = libraryBlobCache.keys().next().value;
      if (oldest === meta.id) break;
      libraryBlobCache.delete(oldest);
    }
    libraryBlobCache.set(meta.id, blob);
    return blob;
  } catch (e) {
    libraryBlobCache.delete(meta.id);
    throw e;
  }
}

// Keeps note photos sharp: start big and high quality, and only step down if the
// result would be too large for one Firestore document (1 MiB).
const PHOTO_STEPS = [[1700, 0.82], [1500, 0.78], [1300, 0.72], [1100, 0.68], [900, 0.64]];
const PHOTO_MAX_CHARS = 920000;
function loadImageFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("bad image")); };
    img.src = url;
  });
}
function drawScaled(img, maxW, quality) {
  const scale = Math.min(1, maxW / img.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", quality);
}
async function resizeImageAdaptive(file) {
  const { img, url } = await loadImageFile(file);
  try {
    let out = "";
    for (const [w, q] of PHOTO_STEPS) {
      out = drawScaled(img, w, q);
      if (out.length <= PHOTO_MAX_CHARS) break;
    }
    return out;
  } finally { URL.revokeObjectURL(url); }
}
function makeThumb(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(drawScaled(img, 400, 0.62));
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function resizeImageToDataUrl(file, maxW = 900, quality = 0.68) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width);
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/* ---------------------------------------------------------------------- */
/* Utilities                                                              */
/* ---------------------------------------------------------------------- */

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
function hashStr(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) { h = (h << 5) - h + str.charCodeAt(i); h |= 0; }
  return Math.abs(h);
}
const SUBJECT_PALETTE = [
  { bg: "#FDE7D6", fg: "#8A4A16" }, { bg: "#D9E8F5", fg: "#2A5578" }, { bg: "#DCEFD9", fg: "#33662F" },
  { bg: "#EBDFF6", fg: "#5B3A82" }, { bg: "#F6DEDE", fg: "#8A3434" }, { bg: "#F5EBC2", fg: "#7A611A" },
  { bg: "#D8F0E9", fg: "#286654" }, { bg: "#E7E1D6", fg: "#5B5340" }
];
function subjectColor(subject) {
  if (!subject) return SUBJECT_PALETTE[7];
  if (subject.trim().toLowerCase() === "chemistry") return { bg: "#F8DCE8", fg: "#8A2F5C" };
  return SUBJECT_PALETTE[hashStr(subject.trim().toLowerCase()) % SUBJECT_PALETTE.length];
}
function cardTilt(id) { const h = hashStr(id); return (h % 26) / 10 - 1.3; }
function timeAgo(ts) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(ts).toLocaleDateString();
}
function extractYouTubeId(url) {
  if (!url) return null;
  const patterns = [
    /(?:youtube\.com\/watch\?v=)([\w-]{11})/, /(?:youtu\.be\/)([\w-]{11})/,
    /(?:youtube\.com\/embed\/)([\w-]{11})/, /(?:youtube\.com\/shorts\/)([\w-]{11})/
  ];
  for (const p of patterns) { const m = url.match(p); if (m) return m[1]; }
  return null;
}
/* Academic year: the school year runs Aug-Jul, so Dec 2026 is "2026-27". */
function currentAcademicYear(d = new Date()) { const y = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-${String(y + 1).slice(2)}`; }
function academicYearOptions() { const y = Number(currentAcademicYear().slice(0, 4)); return [y + 1, y, y - 1, y - 2, y - 3, y - 4].map((n) => `${n}-${String(n + 1).slice(2)}`); }
function lastUploadYear() { const v = readLocal("preplist:uploadYear", ""); return typeof v === "string" && /^\d{4}-\d{2}$/.test(v) ? v : currentAcademicYear(); }
function rememberUploadYear(v) { try { localStorage.setItem("preplist:uploadYear", JSON.stringify(v)); } catch { /* best-effort */ } }

/* Cheap autofill for admins: guess subject / grade / year / a tidy title from a file name or video title. Only a hint. */
const SUBJECT_HINTS = [
  ["Computer Science", /computer\s*sci|\bcs\b/i], ["Computing", /\bcomputing\b|\bcoding\b|\bprogramming\b|\bpython\b/i],
  ["Statistics", /statistic|\bstats?\b|probability/i], ["Mechanics", /mechanic|kinematic|\bsuvat\b/i],
  ["Math", /\bmaths?\b|mathematic|algebra|calculus|geometry|trigonom|integrat|differentiat|fraction/i],
  ["Physics", /physic|thermodynam|\boptics\b|magnet/i], ["Chemistry", /chem|periodic table|stoichiom/i],
  ["Biology", /biolog|\bcells?\b|genetic|\bdna\b|photosynth|ecosystem/i], ["Science", /\bscience\b/i],
  ["English", /english|grammar|literature|shakespeare|poetry/i], ["History", /histor/i],
  ["Economics", /econom/i], ["Business", /business|accounting/i], ["French", /french/i],
  ["Arabic", /arabic/i], ["Islamic", /islam|quran|tajweed|hadith/i]
];
function guessMeta(text) {
  const t = String(text || "");
  const out = { subject: "", grade: "", year: "" };
  const hit = SUBJECT_HINTS.find(([, re]) => re.test(t));
  if (hit) out.subject = hit[0];
  const m = t.match(/(?:\bgrade|\bgr|\bg|\byear|\by)[\s._-]*(\d{1,2})(?!\d)/i) || t.match(/\b(\d{1,2})(?:st|nd|rd|th)(?![a-z])/i);
  const n = m ? Number(m[1]) : 0;
  if (n >= 6 && n <= 12) out.grade = `${n}th Grade`;
  const y = t.match(/\b(20\d\d)\s*[-/_]\s*(?:20)?(\d\d)\b/);
  if (y && Number(y[2]) === (Number(y[1]) + 1) % 100) out.year = `${y[1]}-${y[2]}`;
  return out;
}
function titleFromFileName(name) { return String(name || "").replace(/\.[A-Za-z0-9]{1,6}$/, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 100); }

function isStaffRole(role) { return role === "admin"; }
function hasElevatedAccess(user) { return isStaffRole(user?.role); }
function canLeadDepartment(user) { return user?.role === "admin"; }
function roleLabel(role) { return role === "admin" ? "Admin" : "Student"; }

/* ---------------------------------------------------------------------- */
/* Global styles                                                          */
/* ---------------------------------------------------------------------- */

function GlobalStyle() {
  return (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Fraunces:wght@600;700&display=swap');
      .pp-root {
        --bg-light: #F5F3E6; --surface-light: #FFFFFF; --accent-light: #415A77; --field-light: #FBFAF4;
        --text-light: #0D1B2A; --muted-light: #5B6B7C; --border-light: #E4DEC8;
        --sage-light: #778D7A; --sage-ink-light: #4F6B54; --accent-fg-light: #F4F1DE; --accent-ink-light: #415A77;
        --bg-dark: #17181B; --surface-dark: #212327; --accent-dark: #4F6D8F; --field-dark: #0D1B2A;
        --text-dark: #F4F1DE; --muted-dark: #9AA8B8; --border-dark: #32353B;
        --sage-dark: #8FAA93; --sage-ink-dark: #A3BFA7; --accent-fg-dark: #F4F1DE; --accent-ink-dark: #8FA9C6;
      }
      .pp-root[data-theme='light'] {
        --bg: var(--bg-light); --surface: var(--surface-light); --accent: var(--accent-light); --field: var(--field-light);
        --text: var(--text-light); --muted: var(--muted-light); --border: var(--border-light);
        --accent-fg: var(--accent-fg-light); --accent-ink: var(--accent-ink-light); --sage: var(--sage-light); --sage-ink: var(--sage-ink-light);
      }
      .pp-root[data-theme='dark'] {
        --bg: var(--bg-dark); --surface: var(--surface-dark); --accent: var(--accent-dark); --field: var(--field-dark);
        --text: var(--text-dark); --muted: var(--muted-dark); --border: var(--border-dark);
        --accent-fg: var(--accent-fg-dark); --accent-ink: var(--accent-ink-dark); --sage: var(--sage-dark); --sage-ink: var(--sage-ink-dark);
      }
      .pp-root {
        background: var(--bg); color: var(--text); font-family: 'Plus Jakarta Sans', -apple-system, system-ui, sans-serif;
        min-height: 100%; transition: background 0.25s ease, color 0.25s ease;
      }
      .pp-serif { font-family: 'Fraunces', Georgia, 'Times New Roman', serif; letter-spacing: -0.01em; }
      .pp-root *:focus-visible { outline: 2.5px solid var(--accent); outline-offset: 2px; border-radius: 4px; }
      .pp-card { background: var(--surface); border: 1px solid var(--border); position: relative; border-radius: 16px !important; box-shadow: 0 1px 2px rgba(13,27,42,0.04), 0 4px 14px rgba(13,27,42,0.04); transition: transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease; }
      .pp-root[data-theme='dark'] .pp-card { box-shadow: none; }
      .pp-card[role='button']:hover { transform: translateY(-2px); box-shadow: 0 2px 4px rgba(13,27,42,0.06), 0 10px 24px rgba(13,27,42,0.08); border-color: color-mix(in srgb, var(--accent) 35%, var(--border)); }
      .pp-root[data-theme='dark'] .pp-card[role='button']:hover { box-shadow: 0 10px 24px rgba(0,0,0,0.35); }
      .pp-index-card { border-radius: 20px !important; }
      .pp-tape { display: none; }
      .pp-cover-btn { background: rgba(255,255,255,0.6); color: inherit; border: none; border-radius: 999px; width: 28px; height: 28px; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; transition: background 0.15s ease, transform 0.12s ease; }
      .pp-cover-btn:hover { background: rgba(255,255,255,0.9); }
      .pp-cover-btn:active { transform: scale(0.94); }
      .pp-btn { font-family: 'Plus Jakarta Sans', -apple-system, system-ui, sans-serif; font-weight: 600; border-radius: 10px !important; letter-spacing: -0.005em;
        transition: transform 0.12s ease, background 0.15s ease, box-shadow 0.15s ease; cursor: pointer; }
      .pp-btn:active { transform: translateY(1px); }
      .pp-btn:disabled { cursor: default; opacity: 0.6; }
      .pp-btn-primary { background: var(--accent); color: var(--accent-fg); border: 1px solid transparent; box-shadow: 0 1px 2px rgba(13,27,42,0.18); }
      .pp-btn-primary:hover { filter: brightness(1.04); }
      .pp-btn-ghost { background: transparent; color: var(--text); border: 1px solid var(--border); }
      .pp-btn-ghost:hover { background: var(--surface); }
      .pp-input, .pp-select { background: var(--field); border: 1px solid var(--border); color: var(--text); border-radius: 10px !important; font-family: 'Plus Jakarta Sans', -apple-system, system-ui, sans-serif; }
      .pp-input:focus, .pp-select:focus { outline: none; border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent); }
      .pp-input::placeholder { color: var(--muted); }
      .pp-tab { font-family: 'Plus Jakarta Sans', -apple-system, system-ui, sans-serif; font-weight: 600; color: var(--muted); border-radius: 999px; cursor: pointer; white-space: nowrap; transition: background 0.15s ease, color 0.15s ease; padding: 7px 13px !important; }
      .pp-tab:hover { color: var(--text); background: color-mix(in srgb, var(--accent) 8%, transparent); }
      .pp-tab.active { color: var(--accent-fg); background: var(--accent); }
      .pp-scrollbar::-webkit-scrollbar { height: 0; width: 6px; }
      nav.pp-scrollbar { scrollbar-width: none; }
      nav.pp-nav-more { -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 44px), transparent); mask-image: linear-gradient(to right, #000 calc(100% - 44px), transparent); }
      @media (min-width: 769px) { nav.pp-nav-admin { flex-wrap: wrap !important; overflow-x: visible !important; -webkit-mask-image: none !important; mask-image: none !important; } }
      .pp-scrollbar::-webkit-scrollbar-thumb { background: var(--border); border-radius: 4px; }
      .pp-file-slot { border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; background: var(--bg); }
      .pp-search-row:hover { background: var(--bg); }
      .pp-file-input { display: block; font-family: 'Plus Jakarta Sans', -apple-system, system-ui, sans-serif; font-size: 12px; color: var(--muted); max-width: 190px; }
      .pp-file-input::file-selector-button {
        font-family: 'Plus Jakarta Sans', -apple-system, system-ui, sans-serif; font-weight: 600; font-size: 12.5px;
        padding: 6px 11px; border-radius: 7px; border: 1px solid var(--border);
        background: transparent; color: var(--text); cursor: pointer; margin-right: 8px;
        transition: background 0.15s ease;
      }
      .pp-file-input::file-selector-button:hover { background: var(--surface); }
      .pp-role-card { border: 1.5px solid var(--border); border-radius: 10px; padding: 14px; cursor: pointer; text-align: left; background: var(--bg); color: var(--text); font: inherit; appearance: none; -webkit-appearance: none; transition: border-color 0.12s ease, background 0.12s ease; }
      .pp-role-card:hover { border-color: var(--accent); }
      .pp-chip { border: 1.5px solid var(--border); border-radius: 999px; padding: 6px 13px; font-size: 13px; cursor: pointer; background: var(--bg); color: var(--text); font-family: 'Plus Jakarta Sans', -apple-system, system-ui, sans-serif; font-weight: 600; }
      .pp-chip.selected { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 30%, var(--bg)); }
      @keyframes pp-stamp-in { 0% { transform: scale(2.2) rotate(-16deg); opacity: 0; } 60% { transform: scale(0.92) rotate(-8deg); opacity: 1; } 100% { transform: scale(1) rotate(-8deg); opacity: 1; } }
      .pp-stamp { animation: pp-stamp-in 0.42s cubic-bezier(.2,1.4,.4,1); }
      @keyframes pp-pop { 0% { transform: scale(0.6); opacity: 0; } 100% { transform: scale(1); opacity: 1; } }
      .pp-pop { animation: pp-pop 0.25s ease-out; }
      @keyframes pp-spin { to { transform: rotate(360deg); } }
      @media (prefers-reduced-motion: reduce) { .pp-stamp, .pp-pop, .pp-btn { animation: none !important; transition: none !important; } }

      .pp-seg { display: inline-flex; padding: 4px; gap: 2px; background: color-mix(in srgb, var(--text) 7%, transparent); border-radius: 12px; }
      .pp-seg button { border: none; background: transparent; color: var(--muted); font: inherit; font-weight: 600; font-size: 13.5px; padding: 7px 18px; border-radius: 9px; cursor: pointer; transition: background 0.15s ease, color 0.15s ease; }
      .pp-seg button[aria-selected='true'] { background: var(--surface); color: var(--text); box-shadow: 0 1px 3px rgba(13,27,42,0.14); }
      .pp-sec { padding: 20px; }
      .pp-eyebrow { font-size: 11.5px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted); }
      .pp-h { font-size: 18px; font-weight: 700; letter-spacing: -0.02em; }
      .pp-sub { font-size: 13px; color: var(--muted); line-height: 1.5; }
      .pp-field { padding: 9px 12px; font-size: 14px; }
      .pp-bar { height: 8px; border-radius: 99px; background: color-mix(in srgb, var(--text) 8%, transparent); position: relative; overflow: hidden; }
      .pp-bar > i { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 99px; background: var(--accent); transition: width 0.3s ease; }
      .pp-deck { appearance: none; -webkit-appearance: none; text-align: left; font: inherit; color: inherit; padding: 0; overflow: hidden; cursor: pointer; display: flex; flex-direction: column; width: 100%; }
      .pp-deck:hover { transform: translateY(-2px); box-shadow: 0 2px 4px rgba(13,27,42,0.06), 0 10px 24px rgba(13,27,42,0.08); border-color: color-mix(in srgb, var(--accent) 35%, var(--border)); }
      .pp-strip { display: grid; gap: 14px; margin-bottom: 16px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .pp-strip > :nth-child(3) { grid-column: 1 / -1; }
      @media (min-width: 700px) { .pp-strip { grid-template-columns: repeat(3, minmax(0, 1fr)); } .pp-strip > :nth-child(3) { grid-column: auto; order: 2; } .pp-strip > :nth-child(2) { order: 3; } }
      .pp-flame { transform-origin: 50% 92%; animation: ppFlicker 1.7s ease-in-out infinite; filter: drop-shadow(0 4px 12px rgba(255,110,20,0.6)); }
      @keyframes ppFlicker { 0%, 100% { transform: scale(1) rotate(-1.5deg); } 25% { transform: scale(1.06, 1.12) rotate(1.5deg); } 50% { transform: scale(0.97, 1.03) rotate(-1deg); } 75% { transform: scale(1.05, 1.08) rotate(2deg); } }
      @media (prefers-reduced-motion: reduce) { .pp-flame { animation: none; } }
      .pp-streak { appearance: none; -webkit-appearance: none; text-align: left; font: inherit; color: inherit; cursor: pointer; width: 100%; display: flex; flex-wrap: wrap; align-items: center; gap: 14px 16px; padding: 18px 20px; margin-bottom: 20px; }
      .pp-streak.hot { background: linear-gradient(120deg, rgba(255,138,36,0.18), rgba(255,69,58,0.08)); border-color: rgba(255,138,36,0.45); }
      .pp-streak:hover { transform: translateY(-1px); }
      .gm-in { animation: gmIn 2.2s cubic-bezier(0.25, 0.7, 0.3, 1) both; }
      .gm-out { animation: gmOut 0.85s ease-in both; }
      .gm-idle { animation: gmBreathe 3s ease-in-out infinite; transform-box: fill-box; transform-origin: 50% 100%; }
      .gm-breathe { animation: gmBreathe 3.4s ease-in-out infinite; transform-box: fill-box; transform-origin: 50% 100%; }
      .gm-jump { animation: gmJump 0.7s ease-out 2; }
      .gm-shake { animation: gmShake 0.5s ease-in-out 2; }
      .gm-nod { animation: gmJump 0.6s ease-out 1; }
      .gm-walking .gm-leg-a { animation: gmLeg 0.55s ease-in-out infinite; }
      .gm-walking .gm-leg-b { animation: gmLeg 0.55s ease-in-out infinite reverse; }
      .gm-walking .gm-arm-a { animation: gmLeg 0.55s ease-in-out infinite reverse; }
      .gm-walking .gm-arm-b { animation: gmLeg 0.55s ease-in-out infinite; }
      .gm-sweat { animation: gmDrip 1.6s ease-in infinite; }
      .gm-bubble { animation: gmPop 0.3s ease-out both; transform-origin: 20% 100%; }
      .gm-float { animation: gmFloat 1.2s ease-out both; }
      @keyframes gmIn { from { transform: translateX(-330px); } to { transform: translateX(0); } }
      @keyframes gmOut { from { transform: translateX(0); } to { transform: translateX(-340px); } }
      @keyframes gmBob { 0%, 100% { translate: 0 0; } 50% { translate: 0 -4px; } }
      @keyframes gmLeg { 0%, 100% { transform: rotate(16deg); } 50% { transform: rotate(-16deg); } }
      @keyframes gmBreathe { 0%, 100% { transform: scale(1, 1); } 50% { transform: scale(1.015, 1.03); } }
      @keyframes gmJump { 0%, 100% { translate: 0 0; } 40% { translate: 0 -18px; } }
      @keyframes gmShake { 0%, 100% { translate: 0 0; } 25% { translate: -6px 0; } 75% { translate: 6px 0; } }
      @keyframes gmDrip { 0% { translate: 0 -3px; opacity: 0; } 30% { opacity: 1; } 100% { translate: 0 10px; opacity: 0; } }
      @keyframes gmPop { from { transform: scale(0.6); opacity: 0; } to { transform: scale(1); opacity: 1; } }
      @keyframes gmFloat { from { transform: translateY(0); opacity: 1; } to { transform: translateY(-46px); opacity: 0; } }
      @media (prefers-reduced-motion: reduce) { .gm-in, .gm-out, .gm-idle, .gm-breathe, .gm-jump, .gm-shake, .gm-nod, .gm-walking .gm-leg-a, .gm-walking .gm-leg-b, .gm-walking .gm-arm-a, .gm-walking .gm-arm-b, .gm-walking, .gm-sweat, .gm-bubble, .gm-float { animation: none !important; } }
      .lab-p { animation: labBurst 1s ease-out both; }
      .lab-flash { transform-box: fill-box; transform-origin: center; animation: labFlash 0.6s ease-out both; }
      .lab-smoke { transform-box: fill-box; transform-origin: center; animation: labSmoke 1.6s ease-out both; }
      .lab-bubble { animation: labBubble 2s ease-in infinite; }
      @keyframes labBurst { 0% { transform: translate(0, 0) scale(1); opacity: 1; } 100% { transform: translate(var(--dx), var(--dy)) scale(0.2); opacity: 0; } }
      @keyframes labFlash { 0% { transform: scale(0.2); opacity: 0.95; } 100% { transform: scale(2.6); opacity: 0; } }
      @keyframes labSmoke { 0% { transform: translateY(0) scale(0.5); opacity: 0.8; } 100% { transform: translateY(-52px) scale(1.9); opacity: 0; } }
      @keyframes labBubble { 0% { transform: translateY(0); opacity: 0; } 20% { opacity: 0.9; } 100% { transform: translateY(-26px); opacity: 0; } }
      @media (prefers-reduced-motion: reduce) { .lab-p, .lab-flash, .lab-smoke, .lab-bubble { animation: none !important; } .lab-p { opacity: 0; } }
      .pp-cornell { display: grid; gap: 12px; grid-template-columns: minmax(0, 1fr) minmax(0, 2.2fr); }
      @media (max-width: 560px) { .pp-cornell { grid-template-columns: minmax(0, 1fr); } }
      .biz-line { stroke-dasharray: 420; stroke-dashoffset: 420; animation: bizDraw 1.4s ease-out forwards; }
      @keyframes bizDraw { to { stroke-dashoffset: 0; } }
      @media (prefers-reduced-motion: reduce) { .biz-line { animation: none; stroke-dashoffset: 0; } }
      .pp-home-grid { display: grid; gap: 14px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
      @media (min-width: 760px) { .pp-home-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; } }
      .pp-tile { appearance: none; -webkit-appearance: none; text-align: left; font: inherit; color: inherit; cursor: pointer; display: flex; flex-direction: column; gap: 10px; padding: 18px; min-height: 132px; width: 100%; }
      .pp-tile:hover { transform: translateY(-2px); box-shadow: 0 2px 4px rgba(13,27,42,0.06), 0 10px 24px rgba(13,27,42,0.08); border-color: color-mix(in srgb, var(--accent) 35%, var(--border)); }
      .pp-tile-ic { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; background: color-mix(in srgb, var(--accent) 12%, transparent); color: var(--accent); }
      .pp-two { display: grid; gap: 16px; grid-template-columns: minmax(0, 1fr); align-items: start; }
      @media (min-width: 800px) { .pp-two { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      .pp-grid-tools { display: grid; gap: 16px; grid-template-columns: minmax(0, 1fr); align-items: start; }
      @media (min-width: 900px) { .pp-grid-tools { grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); } }
      .pp-twoup { display: flex; gap: 10px; }
      .pp-split { display: flex; gap: 10px; }
      .katex { font-size: 1.05em; }

      @media (max-width: 480px) {
        .pp-twoup { flex-direction: column; gap: 14px; }
        .pp-split { flex-direction: column; }
        .pp-tab { font-size: 13px; padding: 7px 11px !important; }
        header nav.pp-scrollbar { gap: 4px !important; }
        .pp-modal-card { padding: 16px !important; }
        .pp-header-title { font-size: 16px !important; }
        .pp-header-row { padding: 12px 14px !important; gap: 8px !important; }
        .pp-role-pill span { display: none; }
      }
    `}</style>
  );
}

/* ---------------------------------------------------------------------- */
/* Small building blocks                                                  */
/* ---------------------------------------------------------------------- */

function Tag({ text }) {
  const c = subjectColor(text);
  return <span className="pp-serif" style={{ background: c.bg, color: c.fg, padding: "2px 10px", borderRadius: 999, fontSize: 12.5, fontWeight: 600, letterSpacing: 0.2, whiteSpace: "nowrap" }}>{text}</span>;
}
function GradeTag({ text }) {
  if (!text) return null;
  return <span style={{ background: "var(--bg)", border: "1px solid var(--border)", color: "var(--muted)", padding: "2px 9px", borderRadius: 999, fontSize: 12, fontWeight: 600, whiteSpace: "nowrap" }}>{gradeLabel(text)}</span>;
}
function YearSelect({ value, onChange, label }) {
  const opts = academicYearOptions();
  if (value && !opts.includes(value)) opts.push(value);
  return (
    <select className="pp-select" aria-label={label || "Academic year"} style={{ padding: "9px 10px", fontSize: 14, width: "100%" }} value={value || ""} onChange={(e) => onChange(e.target.value)}>
      <option value="">No year</option>
      {opts.map((y) => <option key={y} value={y}>{y}</option>)}
    </select>
  );
}
function StatusBadge({ status }) {
  if (!status || status === "approved") return null;
  if (status === "pending") return <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11.5, fontWeight: 700, color: "#8A611A", background: "#F5EBC2", padding: "2px 8px", borderRadius: 999 }}><Clock size={11} /> Pending review</span>;
  return <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11.5, fontWeight: 700, color: "#8A3434", background: "#F6DEDE", padding: "2px 8px", borderRadius: 999 }}><X size={11} /> Changes requested</span>;
}
const ROLE_ICON = { student: GraduationCap, admin: ShieldCheck };
function RoleBadge({ role, size = 28 }) {
  const RIcon = ROLE_ICON[role] || User;
  const c = subjectColor(role || "x");
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", background: c.bg, color: c.fg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      <RIcon size={size * 0.56} />
    </div>
  );
}
function EmptyState({ icon: Icon, title, body }) {
  return (
    <div style={{ textAlign: "center", padding: "56px 20px", color: "var(--muted)" }}>
      <Icon size={30} style={{ margin: "0 auto 12px", opacity: 0.6 }} />
      <div className="pp-serif" style={{ fontSize: 18, color: "var(--text)", marginBottom: 4 }}>{title}</div>
      <div style={{ fontSize: 14.5, maxWidth: 340, margin: "0 auto" }}>{body}</div>
    </div>
  );
}
function Loading({ label }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 4000); return () => clearTimeout(t); }, []);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, padding: 40, color: "var(--muted)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Loader2 size={18} style={{ animation: "pp-spin 0.9s linear infinite" }} />
        <span style={{ fontSize: 14 }}>{label}</span>
      </div>
      {slow && <span className="pp-pop" style={{ fontSize: 12.5 }}>Hang tight, your connection is being a little slow today…</span>}
    </div>
  );
}
function SubjectSelect({ value, onChange, includeAll, label }) {
  return (
    <select className="pp-select" aria-label={label || "Subject"} style={{ padding: "9px 10px", fontSize: 14, width: "100%" }} value={value} onChange={(e) => onChange(e.target.value)}>
      {includeAll ? <option value="">All subjects</option> : <option value="" disabled>Subject…</option>}
      {SUBJECTS.map((s) => <option key={s} value={s}>{s}</option>)}
    </select>
  );
}
function GradeSelect({ value, onChange, includeAll, label }) {
  return (
    <select className="pp-select" aria-label={label || "Grade"} style={{ padding: "9px 10px", fontSize: 14, width: "100%" }} value={value} onChange={(e) => onChange(e.target.value)}>
      {includeAll ? <option value="">All grades</option> : <option value="" disabled>Grade…</option>}
      {GRADES.map((g) => <option key={g} value={g}>{gradeLabel(g)}</option>)}
    </select>
  );
}
function ExamTypeSelect({ value, onChange, includeAll, label }) {
  const options = EXAM_TYPES;
  return (
    <select className="pp-select" aria-label={label || "Exam type"} style={{ padding: "9px 10px", fontSize: 14, width: "100%" }} value={value} onChange={(e) => onChange(e.target.value)}>
      {includeAll ? <option value="">All exam types</option> : <option value="" disabled>Exam type…</option>}
      {options.map((t) => <option key={t} value={t}>{t}</option>)}
    </select>
  );
}
function PaperSubjectSelect({ value, onChange, includeAll, label, board, examType }) {
  const options = subjectsFor(board, examType);
  return (
    <select className="pp-select" aria-label={label || "Subject"} style={{ padding: "9px 10px", fontSize: 14, width: "100%" }} value={value} onChange={(e) => onChange(e.target.value)}>
      {includeAll ? <option value="">All subjects</option> : <option value="" disabled>{examType === "SAT" ? "Section…" : "Subject…"}</option>}
      {options.map((s) => <option key={s} value={s}>{s}</option>)}
    </select>
  );
}
function YearFilter({ items, value, onChange }) {
  const years = useMemo(() => Array.from(new Set((items || []).map((x) => x.academicYear).filter(Boolean))).sort().reverse(), [items]);
  if (!years.length) return null;
  return (
    <select className="pp-select" aria-label="Academic year" style={{ padding: "9px 10px", fontSize: 14, width: 138 }} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">All years</option>
      {years.map((y) => <option key={y} value={y}>{y}</option>)}
    </select>
  );
}
function FilterBar({ query, setQuery, subject, setSubject, grade, setGrade, placeholder, extra, hideGrade, hideSubject, year, setYear, yearItems }) {
  return (
    <div style={{ display: "flex", gap: 10, marginBottom: 16, flexWrap: "wrap", alignItems: "flex-start" }}>
      <div style={{ position: "relative", flex: 2, minWidth: 180 }}>
        <Search size={15} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
        <input className="pp-input" style={{ width: "100%", padding: "9px 12px 9px 34px", fontSize: 14 }} placeholder={placeholder} value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {!hideSubject && <div style={{ width: 168 }}><SubjectSelect value={subject} onChange={setSubject} includeAll /></div>}
      {!hideGrade && <div style={{ width: 190 }}><GradeSelect value={grade} onChange={setGrade} includeAll /></div>}
      {setYear && <YearFilter items={yearItems} value={year || ""} onChange={setYear} />}
      {extra}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Role gate — no accounts: pick a role, Admin needs a password           */
/* ---------------------------------------------------------------------- */

const ROLE_INFO = {
  student: { label: "Student", icon: GraduationCap, desc: "Browse notes, videos, files, flashcards and past papers." },
  admin: { label: "Admin", icon: ShieldCheck, desc: "Full access — add notes, videos and files." }
};

function BookLogo({ size = 26, style }) {
  return (
    <svg viewBox="0 0 512 512" width={size} height={size} aria-hidden="true" style={{ display: "block", ...style }}>
      <path d="M256 156C196 122 106 120 46 148V408C106 382 196 386 256 418C316 386 406 382 466 408V148C406 120 316 122 256 156Z" fill="#2C3F57" stroke="#2C3F57" strokeWidth="8" strokeLinejoin="round" />
      <path d="M256 140C196 106 106 104 46 132V392C106 366 196 370 256 402C316 370 406 366 466 392V132C406 104 316 106 256 140Z" fill="#415A77" stroke="#415A77" strokeWidth="8" strokeLinejoin="round" />
      <path d="M256 160C200 132 128 130 74 152V366C128 346 200 350 256 380Z" fill="var(--bg)" />
      <path d="M256 160C312 132 384 130 438 152V366C384 346 312 350 256 380Z" fill="var(--bg)" />
      <path d="M256 160V380" stroke="#778D7A" strokeWidth="6" />
      <g stroke="#778D7A" strokeWidth="14" strokeLinecap="round" fill="none">
        <path d="M104 204Q165 194 224 212M104 250Q165 240 224 258M104 296Q165 286 224 304M104 342Q140 335 176 345" />
        <path d="M288 212Q347 194 408 204M288 258Q347 240 408 250M288 304Q347 286 408 296M288 345Q324 335 360 342" />
      </g>
      <path d="M330 150V250L350 232L370 250V142Z" fill="#C9AE7C" />
    </svg>
  );
}

const GRADE_CHOICES = [7, 8, 9, 10, 11, 12].map((n) => ({ n, value: `${n}th Grade`, label: `Grade ${n} / Year ${n + 1}` }));
const gradeLabel = (g) => (g ? g.replace(/^(\d+)\w*\s+Grade$/, (_, n) => `Grade ${n} / Year ${Number(n) + 1}`) : "");

const SURVEY_VERSION = 1;
const SURVEY_FREQUENCY_OPTIONS = [
  ["first", "First time"],
  ["rarely", "Rarely"],
  ["monthly", "A few times a month"],
  ["weekly", "A few times a week"],
  ["most", "Most days"]
];
const SURVEY_FEATURE_OPTIONS = [
  ["notes", "Notes"],
  ["videos", "Videos"],
  ["files", "Files"],
  ["papers", "Past papers"],
  ["study", "Study Hub"],
  ["tracker", "Tracker"],
  ["saved", "Saved"],
  ["none", "None yet"]
];
const SURVEY_MOST_OPTIONS = [
  ["notes", "Notes"],
  ["videos", "Videos"],
  ["files", "Files"],
  ["papers", "Past papers"],
  ["study", "Study Hub"],
  ["tracker", "Tracker"],
  ["saved", "Saved"],
  ["unsure", "Not sure yet"]
];
const SURVEY_IMPROVE_OPTIONS = [
  ["notes", "More notes"],
  ["videos", "More videos"],
  ["files", "More files"],
  ["papers", "More past papers"],
  ["search", "Better search and filters"],
  ["tools", "Better study tools"],
  ["speed", "Faster or more reliable site"],
  ["other", "Something else"]
];
const SUGGESTION_STATUS_OPTIONS = [
  ["new", "New"],
  ["reviewed", "Reviewed"],
  ["planned", "Planned"],
  ["done", "Done"]
];
const SUGGESTION_STATUS_TONE = {
  new: { bg: "#D9E8F5", fg: "#2A5578" },
  reviewed: { bg: "#F5EBC2", fg: "#7A611A" },
  planned: { bg: "#EBDFF6", fg: "#5B3A82" },
  done: { bg: "#DCEFD9", fg: "#33662F" }
};

function surveyLabel(options, value) {
  const found = options.find(([v]) => v === value);
  return found ? found[1] : (value || "—");
}
function copyText(text, notify, okText) {
  const fail = () => notify({ kind: "error", text: "Couldn't copy that. Please try again." });
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => notify({ kind: "ok", text: okText }), fail);
  else fail();
}
function downloadTextFile(filename, content, type) {
  const blob = new Blob([content], { type: type || "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function csvCell(value) {
  return `"${String(value == null ? "" : value).replace(/"/g, '""')}"`;
}

function GradeButtons({ value, onPick }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
      {GRADE_CHOICES.map((g) => (
        <button key={g.n} className="pp-role-card" onClick={() => onPick(g.value)} aria-pressed={value === g.value}
          style={{ padding: "14px 6px", textAlign: "center", fontWeight: 700, fontSize: 15, color: "var(--text)", borderColor: value === g.value ? "var(--accent)" : undefined }}>
          {g.label}
        </button>
      ))}
    </div>
  );
}

function GradeGate({ onPick, onBack, theme, setTheme }) {
  return (
    <div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, position: "relative" }}>
      <button className="pp-btn pp-btn-ghost" style={{ position: "absolute", top: 20, right: 20, padding: 8, borderRadius: 999 }} onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-label="Toggle dark mode">
        {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
      </button>
      <div className="pp-card pp-index-card" style={{ width: "100%", maxWidth: 420, padding: "34px 28px", borderRadius: 10 }}>
        <div className="pp-tape" />
        <button className="pp-btn pp-btn-ghost" style={{ padding: "5px 10px", fontSize: 12.5, marginBottom: 14 }} onClick={onBack}>← Back</button>
        <div className="pp-serif" style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>Which grade are you in?</div>
        <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 16, lineHeight: 1.5 }}>You'll only see notes and videos for your grade. We'll remember this on this device, and you can change it any time from the top of the page.</div>
        <GradeButtons value={null} onPick={onPick} />
      </div>
    </div>
  );
}

function SetupNeededScreen() {
  return (
    <div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div className="pp-card pp-index-card" style={{ width: "100%", maxWidth: 480, padding: "30px 26px", borderRadius: 10 }}>
        <div className="pp-tape" />
        <div className="pp-serif" style={{ fontSize: 20, fontWeight: 700, marginBottom: 10, textAlign: "center" }}>One setup step left</div>
        <p style={{ fontSize: 13.5, lineHeight: 1.6, color: "var(--muted)" }}>
          This site needs a free Firebase project to store questions and notes. Open{" "}
          <code>index.html</code>, find the <code>firebaseConfig</code> object near the top of the
          script, and paste in your own project's values — see <code>README.md</code> for the exact steps.
        </p>
      </div>
    </div>
  );
}

function RoleGate({ onSelectRole, theme, setTheme }) {
  const [pendingRole, setPendingRole] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState(() => { try { return localStorage.getItem("preplist:adminUser") || ""; } catch { return ""; } });
  const [password, setPassword] = useState("");

  function pick(role) {
    if (role === "student") { onSelectRole(role); return; }
    setPendingRole(role);
    setError("");
  }
  async function doSignIn() {
    if (!email.trim() || !password) { setError("Enter your username and password."); return; }
    setBusy(true); setError("");
    try {
      const r = await signInAsAdmin(email, password);
      if (r.ok) { try { localStorage.setItem("preplist:adminUser", email.trim()); } catch { /* optional */ } setPassword(""); onSelectRole(pendingRole); }
      else if (r.why === "error") setError("Couldn't check your access just now. Try again in a moment.");
      else setError("That login works, but it isn't on the admin list.");
    } catch (e) {
      const c = e && e.code;
      if (c === "auth/too-many-requests") setError("Too many tries. Wait a few minutes and try again.");
      else if (c === "auth/operation-not-allowed") setError("Password sign-in isn't switched on in Firebase yet.");
      else if (c === "auth/network-request-failed") setError("Couldn't sign in. Check your connection and try again.");
      else setError("Wrong username or password.");
    }
    setBusy(false);
  }

  return (
    <div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, position: "relative" }}>
      <button className="pp-btn pp-btn-ghost" style={{ position: "absolute", top: 20, right: 20, padding: 8, borderRadius: 999 }} onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-label="Toggle dark mode">
        {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
      </button>
      <div className="pp-card pp-index-card" style={{ width: "100%", maxWidth: 420, padding: "34px 28px", borderRadius: 10 }}>
        <div className="pp-tape" />
        <div style={{ textAlign: "center", marginBottom: 22 }}>
          <BookLogo size={72} style={{ margin: "0 auto 10px" }} />
          <div className="pp-serif" style={{ fontSize: 26, fontWeight: 700 }}>PrepList Pro</div>
          <div style={{ fontSize: 13.5, color: "var(--muted)", marginTop: 4 }}>Notes, videos, files and past papers, all in one place.</div>
        </div>

        {!pendingRole ? (
          <>
            <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 10, fontWeight: 600 }}>I am a…</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {Object.entries(ROLE_INFO).map(([key, info]) => (
                <button key={key} className="pp-role-card" onClick={() => pick(key)} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <info.icon size={20} style={{ color: "var(--accent-ink)", flexShrink: 0 }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 14.5, color: "var(--text)" }}>{info.label}</div>
                    <div style={{ fontSize: 12.5, color: "var(--muted)" }}>{info.desc}</div>
                  </div>
                  <ChevronRight size={16} style={{ color: "var(--muted)" }} />
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <button className="pp-btn pp-btn-ghost" style={{ padding: "5px 10px", fontSize: 12.5, marginBottom: 16 }} onClick={() => setPendingRole(null)}>← Back</button>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
              {React.createElement(ROLE_INFO[pendingRole].icon, { size: 17, style: { color: "var(--accent-ink)" } })}
              <span style={{ fontWeight: 700, fontSize: 15 }}>{ROLE_INFO[pendingRole].label} access</span>
            </div>
            <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 14, lineHeight: 1.5 }}>
              Each admin has their own username and password. Your username is remembered on this device, your password never is.
            </div>
            {error && <div style={{ fontSize: 12.5, color: "#8A3434", marginBottom: 10, lineHeight: 1.45 }}>{error}</div>}
            <form onSubmit={(e) => { e.preventDefault(); doSignIn(); }} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <input className="pp-input" type="text" autoCapitalize="none" autoCorrect="off" autoComplete="username" placeholder="Username" value={email} onChange={(e) => setEmail(e.target.value)} />
              <input className="pp-input" type="password" autoComplete="off" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="submit" className="pp-btn pp-btn-primary" style={{ width: "100%", padding: "10px 0", opacity: busy ? 0.6 : 1 }} disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Shared modal pieces                                                    */
/* ---------------------------------------------------------------------- */

function Modal({ title, onClose, children, wide }) {
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(20,16,10,0.45)", display: "flex", alignItems: "flex-end", justifyContent: "center", zIndex: 60 }} onClick={onClose}>
      <div className="pp-card pp-pop pp-modal-card" onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: wide ? 620 : 480, maxHeight: "92dvh", overflowY: "auto", borderRadius: "16px 16px 0 0", padding: 22 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
          <div className="pp-serif" style={{ fontSize: 19, fontWeight: 700 }}>{title}</div>
          <button className="pp-btn pp-btn-ghost" style={{ padding: 6, borderRadius: 999 }} onClick={onClose} aria-label="Close"><X size={17} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
function Field({ label, children }) {
  return (
    <div style={{ marginBottom: 14 }}>
      {label && <label style={{ display: "block", fontSize: 13, fontWeight: 600, color: "var(--muted)", marginBottom: 6 }}>{label}</label>}
      {children}
    </div>
  );
}
function TwoUp({ children }) {
  return <div className="pp-twoup">{React.Children.map(children, (c) => <div style={{ flex: 1 }}>{c}</div>)}</div>;
}

/* ---------------------------------------------------------------------- */
/* "Continue where you left off" — remembers the last note/video/paper     */
/* opened on this device (no accounts, so it's stored in localStorage).   */
/* ---------------------------------------------------------------------- */

function ContinueBanner({ title, subtitle, onClick }) {
  return (
    <button className="pp-card" onClick={onClick}
      style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", textAlign: "left", padding: "10px 14px", borderRadius: 10, marginBottom: 14, cursor: "pointer", border: "1px solid var(--accent)" }}>
      <Bookmark size={16} style={{ color: "var(--accent)", flexShrink: 0 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "var(--accent)", textTransform: "uppercase", letterSpacing: 0.3 }}>Continue where you left off</div>
        <div style={{ fontSize: 13.5, fontWeight: 600, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</div>
        {subtitle && <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 1 }}>{subtitle}</div>}
      </div>
      <ChevronRight size={15} style={{ color: "var(--muted)", flexShrink: 0 }} />
    </button>
  );
}

/* ---------------------------------------------------------------------- */
/* Math notation — type $...$ (or use the toolbar) for fractions,         */
/* integrals, square roots, etc. Rendered live via KaTeX.                 */
/* ---------------------------------------------------------------------- */

function MathText({ text }) {
  if (!text) return null;
  const parts = String(text).split(/(\$[^$]+\$)/g);
  return (
    <>
      {parts.map((part, i) => {
        if (part.length > 2 && part.startsWith("$") && part.endsWith("$") && window.katex) {
          try {
            const html = window.katex.renderToString(part.slice(1, -1), { throwOnError: false, displayMode: false });
            return <span key={i} dangerouslySetInnerHTML={{ __html: html }} />;
          } catch {
            return <span key={i}>{part}</span>;
          }
        }
        return <React.Fragment key={i}>{part}</React.Fragment>;
      })}
    </>
  );
}

const MATH_SYMBOLS = [
  { label: "π", before: "\\pi", after: "" },
  { label: "√", before: "\\sqrt{", after: "}" },
  { label: "a⁄b", before: "\\frac{", after: "}{}" },
  { label: "∫", before: "\\int", after: "" },
  { label: "±", before: "\\pm", after: "" },
  { label: "∞", before: "\\infty", after: "" },
  { label: "θ", before: "\\theta", after: "" }
];

function MathToolbar({ textareaRef, value, setValue }) {
  function insert(before, after) {
    const el = textareaRef.current;
    const start = el ? (el.selectionStart ?? value.length) : value.length;
    const end = el ? (el.selectionEnd ?? value.length) : value.length;
    const snippet = "$" + before + after + "$";
    const newValue = value.slice(0, start) + snippet + value.slice(end);
    setValue(newValue);
    const cursorPos = after ? start + 1 + before.length : start + snippet.length;
    requestAnimationFrame(() => {
      if (el) { el.focus(); el.setSelectionRange(cursorPos, cursorPos); }
    });
  }
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: 6 }}>
      {MATH_SYMBOLS.map((s) => (
        <button key={s.label} type="button" className="pp-btn pp-btn-ghost" style={{ padding: "3px 9px", fontSize: 13.5, minWidth: 30 }} title="Insert math — fills in as you type" onClick={() => insert(s.before, s.after)}>{s.label}</button>
      ))}
    </div>
  );
}

function PhotoPicker({ value, onChange, required }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function handleFile(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setFailed(false);
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      onChange(dataUrl);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {value ? (
        <div style={{ position: "relative", display: "inline-block" }}>
          <img src={value} alt="" style={{ maxHeight: 140, borderRadius: 8, border: "1px solid var(--border)" }} />
          <button type="button" className="pp-btn pp-btn-ghost" style={{ position: "absolute", top: 6, right: 6, padding: 4, borderRadius: 999, background: "var(--bg)" }} onClick={() => onChange(null)} aria-label="Remove photo"><X size={13} /></button>
        </div>
      ) : busy ? (
        <div className="pp-btn pp-btn-ghost" style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "9px 14px", fontSize: 13.5 }}>
          <Loader2 size={15} style={{ animation: "pp-spin 0.9s linear infinite" }} /> Processing…
        </div>
      ) : (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <div className="pp-file-slot">
            <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--muted)", marginBottom: 5, display: "flex", alignItems: "center", gap: 5 }}><Upload size={12} /> From files{required ? "" : " (optional)"}</div>
            <input type="file" accept="image/*" onChange={handleFile} className="pp-file-input" />
          </div>
          <div className="pp-file-slot">
            <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--muted)", marginBottom: 5, display: "flex", alignItems: "center", gap: 5 }}><Camera size={12} /> Take a photo</div>
            <input type="file" accept="image/*" capture="environment" onChange={handleFile} className="pp-file-input" />
          </div>
        </div>
      )}
      {failed && <div style={{ fontSize: 12, color: "#8A3434", marginTop: 6 }}>That image couldn't be read — try a different photo.</div>}
    </div>
  );
}

const MAX_NOTE_PHOTOS = 15;
function MultiPhotoPicker({ value, onChange, max = MAX_NOTE_PHOTOS }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(0);

  async function handleFiles(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    setBusy(true);
    setFailed(0);
    const room = max - value.length;
    const added = [];
    let bad = 0;
    for (const file of files.slice(0, Math.max(room, 0))) {
      try { added.push(await resizeImageAdaptive(file)); } catch { bad++; }
    }
    if (files.length > room) bad += files.length - Math.max(room, 0);
    setFailed(bad);
    if (added.length) onChange([...value, ...added]);
    setBusy(false);
  }
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= value.length) return; const next = [...value]; [next[i], next[j]] = [next[j], next[i]]; onChange(next); };

  return (
    <div>
      {value.length > 0 && (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
          {value.map((src, i) => (
            <div key={i} style={{ position: "relative" }}>
              <img src={src} alt={`Page ${i + 1}`} style={{ height: 96, borderRadius: 8, border: "1px solid var(--border)", display: "block" }} />
              <div style={{ position: "absolute", left: 4, bottom: 4, display: "flex", gap: 3, alignItems: "center" }}>
                <span style={{ fontSize: 11, fontWeight: 700, background: "var(--bg)", borderRadius: 999, padding: "1px 7px" }}>{i + 1}</span>
                {i > 0 && <button type="button" className="pp-btn pp-btn-ghost" style={{ padding: "0 6px", fontSize: 12, background: "var(--bg)", borderRadius: 999 }} onClick={() => move(i, -1)} aria-label="Move earlier">←</button>}
                {i < value.length - 1 && <button type="button" className="pp-btn pp-btn-ghost" style={{ padding: "0 6px", fontSize: 12, background: "var(--bg)", borderRadius: 999 }} onClick={() => move(i, 1)} aria-label="Move later">→</button>}
              </div>
              <button type="button" className="pp-btn pp-btn-ghost" style={{ position: "absolute", top: 4, right: 4, padding: 4, borderRadius: 999, background: "var(--bg)" }} onClick={() => onChange(value.filter((_, k) => k !== i))} aria-label={`Remove photo ${i + 1}`}><X size={13} /></button>
            </div>
          ))}
        </div>
      )}
      {busy ? (
        <div className="pp-btn pp-btn-ghost" style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "9px 14px", fontSize: 13.5 }}>
          <Loader2 size={15} style={{ animation: "pp-spin 0.9s linear infinite" }} /> Processing…
        </div>
      ) : value.length >= max ? (
        <div style={{ fontSize: 12.5, color: "var(--muted)" }}>That's the maximum of {MAX_NOTE_PHOTOS} photos for one note.</div>
      ) : (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <div className="pp-file-slot">
            <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--muted)", marginBottom: 5, display: "flex", alignItems: "center", gap: 5 }}><Upload size={12} /> {value.length ? "Add more" : "From files"} (pick several)</div>
            <input type="file" accept="image/*" multiple onChange={handleFiles} className="pp-file-input" aria-label="Photos" />
          </div>
          <div className="pp-file-slot">
            <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--muted)", marginBottom: 5, display: "flex", alignItems: "center", gap: 5 }}><Camera size={12} /> Take a photo</div>
            <input type="file" accept="image/*" capture="environment" onChange={handleFiles} className="pp-file-input" aria-label="Take a photo" />
          </div>
        </div>
      )}
      {failed > 0 && <div style={{ fontSize: 12, color: "#8A3434", marginTop: 6 }}>{failed} photo{failed > 1 ? "s" : ""} couldn't be added (unreadable, or over the photo limit).</div>}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Ask question / answer forms                                            */
/* ---------------------------------------------------------------------- */

/* ---------------------------------------------------------------------- */
/* Notes                                                                   */
/* ---------------------------------------------------------------------- */

function SubjectChips({ items, value, onChange }) {
  const counts = {};
  items.forEach((i) => { const k = i.subject || "Other"; counts[k] = (counts[k] || 0) + 1; });
  const subjects = Object.keys(counts).sort();
  if (subjects.length < 2) return null;
  return (
    <div className="pp-scrollbar" style={{ display: "flex", gap: 8, overflowX: "auto", margin: "-4px 0 16px", paddingBottom: 2 }}>
      <button className={`pp-chip ${value === "" ? "selected" : ""}`} style={{ flexShrink: 0 }} onClick={() => onChange("")}>All <span style={{ opacity: 0.6 }}>{items.length}</span></button>
      {subjects.map((sub) => {
        const c = subjectColor(sub);
        return (
          <button key={sub} className={`pp-chip ${value === sub ? "selected" : ""}`} style={{ flexShrink: 0, display: "inline-flex", alignItems: "center", gap: 7 }} onClick={() => onChange(value === sub ? "" : sub)}>
            <span style={{ width: 9, height: 9, borderRadius: "50%", background: c.fg, opacity: 0.75 }} />{sub} <span style={{ opacity: 0.6 }}>{counts[sub]}</span>
          </button>
        );
      })}
    </div>
  );
}
// Lays items out in a grid, with a neat heading per subject when more than one subject is showing.
function GroupedGrid({ items, subject, min = 240, gap = 14, render }) {
  const groups = {};
  items.forEach((i) => { const k = i.subject || "Other"; (groups[k] = groups[k] || []).push(i); });
  const keys = Object.keys(groups).sort();
  const grid = (list) => <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fill, minmax(${min}px, 1fr))`, gap }}>{list.map(render)}</div>;
  if (subject || keys.length < 2) return grid(items);
  return (
    <div>
      {keys.map((k) => {
        const c = subjectColor(k);
        return (
          <section key={k} style={{ marginBottom: 28 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 12 }}>
              <span style={{ width: 10, height: 10, borderRadius: 3, background: c.fg, opacity: 0.8 }} />
              <h2 className="pp-serif" style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>{k}</h2>
              <span style={{ fontSize: 12.5, color: "var(--muted)" }}>{groups[k].length}</span>
              <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
            </div>
            {grid(groups[k])}
          </section>
        );
      })}
    </div>
  );
}

function NoteCover({ subject, grade, year, pages, children }) {
  const c = subjectColor(subject);
  const initial = (subject || "?").trim().charAt(0).toUpperCase();
  return (
    <div style={{ background: c.bg, color: c.fg, position: "relative", overflow: "hidden", padding: "12px 12px 12px 14px", minHeight: 84, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
      <span aria-hidden="true" style={{ position: "absolute", right: 10, bottom: -22, fontSize: 92, fontWeight: 800, lineHeight: 1, opacity: 0.16, letterSpacing: "-0.04em", pointerEvents: "none" }}>{initial}</span>
      <span aria-hidden="true" style={{ position: "absolute", right: -18, top: -22, width: 70, height: 70, borderRadius: "50%", background: "rgba(255,255,255,0.35)", pointerEvents: "none" }} />
      <div style={{ display: "flex", alignItems: "center", gap: 6, position: "relative" }}>
        <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", flex: 1 }}>{subject}</span>
        {children}
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", position: "relative", marginTop: 14 }}>
        {grade && <span style={{ background: "rgba(255,255,255,0.6)", color: c.fg, padding: "2px 9px", borderRadius: 999, fontSize: 11.5, fontWeight: 700 }}>{gradeLabel(grade)}</span>}
        {year && <span style={{ background: "rgba(255,255,255,0.6)", color: c.fg, padding: "2px 9px", borderRadius: 999, fontSize: 11.5, fontWeight: 700 }}>{year}</span>}
        {pages > 1 && <span style={{ background: "rgba(255,255,255,0.6)", color: c.fg, padding: "2px 9px", borderRadius: 999, fontSize: 11.5, fontWeight: 700 }}>{pages} pages</span>}
      </div>
    </div>
  );
}

function NotesView({ notes, user, onAddNote, onDeleteNote, onEditNote, lastNoteId, setLastNoteId, savedNoteIds, onToggleSavedNote }) {
  const [showForm, setShowForm] = useState(false);
  const [query, setQuery] = useState("");
  const [subject, setSubject] = useState("");
  const [grade, setGrade] = useState("");
  const [year, setYear] = useState("");
  const [openId, setOpenId] = useState(null);
  const [editId, setEditId] = useState(null);
  const canUpload = hasElevatedAccess(user);

  const filtered = useMemo(() => {
    let list = notes;
    if (subject) list = list.filter((n) => n.subject === subject);
    if (grade) list = list.filter((n) => n.grade === grade);
    if (year) list = list.filter((n) => n.academicYear === year);
    if (query.trim()) { const s = query.trim().toLowerCase(); list = list.filter((n) => n.title.toLowerCase().includes(s) || n.subject.toLowerCase().includes(s)); }
    return [...list].sort((a, b) => b.createdAt - a.createdAt);
  }, [notes, query, subject, grade, year]);

  const lastNote = notes.find((n) => n.id === lastNoteId);

  return (
    <div>
      <FilterBar hideSubject hideGrade={!!user.grade} query={query} setQuery={setQuery} subject={subject} setSubject={setSubject} grade={grade} setGrade={setGrade} year={year} setYear={setYear} yearItems={notes} placeholder="Search notes…"
        extra={canUpload && <button className="pp-btn pp-btn-primary" style={{ padding: "9px 14px", fontSize: 13.5, display: "flex", alignItems: "center", gap: 6 }} onClick={() => setShowForm(true)}><Plus size={15} /> Upload note</button>} />
      <SubjectChips items={notes} value={subject} onChange={setSubject} />
      {lastNote && (
        <ContinueBanner title={lastNote.title} subtitle={lastNote.subject}
          onClick={() => document.getElementById(`note-${lastNote.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })} />
      )}
      {filtered.length === 0 ? (
        <EmptyState icon={BookOpen} title="No notes yet" body={canUpload ? "Upload the first set of notes for students to study from." : (user.grade ? `No notes for ${gradeLabel(user.grade)} yet. Check back soon.` : "Only admins can upload notes — check back soon.")} />
      ) : (
        <GroupedGrid items={filtered} subject={subject} min={250} render={(n) => {
            const isSaved = savedNoteIds.includes(n.id);
            return (
              <div key={n.id} id={`note-${n.id}`} className="pp-card" role="button" tabIndex={0}
                onClick={() => { setLastNoteId(n.id); markStudiedToday(); setOpenId(n.id); }}
                onKeyDown={(e) => { if (e.key === "Enter") { setLastNoteId(n.id); markStudiedToday(); setOpenId(n.id); } }}
                style={{ borderRadius: 16, padding: 0, overflow: "hidden", cursor: "pointer", display: "flex", flexDirection: "column", outline: n.id === lastNoteId ? "2px solid var(--accent)" : "none", outlineOffset: 2 }}>
                <NoteCover subject={n.subject} grade={n.grade} year={n.academicYear} pages={n.type === "image" ? noteFileIds(n).length : 0}>
                  {canUpload && <button className="pp-cover-btn" onClick={(e) => { e.stopPropagation(); setEditId(n.id); }} aria-label="Edit" title="Edit"><Pencil size={14} /></button>}
                  {canUpload && <button className="pp-cover-btn" onClick={(e) => { e.stopPropagation(); if (window.confirm(`Delete "${n.title}"? You can undo for a few seconds afterwards.`)) onDeleteNote(n); }} aria-label="Delete note" title="Delete note"><Trash size={14} /></button>}
                  <button className="pp-cover-btn" onClick={(e) => { e.stopPropagation(); onToggleSavedNote(n.id); }} aria-label={isSaved ? "Remove bookmark" : "Add bookmark"}>
                    <Bookmark size={14} fill={isSaved ? "var(--sage-ink)" : "none"} style={{ color: isSaved ? "var(--sage-ink)" : "inherit" }} />
                  </button>
                </NoteCover>
                <div style={{ padding: "12px 14px 14px", display: "flex", flexDirection: "column", flex: 1 }}>
                  <div className="pp-serif" style={{ fontSize: 16, fontWeight: 650, lineHeight: 1.3 }}>{n.title}</div>
                  <Desc text={n.description} />
                  {n.type === "image" ? (
                    <div style={{ marginTop: 10 }}>
                      <NoteImage note={n.thumb ? { content: n.thumb } : { ...n, fileId: noteFileIds(n)[0] }} noZoom style={{ width: "100%", height: 130, objectFit: "cover", objectPosition: "top", borderRadius: 10, border: "1px solid var(--border)", display: "block" }} />
                    </div>
                  ) : <p style={{ fontSize: 13.5, marginTop: 8, lineHeight: 1.5, color: "var(--text)", whiteSpace: "pre-wrap", overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical" }}><MathText text={n.content} /></p>}
                  <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: "auto", paddingTop: 12 }}>{roleLabel(n.authorRole)} · {timeAgo(n.createdAt)}</div>
                </div>
              </div>
            );
          }} />
      )}
      {openId && notes.find((n) => n.id === openId) && (() => { const n = notes.find((x) => x.id === openId); return <NoteViewer note={n} saved={savedNoteIds.includes(n.id)} onToggleSaved={() => onToggleSavedNote(n.id)} onEdit={canUpload ? () => { setOpenId(null); setEditId(n.id); } : null} onClose={() => setOpenId(null)} />; })()}
      {editId && notes.find((n) => n.id === editId) && (() => { const n = notes.find((x) => x.id === editId); return <EditNoteModal key={n.id} note={n} onClose={() => setEditId(null)} onSave={(v) => onEditNote(n, v)} />; })()}
      {showForm && <AddNoteModal onClose={() => setShowForm(false)} onSubmit={async (payload, onProgress) => { const ok = await onAddNote(payload, onProgress); if (ok) setShowForm(false); }} />}
    </div>
  );
}

function AddNoteModal({ onClose, onSubmit }) {
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [grade, setGrade] = useState("");
  const [year, setYear] = useState(lastUploadYear);
  const [type, setType] = useState("text");
  const [text, setText] = useState("");
  const textRef = useRef(null);
  const [images, setImages] = useState([]);
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState(null);
  const canSubmit = title.trim() && subject && grade && (type === "text" ? text.trim() : images.length > 0);

  return (
    <Modal title="Upload notes" onClose={onClose}>
      <Field label="Title"><input className="pp-input" style={{ width: "100%", padding: "9px 12px", fontSize: 14.5 }} value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => { const g = guessMeta(title); if (!subject && g.subject) setSubject(g.subject); if (!grade && g.grade) setGrade(g.grade); }} placeholder="e.g. Thermodynamics cheat sheet" /></Field>
      <TwoUp>
        <Field label="Subject"><SubjectSelect value={subject} onChange={setSubject} /></Field>
        <Field label="Grade"><GradeSelect value={grade} onChange={setGrade} /></Field>
      </TwoUp>
      <Field label="Academic year"><YearSelect value={year} onChange={setYear} /></Field>
      <DescriptionField value={description} onChange={setDescription} />
      <Field label="Format">
        <div style={{ display: "flex", gap: 8 }}>
          <button className="pp-btn pp-btn-ghost" style={{ padding: "7px 14px", fontSize: 13, background: type === "text" ? "var(--surface)" : "transparent", borderColor: type === "text" ? "var(--accent)" : "var(--border)" }} onClick={() => setType("text")}><FileText size={13} style={{ marginRight: 5, display: "inline" }} /> Text</button>
          <button className="pp-btn pp-btn-ghost" style={{ padding: "7px 14px", fontSize: 13, background: type === "image" ? "var(--surface)" : "transparent", borderColor: type === "image" ? "var(--accent)" : "var(--border)" }} onClick={() => setType("image")}><ImageIcon size={13} style={{ marginRight: 5, display: "inline" }} /> Image / scan</button>
        </div>
      </Field>
      {type === "text" ? <Field label="Notes"><MathToolbar textareaRef={textRef} value={text} setValue={setText} /><textarea ref={textRef} className="pp-input" style={{ width: "100%", padding: "9px 12px", fontSize: 14, minHeight: 110, resize: "vertical", fontFamily: "inherit" }} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste or write the notes…" /></Field>
        : <Field label="Photos or scanned pages (up to 15)"><MultiPhotoPicker value={images} onChange={setImages} /></Field>}
      <button className="pp-btn pp-btn-primary" style={{ width: "100%", padding: "10px 0", opacity: canSubmit ? 1 : 0.5 }} disabled={!canSubmit || busy}
        onClick={async () => { setBusy(true); try { rememberUploadYear(year); await onSubmit({ title: title.trim(), subject, grade, academicYear: year, description: description.trim(), type, content: type === "text" ? text.trim() : images }, (d, n) => setProg([d, n])); } finally { setBusy(false); setProg(null); } }}>
        {busy ? (prog ? `Uploading photo ${prog[0]} of ${prog[1]}… keep this open` : "Publishing… keep this open") : "Publish note"}
      </button>
    </Modal>
  );
}

/* ---------------------------------------------------------------------- */
/* Videos                                                                  */
/* ---------------------------------------------------------------------- */

function VideosView({ videos, user, onAddVideo, onDeleteVideo, onEditVideo, lastVideoId, setLastVideoId, savedVideoIds, onToggleSavedVideo }) {
  useEffect(() => {
    // A click inside the YouTube player doesn't bubble, but it does move focus into the frame.
    const h = () => setTimeout(() => { const f = document.activeElement; if (f && f.tagName === "IFRAME" && f.closest(".pp-card")) markStudiedToday(); }, 0);
    window.addEventListener("blur", h);
    return () => window.removeEventListener("blur", h);
  }, []);
  const [showForm, setShowForm] = useState(false);
  const [query, setQuery] = useState("");
  const [subject, setSubject] = useState("");
  const [grade, setGrade] = useState("");
  const [year, setYear] = useState("");
  const [editId, setEditId] = useState(null);
  const isAdmin = canLeadDepartment(user);

  const filtered = useMemo(() => {
    let list = videos;
    if (subject) list = list.filter((v) => v.subject === subject);
    if (grade) list = list.filter((v) => v.grade === grade);
    if (year) list = list.filter((v) => v.academicYear === year);
    if (query.trim()) { const s = query.trim().toLowerCase(); list = list.filter((v) => v.title.toLowerCase().includes(s) || v.subject.toLowerCase().includes(s)); }
    return [...list].sort((a, b) => b.createdAt - a.createdAt);
  }, [videos, query, subject, grade, year]);

  const lastVideo = videos.find((v) => v.id === lastVideoId);

  return (
    <div>
      <FilterBar hideSubject hideGrade={!!user.grade} query={query} setQuery={setQuery} subject={subject} setSubject={setSubject} grade={grade} setGrade={setGrade} year={year} setYear={setYear} yearItems={videos} placeholder="Search videos…"
        extra={isAdmin && <button className="pp-btn pp-btn-primary" style={{ padding: "9px 14px", fontSize: 13.5, display: "flex", alignItems: "center", gap: 6 }} onClick={() => setShowForm(true)}><Plus size={15} /> Add video</button>} />
      <SubjectChips items={videos} value={subject} onChange={setSubject} />
      {lastVideo && (
        <ContinueBanner title={lastVideo.title} subtitle={lastVideo.subject}
          onClick={() => document.getElementById(`video-${lastVideo.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })} />
      )}
      {filtered.length === 0 ? (
        <EmptyState icon={VideoIcon} title="No videos yet" body={isAdmin ? "Paste a YouTube link to add the first video." : (user.grade ? `No videos for ${gradeLabel(user.grade)} yet. Check back soon.` : "Only admins can add videos — check back soon.")} />
      ) : (
        <GroupedGrid items={filtered} subject={subject} min={280} gap={16} render={(v) => {
            const isSaved = savedVideoIds.includes(v.id);
            return (
              <div key={v.id} id={`video-${v.id}`} className="pp-card" onClick={() => setLastVideoId(v.id)}
                style={{ borderRadius: 10, overflow: "hidden", outline: v.id === lastVideoId ? "2px solid var(--accent)" : "none", outlineOffset: 2 }}>
                <div style={{ position: "relative", paddingTop: "56.25%", background: "#000" }}>
                  <iframe title={v.title} src={`https://www.youtube.com/embed/${v.youtubeId}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen />
                </div>
                <div style={{ padding: 12 }}>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", flex: 1 }}><Tag text={v.subject} /><GradeTag text={v.grade} /><GradeTag text={v.academicYear} /></div>
                    {isAdmin && <button className="pp-btn pp-btn-ghost" style={{ padding: 5, borderRadius: 999, flexShrink: 0 }} onClick={(e) => { e.stopPropagation(); setEditId(v.id); }} aria-label="Edit" title="Edit"><Pencil size={14} /></button>}
                    {isAdmin && <button className="pp-btn pp-btn-ghost" style={{ padding: 5, borderRadius: 999, flexShrink: 0 }} onClick={(e) => { e.stopPropagation(); if (window.confirm(`Delete "${v.title}"? You can undo for a few seconds afterwards.`)) onDeleteVideo(v); }} aria-label="Delete video" title="Delete video"><Trash size={14} /></button>}
                    <button className="pp-btn pp-btn-ghost" style={{ padding: 5, borderRadius: 999, flexShrink: 0 }} onClick={(e) => { e.stopPropagation(); onToggleSavedVideo(v.id); }} aria-label={isSaved ? "Remove bookmark" : "Add bookmark"}>
                      <Bookmark size={14} fill={isSaved ? "var(--sage)" : "none"} style={{ color: isSaved ? "var(--sage)" : "var(--accent)" }} />
                    </button>
                  </div>
                  <div className="pp-serif" style={{ fontSize: 14.5, fontWeight: 600, marginTop: 8 }}>{v.title}</div>
                  <Desc text={v.description} lines={3} />
                  <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 6 }}>Added by {roleLabel(v.addedByRole)} · {timeAgo(v.createdAt)}</div>
                </div>
              </div>
            );
          }} />
      )}
      {editId && videos.find((v) => v.id === editId) && (() => { const v = videos.find((x) => x.id === editId); return <EditItemModal key={v.id} heading="Edit video" item={v} onClose={() => setEditId(null)} onSave={(patch) => onEditVideo(v, patch)} />; })()}
      {showForm && <AddVideoModal onClose={() => setShowForm(false)} onSubmit={async (payload) => { const ok = await onAddVideo(payload); if (ok) setShowForm(false); }} />}
    </div>
  );
}

function AddVideoModal({ onClose, onSubmit }) {
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [grade, setGrade] = useState("");
  const [url, setUrl] = useState("");
  const [year, setYear] = useState(lastUploadYear);
  const [description, setDescription] = useState("");
  const [filled, setFilled] = useState(false);
  const videoId = extractYouTubeId(url);
  const canSubmit = title.trim() && subject && grade && videoId;

  // Fill the title (and a subject/grade guess) from the YouTube title, only into fields still empty.
  useEffect(() => {
    if (!videoId) return;
    const ctl = new AbortController();
    fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d || typeof d.title !== "string") return;
        const g = guessMeta(`${d.title} ${d.author_name || ""}`);
        setTitle((t) => t || d.title.slice(0, 100));
        if (d.author_name) setDescription((x) => x || `By ${String(d.author_name).slice(0, 100)}`);
        setSubject((x) => x || g.subject);
        setGrade((x) => x || g.grade);
        if (g.year) setYear(g.year);
        setFilled(true);
      })
      .catch(() => {});
    return () => ctl.abort();
  }, [videoId]);

  return (
    <Modal title="Add a video" onClose={onClose}>
      <Field label="Title"><input className="pp-input" style={{ width: "100%", padding: "9px 12px", fontSize: 14.5 }} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Integration by parts, explained" /></Field>
      {filled && <div style={{ fontSize: 12, color: "var(--muted)", margin: "-6px 0 12px" }}>Filled in from YouTube (title and channel name). Please check everything.</div>}
      <TwoUp>
        <Field label="Subject"><SubjectSelect value={subject} onChange={setSubject} /></Field>
        <Field label="Grade"><GradeSelect value={grade} onChange={setGrade} /></Field>
      </TwoUp>
      <Field label="Academic year"><YearSelect value={year} onChange={setYear} /></Field>
      <DescriptionField value={description} onChange={setDescription} />
      <Field label="YouTube link">
        <input className="pp-input" style={{ width: "100%", padding: "9px 12px", fontSize: 14.5 }} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" />
        {url && !videoId && <div style={{ fontSize: 12, color: "#8A3434", marginTop: 6 }}>Couldn't read a video ID from that link.</div>}
      </Field>
      {videoId && (
        <div style={{ position: "relative", paddingTop: "56.25%", borderRadius: 8, overflow: "hidden", marginBottom: 14, background: "#000" }}>
          <iframe title="preview" src={`https://www.youtube.com/embed/${videoId}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }} allowFullScreen />
        </div>
      )}
      <button className="pp-btn pp-btn-primary" style={{ width: "100%", padding: "10px 0", opacity: canSubmit ? 1 : 0.5 }} disabled={!canSubmit} onClick={() => { rememberUploadYear(year); onSubmit({ title: title.trim(), subject, grade, academicYear: year, description: description.trim(), youtubeId: videoId }); }}>Add video</button>
    </Modal>
  );
}

function Desc({ text, lines = 2, style }) {
  if (!text) return null;
  return <div style={{ fontSize: 12.5, lineHeight: 1.45, color: "var(--muted)", marginTop: 5, whiteSpace: "pre-wrap", overflow: "hidden", display: "-webkit-box", WebkitLineClamp: lines, WebkitBoxOrient: "vertical", ...style }}>{text}</div>;
}
function DescriptionField({ value, onChange }) {
  return (
    <Field label="Description (optional)">
      <textarea className="pp-input" style={{ width: "100%", padding: "9px 12px", fontSize: 14, minHeight: 64, resize: "vertical", fontFamily: "inherit" }} value={value} onChange={(e) => onChange(e.target.value)} maxLength={600} placeholder="e.g. Made by Sara, Grade 10. Covers chapters 4–5." />
    </Field>
  );
}
function EditItemModal({ heading, item, onClose, onSave }) {
  const [title, setTitle] = useState(item.title || "");
  const [subject, setSubject] = useState(item.subject || "");
  const [grade, setGrade] = useState(item.grade || "");
  const [year, setYear] = useState(item.academicYear || "");
  const [description, setDescription] = useState(item.description || "");
  const [busy, setBusy] = useState(false);
  const canSave = title.trim() && subject && grade && !busy;
  return (
    <Modal title={heading} onClose={() => { if (!busy) onClose(); }}>
      <Field label="Title"><input className="pp-input" style={{ width: "100%", padding: "9px 12px", fontSize: 14.5 }} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <TwoUp>
        <Field label="Subject"><SubjectSelect value={subject} onChange={setSubject} /></Field>
        <Field label="Grade"><GradeSelect value={grade} onChange={setGrade} /></Field>
      </TwoUp>
      <Field label="Academic year"><YearSelect value={year} onChange={setYear} /></Field>
      <DescriptionField value={description} onChange={setDescription} />
      <button className="pp-btn pp-btn-primary" style={{ width: "100%", padding: "10px 0", opacity: canSave ? 1 : 0.5 }} disabled={!canSave}
        onClick={async () => { setBusy(true); try { const ok = await onSave({ title: title.trim(), subject, grade, academicYear: year, description: description.trim() }); if (ok) onClose(); } finally { setBusy(false); } }}>
        {busy ? "Saving…" : "Save changes"}
      </button>
    </Modal>
  );
}
function ExistingPhoto({ id, inline }) {
  const [src] = useFileData(inline, id, true);
  return src ? <img src={src} alt="" style={{ height: 96, borderRadius: 8, border: "1px solid var(--border)", display: "block" }} /> : <div style={{ height: 96, width: 72, borderRadius: 8, border: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, color: "var(--muted)" }}>Loading…</div>;
}
function EditNoteModal({ note, onClose, onSave }) {
  const [title, setTitle] = useState(note.title || "");
  const [subject, setSubject] = useState(note.subject || "");
  const [grade, setGrade] = useState(note.grade || "");
  const [year, setYear] = useState(note.academicYear || "");
  const [description, setDescription] = useState(note.description || "");
  const [text, setText] = useState(note.type === "text" ? note.content || "" : "");
  const textRef = useRef(null);
  const [existing, setExisting] = useState(() => note.type !== "image" ? [] : noteFileIds(note).length ? noteFileIds(note).map((id) => ({ id })) : note.content ? [{ inline: note.content }] : []);
  const [added, setAdded] = useState([]);
  const [busy, setBusy] = useState(false);
  const photoCount = existing.length + added.length;
  const canSave = title.trim() && subject && grade && !busy && (note.type === "text" ? text.trim() : photoCount > 0);
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= existing.length) return; const next = [...existing]; [next[i], next[j]] = [next[j], next[i]]; setExisting(next); };
  return (
    <Modal title="Edit note" onClose={() => { if (!busy) onClose(); }}>
      <Field label="Title"><input className="pp-input" style={{ width: "100%", padding: "9px 12px", fontSize: 14.5 }} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <TwoUp>
        <Field label="Subject"><SubjectSelect value={subject} onChange={setSubject} /></Field>
        <Field label="Grade"><GradeSelect value={grade} onChange={setGrade} /></Field>
      </TwoUp>
      <Field label="Academic year"><YearSelect value={year} onChange={setYear} /></Field>
      <DescriptionField value={description} onChange={setDescription} />
      {note.type === "text" ? (
        <Field label="Notes"><MathToolbar textareaRef={textRef} value={text} setValue={setText} /><textarea ref={textRef} className="pp-input" style={{ width: "100%", padding: "9px 12px", fontSize: 14, minHeight: 110, resize: "vertical", fontFamily: "inherit" }} value={text} onChange={(e) => setText(e.target.value)} /></Field>
      ) : (
        <Field label={`Photos (${photoCount} of ${MAX_NOTE_PHOTOS})`}>
          {existing.length > 0 && (
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
              {existing.map((x, i) => (
                <div key={x.id || "inline"} style={{ position: "relative" }}>
                  <ExistingPhoto id={x.id} inline={x.inline} />
                  <div style={{ position: "absolute", left: 4, bottom: 4, display: "flex", gap: 3, alignItems: "center" }}>
                    <span style={{ fontSize: 11, fontWeight: 700, background: "var(--bg)", borderRadius: 999, padding: "1px 7px" }}>{i + 1}</span>
                    {i > 0 && <button type="button" className="pp-btn pp-btn-ghost" style={{ padding: "0 6px", fontSize: 12, background: "var(--bg)", borderRadius: 999 }} onClick={() => move(i, -1)} aria-label="Move earlier">←</button>}
                    {i < existing.length - 1 && <button type="button" className="pp-btn pp-btn-ghost" style={{ padding: "0 6px", fontSize: 12, background: "var(--bg)", borderRadius: 999 }} onClick={() => move(i, 1)} aria-label="Move later">→</button>}
                  </div>
                  <button type="button" className="pp-btn pp-btn-ghost" style={{ position: "absolute", top: 4, right: 4, padding: 4, borderRadius: 999, background: "var(--bg)" }} onClick={() => setExisting(existing.filter((_, k) => k !== i))} aria-label={`Remove photo ${i + 1}`}><X size={13} /></button>
                </div>
              ))}
            </div>
          )}
          <MultiPhotoPicker value={added} onChange={setAdded} max={MAX_NOTE_PHOTOS - existing.length} />
          <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 6 }}>New photos are added after the existing ones.</div>
        </Field>
      )}
      <button className="pp-btn pp-btn-primary" style={{ width: "100%", padding: "10px 0", opacity: canSave ? 1 : 0.5 }} disabled={!canSave}
        onClick={async () => { setBusy(true); try { const ok = await onSave({ title: title.trim(), subject, grade, academicYear: year, description: description.trim(), text: text.trim(), existing, added }); if (ok) onClose(); } finally { setBusy(false); } }}>
        {busy ? "Saving… please keep this open" : "Save changes"}
      </button>
    </Modal>
  );
}

function noteFileIds(n) { return n.fileIds && n.fileIds.length ? n.fileIds : n.fileId ? [n.fileId] : []; }
function NoteImages({ note, style, noZoom }) {
  const ids = noteFileIds(note);
  if (ids.length <= 1) return <NoteImage note={note} style={style} noZoom={noZoom} />;
  return <div>{ids.map((id, i) => <div key={id} style={{ marginTop: i ? 2 : 0 }}><NoteImage note={{ fileId: id }} style={style} noZoom={noZoom} /></div>)}</div>;
}

async function loadFileData(id) {
  if (fileCache.has(id)) return fileCache.get(id);
  const d = await db.collection("files").doc(id).get();
  const v = d.exists ? d.data().data : null;
  if (v) fileCache.set(id, v);
  return v;
}
async function dataUrlToFile(url, name) {
  const blob = await (await fetch(url)).blob();
  const ext = (blob.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
  return new File([blob], `${name}.${ext}`, { type: blob.type || "image/jpeg" });
}

function NoteViewer({ note, saved, onToggleSaved, onEdit, onClose }) {
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [onClose]);
  async function saveToPhotos() {
    if (saving) return;
    setSaving(true); setMsg("");
    try {
      const ids = noteFileIds(note);
      const urls = ids.length ? await Promise.all(ids.map(loadFileData)) : [note.content];
      if (urls.some((u) => !u)) throw new Error("missing");
      const base = (note.title || "note").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "note";
      const files = await Promise.all(urls.map((u, i) => dataUrlToFile(u, urls.length > 1 ? `${base}-${i + 1}` : base)));
      if (navigator.canShare && navigator.canShare({ files })) {
        try { await navigator.share({ files }); setMsg("Tap “Save Image” to add to Photos"); }
        catch (e) { if (e && e.name === "AbortError") { setSaving(false); return; } throw e; }
      } else {
        files.forEach((f, i) => setTimeout(() => {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(f); a.download = f.name;
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        }, i * 400));
        setMsg("Downloaded");
      }
    } catch (e) { setMsg("Couldn't save this one"); }
    setSaving(false);
    setTimeout(() => setMsg(""), 3500);
  }
  const btn = { padding: "7px 12px", fontSize: 13, display: "flex", alignItems: "center", gap: 6, flexShrink: 0 };
  return (
    <div role="dialog" aria-label={note.title} style={{ position: "fixed", inset: 0, zIndex: 85, background: "var(--bg)", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "calc(8px + env(safe-area-inset-top)) 10px 8px", borderBottom: "1px solid var(--border)" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="pp-serif" style={{ fontSize: 16, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{note.title}</div>
          <div style={{ display: "flex", gap: 6, marginTop: 3 }}><Tag text={note.subject} /><GradeTag text={note.grade} /><GradeTag text={note.academicYear} /></div>
        </div>
        {note.type === "image" && <button className="pp-btn pp-btn-ghost" style={btn} onClick={saveToPhotos} disabled={saving} aria-label="Save to camera roll"><Download size={14} /> {saving ? "…" : "Photos"}</button>}
        {onEdit && <button className="pp-btn pp-btn-ghost" style={btn} onClick={onEdit}><Pencil size={14} /></button>}
        <button className="pp-btn pp-btn-ghost" style={btn} onClick={onToggleSaved} aria-label={saved ? "Remove bookmark" : "Bookmark"}>
          <Bookmark size={14} fill={saved ? "var(--sage)" : "none"} style={{ color: saved ? "var(--sage)" : "var(--accent)" }} />
        </button>
        <button className="pp-btn pp-btn-ghost" style={{ padding: 8, borderRadius: 999, flexShrink: 0 }} onClick={onClose} aria-label="Close note"><X size={18} /></button>
      </div>
      {msg && <div style={{ position: "absolute", top: "calc(70px + env(safe-area-inset-top))", left: "50%", transform: "translateX(-50%)", background: "var(--text)", color: "var(--bg)", fontSize: 13, fontWeight: 600, padding: "8px 14px", borderRadius: 999, zIndex: 2, whiteSpace: "nowrap" }}>{msg}</div>}
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", padding: note.type === "image" ? "0 0 env(safe-area-inset-bottom)" : "16px 14px 40px" }}>
        <div style={{ maxWidth: note.type === "image" ? 1400 : 1100, margin: "0 auto" }}>
          {note.description && <p style={{ fontSize: 14, lineHeight: 1.55, color: "var(--muted)", whiteSpace: "pre-wrap", margin: note.type === "image" ? "12px 14px" : "0 0 14px" }}>{note.description}</p>}
          {note.type === "image"
            ? <NoteImages note={note} noZoom style={{ width: "100%", display: "block" }} />
            : <p style={{ fontSize: 16, lineHeight: 1.65, whiteSpace: "pre-wrap" }}><MathText text={note.content} /></p>}
        </div>
      </div>
    </div>
  );
}

function NoteImage({ note, style, noZoom }) {
  const boxRef = useRef(null);
  const [visible, setVisible] = useState(!!note.content);
  useEffect(() => {
    if (visible) return;
    const el = boxRef.current;
    if (!el || !("IntersectionObserver" in window)) { setVisible(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setVisible(true); io.disconnect(); } }, { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);
  const [src, failed] = useFileData(note.content, note.fileId, visible);
  const [zoom, setZoom] = useState(false);
  useEffect(() => {
    if (!zoom) return;
    const onKey = (e) => { if (e.key === "Escape") setZoom(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoom]);
  return (
    <div ref={boxRef} style={{ minHeight: src ? 0 : 90 }}>
      {zoom && src && (
        <div onClick={() => setZoom(false)} style={{ position: "fixed", inset: 0, zIndex: 90, background: "rgba(0,0,0,0.88)", overflow: "auto", WebkitOverflowScrolling: "touch", cursor: "zoom-out" }}>
          <button type="button" className="pp-btn pp-btn-ghost" style={{ position: "fixed", top: 12, right: 12, padding: 8, borderRadius: 999, background: "var(--bg)", zIndex: 91 }} onClick={() => setZoom(false)} aria-label="Close picture"><X size={18} /></button>
          <img src={src} alt="" style={{ display: "block", margin: "0 auto", maxWidth: "100%", minHeight: "100%", objectFit: "contain" }} />
        </div>
      )}
      {src ? <img src={src} alt="" style={noZoom ? style : { ...style, cursor: "zoom-in" }} onClick={noZoom ? undefined : () => setZoom(true)} draggable={false} /> : <div style={{ fontSize: 12.5, color: "var(--muted)", paddingTop: 8 }}>{failed ? "Couldn't load this image." : "Loading image…"}</div>}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Files — admins upload any file up to 25 MB; listing stays light and    */
/* the bytes are fetched only when someone opens or downloads it.         */
/* ---------------------------------------------------------------------- */

function fileKind(meta) {
  const mime = meta.mimeType || "";
  const name = meta.fileName || "";
  if (mime.startsWith("image/")) return "image";
  if (mime === "application/pdf" || /\.pdf$/i.test(name)) return "pdf";
  if (mime.startsWith("text/") || /\.(txt|csv|md|log)$/i.test(name)) return "text";
  return "other";
}
function fileKindIcon(meta) { return fileKind(meta) === "image" ? ImageIcon : FileText; }
function fileTypeLabel(meta) {
  const kind = fileKind(meta);
  if (kind === "image") return "Image";
  if (kind === "pdf") return "PDF";
  if (kind === "text") return "Text";
  const ext = String(meta.fileName || "").split(".");
  return ext.length > 1 ? ext.pop().toUpperCase() : "File";
}

function FilesView({ files, user, onAddFile, onDeleteFile, onEditFile, onDownloadFile, lastFileId, setLastFileId, savedFileIds, onToggleSavedFile }) {
  const [showForm, setShowForm] = useState(false);
  const [showBatch, setShowBatch] = useState(false);
  const [query, setQuery] = useState("");
  const [subject, setSubject] = useState("");
  const [grade, setGrade] = useState("");
  const [openId, setOpenId] = useState(null);
  const [editId, setEditId] = useState(null);
  const canUpload = hasElevatedAccess(user);
  const [year, setYear] = useState("");

  const filtered = useMemo(() => {
    let list = files;
    if (subject) list = list.filter((f) => f.subject === subject);
    if (grade) list = list.filter((f) => f.grade === grade);
    if (year) list = list.filter((f) => f.academicYear === year);
    if (query.trim()) {
      const s = query.trim().toLowerCase();
      list = list.filter((f) => (f.title || "").toLowerCase().includes(s) || (f.fileName || "").toLowerCase().includes(s) || (f.subject || "").toLowerCase().includes(s));
    }
    return [...list].sort((a, b) => b.createdAt - a.createdAt);
  }, [files, query, subject, grade, year]);

  const lastFile = files.find((f) => f.id === lastFileId);

  return (
    <div>
      <FilterBar hideSubject hideGrade={!!user.grade} query={query} setQuery={setQuery} subject={subject} setSubject={setSubject} grade={grade} setGrade={setGrade} year={year} setYear={setYear} yearItems={files} placeholder="Search files…"
        extra={canUpload && <><button className="pp-btn pp-btn-primary" style={{ padding: "9px 14px", fontSize: 13.5, display: "flex", alignItems: "center", gap: 6 }} onClick={() => setShowForm(true)}><Plus size={15} /> Upload file</button><button className="pp-btn pp-btn-ghost" style={{ padding: "9px 14px", fontSize: 13.5, display: "flex", alignItems: "center", gap: 6 }} onClick={() => setShowBatch(true)}><Upload size={15} /> Upload several</button></>} />
      <SubjectChips items={files} value={subject} onChange={setSubject} />
      {lastFile && (
        <ContinueBanner title={lastFile.title} subtitle={lastFile.subject}
          onClick={() => document.getElementById(`file-${lastFile.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })} />
      )}
      {filtered.length === 0 ? (
        <EmptyState icon={Folder} title="No files yet" body={canUpload ? "Upload the first file for students to open or download." : "Only admins can upload files — check back soon."} />
      ) : (
        <GroupedGrid items={filtered} subject={subject} min={250} render={(f) => {
            const isSaved = savedFileIds.includes(f.id);
            const KindIcon = fileKindIcon(f);
            const c = subjectColor(f.subject || "x");
            const open = () => { setLastFileId(f.id); markStudiedToday(); setOpenId(f.id); };
            return (
              <div key={f.id} id={`file-${f.id}`} className="pp-card" role="button" tabIndex={0}
                onClick={open} onKeyDown={(e) => { if (e.key === "Enter") open(); }}
                style={{ borderRadius: 16, padding: 0, overflow: "hidden", cursor: "pointer", display: "flex", flexDirection: "column", outline: f.id === lastFileId ? "2px solid var(--accent)" : "none", outlineOffset: 2 }}>
                <NoteCover subject={f.subject} grade={f.grade} year={f.academicYear} pages={0}>
                  <button className="pp-cover-btn" onClick={(e) => { e.stopPropagation(); onDownloadFile(f); }} aria-label="Download file" title="Download file"><Download size={14} /></button>
                  {canUpload && <button className="pp-cover-btn" onClick={(e) => { e.stopPropagation(); setEditId(f.id); }} aria-label="Edit" title="Edit"><Pencil size={14} /></button>}
                  {canUpload && <button className="pp-cover-btn" onClick={(e) => { e.stopPropagation(); if (window.confirm(`Delete "${f.title}"? You can undo for a few seconds afterwards.`)) onDeleteFile(f); }} aria-label="Delete file" title="Delete file"><Trash size={14} /></button>}
                  <button className="pp-cover-btn" onClick={(e) => { e.stopPropagation(); onToggleSavedFile(f.id); }} aria-label={isSaved ? "Remove bookmark" : "Add bookmark"}>
                    <Bookmark size={14} fill={isSaved ? "var(--sage-ink)" : "none"} style={{ color: isSaved ? "var(--sage-ink)" : "inherit" }} />
                  </button>
                </NoteCover>
                <div style={{ padding: "12px 14px 14px", display: "flex", flexDirection: "column", flex: 1 }}>
                  <div className="pp-serif" style={{ fontSize: 16, fontWeight: 650, lineHeight: 1.3, wordBreak: "break-word" }}>{f.title}</div>
                  <Desc text={f.description} />
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10, minWidth: 0, padding: "9px 10px", background: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)" }}>
                    <div style={{ width: 34, height: 34, borderRadius: 9, background: c.bg, color: c.fg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <KindIcon size={17} />
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={f.fileName}>{f.fileName}</div>
                      <div style={{ fontSize: 11.5, color: "var(--muted)" }}>{fileTypeLabel(f)} · {formatBytes(f.size)}</div>
                    </div>
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: "auto", paddingTop: 12 }}>{roleLabel(f.addedByRole)} · {timeAgo(f.createdAt)}</div>
                </div>
              </div>
            );
          }} />
      )}
      {openId && files.find((f) => f.id === openId) && (() => { const f = files.find((x) => x.id === openId); return <FileViewer file={f} onClose={() => setOpenId(null)} onDownload={onDownloadFile} />; })()}
      {editId && files.find((f) => f.id === editId) && (() => { const f = files.find((x) => x.id === editId); return <EditItemModal key={f.id} heading="Edit file" item={f} onClose={() => setEditId(null)} onSave={(patch) => onEditFile(f, patch)} />; })()}
      {showForm && <AddFileModal onClose={() => setShowForm(false)} onSubmit={async (payload, onProgress) => { const ok = await onAddFile(payload, onProgress); if (ok) setShowForm(false); }} />}
      {showBatch && <BatchFileModal onClose={() => setShowBatch(false)} onUpload={onAddFile} />}
    </div>
  );
}

/* Upload a whole chapter at once: same subject / grade / year for every file, each file keeps its own editable title. */
function BatchFileModal({ onClose, onUpload }) {
  const [rows, setRows] = useState([]);
  const [subject, setSubject] = useState("");
  const [grade, setGrade] = useState("");
  const [year, setYear] = useState(lastUploadYear);
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const MAX_FILES = 20;
  const bad = (f) => !f.size || f.size > MAX_LIBRARY_FILE_BYTES;
  const canSubmit = rows.length > 0 && subject && grade && !busy && rows.every((r) => r.title.trim() && !bad(r.file));

  function pick(e) {
    const picked = Array.from(e.target.files || []).slice(0, MAX_FILES - rows.length);
    e.target.value = "";
    if (!picked.length) return;
    const g = guessMeta(picked.map((f) => f.name).join(" "));
    setSubject((x) => x || g.subject);
    setGrade((x) => x || g.grade);
    if (g.year) setYear(g.year);
    setRows((prev) => [...prev, ...picked.map((file, i) => ({ key: `${Date.now()}-${prev.length + i}`, file, title: titleFromFileName(file.name), desc: "" }))]);
  }
  const edit = (key, patch) => setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  async function go() {
    setBusy(true);
    rememberUploadYear(year);
    let done = 0;
    for (const r of rows) {
      setStatus(`Uploading ${done + 1} of ${rows.length}: ${r.title.trim()}… keep this open`);
      const ok = await onUpload({ title: r.title.trim(), subject, grade, academicYear: year, description: (r.desc || description).trim(), file: r.file }, () => {});
      if (!ok) { setStatus(`Stopped at "${r.title.trim()}". ${done} of ${rows.length} uploaded. Remove the finished ones and try again.`); setRows((prev) => prev.slice(done)); setBusy(false); return; }
      done++;
    }
    setBusy(false);
    onClose();
  }

  return (
    <Modal title="Upload several files" onClose={() => { if (!busy) onClose(); }} wide>
      <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 12 }}>Pick everything for one chapter. They all share the subject, grade and year below, and you can rename each one.</div>
      <TwoUp>
        <Field label="Subject"><SubjectSelect value={subject} onChange={setSubject} /></Field>
        <Field label="Grade"><GradeSelect value={grade} onChange={setGrade} /></Field>
      </TwoUp>
      <Field label="Academic year"><YearSelect value={year} onChange={setYear} /></Field>
      <Field label="Description for all (optional)">
        <textarea className="pp-input" style={{ width: "100%", padding: "9px 12px", fontSize: 14, minHeight: 52, resize: "vertical", fontFamily: "inherit" }} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={600} placeholder="e.g. Chapter 4: Forces" disabled={busy} />
      </Field>
      <Field label={`Files (${rows.length} of ${MAX_FILES}, up to 25 MB each)`}>
        <div className="pp-file-slot">
          <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--muted)", marginBottom: 5, display: "flex", alignItems: "center", gap: 5 }}><Upload size={12} /> Choose files</div>
          <input type="file" multiple onChange={pick} disabled={busy || rows.length >= MAX_FILES} className="pp-file-input" aria-label="Files to upload" />
        </div>
        {rows.map((r) => (
          <div key={r.key} style={{ marginTop: 10, padding: 10, border: "1px solid var(--border)", borderRadius: 10 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input className="pp-input" style={{ flex: 1, minWidth: 0, padding: "7px 10px", fontSize: 14 }} value={r.title} onChange={(e) => edit(r.key, { title: e.target.value })} aria-label={`Title for ${r.file.name}`} maxLength={100} disabled={busy} />
              <button type="button" className="pp-btn pp-btn-ghost" style={{ padding: 6, borderRadius: 999, flexShrink: 0 }} onClick={() => setRows((prev) => prev.filter((x) => x.key !== r.key))} aria-label={`Remove ${r.file.name}`} disabled={busy}><X size={14} /></button>
            </div>
            <input className="pp-input" style={{ width: "100%", marginTop: 6, padding: "6px 10px", fontSize: 13 }} value={r.desc} onChange={(e) => edit(r.key, { desc: e.target.value })} placeholder="Description (optional, overrides the one above)" aria-label={`Description for ${r.file.name}`} maxLength={600} disabled={busy} />
            <div style={{ fontSize: 11.5, marginTop: 5, color: bad(r.file) ? "#8A3434" : "var(--muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.file.name} · {formatBytes(r.file.size)}{bad(r.file) ? (r.file.size ? " · too large" : " · empty") : ""}</div>
          </div>
        ))}
      </Field>
      {status && <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 10 }}>{status}</div>}
      <button className="pp-btn pp-btn-primary" style={{ width: "100%", padding: "10px 0", opacity: canSubmit ? 1 : 0.5 }} disabled={!canSubmit} onClick={go}>
        {busy ? "Uploading…" : `Upload ${rows.length || ""} file${rows.length === 1 ? "" : "s"}`}
      </button>
    </Modal>
  );
}

function AddFileModal({ onClose, onSubmit }) {
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [grade, setGrade] = useState("");
  const [year, setYear] = useState(lastUploadYear);
  const [file, setFile] = useState(null);
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const canSubmit = title.trim() && subject && grade && file && file.size > 0 && file.size <= MAX_LIBRARY_FILE_BYTES && !busy;

  function pickFile(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!f) return;
    setFile(f);
    const g = guessMeta(f.name);
    setTitle((t) => t || titleFromFileName(f.name));
    setSubject((x) => x || g.subject);
    setGrade((x) => x || g.grade);
    if (g.year) setYear(g.year);
    if (!f.size) setError("That file is empty — pick another one.");
    else if (f.size > MAX_LIBRARY_FILE_BYTES) setError(`That file is ${formatBytes(f.size)} — the limit is ${formatBytes(MAX_LIBRARY_FILE_BYTES)}.`);
    else setError("");
  }

  return (
    <Modal title="Upload a file" onClose={() => { if (!busy) onClose(); }}>
      <Field label="Title"><input className="pp-input" style={{ width: "100%", padding: "9px 12px", fontSize: 14.5 }} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Physics formula booklet" /></Field>
      <TwoUp>
        <Field label="Subject"><SubjectSelect value={subject} onChange={setSubject} /></Field>
        <Field label="Grade"><GradeSelect value={grade} onChange={setGrade} /></Field>
      </TwoUp>
      <Field label="Academic year"><YearSelect value={year} onChange={setYear} /></Field>
      <DescriptionField value={description} onChange={setDescription} />
      <Field label="File (any type, up to 25 MB)">
        <div className="pp-file-slot">
          <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--muted)", marginBottom: 5, display: "flex", alignItems: "center", gap: 5 }}><Upload size={12} /> Choose a file</div>
          <input type="file" onChange={pickFile} disabled={busy} className="pp-file-input" aria-label="File to upload" />
        </div>
        {file && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, fontSize: 12.5 }}>
            <FileText size={14} style={{ color: "var(--muted)", flexShrink: 0 }} />
            <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{file.name}</span>
            <span style={{ color: "var(--muted)", flexShrink: 0 }}>{formatBytes(file.size)}</span>
          </div>
        )}
        {error && <div style={{ fontSize: 12, color: "#8A3434", marginTop: 6 }}>{error}</div>}
      </Field>
      <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 12 }}>Large files are stored in parts and only downloaded when someone opens them. PDFs, images and text can preview here; other types download to open in the right app.</div>
      <button className="pp-btn pp-btn-primary" style={{ width: "100%", padding: "10px 0", opacity: canSubmit ? 1 : 0.5 }} disabled={!canSubmit}
        onClick={async () => { setBusy(true); setProgress(0); try { rememberUploadYear(year); await onSubmit({ title: title.trim(), subject, grade, academicYear: year, description: description.trim(), file }, setProgress); } finally { setBusy(false); } }}>
        {busy ? `Uploading… ${progress}%` : "Upload file"}
      </button>
    </Modal>
  );
}

function FileViewer({ file, onClose, onDownload }) {
  const kind = fileKind(file);
  const [state, setState] = useState({ loading: true, url: null, text: null, tooBig: false, failed: false });

  useEffect(() => {
    let live = true;
    let objectUrl = null;
    setState({ loading: true, url: null, text: null, tooBig: false, failed: false });
    (async () => {
      try {
        const blob = await fetchLibraryFileBlob(file);
        if (!live) return;
        if (kind === "text" && blob.size <= MAX_TEXT_PREVIEW_BYTES) {
          const text = await blob.text();
          if (live) setState({ loading: false, url: null, text, tooBig: false, failed: false });
          return;
        }
        objectUrl = URL.createObjectURL(blob);
        if (live) setState({ loading: false, url: objectUrl, text: null, tooBig: kind === "text", failed: false });
      } catch {
        if (live) setState({ loading: false, url: null, text: null, tooBig: false, failed: true });
      }
    })();
    return () => { live = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [file.id, kind]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [onClose]);

  return (
    <div role="dialog" aria-label={file.title} style={{ position: "fixed", inset: 0, zIndex: 85, background: "var(--bg)", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderBottom: "1px solid var(--border)" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="pp-serif" style={{ fontSize: 17, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{file.title}</div>
          <div style={{ display: "flex", gap: 6, marginTop: 4, flexWrap: "wrap" }}><Tag text={file.subject} /><GradeTag text={file.grade} /><GradeTag text={file.academicYear} /></div>
        </div>
        <button className="pp-btn pp-btn-ghost" style={{ padding: "7px 12px", fontSize: 13, display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }} onClick={() => onDownload(file)}>
          <Download size={14} /> Download
        </button>
        <button className="pp-btn pp-btn-ghost" style={{ padding: 8, borderRadius: 999, flexShrink: 0 }} onClick={onClose} aria-label="Close file"><X size={18} /></button>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", padding: "16px 14px 40px" }}>
        <div style={{ maxWidth: 980, margin: "0 auto", minHeight: "100%", display: "flex", flexDirection: "column" }}>
          {file.description && <p style={{ fontSize: 14, lineHeight: 1.55, color: "var(--muted)", whiteSpace: "pre-wrap", margin: "0 0 14px" }}>{file.description}</p>}
          {state.loading ? <Loading label="Loading file…" /> : state.failed ? (
            <EmptyState icon={FileText} title="Couldn't load this file" body="It may have been removed, or the connection dropped. Try again, or use Download." />
          ) : kind === "image" ? (
            <img src={state.url} alt={file.fileName} style={{ maxWidth: "100%", margin: "0 auto", borderRadius: 6, border: "1px solid var(--border)", display: "block" }} />
          ) : kind === "pdf" ? (
            <div style={{ flex: 1, minHeight: "70dvh", display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", fontSize: 12.5, color: "var(--muted)", marginBottom: 8 }}>
                <span style={{ flex: 1, minWidth: 180 }}>If the preview stays blank, use Download or open it in a new tab.</span>
                {state.url && <a className="pp-btn pp-btn-ghost" href={state.url} target="_blank" rel="noopener noreferrer" style={{ padding: "5px 10px", fontSize: 12, textDecoration: "none" }}>Open in new tab</a>}
              </div>
              <ScrollFrame title={file.fileName} src={state.url} height="72dvh" framed />
            </div>
          ) : kind === "text" && state.text != null ? (
            <pre style={{ margin: 0, padding: 14, fontSize: 13.5, lineHeight: 1.55, whiteSpace: "pre-wrap", wordBreak: "break-word", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, fontFamily: "monospace" }}>{state.text}</pre>
          ) : (
            <div className="pp-card" style={{ borderRadius: 10, padding: 26, textAlign: "center", margin: "auto", maxWidth: 420 }}>
              <Folder size={34} style={{ color: "var(--muted)", margin: "0 auto 10px" }} />
              <div className="pp-serif" style={{ fontSize: 18, fontWeight: 700, marginBottom: 4 }}>{state.tooBig ? "Too large to preview here" : "No preview for this file type"}</div>
              <div style={{ fontSize: 13.5, color: "var(--muted)", marginBottom: 14 }}>Download it to open it in the right app.</div>
              <button className="pp-btn pp-btn-primary" style={{ padding: "9px 18px" }} onClick={() => onDownload(file)}><Download size={14} style={{ marginRight: 6, display: "inline" }} />Download file</button>
              {state.url && <div style={{ marginTop: 10 }}><a className="pp-btn pp-btn-ghost" href={state.url} target="_blank" rel="noopener noreferrer" style={{ padding: "6px 12px", fontSize: 12.5, textDecoration: "none", display: "inline-block" }}>Open in new tab</a></div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Saved — everything bookmarked, plus what you were last reading/       */
/* watching/opening in each tab.                                         */
/* ---------------------------------------------------------------------- */

function BookmarkRow({ tags, title, onOpen, onRemove }) {
  return (
    <div className="pp-card" onClick={onOpen}
      style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 10, cursor: "pointer" }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 4 }}>{tags}</div>
        <div style={{ fontSize: 13.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</div>
      </div>
      <button className="pp-btn pp-btn-ghost" style={{ padding: 6, borderRadius: 999, flexShrink: 0 }} onClick={(e) => { e.stopPropagation(); onRemove(); }} aria-label="Remove bookmark"><X size={13} /></button>
    </div>
  );
}

function BookmarkSection({ label, icon: SectionIcon, items, children }) {
  if (items.length === 0) return null;
  return (
    <div style={{ marginBottom: 22 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: "var(--muted)", textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
        <SectionIcon size={13} /> {label}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>{children}</div>
    </div>
  );
}

function SavedView({ notes, videos, files, lastNoteId, lastVideoId, lastFileId, savedNoteIds, savedVideoIds, savedFileIds, onToggleSavedNote, onToggleSavedVideo, onToggleSavedFile, onJump }) {
  const lastNote = notes.find((n) => n.id === lastNoteId);
  const lastVideo = videos.find((v) => v.id === lastVideoId);
  const lastFile = files.find((f) => f.id === lastFileId);
  const recents = [
    lastNote && { tab: "notes", elId: `note-${lastNote.id}`, title: lastNote.title, subtitle: lastNote.subject },
    lastVideo && { tab: "videos", elId: `video-${lastVideo.id}`, title: lastVideo.title, subtitle: lastVideo.subject },
    lastFile && { tab: "files", elId: `file-${lastFile.id}`, title: lastFile.title, subtitle: lastFile.subject }
  ].filter(Boolean);

  const savedNotes = notes.filter((n) => savedNoteIds.includes(n.id));
  const savedVideos = videos.filter((v) => savedVideoIds.includes(v.id));
  const savedFiles = files.filter((f) => savedFileIds.includes(f.id));
  const hasSaved = savedNotes.length || savedVideos.length || savedFiles.length;

  return (
    <div>
      <div className="pp-serif" style={{ fontSize: 16.5, fontWeight: 700, marginBottom: 10 }}>Continue where you left off</div>
      {recents.length === 0 ? (
        <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 24 }}>Nothing opened yet — browse Notes, Videos or Files to get started.</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 24 }}>
          {recents.map((r) => <ContinueBanner key={r.tab} title={r.title} subtitle={r.subtitle} onClick={() => onJump(r.tab, r.elId)} />)}
        </div>
      )}

      <div className="pp-serif" style={{ fontSize: 16.5, fontWeight: 700, marginBottom: 10 }}>Bookmarked</div>
      {!hasSaved ? (
        <EmptyState icon={Bookmark} title="Nothing bookmarked yet" body="Tap the bookmark icon on any note, video or file to save it here." />
      ) : (
        <>
          <BookmarkSection label="Notes" icon={BookOpen} items={savedNotes}>
            {savedNotes.map((n) => (
              <BookmarkRow key={n.id} title={n.title} tags={<><Tag text={n.subject} /><GradeTag text={n.grade} /><GradeTag text={n.academicYear} /></>}
                onOpen={() => onJump("notes", `note-${n.id}`)} onRemove={() => onToggleSavedNote(n.id)} />
            ))}
          </BookmarkSection>
          <BookmarkSection label="Videos" icon={VideoIcon} items={savedVideos}>
            {savedVideos.map((v) => (
              <BookmarkRow key={v.id} title={v.title} tags={<><Tag text={v.subject} /><GradeTag text={v.grade} /><GradeTag text={v.academicYear} /></>}
                onOpen={() => onJump("videos", `video-${v.id}`)} onRemove={() => onToggleSavedVideo(v.id)} />
            ))}
          </BookmarkSection>
          <BookmarkSection label="Files" icon={Folder} items={savedFiles}>
            {savedFiles.map((f) => (
              <BookmarkRow key={f.id} title={f.title} tags={<><Tag text={f.subject} /><GradeTag text={f.grade} /><GradeTag text={f.academicYear} /></>}
                onOpen={() => onJump("files", `file-${f.id}`)} onRemove={() => onToggleSavedFile(f.id)} />
            ))}
          </BookmarkSection>
        </>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Past Papers — links to the official places past papers and practice   */
/* material live. Nothing is copied or embedded; "Half screen" just opens */
/* the link in a window covering the right half of the screen.            */
/* ---------------------------------------------------------------------- */

const CAMBRIDGE_BASE = "https://www.cambridgeinternational.org/programmes-and-qualifications";
const cambridgeLink = (label, slug) => ({ pick: { level: slug.startsWith("cambridge-igcse") ? "IGCSE" : "AS & A Level", slug }, label: label + " — papers & mark schemes", url: `${CAMBRIDGE_BASE}/${slug}/past-papers/` });
const RESOURCE_GROUPS = [
  {
    title: "Cambridge IGCSE", source: "cambridge", official: true, note: "Official Cambridge pages with question papers and mark schemes, one per subject.",
    links: [
      cambridgeLink("Mathematics (0580)", "cambridge-igcse-mathematics-0580"),
      cambridgeLink("Physics (0625)", "cambridge-igcse-physics-0625"),
      cambridgeLink("Chemistry (0620)", "cambridge-igcse-chemistry-0620"),
      cambridgeLink("Biology (0610)", "cambridge-igcse-biology-0610"),
      cambridgeLink("English - First Language (0500)", "cambridge-igcse-english-first-language-0500"),
      cambridgeLink("History (0470)", "cambridge-igcse-history-0470"),
      cambridgeLink("Computer Science (0478)", "cambridge-igcse-computer-science-0478"),
      cambridgeLink("Economics (0455)", "cambridge-igcse-economics-0455"),
      cambridgeLink("Business Studies (0450)", "cambridge-igcse-business-studies-0450"),
      cambridgeLink("French - Foreign Language (0520)", "cambridge-igcse-french-foreign-language-0520"),
      cambridgeLink("Arabic - Foreign Language (0544)", "cambridge-igcse-arabic-foreign-language-0544"),
      cambridgeLink("Chinese (Mandarin) - Foreign Language (0547)", "cambridge-igcse-chinese-mandarin-foreign-language-0547")
    ]
  },
  {
    title: "Cambridge AS & A Level", source: "cambridge", official: true, note: "Official Cambridge pages with question papers and mark schemes, one per subject.",
    links: [
      cambridgeLink("Mathematics (9709)", "cambridge-international-as-and-a-level-mathematics-9709"),
      cambridgeLink("Physics (9702)", "cambridge-international-as-and-a-level-physics-9702"),
      cambridgeLink("Chemistry (9701)", "cambridge-international-as-and-a-level-chemistry-9701"),
      cambridgeLink("Biology (9700)", "cambridge-international-as-and-a-level-biology-9700"),
      cambridgeLink("English Language (9093)", "cambridge-international-as-and-a-level-english-language-9093"),
      cambridgeLink("History (9489)", "cambridge-international-as-and-a-level-history-9489"),
      cambridgeLink("Computer Science (9618)", "cambridge-international-as-and-a-level-computer-science-9618"),
      cambridgeLink("Economics (9708)", "cambridge-international-as-and-a-level-economics-9708"),
      cambridgeLink("Business (9609)", "cambridge-international-as-and-a-level-business-9609"),
      cambridgeLink("French Language & Literature (9898)", "cambridge-international-as-and-a-level-french-language-literature-9898"),
      cambridgeLink("Arabic (9680)", "cambridge-international-as-and-a-level-arabic-9680"),
      cambridgeLink("Chinese Language & Literature (9868)", "cambridge-international-as-and-a-level-chinese-language-and-literature-9868")
    ]
  },
  {
    title: "Edexcel (Pearson)", source: "edexcel", official: true, note: "Pearson's official finder for past papers and mark schemes — choose International GCSE or International Advanced Level, then your subject.",
    links: [{ label: "Pearson past papers", url: "https://qualifications.pearson.com/en/support/support-topics/exams/past-papers.html" }]
  },
  {
    title: "IB Diploma", source: "ib", official: true,
    note: "IB past papers are sold by the IB itself rather than published free, so they can't be shared here. Ask your school's IB coordinator how to get them; this is the IB's official programme page.",
    links: [{ label: "IB Diploma Programme (official)", url: "https://www.ibo.org/programmes/diploma-programme/" }]
  },
  {
    title: "SAT (College Board)", source: "sat", official: true, note: "The SAT doesn't publish past papers the way Cambridge and Pearson do. College Board instead releases free official full-length practice tests, plus a question bank you can filter by topic and difficulty — that's the real thing to practise with.",
    links: [
      { label: "Official SAT practice tests", url: "https://satsuite.collegeboard.org/practice/practice-tests" },
      { label: "Official SAT question bank (filter by topic)", url: "https://satsuite.collegeboard.org/practice/student-question-bank" },
      { label: "Bluebook (the SAT testing app)", url: "https://bluebook.collegeboard.org/" },
      { embed: true, label: "Khan Academy - Official Digital SAT Prep", url: "https://www.khanacademy.org/test-prep/sat" }
    ]
  },
  {
    title: "AP (College Board)", source: "ap", official: true, note: "Each AP course page on AP Central has its official past exam questions and scoring guidelines.",
    links: [
      { label: "AP Central - all courses & past exam questions", url: "https://apcentral.collegeboard.org/courses" }
    ]
  },
  {
    title: "About Save My Exams", source: "sme", official: false,
    note: "Third-party revision site with past papers and notes by topic. Some content needs a free or paid account. We only link to it — nothing from the site is copied or embedded here. Left half / Right half open a window on that half of your screen, and a PDF you open inside it stays in that window.",
    links: [
      { label: "Save My Exams home", url: "https://www.savemyexams.com/" },
      { label: "All IGCSE subjects", url: "https://www.savemyexams.com/igcse/" },
      { label: "All AS Level subjects", url: "https://www.savemyexams.com/as/" },
      { label: "All A Level subjects", url: "https://www.savemyexams.com/a-level/" }
    ]
  },
  {
    title: "Save My Exams \u2014 IGCSE \u2014 Cambridge", source: "sme", official: false, compact: true,
    links: [
      { label: "Biology", url: "https://www.savemyexams.com/igcse/biology/cie/past-papers/" },
      { label: "Business", url: "https://www.savemyexams.com/igcse/business/cie/past-papers/" },
      { label: "Chemistry", url: "https://www.savemyexams.com/igcse/chemistry/cie/past-papers/" },
      { label: "Computer Science", url: "https://www.savemyexams.com/igcse/computer-science/cie/past-papers/" },
      { label: "Economics", url: "https://www.savemyexams.com/igcse/economics/cie/past-papers/" },
      { label: "English Language", url: "https://www.savemyexams.com/igcse/english-language/cie/past-papers/" },
      { label: "English Literature", url: "https://www.savemyexams.com/igcse/english-literature/cie/past-papers/" },
      { label: "Geography", url: "https://www.savemyexams.com/igcse/geography/cie/past-papers/" },
      { label: "History", url: "https://www.savemyexams.com/igcse/history/cie/past-papers/" },
      { label: "Maths", url: "https://www.savemyexams.com/igcse/maths/cie/past-papers/" },
      { label: "Physics", url: "https://www.savemyexams.com/igcse/physics/cie/past-papers/" },
      { label: "Psychology", url: "https://www.savemyexams.com/igcse/psychology/cie/past-papers/" },
      { label: "Sociology", url: "https://www.savemyexams.com/igcse/sociology/cie/past-papers/" }
    ]
  },
  {
    title: "Save My Exams \u2014 IGCSE \u2014 Edexcel", source: "sme", official: false, compact: true,
    links: [
      { label: "Arabic", url: "https://www.savemyexams.com/igcse/arabic/edexcel/past-papers/" },
      { label: "Biology", url: "https://www.savemyexams.com/igcse/biology/edexcel/past-papers/" },
      { label: "Business", url: "https://www.savemyexams.com/igcse/business/edexcel/past-papers/" },
      { label: "Chemistry", url: "https://www.savemyexams.com/igcse/chemistry/edexcel/past-papers/" },
      { label: "Chinese", url: "https://www.savemyexams.com/igcse/chinese/edexcel/past-papers/" },
      { label: "Computer Science", url: "https://www.savemyexams.com/igcse/computer-science/edexcel/past-papers/" },
      { label: "Economics", url: "https://www.savemyexams.com/igcse/economics/edexcel/past-papers/" },
      { label: "English Literature", url: "https://www.savemyexams.com/igcse/english-literature/edexcel/past-papers/" },
      { label: "French", url: "https://www.savemyexams.com/igcse/french/edexcel/past-papers/" },
      { label: "Further Maths", url: "https://www.savemyexams.com/igcse/further-maths/edexcel/past-papers/" },
      { label: "Geography", url: "https://www.savemyexams.com/igcse/geography/edexcel/past-papers/" },
      { label: "History", url: "https://www.savemyexams.com/igcse/history/edexcel/past-papers/" },
      { label: "Maths", url: "https://www.savemyexams.com/igcse/maths/edexcel/a/past-papers/" },
      { label: "Physics", url: "https://www.savemyexams.com/igcse/physics/edexcel/past-papers/" }
    ]
  },
  {
    title: "Save My Exams \u2014 AS Level \u2014 Cambridge", source: "sme", official: false, compact: true,
    links: [
      { label: "Biology", url: "https://www.savemyexams.com/as/biology/cie/past-papers/" },
      { label: "Business", url: "https://www.savemyexams.com/as/business/cie/past-papers/" },
      { label: "Chemistry", url: "https://www.savemyexams.com/as/chemistry/cie/past-papers/" },
      { label: "Computer Science", url: "https://www.savemyexams.com/as/computer-science/cie/past-papers/" },
      { label: "Economics", url: "https://www.savemyexams.com/as/economics/cie/past-papers/" },
      { label: "English Language", url: "https://www.savemyexams.com/as/english-language/cie/past-papers/" },
      { label: "Further Maths", url: "https://www.savemyexams.com/as/further-maths/cie/past-papers/" },
      { label: "History", url: "https://www.savemyexams.com/as/history/cie/past-papers/" },
      { label: "Maths", url: "https://www.savemyexams.com/as/maths/cie/past-papers/" },
      { label: "Physics", url: "https://www.savemyexams.com/as/physics/cie/past-papers/" },
      { label: "Psychology", url: "https://www.savemyexams.com/as/psychology/cie/past-papers/" },
      { label: "Sociology", url: "https://www.savemyexams.com/as/sociology/cie/past-papers/" }
    ]
  },
  {
    title: "Save My Exams \u2014 A Level \u2014 Cambridge", source: "sme", official: false, compact: true,
    links: [
      { label: "Biology", url: "https://www.savemyexams.com/a-level/biology/cie/past-papers/" },
      { label: "Business", url: "https://www.savemyexams.com/a-level/business/cie/past-papers/" },
      { label: "Chemistry", url: "https://www.savemyexams.com/a-level/chemistry/cie/past-papers/" },
      { label: "Computer Science", url: "https://www.savemyexams.com/a-level/computer-science/cie/past-papers/" },
      { label: "Economics", url: "https://www.savemyexams.com/a-level/economics/cie/past-papers/" },
      { label: "English Language", url: "https://www.savemyexams.com/a-level/english-language/cie/past-papers/" },
      { label: "English Literature", url: "https://www.savemyexams.com/a-level/english-literature/cie/past-papers/" },
      { label: "Further Maths", url: "https://www.savemyexams.com/a-level/further-maths/cie/past-papers/" },
      { label: "Geography", url: "https://www.savemyexams.com/a-level/geography/cie/past-papers/" },
      { label: "History", url: "https://www.savemyexams.com/a-level/history/cie/past-papers/" },
      { label: "Maths", url: "https://www.savemyexams.com/a-level/maths/cie/past-papers/" },
      { label: "Physics", url: "https://www.savemyexams.com/a-level/physics/cie/past-papers/" },
      { label: "Psychology", url: "https://www.savemyexams.com/a-level/psychology/cie/past-papers/" },
      { label: "Sociology", url: "https://www.savemyexams.com/a-level/sociology/cie/past-papers/" }
    ]
  },
  {
    title: "Save My Exams \u2014 A Level \u2014 Edexcel (International)", source: "sme", official: false, compact: true,
    links: [
      { label: "Arabic", url: "https://www.savemyexams.com/a-level/arabic/edexcel/past-papers/" },
      { label: "Business", url: "https://www.savemyexams.com/a-level/business/edexcel/past-papers/" },
      { label: "Chemistry", url: "https://www.savemyexams.com/a-level/chemistry/edexcel/past-papers/" },
      { label: "Chinese", url: "https://www.savemyexams.com/a-level/chinese/edexcel/past-papers/" },
      { label: "English Language", url: "https://www.savemyexams.com/a-level/english-language/edexcel/past-papers/" },
      { label: "English Literature", url: "https://www.savemyexams.com/a-level/english-literature/edexcel/past-papers/" },
      { label: "French", url: "https://www.savemyexams.com/a-level/french/edexcel/past-papers/" },
      { label: "Further Maths", url: "https://www.savemyexams.com/a-level/further-maths/edexcel/past-papers/" },
      { label: "Geography", url: "https://www.savemyexams.com/a-level/geography/edexcel/past-papers/" },
      { label: "History", url: "https://www.savemyexams.com/a-level/history/edexcel/past-papers/" },
      { label: "Maths", url: "https://www.savemyexams.com/a-level/maths/edexcel/past-papers/" },
      { label: "Physics", url: "https://www.savemyexams.com/a-level/physics/edexcel/past-papers/" },
      { label: "Psychology", url: "https://www.savemyexams.com/a-level/psychology/edexcel/past-papers/" }
    ]
  },
  {
    title: "Save My Exams — AP", source: "sme", official: false, compact: true,
    links: [
      { label: "All AP subjects", url: "https://www.savemyexams.com/ap/" },
      { label: "AP Biology", url: "https://www.savemyexams.com/ap/biology/" },
      { label: "AP Chemistry", url: "https://www.savemyexams.com/ap/chemistry/" },
      { label: "AP Physics", url: "https://www.savemyexams.com/ap/physics/" },
      { label: "AP Psychology", url: "https://www.savemyexams.com/ap/psychology/" },
      { label: "AP Statistics", url: "https://www.savemyexams.com/ap/statistics/" },
      { label: "AP Environmental Science", url: "https://www.savemyexams.com/ap/environmental-science/" },
      { label: "AP Calculus AB", url: "https://www.savemyexams.com/ap/maths/college-board/calculus-ab/20/" },
      { label: "AP Calculus BC", url: "https://www.savemyexams.com/ap/maths/college-board/calculus-bc/20/" },
      { label: "AP US History", url: "https://www.savemyexams.com/ap/history/college-board/us-history/23/" }
    ]
  }
];

function openHalfScreen(url, side) {
  const sw = window.screen.availWidth || 1200;
  const sh = window.screen.availHeight || 800;
  const x0 = window.screen.availLeft || 0;
  const y0 = window.screen.availTop || 0;
  const w = Math.floor(sw / 2);
  const left = side === "left" ? x0 : x0 + w;
  const features = `popup=yes,width=${w},height=${sh},left=${left},top=${y0},screenX=${left},screenY=${y0},resizable=yes,scrollbars=yes`;
  // A fixed name per side means opening a second link on the same side replaces the first.
  const win = window.open(url, side === "left" ? "pp-half-left" : "pp-half-right", features);
  if (win) { try { win.opener = null; win.focus(); } catch { /* optional */ } }
  return !!win;
}

// iPad/iPhone Safari draws a PDF iframe at its full length instead of scrolling inside it (you only see page 1),
// so this wrapper does the scrolling.
function ScrollFrame({ src, title, height, framed }) {
  const size = height ? { height } : { flex: 1, minHeight: 0 };
  return (
    <div style={{ ...size, width: "100%", overflow: "auto", WebkitOverflowScrolling: "touch", background: "#fff", ...(framed ? { border: "1px solid var(--border)", borderRadius: 8 } : null) }}>
      <iframe title={title} src={src} style={{ display: "block", width: "100%", height: "100%", border: 0, background: "#fff" }} />
    </div>
  );
}

function EmbedPane({ item, items, onPick, label }) {
  const [alt, setAlt] = useState(false);
  useEffect(() => { setAlt(false); }, [item && item.url]);
  const src = item ? (alt ? `https://docs.google.com/viewer?embedded=true&url=${encodeURIComponent(item.url)}` : item.url) : "";
  return (
    <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", border: "1px solid var(--border)", borderRadius: 10, overflow: "hidden", background: "var(--surface)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", borderBottom: "1px solid var(--border)" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <select className="pp-select" aria-label={label} style={{ padding: "5px 8px", fontSize: 12.5, width: "100%" }} value={item ? item.url : ""} onChange={(e) => onPick(e.target.value)}>
            {!item && <option value="">Choose a page…</option>}
            {items.map((i) => <option key={i.url} value={i.url}>{i.group}: {i.label}</option>)}
          </select>
        </div>
        {item && <button className="pp-btn pp-btn-ghost" style={{ padding: "4px 10px", fontSize: 12, flexShrink: 0 }} onClick={() => setAlt((v) => !v)}>{alt ? "Normal viewer" : "Blank? Try other viewer"}</button>}
        {item && <a className="pp-btn pp-btn-ghost" href={item.url} target="_blank" rel="noopener noreferrer" style={{ padding: "4px 10px", fontSize: 12, textDecoration: "none", flexShrink: 0 }}>New tab</a>}
      </div>
      {item && <div style={{ fontSize: 11.5, color: "var(--muted)", padding: "4px 12px", borderBottom: "1px solid var(--border)" }}>Large PDFs can take a few seconds. If this side stays blank, press “Blank? Try other viewer”, or use New tab.</div>}
      {item ? <ScrollFrame key={src} title={item.label} src={src} />
        : <div style={{ padding: 16, fontSize: 13, color: "var(--muted)" }}>Pick a page to show on this side.</div>}
    </div>
  );
}

function EmbedSplitViewer({ items, startUrl, startRight, onClose }) {
  const [left, setLeft] = useState(startUrl);
  const [right, setRight] = useState(startRight || null);
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  // Phone Back / browser Back closes the viewer instead of leaving the site.
  useEffect(() => {
    try { window.history.pushState({ ppSplit: true }, ""); } catch { /* optional */ }
    let popped = false;
    const onPop = () => { popped = true; onClose(); };
    window.addEventListener("popstate", onPop);
    return () => { window.removeEventListener("popstate", onPop); if (!popped) { try { window.history.back(); } catch { /* optional */ } } };
  }, []);
  const find = (u) => items.find((i) => i.url === u) || null;
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 80, background: "var(--bg)", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderBottom: "1px solid var(--border)", flexWrap: "wrap" }}>
        <button className="pp-btn pp-btn-primary" style={{ padding: "7px 14px", fontSize: 13, display: "inline-flex", alignItems: "center", gap: 6 }} onClick={onClose}>← Back</button>
        <div style={{ flex: 1, minWidth: 160 }}>
          <div className="pp-serif" style={{ fontSize: 16, fontWeight: 700 }}>Split view</div>
          <div style={{ fontSize: 11.5, color: "var(--muted)" }}>Two documents side by side. Use the picker on each side to switch, for example from a question paper to its mark scheme. If a side stays blank, use New tab.</div>
        </div>
        <button className="pp-btn pp-btn-ghost" style={{ padding: "6px 14px", fontSize: 12.5 }} onClick={() => { setLeft(right); setRight(left); }}>Swap sides</button>
        <button className="pp-btn pp-btn-ghost" style={{ padding: 7, borderRadius: 999 }} onClick={onClose} aria-label="Close split view"><X size={16} /></button>
      </div>
      <div className="pp-split" style={{ flex: 1, minHeight: 0, padding: 10 }}>
        <EmbedPane item={find(left)} items={items} onPick={setLeft} label="Left page" />
        <EmbedPane item={find(right)} items={items} onPick={setRight} label="Right page" />
      </div>
    </div>
  );
}

// Maps a Cambridge subject title onto the site's own subject names so colors match notes and files.
function cieColor(name) {
  const n = name.toLowerCase();
  const map = [["further", "Math"], ["mathematics", "Math"], ["physics", "Physics"], ["chemistry", "Chemistry"], ["biology", "Biology"], ["computer science", "Computer Science"],
    ["information technology", "Computing"], ["digital media", "Computing"], ["economics", "Economics"], ["business", "Business"], ["accounting", "Business"], ["history", "History"],
    ["english", "English"], ["general paper", "English"], ["french", "French"], ["arabic", "Arabic"], ["islamic", "Islamic"], ["environmental", "Science"], ["marine", "Science"], ["psychology", "Science"]];
  const hit = map.find(([k]) => n.includes(k));
  return subjectColor(hit ? hit[1] : name.replace(/^(AS & A Level|IGCSE)\s*/, ""));
}
function cieShortName(name) { return name.replace(/^AS & A Level\s*/, "").replace(/\s*\((\d{4})\).*$/, ""); }
function cieCode(name) { const m = name.match(/\((\d{4})\)/); return m ? m[1] : ""; }
function paperLabel(pn) { return /^\d{2}$/.test(pn) ? `Paper ${pn[0]} · Variant ${pn[1]}` : `Paper ${pn}`; }

// Older papers: Save My Exams pages for a Cambridge subject, found from the lists already in RESOURCE_GROUPS.
function smeLinksFor(level, name) {
  const norm = (t) => t.toLowerCase().replace(/^as & a level\s*/, "").replace(/\s*\(\d{4}\).*$/, "").replace(/\s*[-–]\s*(foreign|first) language/, "").replace(/\s*&\s*/g, " and ").trim();
  const alias = { "mathematics": "maths", "mathematics (further)": "further maths", "business studies": "business", "english - first language": "english language" };
  let n = norm(name); n = alias[n] || n;
  const groups = level === "IGCSE" ? [["IGCSE", "Save My Exams \u2014 IGCSE \u2014 Cambridge"]] : [["AS Level", "Save My Exams \u2014 AS Level \u2014 Cambridge"], ["A Level", "Save My Exams \u2014 A Level \u2014 Cambridge"]];
  const out = [];
  groups.forEach(([lab, title]) => {
    const g = RESOURCE_GROUPS.find((x) => x.title === title);
    const hit = g && g.links.find((l) => l.label.toLowerCase() === n);
    if (hit) out.push({ label: lab, url: hit.url });
  });
  return out;
}
function SmePanel({ links, onHalf, empty }) {
  const btn = { padding: "4px 10px", fontSize: 12 };
  return (
    <div style={{ marginTop: 14, padding: "12px 14px", borderRadius: 12, background: "var(--bg)", border: "1px solid var(--border)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
        <b style={{ fontSize: 13.5 }}>Older papers on Save My Exams</b><GradeTag text="Third-party" />
      </div>
      <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 8 }}>Years that Cambridge no longer shows publicly. Some pages ask you to sign in. Use the half-screen buttons to put it beside a Cambridge paper.</div>
      {links.length === 0 && <div style={{ fontSize: 12.5, color: "var(--muted)" }}>{empty || "There isn't a Save My Exams page for this subject yet."}</div>}
      {links.map((l) => (
        <div key={l.url} style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", padding: "5px 0" }}>
          <span style={{ fontSize: 13, fontWeight: 600, minWidth: 82 }}>{l.label}</span>
          <a className="pp-btn pp-btn-ghost" style={{ ...btn, textDecoration: "none" }} href={l.url} target="_blank" rel="noopener noreferrer">New tab</a>
          <button className="pp-btn pp-btn-primary" style={btn} onClick={() => onHalf(l.url, "left")}>Left half</button>
          <button className="pp-btn pp-btn-primary" style={btn} onClick={() => onHalf(l.url, "right")}>Right half</button>
        </div>
      ))}
    </div>
  );
}

function CambridgePapers({ onOpen, onHalf, preset }) {
  const [index, setIndex] = useState(null);
  const [failed, setFailed] = useState(false);
  const [level, setLevel] = useState("IGCSE");
  const [slug, setSlug] = useState("");
  const [seriesName, setSeriesName] = useState("");
  const [variant, setVariant] = useLocalState("preplist:variant", "");
  useEffect(() => {
    fetch("cambridge-papers.json" + (window.__ppVersion ? "?v=" + encodeURIComponent(window.__ppVersion) : "")).then((r) => r.json()).then(setIndex).catch(() => setFailed(true));
  }, []);
  useEffect(() => {
    if (!preset || !index) return;
    const subjectMatch = index.subjects.find((x) => x.slug === preset.slug);
    setLevel(preset.level); setSlug(preset.slug); setSeriesName(subjectMatch ? Object.keys(subjectMatch.series)[0] || "" : "");
    const el = document.getElementById("cambridge-picker");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [preset, index]);
  if (failed) return null;
  if (!index) return <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 18 }}>Loading the Cambridge paper list…</div>;
  const subjects = index.subjects.filter((s) => s.level === level);
  const subj = subjects.find((s) => s.slug === slug);
  const seriesList = subj ? Object.keys(subj.series) : [];
  const series = subj && subj.series[seriesName];
  const url = (p) => index.base + p;
  const docsFor = () => {
    const out = [];
    Object.entries(subj.series).forEach(([sn, papers]) => Object.entries(papers).forEach(([pn, d]) => {
      if (d.qp) out.push({ url: url(d.qp), label: `${sn} · Paper ${pn} · Question paper`, group: subj.name });
      if (d.ms) out.push({ url: url(d.ms), label: `${sn} · Paper ${pn} · Mark scheme`, group: subj.name });
    }));
    return out;
  };
  const open = (left, right) => onOpen(docsFor(), url(left), right ? url(right) : null);
  const sel = { padding: "8px 10px", fontSize: 14, width: "100%" };
  const btn = { padding: "4px 10px", fontSize: 12 };
  return (
    <div id="cambridge-picker" className="pp-card" style={{ borderRadius: 10, padding: 14, marginBottom: 22 }}>
      <div className="pp-serif" style={{ fontSize: 16, fontWeight: 700, marginBottom: 2 }}>Cambridge papers and mark schemes — pick and open</div>
      <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 10 }}>Each question paper and each mark scheme is its own option: "Open" shows it in the split view (pick the other document on the second side), "New tab" opens it on its own. These are links to Cambridge's own files (nothing is copied). Cambridge's public pages only list the latest series and specimen papers — older years need a school login with Cambridge.</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <div style={{ display: "flex", gap: 6, width: "100%" }}>
          {[["IGCSE", "IGCSE"], ["AS & A Level", "AS & A Level"]].map(([v, l]) => (
            <button key={v} className={`pp-chip ${level === v ? "selected" : ""}`} onClick={() => { setLevel(v); setSlug(""); setSeriesName(""); }}>{l}</button>
          ))}
        </div>
        <div style={{ width: "100%", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 8 }}>
          {subjects.map((x) => {
            const c = cieColor(x.name);
            const on = x.slug === slug;
            return (
              <button key={x.slug} type="button" onClick={() => { setSlug(x.slug); setSeriesName(Object.keys(x.series)[0] || ""); }}
                style={{ textAlign: "left", cursor: "pointer", font: "inherit", background: c.bg, color: c.fg, border: `2px solid ${on ? c.fg : "transparent"}`, borderRadius: 12, padding: "9px 11px", display: "flex", flexDirection: "column", gap: 2, boxShadow: on ? "0 2px 8px rgba(13,27,42,0.15)" : "none", transition: "transform 0.12s ease" }}>
                <span style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.25 }}>{cieShortName(x.name)}</span>
                <span style={{ fontSize: 11, fontWeight: 600, opacity: 0.7 }}>{cieCode(x.name)}{x.name.includes("AS only") ? " · AS only" : ""}</span>
              </button>
            );
          })}
        </div>
        {subj && (
          <div style={{ width: 170 }}>
            <select className="pp-select" aria-label="Exam series" style={sel} value={seriesName} onChange={(e) => setSeriesName(e.target.value)}>
              {seriesList.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
        )}
      </div>
      {series && (() => {
        const vs = [...new Set(Object.keys(series).filter((k) => /^\d{2}$/.test(k)).map((k) => k[1]))].sort();
        if (vs.length < 2) return null;
        return (
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", margin: "2px 0 8px" }}>
            <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--muted)" }}>Variant</span>
            {["", ...vs].map((v) => <button key={v || "all"} className={`pp-chip ${variant === v ? "selected" : ""}`} onClick={() => setVariant(v)}>{v ? `Variant ${v}` : "All"}</button>)}
          </div>
        );
      })()}
      {subj && seriesList.length === 0 && <div style={{ fontSize: 13, color: "var(--muted)" }}>Cambridge hasn't published any papers for this subject on its public page.</div>}
      {series && Object.keys(series).filter((k) => !variant || !/^\d{2}$/.test(k) || k[1] === variant).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((pn) => {
        const d = series[pn];
        return (
          <div key={pn} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "8px 0 8px 12px", borderTop: "1px solid var(--border)", borderLeft: `4px solid ${cieColor(subj.name).fg}`, borderLeftColor: cieColor(subj.name).bg, marginTop: 6, borderRadius: 4 }}>
            <b style={{ fontSize: 13.5, minWidth: 130 }}>{paperLabel(pn)}</b>
            {d.qp && <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}><span style={{ fontSize: 12, color: "var(--muted)" }}>Question paper</span>
              <button className="pp-btn pp-btn-ghost" style={btn} onClick={() => open(d.qp, null)}>Open</button>
              <a className="pp-btn pp-btn-ghost" style={{ ...btn, textDecoration: "none" }} href={url(d.qp)} target="_blank" rel="noopener noreferrer">New tab</a>
              <button className="pp-btn pp-btn-ghost" style={btn} onClick={() => onHalf(url(d.qp), "left")}>Left half</button>
              <button className="pp-btn pp-btn-ghost" style={btn} onClick={() => onHalf(url(d.qp), "right")}>Right half</button></span>}
            {d.ms && <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}><span style={{ fontSize: 12, color: "var(--muted)" }}>Mark scheme</span>
              <button className="pp-btn pp-btn-ghost" style={btn} onClick={() => open(d.ms, null)}>Open</button>
              <a className="pp-btn pp-btn-ghost" style={{ ...btn, textDecoration: "none" }} href={url(d.ms)} target="_blank" rel="noopener noreferrer">New tab</a>
              <button className="pp-btn pp-btn-ghost" style={btn} onClick={() => onHalf(url(d.ms), "left")}>Left half</button>
              <button className="pp-btn pp-btn-ghost" style={btn} onClick={() => onHalf(url(d.ms), "right")}>Right half</button></span>}
            {d.qp && d.ms && <button className="pp-btn pp-btn-primary" style={btn} onClick={() => open(d.qp, d.ms)}>Paper + mark scheme side by side</button>}
            {d.qp && d.ms && <button className="pp-btn pp-btn-ghost" style={btn} onClick={() => { onHalf(url(d.qp), "left"); onHalf(url(d.ms), "right"); }} title="Opens two windows, one on each half of your screen">Two half-screen windows</button>}
          </div>
        );
      })}
      {subj && <SmePanel links={smeLinksFor(level, subj.name)} onHalf={onHalf} />}
    </div>
  );
}

function DocRow({ label, color, parts, docs, onOpen, onHalf, base }) {
  const btn = { padding: "4px 10px", fontSize: 12 };
  const full = (p) => base + p.url;
  const both = parts.length > 1 ? parts.slice(0, 2) : null;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "8px 0 8px 12px", borderTop: "1px solid var(--border)", borderLeft: `4px solid ${color}`, marginTop: 6, borderRadius: 4 }}>
      <b style={{ fontSize: 13.5, minWidth: 130 }}>{label}</b>
      {parts.map((p) => (
        <span key={p.label} style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
          <span style={{ fontSize: 12, color: "var(--muted)" }}>{p.label}</span>
          <button className="pp-btn pp-btn-ghost" style={btn} onClick={() => onOpen(docs, full(p), null)}>Open</button>
          <a className="pp-btn pp-btn-ghost" style={{ ...btn, textDecoration: "none" }} href={full(p)} target="_blank" rel="noopener noreferrer">New tab</a>
          <button className="pp-btn pp-btn-ghost" style={btn} onClick={() => onHalf(full(p), "left")}>Left half</button>
          <button className="pp-btn pp-btn-ghost" style={btn} onClick={() => onHalf(full(p), "right")}>Right half</button>
        </span>
      ))}
      {both && <button className="pp-btn pp-btn-primary" style={btn} onClick={() => onOpen(docs, full(both[0]), full(both[1]))}>{both[0].label} + {both[1].label.toLowerCase()} side by side</button>}
    </div>
  );
}

function ExtraPapers({ source, onOpen, onHalf }) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [slug, setSlug] = useState("");
  useEffect(() => {
    fetch("papers-extra.json" + (window.__ppVersion ? "?v=" + encodeURIComponent(window.__ppVersion) : "")).then((r) => r.json()).then(setData).catch(() => setFailed(true));
  }, []);
  if (failed) return <div style={{ fontSize: 13, color: "var(--muted)" }}>Couldn't load the paper list. Check your connection and refresh.</div>;
  if (!data) return <Loading label="Loading papers…" />;
  const head = (t, sub) => (
    <div style={{ marginBottom: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}><div className="pp-serif" style={{ fontSize: 16, fontWeight: 700 }}>{t}</div><GradeTag text="Official" /></div>
      {sub && <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 3 }}>{sub}</div>}
    </div>
  );
  if (source === "ap") {
    const base = data.ap.base;
    const subj = data.ap.subjects.find((x) => x.slug === slug);
    const c = subj ? cieColor(subj.name) : null;
    const docs = subj ? Object.entries(subj.years).sort((x, y) => y[0] - x[0]).flatMap(([y, d]) => [d.qp && { url: base + d.qp, label: `${y} · Free-response questions`, group: subj.name }, d.ms && { url: base + d.ms, label: `${y} · Scoring guidelines`, group: subj.name }].filter(Boolean)) : [];
    return (
      <div className="pp-card" style={{ borderRadius: 16, padding: 16, marginBottom: 22 }}>
        {head("AP free-response questions", "Official College Board papers by course. Each year has the questions, the scoring guidelines, and (where published) the Chief Reader report.")}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))", gap: 8, marginBottom: 8 }}>
          {data.ap.subjects.map((x) => {
            const cc = cieColor(x.name); const on = x.slug === slug;
            return <button key={x.slug} type="button" onClick={() => setSlug(x.slug)} style={{ textAlign: "left", cursor: "pointer", font: "inherit", background: cc.bg, color: cc.fg, border: `2px solid ${on ? cc.fg : "transparent"}`, borderRadius: 12, padding: "9px 11px", fontSize: 13, fontWeight: 700, lineHeight: 1.25 }}>{x.name.replace(/^AP /, "")}</button>;
          })}
        </div>
        {!subj && <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 10 }}>Pick a course to see its papers.</div>}
        {subj && Object.entries(subj.years).sort((x, y) => y[0] - x[0]).map(([y, d]) => (
          <DocRow key={y} label={`AP ${y}`} color={c.bg} base={base} docs={docs} onOpen={onOpen} onHalf={onHalf}
            parts={[d.qp && { label: "Questions", url: d.qp }, d.ms && { label: "Scoring guidelines", url: d.ms }, d.rep && { label: "Chief Reader report", url: d.rep }].filter(Boolean)} />
        ))}
      </div>
    );
  }
  if (source === "sat") {
    const base = data.sat.base;
    const col = subjectColor("Math");
    const sections = [["Digital SAT practice tests", "Full-length official tests with answers and scoring guides.", data.sat.tests], ["SAT practice essays", "Official essay prompts with score explanations.", data.sat.essays], ["PSAT practice tests", "PSAT 8/9, PSAT 10 and PSAT/NMSQT.", data.sat.psat]];
    return (
      <div>
        {sections.map(([t, sub, list]) => {
          const docs = list.flatMap((x) => [x.qp && { url: base + x.qp, label: x.name, group: t }, x.ans && { url: base + x.ans, label: `${x.name} · Answers`, group: t }, x.ms && { url: base + x.ms, label: `${x.name} · Scoring`, group: t }].filter(Boolean));
          return (
            <div key={t} className="pp-card" style={{ borderRadius: 16, padding: 16, marginBottom: 16 }}>
              {head(t, sub)}
              {list.map((x) => <DocRow key={x.name} label={x.name} color={col.bg} base={base} docs={docs} onOpen={onOpen} onHalf={onHalf}
                parts={[x.qp && { label: "Test", url: x.qp }, x.ans && { label: "Answers", url: x.ans }, x.ms && { label: "Scoring", url: x.ms }].filter(Boolean)} />)}
            </div>
          );
        })}
      </div>
    );
  }
  return (
    <div>
      <div className="pp-card" style={{ borderRadius: 16, padding: 16, marginBottom: 16 }}>
        {head("Edexcel International GCSE", "Pick a subject, then on Pearson's page choose Past papers and your exam series. Papers and mark schemes open from Pearson itself.")}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))", gap: 8 }}>
          {data.edexcel.igcse.map((x) => {
            const cc = cieColor(x.name);
            return <a key={x.url} href={x.url} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none", background: cc.bg, color: cc.fg, borderRadius: 12, padding: "10px 12px", fontSize: 13, fontWeight: 700, lineHeight: 1.25, display: "flex", justifyContent: "space-between", gap: 6 }}><span>{x.name}</span><span aria-hidden="true">↗</span></a>;
          })}
        </div>
      </div>
      <div className="pp-card" style={{ borderRadius: 16, padding: 16, marginBottom: 16 }}>
        {head("Edexcel International Advanced Level (IAL)", "Pearson's official finder covers AS and A Level subjects: choose International Advanced Level, then your subject and exam series.")}
        <a className="pp-btn pp-btn-primary" style={{ padding: "8px 16px", fontSize: 13, textDecoration: "none", display: "inline-block" }} href={data.edexcel.finder} target="_blank" rel="noopener noreferrer">Open Pearson's past paper finder ↗</a>
      </div>
      {[["Older Edexcel IGCSE papers on Save My Exams", "Save My Exams \u2014 IGCSE \u2014 Edexcel"], ["Older Edexcel International A Level papers on Save My Exams", "Save My Exams \u2014 A Level \u2014 Edexcel (International)"]].map(([t, gt]) => {
        const g = RESOURCE_GROUPS.find((x) => x.title === gt);
        if (!g) return null;
        return (
          <div key={t} className="pp-card" style={{ borderRadius: 16, padding: 16, marginBottom: 16 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}><div className="pp-serif" style={{ fontSize: 16, fontWeight: 700 }}>{t}</div><GradeTag text="Third-party" /></div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 8 }}>
              {g.links.map((l) => {
                const cc = cieColor(l.label);
                return (
                  <div key={l.url} style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 10px", borderRadius: 12, background: cc.bg, color: cc.fg }}>
                    <span style={{ flex: 1, fontSize: 13, fontWeight: 700 }}>{l.label}</span>
                    <a className="pp-cover-btn" style={{ textDecoration: "none", width: "auto", padding: "0 9px", fontSize: 12, fontWeight: 700 }} href={l.url} target="_blank" rel="noopener noreferrer">Tab</a>
                    <button className="pp-cover-btn" style={{ width: "auto", padding: "0 9px", fontSize: 12, fontWeight: 700 }} onClick={() => onHalf(l.url, "left")}>Left</button>
                    <button className="pp-cover-btn" style={{ width: "auto", padding: "0 9px", fontSize: 12, fontWeight: 700 }} onClick={() => onHalf(l.url, "right")}>Right</button>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const PAPER_SOURCES = [
  { id: "cambridge", label: "Cambridge" },
  { id: "edexcel", label: "Edexcel" },
  { id: "sat", label: "SAT" },
  { id: "ap", label: "AP" },
  { id: "ib", label: "IB" },
  { id: "sme", label: "Save My Exams" }
];

function PastPapersView() {
  const notify = useToast();
  const [source, setSource] = useLocalState("preplist:paperSource", "cambridge");
  const [preset, setPreset] = useState(null);
  const [split, setSplit] = useState(null);
  const embedItems = RESOURCE_GROUPS.flatMap((g) => g.links.filter((l) => l.embed).map((l) => ({ ...l, group: g.title })));
  const openSplit = (v) => { markStudiedToday(); setSplit(v); };
  const half = (url, side) => { if (openHalfScreen(url, side)) markStudiedToday(); else notify({ kind: "error", text: "Your browser blocked the pop-up. Allow pop-ups for this site, then try again." }); };
  return (
    <div onClickCapture={(e) => { if (e.target.closest && e.target.closest('a[target="_blank"]')) markStudiedToday(); }}>
      <div className="pp-card" style={{ borderRadius: 10, padding: 14, marginBottom: 18, fontSize: 13, lineHeight: 1.55 }}>
        <div className="pp-serif" style={{ fontSize: 15.5, fontWeight: 700, marginBottom: 6 }}>Past papers — pick your exam board</div>
        Past papers belong to the exam boards, and Cambridge doesn't allow them to be republished on other websites — so this page links to the official sources instead of copying them.
        <b>Cambridge:</b> choose a subject and pick papers, and each question paper and mark scheme opens straight into a split screen (side by side, or stacked on a phone) — the PDFs stay inside the split. <b>Other sites</b> (Pearson, College Board, the IB, Save My Exams) refuse to be shown inside other websites, so use <b>Open</b> (new tab) or <b>Left half</b> / <b>Right half</b>, which open a window on that half of your screen; a PDF you open inside that window stays in it.
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 18 }} role="tablist" aria-label="Past paper source">
        {PAPER_SOURCES.map((p) => (
          <button key={p.id} role="tab" aria-selected={source === p.id} className={`pp-btn ${source === p.id ? "pp-btn-primary" : "pp-btn-ghost"}`} style={{ padding: "7px 16px", fontSize: 13.5 }} onClick={() => setSource(p.id)}>{p.label}</button>
        ))}
      </div>
      {source === "cambridge" && <CambridgePapers preset={preset} onHalf={half} onOpen={(items, left, right) => openSplit({ items, left, right })} />}
      {(source === "ap" || source === "sat" || source === "edexcel") && <ExtraPapers source={source} onHalf={half} onOpen={(items, left, right) => openSplit({ items, left, right })} />}
      {RESOURCE_GROUPS.filter((g) => g.source === source && !["ap", "sat", "edexcel", "cambridge"].includes(source)).map((g) => (
        <div key={g.title} style={{ marginBottom: 22 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <div className="pp-serif" style={{ fontSize: 16, fontWeight: 700 }}>{g.title}</div>
            <GradeTag text={g.official ? "Official" : "Third-party"} />
          </div>
          {g.note && <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 8 }}>{g.note}</div>}
          <div style={{ display: "grid", gridTemplateColumns: g.compact ? "repeat(auto-fill, minmax(300px, 1fr))" : "repeat(auto-fill, minmax(360px, 1fr))", gap: 8 }}>
            {g.links.map((l) => (
              <div key={l.url} className="pp-card" style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 12px", borderRadius: 8 }}>
                <div style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 600 }}>{l.label}</div>
                <a className="pp-btn pp-btn-ghost" href={l.url} target="_blank" rel="noopener noreferrer" style={{ padding: "5px 10px", fontSize: 12, textDecoration: "none", flexShrink: 0 }}>Open</a>
                {l.pick ? (
                  <button className="pp-btn pp-btn-primary" onClick={() => setPreset({ ...l.pick, n: Date.now() })} style={{ padding: "5px 10px", fontSize: 12, flexShrink: 0 }} title="Choose a paper and mark scheme and open them side by side">Pick papers</button>
                ) : l.embed ? (
                  <button className="pp-btn pp-btn-primary" onClick={() => openSplit({ items: embedItems, left: l.url, right: null })} style={{ padding: "5px 10px", fontSize: 12, flexShrink: 0 }} title="Show this beside another page, inside this site">Split view</button>
                ) : (
                  <>
                    <button className="pp-btn pp-btn-ghost" onClick={() => half(l.url, "left")} style={{ padding: "5px 8px", fontSize: 12, flexShrink: 0 }} title="This site can't be shown inside other pages, so this tries a window on the left half of your screen">Left half</button>
                    <button className="pp-btn pp-btn-ghost" onClick={() => half(l.url, "right")} style={{ padding: "5px 8px", fontSize: 12, flexShrink: 0 }} title="This site can't be shown inside other pages, so this tries a window on the right half of your screen">Right half</button>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
      {split && <EmbedSplitViewer items={split.items} startUrl={split.left} startRight={split.right} onClose={() => setSplit(null)} />}
    </div>
  );
}

function fmtClock(total) {
  const s = Math.max(0, Math.round(total));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/* ---------------------------------------------------------------------- */
/* Flashcards — your own decks, stored on this device. Cards you get      */
/* right move up a box and show less often.                               */
/* ---------------------------------------------------------------------- */

let tesseractPromise = null;
function loadTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (!tesseractPromise) {
    tesseractPromise = new Promise((resolve, reject) => {
      const sc = document.createElement("script");
      sc.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
      sc.onload = () => resolve(window.Tesseract);
      sc.onerror = () => { tesseractPromise = null; reject(new Error("load")); };
      document.head.appendChild(sc);
    });
  }
  return tesseractPromise;
}

// Turns text read from a photo into flashcard suggestions. This is simple
// pattern matching (term: definition, question lines, "X is Y"), not AI, so
// the suggestions are shown for checking before anything is added.
function cardsFromText(text) {
  const clean = (l) => l.replace(/\s+/g, " ").replace(/^[\u2022\u00b7*\-–—]+\s*/, "").replace(/^\(?\d{1,2}[.)]\s+/, "").trim();
  const raw = text.split(/\r?\n/).map(clean).filter((l) => l.length > 2);
  const items = [];
  for (const line of raw) {
    const prev = items[items.length - 1];
    if (prev && /^[a-z]/.test(line) && !/[.?!:]$/.test(prev)) items[items.length - 1] = `${prev} ${line}`;
    else items.push(line);
  }
  const cards = []; const skipped = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    let m = it.match(/^(.{2,60}?)\s*(?::|\s[-–—=]\s)\s*(.{3,})$/);
    if (m) { cards.push({ front: m[1].trim(), back: m[2].trim() }); continue; }
    if (/\?$/.test(it) && items[i + 1]) { cards.push({ front: it, back: items[i + 1] }); i++; continue; }
    m = it.match(/^(.{3,60}?)\s+(is defined as|refers to|means|is|are)\s+(.{3,})$/i);
    if (m) {
      const verb = m[2].toLowerCase();
      m[1] = m[1].replace(/^(A|An|The)\s/, (w) => w.toLowerCase());
      const front = verb === "means" ? `What does ${m[1]} mean?` : verb === "refers to" ? `What does ${m[1]} refer to?` : verb === "is defined as" ? `How is ${m[1]} defined?` : `What ${verb} ${m[1]}?`;
      cards.push({ front, back: m[3].replace(/[.]$/, "") });
      continue;
    }
    skipped.push(it);
  }
  return { cards, skipped };
}

const STUDY_TECHNIQUES = [
  { name: "Active recall", tag: "Strongly supported", color: "Biology", time: "10 to 20 min", go: ["flashcards", "Open flashcards"],
    blurb: "Test yourself instead of rereading. Pulling an answer out of your memory is what makes it stick.",
    steps: ["Read a topic once, then close the book.", "Ask yourself questions or use flashcards and answer out loud or on paper.", "Check the answers and mark the ones you missed.", "Come back to the missed ones first."], best: "Definitions, formulas, facts, vocabulary" },
  { name: "Spaced repetition", tag: "Strongly supported", color: "Chemistry", time: "5 to 10 min a day", go: ["flashcards", "Open flashcards"],
    blurb: "Review the same thing at growing gaps, like 1 day, 3 days, 1 week, 2 weeks. Forgetting a little between reviews makes memory stronger.",
    steps: ["Put new cards in box 1 and review them tomorrow.", "Get a card right: move it up a box and see it less often.", "Get it wrong: back to box 1.", "Our flashcards already do this for you."], best: "Anything you need to remember for weeks" },
  { name: "Past paper practice", tag: "Strongly supported", color: "Math", time: "1 to 2 hours", go: ["papers", "Open past papers"],
    blurb: "Practice under exam conditions, then learn from the mark scheme. It is active recall plus learning how the exam asks questions.",
    steps: ["Time yourself and use only what the exam allows.", "Mark it with the mark scheme, line by line.", "Write down each mistake and why you made it.", "Redo the topics you lost marks on a few days later."], best: "Final months, every subject" },
  { name: "Blurting", tag: "Recall", color: "Physics", time: "15 min", go: ["blurt", "Open the blurting tool"],
    blurb: "Write everything you remember about a topic on a blank page, then fill the gaps.",
    steps: ["Study a topic for 10 minutes, then close everything.", "Write all you remember on a blank page.", "Open your notes and add what you missed in a different color.", "Repeat the missing parts after a day."], best: "Biology, History, Geography, any content-heavy topic" },
  { name: "Feynman technique", tag: "Understanding", color: "Computer Science", time: "15 to 25 min", go: null,
    blurb: "If you can't explain it simply, you don't understand it yet.",
    steps: ["Pick a concept and explain it as if to a 10-year-old.", "Notice where you get stuck or use jargon.", "Go back to your notes and fill that gap.", "Explain it again, shorter and simpler."], best: "Hard ideas in science, maths and economics" },
  { name: "Interleaving", tag: "Well supported", color: "Economics", time: "A whole session", go: null,
    blurb: "Mix topics or problem types in one session instead of doing one topic for hours. It feels harder but teaches you to choose the right method.",
    steps: ["List 3 to 4 topics you've covered.", "Do 3 to 5 questions from each, in mixed order.", "For each question, first decide what type it is.", "Review the ones you picked the wrong method for."], best: "Maths, physics, chemistry calculations" },
  { name: "Pomodoro", tag: "Focus", color: "Business", time: "25 + 5 min cycles", go: ["tools", "Open the timer"],
    blurb: "Short focused sprints with real breaks, so you stay sharp and don't burn out.",
    steps: ["Pick one task and set a 25-minute timer.", "Phone away, work on only that task.", "Take a 5-minute break and move around.", "After 4 rounds, take a 20 to 30 minute break."], best: "Starting when you don't feel like it" },
  { name: "Cornell notes", tag: "Note-taking", color: "English", time: "While in class", go: ["cornell", "Open the Cornell template"],
    blurb: "Take notes in a layout that turns into study questions later.",
    steps: ["Divide the page: a narrow left column, a wide right column, a strip at the bottom.", "Write notes in the right column during class.", "Afterwards, write questions in the left column.", "Cover the right side and answer the questions. Write a summary at the bottom."], best: "Lessons and lectures" },
  { name: "Mind maps", tag: "Connections", color: "History", time: "15 to 20 min", go: ["mindmap", "Open the mind map maker"],
    blurb: "Draw a topic as a web to see how ideas connect. Best done from memory, then checked.",
    steps: ["Write the topic in the middle.", "Draw branches for the main ideas from memory.", "Add details and examples to each branch.", "Check your notes and add what's missing."], best: "Essay subjects and big-picture revision" },
  { name: "SQ3R", tag: "Reading", color: "Islamic", time: "30 to 45 min", go: null,
    blurb: "A five-step method for getting more out of a textbook chapter.",
    steps: ["Survey: skim the headings and summaries.", "Question: turn headings into questions.", "Read: read to answer your questions.", "Recite: answer them aloud from memory.", "Review: go over it again later."], best: "Textbook chapters" },
  { name: "Dual coding", tag: "Visuals", color: "Arabic", time: "10 to 15 min", go: null,
    blurb: "Pair words with simple drawings so you remember in two ways.",
    steps: ["Take a process or idea in your notes.", "Draw a quick diagram, flowchart or sketch of it.", "Label it in your own words.", "Next time, redraw it from memory."], best: "Processes, cycles, systems, timelines" }
];

function TechniquesView({ onGo, onSwitchToCards, onSwitchSub }) {
  const [open, setOpen] = useState(null);
  return (
    <div>
      <div className="pp-sub" style={{ maxWidth: 640, marginBottom: 18 }}>
        Testing yourself, spacing out your revision and mixing topics all beat rereading and highlighting. The first three methods are the strongest. Tap a method to see the steps.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))", gap: 14 }}>
        {STUDY_TECHNIQUES.map((t, i) => {
          const c = subjectColor(t.color);
          const on = open === t.name;
          return (
            <div key={t.name} className="pp-card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ width: 30, height: 30, borderRadius: 10, background: c.bg, color: c.fg, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700, flexShrink: 0 }}>{i + 1}</span>
                <span style={{ fontSize: 15.5, fontWeight: 700, letterSpacing: "-0.01em", flex: 1 }}>{t.name}</span>
                <span style={{ background: c.bg, color: c.fg, padding: "2px 9px", borderRadius: 999, fontSize: 11.5, fontWeight: 700, whiteSpace: "nowrap" }}>{t.tag}</span>
              </div>
              <div style={{ fontSize: 13.5, lineHeight: 1.55 }}>{t.blurb}</div>
              <div className="pp-sub" style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", fontSize: 12.5 }}>
                <Clock size={13} /> {t.time} <span style={{ opacity: 0.5 }}>·</span> {t.best}
              </div>
              {on && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: 4 }}>
                  {t.steps.map((st, k) => (
                    <div key={st} style={{ display: "flex", gap: 10, fontSize: 13.5, lineHeight: 1.5 }}>
                      <span style={{ flexShrink: 0, width: 20, height: 20, borderRadius: 99, border: "1.5px solid var(--border)", fontSize: 11, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--muted)" }}>{k + 1}</span>
                      <span>{st}</span>
                    </div>
                  ))}
                </div>
              )}
              <div style={{ display: "flex", gap: 8, marginTop: "auto", paddingTop: 4, flexWrap: "wrap" }}>
                <button className="pp-btn pp-btn-ghost" style={{ padding: "7px 13px", fontSize: 12.5 }} onClick={() => setOpen(on ? null : t.name)}>{on ? "Hide steps" : "How to do it"}</button>
                {t.go && <button className="pp-btn pp-btn-primary" style={{ padding: "7px 13px", fontSize: 12.5 }} onClick={() => (t.go[0] === "flashcards" ? onSwitchToCards() : ["blurt", "cornell", "mindmap"].includes(t.go[0]) ? onSwitchSub(t.go[0]) : onGo(t.go[0]))}>{t.go[1]}</button>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Study Hub tools: blurting, Cornell notes, mind maps                      */
/* ---------------------------------------------------------------------- */

const BLURT_STOP = new Set("the and for are was were that this with from have has had not but you your they them their its can will would could should about into also than then there these those which what when where while been being such each other more most some any all one two use used using make made very just like over only same both because".split(" "));
const blurtTokens = (t) => t.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
const blurtIsKey = (w) => (w.length >= 4 && !BLURT_STOP.has(w)) || /\d/.test(w);
const blurtKey = (w) => (/\d/.test(w) ? w : w.slice(0, 5));
function blurtSplit(text) {
  const out = [];
  text.split(/\n+/).forEach((line) => {
    const clean = line.replace(/^[\s\-•*·]+/, "").replace(/^\d+[.)]\s+/, "").trim();
    if (!clean) return;
    const parts = clean.length > 220 ? (clean.match(/[^.!?]+[.!?]*/g) || [clean]) : [clean];
    parts.forEach((p) => { const s = p.trim(); if (s.split(/\s+/).length >= 3 && blurtTokens(s).some(blurtIsKey)) out.push(s); });
  });
  return out.slice(0, 60);
}
function blurtCover(point, blurt) {
  const have = new Set(blurtTokens(blurt).filter(blurtIsKey).map(blurtKey));
  const keys = Array.from(new Set(blurtTokens(point).filter(blurtIsKey).map(blurtKey)));
  if (!keys.length) return 0;
  return keys.filter((k) => have.has(k)).length / keys.length;
}
function blurtCloze(point) {
  const words = point.match(/[A-Za-z0-9]+/g) || [];
  const keys = Array.from(new Set(words.filter(blurtIsKey))).sort((a, b) => b.length - a.length);
  const hide = new Set(keys.slice(0, Math.max(1, Math.ceil(keys.length * 0.6))).map((w) => w.toLowerCase()));
  return point.replace(/[A-Za-z0-9]+/g, (w) => (hide.has(w.toLowerCase()) ? "_".repeat(Math.min(Math.max(w.length, 4), 9)) : w));
}
const BLURT_TONE = { g: ["#DDF3E4", "#2E9E5B", "Got it"], y: ["#FCEFC7", "#C28A12", "Partly"], r: ["#F8DADA", "#C8454A", "Missed"], u: ["color-mix(in srgb, var(--text) 6%, transparent)", "var(--muted)", "Tap to rate"] };
const BLURT_NEXT = { u: "g", g: "y", y: "r", r: "g" };

function BlurtView({ notify }) {
  const [phase, setPhase] = useState("setup");
  const [topic, setTopic] = useState("");
  const [source, setSource] = useState("");
  const [mins, setMins] = useLocalState("preplist:blurtMins", 5);
  const [text, setText] = useState("");
  const [points, setPoints] = useState([]);
  const [forgot, setForgot] = useState("");
  const [round, setRound] = useState(1);
  const [queue, setQueue] = useState([]);
  const [qi, setQi] = useState(0);
  const [shown, setShown] = useState(false);
  const [left, setLeft] = useState(0);
  const [first, setFirst] = useState(0);
  const [history, setHistory] = useLocalState("preplist:blurtHistory", []);
  const [gapIds, setGapIds] = useState([]);
  const t0 = useRef(0);
  const endRef = useRef(0);
  const textRef = useRef("");
  useEffect(() => { textRef.current = text; }, [text]);
  const hasSource = source.trim().length > 0;

  useEffect(() => {
    if (phase !== "blurt" || !mins) return;
    const t = setInterval(() => {
      const l = Math.round((endRef.current - Date.now()) / 1000);
      setLeft(Math.max(0, l));
      if (l <= 0) { clearInterval(t); toCheck(); }
    }, 500);
    return () => clearInterval(t);
  }, [phase, mins]);

  function begin() {
    if (!topic.trim()) return;
    t0.current = Date.now(); endRef.current = Date.now() + mins * 60000; setLeft(mins * 60);
    setText(""); setPoints([]); setRound(1); setPhase("blurt");
  }
  function toCheck() {
    setPhase("check");
    setPoints(() => {
      if (hasSource) return blurtSplit(source).map((p) => { const c = blurtCover(p, textRef.current); return { id: uid(), t: p, s: c >= 0.6 ? "g" : c >= 0.3 ? "y" : "r" }; });
      return blurtSplit(textRef.current).map((p) => ({ id: uid(), t: p, s: "u" }));
    });
  }
  const cycle = (id) => setPoints((ps) => ps.map((p) => (p.id === id ? { ...p, s: BLURT_NEXT[p.s] } : p)));
  function addForgot() { const t = forgot.trim(); if (!t) return; setPoints((ps) => [...ps, { id: uid(), t, s: "r" }]); setForgot(""); }
  const rated = points.filter((p) => p.s !== "u");
  const greens = points.filter((p) => p.s === "g").length;
  const yellows = points.filter((p) => p.s === "y").length;
  const pct = points.length ? Math.round(((greens + yellows * 0.5) / points.length) * 100) : 0;
  const gaps = points.filter((p) => p.s !== "g");

  function startFix() {
    const unrated = points.some((p) => p.s === "u");
    if (unrated) setPoints((ps) => ps.map((p) => (p.s === "u" ? { ...p, s: "g" } : p)));
    const q = (unrated ? points.map((p) => (p.s === "u" ? { ...p, s: "g" } : p)) : points).filter((p) => p.s !== "g");
    setFirst(pct); setGapIds(q.map((p) => p.id));
    if (!q.length) { finish(pct, pct); return; }
    setQueue(q); setQi(0); setShown(false); setRound(1); setPhase("fix");
  }
  function mark(ok) {
    const p = queue[qi];
    setPoints((ps) => ps.map((x) => (x.id === p.id ? { ...x, s: ok ? "g" : "y" } : x)));
    setShown(false);
    if (qi + 1 < queue.length) setQi(qi + 1);
    else setPhase("round");
  }
  function nextRound() {
    const rem = points.filter((p) => p.s !== "g");
    if (!rem.length) { finish(first, 100); return; }
    setQueue(rem); setQi(0); setShown(false); setRound((r) => r + 1); setPhase("fix");
  }
  function finish(f, last) {
    const used = Math.max(1, Math.round((Date.now() - t0.current) / 60000));
    addStudyLog(used, "");
    setHistory((h) => [{ topic: topic.trim(), src: source.slice(0, 6000), ts: Date.now(), first: f, last }, ...(h || [])].slice(0, 20));
    setPhase("done");
  }
  function saveCards() {
    const pick = points.filter((p) => gapIds.includes(p.id));
    const base = (pick.length ? pick : points).slice(0, 60).map((p) => ({ id: uid(), front: blurtCloze(p.t), back: p.t }));
    try {
      const decks = readLocal("preplist:flashcards", []);
      decks.push({ id: uid(), name: `Blurt: ${topic.trim()}`.slice(0, 100), cards: base });
      localStorage.setItem("preplist:flashcards", JSON.stringify(decks));
      notify({ kind: "ok", text: "Saved as a flashcard deck in Flashcards." });
    } catch { notify({ kind: "error", text: "Couldn't save the flashcards on this device." }); }
  }
  const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

  if (phase === "setup") {
    return (
      <div className="pp-two">
        <div className="pp-card pp-sec">
          <div className="pp-serif" style={{ fontSize: 22, fontWeight: 700 }}>Blurt it out</div>
          <div className="pp-sub" style={{ fontSize: 13.5, margin: "4px 0 14px" }}>Write everything you remember with your notes closed. Then see exactly what you missed, and drill only the gaps until they are all green.</div>
          <Field label="Topic"><input className="pp-input pp-field" style={{ width: "100%" }} placeholder="e.g. Photosynthesis" value={topic} onChange={(e) => setTopic(e.target.value)} /></Field>
          <Field label="Your notes on it (optional, but then it checks for you)">
            <textarea className="pp-input" style={{ width: "100%", padding: "9px 12px", fontSize: 14, minHeight: 120, resize: "vertical", fontFamily: "inherit" }} placeholder="Paste the notes or key points here. One point per line works best. Without them, you check your own blurt." value={source} onChange={(e) => setSource(e.target.value)} />
          </Field>
          <div className="pp-sub" style={{ fontSize: 12.5, marginBottom: 6 }}>Blurting time</div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
            {[[3, "3 min"], [5, "5 min"], [10, "10 min"], [0, "No timer"]].map(([v, l]) => <button key={v} className={`pp-chip ${mins === v ? "selected" : ""}`} onClick={() => setMins(v)}>{l}</button>)}
          </div>
          <button className="pp-btn pp-btn-primary" style={{ width: "100%", padding: "11px 0", opacity: topic.trim() ? 1 : 0.5 }} disabled={!topic.trim()} onClick={begin}>Start blurting</button>
        </div>
        <div className="pp-card pp-sec">
          <div className="pp-eyebrow">How it works</div>
          <ol style={{ margin: "10px 0 0", paddingLeft: 18, fontSize: 13.5, lineHeight: 1.7 }}>
            <li>Blurt: write all you remember from memory.</li>
            <li>Check: your notes are marked green (got it), yellow (partly) or red (missed). You can tap any point to change its colour.</li>
            <li>Fix: only the yellow and red points come back as fill-in-the-blank cards. They keep coming back until everything is green.</li>
            <li>Done: see your score, save the gaps as flashcards, and re-blurt tomorrow to lock it in.</li>
          </ol>
          {history.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <div className="pp-eyebrow" style={{ marginBottom: 6 }}>Your recent blurts</div>
              {history.slice(0, 5).map((h, i) => (
                <div key={h.ts + "-" + i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderTop: i ? "1px solid var(--border)" : "none" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{h.topic}</div>
                    <div className="pp-sub" style={{ fontSize: 12 }}>{h.first}% first try → {h.last}% · {ago(h.ts)}</div>
                  </div>
                  <button className="pp-btn pp-btn-ghost" style={{ padding: "5px 11px", fontSize: 12.5 }} onClick={() => { setTopic(h.topic); setSource(h.src || ""); }}>Blurt again</button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (phase === "blurt") {
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    return (
      <div className="pp-card pp-sec">
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div className="pp-serif" style={{ fontSize: 20, fontWeight: 700 }}>{topic}</div>
          {mins > 0 && <div style={{ marginLeft: "auto", fontWeight: 700, fontVariantNumeric: "tabular-nums", color: left <= 30 ? "#C8454A" : "var(--text)" }}>{fmt(left)}</div>}
        </div>
        {mins > 0 && <div className="pp-bar" style={{ margin: "8px 0 12px" }}><i style={{ width: `${(left / (mins * 60)) * 100}%` }} /></div>}
        <div className="pp-sub" style={{ fontSize: 13, marginBottom: 8 }}>Notes closed. Write everything you remember about this topic. Messy is fine, and so is guessing.</div>
        <textarea className="pp-input" autoFocus style={{ width: "100%", padding: "12px 14px", fontSize: 15, minHeight: 280, resize: "vertical", fontFamily: "inherit", lineHeight: 1.6 }} placeholder="Start writing…" value={text} onChange={(e) => setText(e.target.value)} />
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10 }}>
          <span className="pp-sub" style={{ fontSize: 12.5 }}>{words} word{words === 1 ? "" : "s"}</span>
          <button className="pp-btn pp-btn-primary" style={{ marginLeft: "auto", padding: "10px 22px", opacity: words ? 1 : 0.5 }} disabled={!words} onClick={toCheck}>I'm done: check it</button>
        </div>
      </div>
    );
  }

  if (phase === "check") {
    return (
      <div>
        <div className="pp-card pp-sec" style={{ marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
            <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: "-0.03em" }}>{pct}%</div>
            <div className="pp-sub" style={{ fontSize: 13.5 }}>{hasSource ? "of your notes found in your blurt" : "remembered so far"} · {greens} green · {yellows} yellow · {points.length - greens - yellows - points.filter((p) => p.s === "u").length} red{points.some((p) => p.s === "u") ? ` · ${points.filter((p) => p.s === "u").length} not rated` : ""}</div>
          </div>
          <div className="pp-sub" style={{ fontSize: 12.5, marginTop: 6 }}>{hasSource ? "I compared your blurt with your notes. Tap any point to change its colour if I got it wrong." : "Tap each line of your blurt: green if it is right, yellow if you are unsure, red if it is wrong. Then add anything you forgot."}</div>
        </div>
        <div className="pp-card pp-sec">
          {points.length === 0 && <div className="pp-sub">Nothing to check yet. Add what you forgot below.</div>}
          {points.map((p) => {
            const [bg, fg, label] = BLURT_TONE[p.s];
            return (
              <button key={p.id} onClick={() => cycle(p.id)} style={{ appearance: "none", WebkitAppearance: "none", display: "flex", gap: 12, alignItems: "flex-start", width: "100%", textAlign: "left", font: "inherit", color: "inherit", cursor: "pointer", background: bg, border: 0, borderLeft: `5px solid ${fg}`, borderRadius: 10, padding: "10px 12px", margin: "0 0 8px" }}>
                <span style={{ flex: 1, fontSize: 14, lineHeight: 1.5 }}>{p.t}</span>
                <span style={{ color: fg, fontSize: 11.5, fontWeight: 700, whiteSpace: "nowrap" }}>{label}</span>
              </button>
            );
          })}
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <input className="pp-input pp-field" style={{ flex: 1 }} placeholder="Forgot something? Type it here to add it as a gap" value={forgot} onChange={(e) => setForgot(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addForgot(); }} />
            <button className="pp-btn pp-btn-ghost" style={{ padding: "8px 14px" }} onClick={addForgot}>Add</button>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 16 }}>
            <button className="pp-btn pp-btn-primary" style={{ padding: "10px 22px" }} onClick={startFix}>{gaps.length || points.some((p) => p.s === "u") ? "Fix the gaps" : "All green! Finish"}</button>
            {!hasSource && points.some((p) => p.s === "u") && <button className="pp-btn pp-btn-ghost" style={{ padding: "10px 16px" }} onClick={() => setPoints((ps) => ps.map((p) => (p.s === "u" ? { ...p, s: "g" } : p)))}>Mark all unrated as green</button>}
          </div>
        </div>
      </div>
    );
  }

  if (phase === "fix") {
    const p = queue[qi];
    return (
      <div className="pp-card pp-sec">
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
          <div className="pp-eyebrow">Round {round} · {qi + 1} of {queue.length}</div>
          <div className="pp-sub" style={{ marginLeft: "auto", fontSize: 12.5 }}>{points.filter((x) => x.s === "g").length} of {points.length} green</div>
        </div>
        <div className="pp-bar" style={{ marginBottom: 16 }}><i style={{ width: `${(points.filter((x) => x.s === "g").length / Math.max(1, points.length)) * 100}%` }} /></div>
        <div style={{ fontSize: 17, lineHeight: 1.7, fontWeight: 600, padding: "6px 0 14px", letterSpacing: shown ? 0 : "0.01em" }}>{shown ? p.t : blurtCloze(p.t)}</div>
        {!shown ? (
          <>
            <div className="pp-sub" style={{ fontSize: 12.5, marginBottom: 10 }}>Say or write what goes in the blanks, then reveal the answer.</div>
            <button className="pp-btn pp-btn-primary" style={{ padding: "10px 22px" }} onClick={() => setShown(true)}>Reveal</button>
          </>
        ) : (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="pp-btn pp-btn-primary" style={{ padding: "10px 22px" }} onClick={() => mark(true)}>Got it (green)</button>
            <button className="pp-btn pp-btn-ghost" style={{ padding: "10px 18px" }} onClick={() => mark(false)}>Still shaky (yellow)</button>
          </div>
        )}
      </div>
    );
  }

  if (phase === "round") {
    const rem = points.filter((p) => p.s !== "g").length;
    return (
      <div className="pp-card pp-sec" style={{ textAlign: "center" }}>
        <div className="pp-serif" style={{ fontSize: 22, fontWeight: 700 }}>{rem ? `Round ${round} done` : "Everything is green!"}</div>
        <div className="pp-sub" style={{ margin: "6px 0 14px" }}>{rem ? `${rem} point${rem === 1 ? "" : "s"} still not green. Go again, they will stick.` : "You have got every point."}</div>
        <button className="pp-btn pp-btn-primary" style={{ padding: "10px 22px", marginRight: 8 }} onClick={nextRound}>{rem ? `Go again (${rem} left)` : "Finish"}</button>
        {rem > 0 && <button className="pp-btn pp-btn-ghost" style={{ padding: "10px 18px" }} onClick={() => finish(first, Math.round(((points.length - rem) / Math.max(1, points.length)) * 100))}>Finish for now</button>}
      </div>
    );
  }

  return (
    <div className="pp-card pp-sec" style={{ textAlign: "center" }}>
      <div className="pp-serif" style={{ fontSize: 24, fontWeight: 700 }}>Nicely done</div>
      <div style={{ fontSize: 38, fontWeight: 800, letterSpacing: "-0.03em", margin: "6px 0" }}>{first}% → {history[0] ? history[0].last : 100}%</div>
      <div className="pp-sub" style={{ marginBottom: 16, fontSize: 13.5 }}>First try to where you finished. This session was added to your study time and your streak. Re-blurt this topic tomorrow to lock it in.</div>
      <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
        <button className="pp-btn pp-btn-primary" style={{ padding: "10px 20px" }} onClick={saveCards}>Save the points as flashcards</button>
        <button className="pp-btn pp-btn-ghost" style={{ padding: "10px 20px" }} onClick={() => { setPhase("setup"); }}>Blurt another topic</button>
      </div>
    </div>
  );
}

function CornellView({ notify }) {
  const [pages, setPages] = useLocalState("preplist:cornell", []);
  const [openId, setOpenId] = useState(null);
  const [cover, setCover] = useState(false);
  const [tips, setTips] = useState(false);
  const page = (pages || []).find((p) => p.id === openId);
  function create() {
    const p = { id: uid(), title: "", subject: "", date: dayKey(new Date()), cues: "", notes: "", summary: "", updated: Date.now() };
    setPages((prev) => [p, ...(prev || [])]); setOpenId(p.id); setCover(false);
  }
  const patch = (f) => setPages((prev) => (prev || []).map((p) => (p.id === openId ? { ...p, ...f, updated: Date.now() } : p)));
  const asText = (p) => `${p.title || "Untitled"}${p.subject ? ` (${p.subject})` : ""}\n${p.date}\n\nCUES\n${p.cues}\n\nNOTES\n${p.notes}\n\nSUMMARY\n${p.summary}\n`;
  async function copy() { try { await navigator.clipboard.writeText(asText(page)); notify({ kind: "ok", text: "Copied to your clipboard." }); } catch { notify({ kind: "error", text: "Couldn't copy. Select the text and copy it yourself." }); } }
  function download() {
    const blob = new Blob([asText(page)], { type: "text/plain" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${(page.title || "cornell-notes").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.txt`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function remove() { if (!window.confirm("Delete this page? This can't be undone.")) return; setPages((prev) => (prev || []).filter((p) => p.id !== openId)); setOpenId(null); }
  const area = { width: "100%", padding: "10px 12px", fontSize: 14.5, fontFamily: "inherit", lineHeight: 1.6, resize: "vertical" };

  if (!page) {
    return (
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
          <div style={{ flex: 1, minWidth: 200 }}>
            <div className="pp-serif" style={{ fontSize: 22, fontWeight: 700 }}>Cornell notes</div>
            <div className="pp-sub" style={{ fontSize: 13.5 }}>A page split into cues, notes and a summary. You write the notes, the layout is done for you.</div>
          </div>
          <button className="pp-btn pp-btn-primary" style={{ padding: "10px 18px", display: "flex", alignItems: "center", gap: 6 }} onClick={create}><Plus size={15} /> New page</button>
        </div>
        {(pages || []).length === 0 ? <div className="pp-card pp-sec"><div className="pp-sub">No pages yet. Press New page to start one. Your pages are saved on this device.</div></div> : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 12 }}>
            {pages.map((p) => (
              <button key={p.id} className="pp-card pp-deck" style={{ padding: 16 }} onClick={() => { setOpenId(p.id); setCover(false); }}>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{p.title || "Untitled"}</div>
                <div className="pp-sub" style={{ fontSize: 12.5, marginTop: 3 }}>{p.subject || "No subject"} · {p.date}</div>
                <div className="pp-sub" style={{ fontSize: 12, marginTop: 6 }}>{(p.notes.trim() ? p.notes.trim().split(/\s+/).length : 0)} words · edited {ago(p.updated)}</div>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }
  return (
    <div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
        <button className="pp-btn pp-btn-ghost" style={{ padding: "6px 12px", fontSize: 12.5 }} onClick={() => setOpenId(null)}>← All pages</button>
        <button className={`pp-chip ${cover ? "selected" : ""}`} onClick={() => setCover((c) => !c)}>{cover ? "Show my notes" : "Cover notes (quiz yourself)"}</button>
        <button className="pp-btn pp-btn-ghost" style={{ padding: "6px 12px", fontSize: 12.5 }} onClick={() => setTips((t) => !t)}>{tips ? "Hide tips" : "How to use"}</button>
        <span style={{ marginLeft: "auto", display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button className="pp-btn pp-btn-ghost" style={{ padding: "6px 12px", fontSize: 12.5 }} onClick={copy}>Copy</button>
          <button className="pp-btn pp-btn-ghost" style={{ padding: "6px 12px", fontSize: 12.5 }} onClick={download}>Download</button>
          <button className="pp-btn pp-btn-ghost" style={{ padding: "6px 12px", fontSize: 12.5, color: "#C8454A" }} onClick={remove}>Delete</button>
        </span>
      </div>
      {tips && (
        <div className="pp-card pp-sec" style={{ marginBottom: 12, fontSize: 13.5, lineHeight: 1.6 }}>
          <b>1.</b> During the lesson, write your notes in the big right column. <b>2.</b> Afterwards, write questions or keywords in the left column that each note answers. <b>3.</b> Write a 2 to 3 sentence summary in the box at the bottom. <b>4.</b> To revise, press "Cover notes" and answer each cue from memory.
        </div>
      )}
      <div className="pp-card pp-sec">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          <input className="pp-input pp-field" style={{ flex: "3 1 220px", fontWeight: 700 }} placeholder="Title / topic" value={page.title} onChange={(e) => patch({ title: e.target.value })} />
          <input className="pp-input pp-field" style={{ flex: "1 1 130px" }} placeholder="Subject" value={page.subject} onChange={(e) => patch({ subject: e.target.value })} />
          <input className="pp-input pp-field" type="date" aria-label="Date" style={{ flex: "1 1 140px" }} value={page.date} onChange={(e) => patch({ date: e.target.value })} />
        </div>
        <div className="pp-cornell">
          <div>
            <div className="pp-eyebrow" style={{ marginBottom: 6 }}>Cues / questions</div>
            <textarea className="pp-input" style={{ ...area, minHeight: 360 }} placeholder="Questions and keywords go here" value={page.cues} onChange={(e) => patch({ cues: e.target.value })} />
          </div>
          <div>
            <div className="pp-eyebrow" style={{ marginBottom: 6 }}>Notes</div>
            <textarea className="pp-input" style={{ ...area, minHeight: 360, filter: cover ? "blur(7px)" : "none", pointerEvents: cover ? "none" : "auto" }} placeholder="Write your notes here during the lesson" value={page.notes} onChange={(e) => patch({ notes: e.target.value })} />
          </div>
        </div>
        <div style={{ marginTop: 12 }}>
          <div className="pp-eyebrow" style={{ marginBottom: 6 }}>Summary</div>
          <textarea className="pp-input" style={{ ...area, minHeight: 90 }} placeholder="Summarise the whole page in 2 to 3 sentences" value={page.summary} onChange={(e) => patch({ summary: e.target.value })} />
        </div>
        <div className="pp-sub" style={{ fontSize: 12, marginTop: 10 }}>Saved automatically on this device.</div>
      </div>
    </div>
  );
}

const MM_COLORS = ["#4F8FD9", "#E07A5F", "#6BBF8A", "#F2B134", "#9B7ED9", "#E5609A"];
const MM_W = 1400, MM_H = 900;
const mmClamp = (x, y) => ({ x: Math.max(70, Math.min(MM_W - 70, x)), y: Math.max(30, Math.min(MM_H - 30, y)) });
function mmDescendants(nodes, id) { const out = [id]; for (let i = 0; i < out.length; i++) nodes.forEach((n) => { if (n.p === out[i]) out.push(n.id); }); return out; }
function mmTidy(nodes) {
  const root = nodes.find((n) => !n.p); if (!root) return nodes;
  const pos = { [root.id]: { x: MM_W / 2, y: MM_H / 2 } };
  const place = (id, a0, a1, depth) => {
    const kids = nodes.filter((n) => n.p === id);
    kids.forEach((k, i) => {
      const span = (a1 - a0) / kids.length, a = a0 + span * (i + 0.5);
      pos[k.id] = mmClamp(MM_W / 2 + Math.cos(a) * 210 * depth, MM_H / 2 + Math.sin(a) * 135 * depth);
      place(k.id, a0 + span * i, a0 + span * (i + 1), depth + 1);
    });
  };
  place(root.id, -Math.PI / 2, Math.PI * 1.5, 1);
  return nodes.map((n) => ({ ...n, ...(pos[n.id] || {}) }));
}
function mmOutline(nodes, id, depth) { const n = nodes.find((x) => x.id === id); return `${"  ".repeat(depth)}- ${n.t}\n${nodes.filter((c) => c.p === id).map((c) => mmOutline(nodes, c.id, depth + 1)).join("")}`; }

function MindMapView({ notify }) {
  const [maps, setMaps] = useLocalState("preplist:mindmaps", []);
  const [openId, setOpenId] = useState(null);
  const [sel, setSel] = useState(null);
  const drag = useRef(null);
  const map = (maps || []).find((m) => m.id === openId);
  const setMap = (fn) => setMaps((prev) => (prev || []).map((m) => (m.id === openId ? { ...fn(m), updated: Date.now() } : m)));
  function create() {
    const rid = uid();
    const m = { id: uid(), title: "", nodes: [{ id: rid, t: "Main topic", x: MM_W / 2, y: MM_H / 2, c: MM_COLORS[0], p: null }], updated: Date.now() };
    setMaps((prev) => [m, ...(prev || [])]); setOpenId(m.id); setSel(rid);
  }
  function addBranch() {
    if (!map) return;
    const parent = map.nodes.find((n) => n.id === (sel || map.nodes[0].id)) || map.nodes[0];
    const root = map.nodes.find((n) => !n.p), k = map.nodes.filter((n) => n.p === parent.id).length;
    const dir = parent.p ? Math.atan2(parent.y - root.y, parent.x - root.x) : -Math.PI / 2;
    const a = parent.p ? dir + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.6 : dir + k * (Math.PI / 3);
    const nid = uid();
    const at = mmClamp(parent.x + Math.cos(a) * 170, parent.y + Math.sin(a) * 110);
    setMap((m) => ({ ...m, nodes: [...m.nodes, { id: nid, t: "New idea", ...at, c: parent.p ? parent.c : MM_COLORS[(k + 1) % MM_COLORS.length], p: parent.id }] }));
    setSel(nid);
  }
  function removeNode() {
    if (!map || !sel) return;
    const node = map.nodes.find((n) => n.id === sel);
    if (!node || !node.p) { notify({ kind: "info", text: "The main topic can't be deleted. Delete the whole map from the list instead." }); return; }
    const gone = new Set(mmDescendants(map.nodes, sel));
    setMap((m) => ({ ...m, nodes: m.nodes.filter((n) => !gone.has(n.id)) })); setSel(node.p);
  }
  const edit = (id, f) => setMap((m) => ({ ...m, nodes: m.nodes.map((n) => (n.id === id ? { ...n, ...f } : n)) }));
  function down(e, n) {
    e.stopPropagation(); setSel(n.id);
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: n.id, sx: e.clientX, sy: e.clientY, ox: n.x, oy: n.y };
  }
  function move(e) { const d = drag.current; if (!d) return; edit(d.id, mmClamp(d.ox + e.clientX - d.sx, d.oy + e.clientY - d.sy)); }
  function up() { drag.current = null; }
  async function copyOutline() { try { await navigator.clipboard.writeText(`${map.title || "Mind map"}\n${mmOutline(map.nodes, map.nodes.find((n) => !n.p).id, 0)}`); notify({ kind: "ok", text: "Outline copied." }); } catch { notify({ kind: "error", text: "Couldn't copy." }); } }
  function downloadSvg() {
    const by = Object.fromEntries(map.nodes.map((n) => [n.id, n]));
    const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
    const lines = map.nodes.filter((n) => n.p).map((n) => { const p = by[n.p]; return `<path d="M${p.x} ${p.y} C${(p.x + n.x) / 2} ${p.y} ${(p.x + n.x) / 2} ${n.y} ${n.x} ${n.y}" stroke="${n.c}" stroke-width="3" fill="none" opacity="0.7"/>`; }).join("");
    const boxes = map.nodes.map((n) => { const w = Math.max(70, n.t.length * 8.4 + 28); return `<rect x="${n.x - w / 2}" y="${n.y - 18}" width="${w}" height="36" rx="18" fill="${n.c}"/><text x="${n.x}" y="${n.y + 5}" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="600" fill="#fff">${esc(n.t)}</text>`; }).join("");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${MM_W}" height="${MM_H}" viewBox="0 0 ${MM_W} ${MM_H}"><rect width="100%" height="100%" fill="#ffffff"/>${lines}${boxes}</svg>`;
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })); a.download = `${(map.title || "mind-map").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.svg`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function removeMap() { if (!window.confirm("Delete this whole mind map? This can't be undone.")) return; setMaps((prev) => (prev || []).filter((m) => m.id !== openId)); setOpenId(null); }

  if (!map) {
    return (
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
          <div style={{ flex: 1, minWidth: 200 }}>
            <div className="pp-serif" style={{ fontSize: 22, fontWeight: 700 }}>Mind maps</div>
            <div className="pp-sub" style={{ fontSize: 13.5 }}>Draw your own map. Put the topic in the middle, add branches for the main ideas, and drag things around.</div>
          </div>
          <button className="pp-btn pp-btn-primary" style={{ padding: "10px 18px", display: "flex", alignItems: "center", gap: 6 }} onClick={create}><Plus size={15} /> New map</button>
        </div>
        {(maps || []).length === 0 ? <div className="pp-card pp-sec"><div className="pp-sub">No maps yet. Press New map to start one. Your maps are saved on this device.</div></div> : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 12 }}>
            {maps.map((m) => (
              <button key={m.id} className="pp-card pp-deck" style={{ padding: 16 }} onClick={() => { setOpenId(m.id); setSel(m.nodes[0] && m.nodes[0].id); }}>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{m.title || (m.nodes.find((n) => !n.p) || {}).t || "Untitled map"}</div>
                <div className="pp-sub" style={{ fontSize: 12.5, marginTop: 3 }}>{m.nodes.length} idea{m.nodes.length === 1 ? "" : "s"} · edited {ago(m.updated)}</div>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }
  const by = Object.fromEntries(map.nodes.map((n) => [n.id, n]));
  const cur = by[sel];
  return (
    <div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
        <button className="pp-btn pp-btn-ghost" style={{ padding: "6px 12px", fontSize: 12.5 }} onClick={() => setOpenId(null)}>← All maps</button>
        <input className="pp-input pp-field" style={{ flex: "1 1 180px", fontWeight: 700 }} placeholder="Map title" value={map.title} onChange={(e) => setMap((m) => ({ ...m, title: e.target.value }))} />
        <button className="pp-btn pp-btn-ghost" style={{ padding: "6px 12px", fontSize: 12.5 }} onClick={copyOutline}>Copy outline</button>
        <button className="pp-btn pp-btn-ghost" style={{ padding: "6px 12px", fontSize: 12.5 }} onClick={downloadSvg}>Download picture</button>
        <button className="pp-btn pp-btn-ghost" style={{ padding: "6px 12px", fontSize: 12.5, color: "#C8454A" }} onClick={removeMap}>Delete map</button>
      </div>
      <div className="pp-card pp-sec" style={{ marginBottom: 10, padding: 14 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <input className="pp-input pp-field" aria-label="Text of the selected idea" style={{ flex: "1 1 200px" }} maxLength={60} placeholder="Tap an idea, then type here" value={cur ? cur.t : ""} disabled={!cur} onChange={(e) => cur && edit(cur.id, { t: e.target.value })} />
          <button className="pp-btn pp-btn-primary" style={{ padding: "8px 14px", fontSize: 13 }} onClick={addBranch}>+ Branch</button>
          <button className="pp-btn pp-btn-ghost" style={{ padding: "8px 14px", fontSize: 13 }} onClick={removeNode}>Delete</button>
          <button className="pp-btn pp-btn-ghost" style={{ padding: "8px 14px", fontSize: 13 }} onClick={() => setMap((m) => ({ ...m, nodes: mmTidy(m.nodes) }))}>Tidy up</button>
          <span style={{ display: "flex", gap: 5 }}>{MM_COLORS.map((c) => <button key={c} aria-label={`Colour ${c}`} onClick={() => cur && edit(cur.id, { c })} style={{ width: 24, height: 24, borderRadius: 99, background: c, border: cur && cur.c === c ? "3px solid var(--text)" : "2px solid transparent", cursor: "pointer" }} />)}</span>
        </div>
        <div className="pp-sub" style={{ fontSize: 12, marginTop: 8 }}>Tap an idea to select it. Drag to move it. "+ Branch" adds a new idea under the selected one. Saved automatically on this device.</div>
      </div>
      <div className="pp-card" style={{ padding: 0, overflow: "auto", height: "62dvh", minHeight: 360, background: "color-mix(in srgb, var(--text) 3%, var(--surface))" }} onPointerDown={() => setSel(null)}>
        <div style={{ position: "relative", width: MM_W, height: MM_H }}>
          <svg width={MM_W} height={MM_H} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
            {map.nodes.filter((n) => n.p && by[n.p]).map((n) => { const p = by[n.p]; return <path key={n.id} d={`M${p.x} ${p.y} C${(p.x + n.x) / 2} ${p.y} ${(p.x + n.x) / 2} ${n.y} ${n.x} ${n.y}`} stroke={n.c} strokeWidth="3" fill="none" opacity="0.65" />; })}
          </svg>
          {map.nodes.map((n) => (
            <div key={n.id} onPointerDown={(e) => down(e, n)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
              style={{ position: "absolute", left: n.x, top: n.y, transform: "translate(-50%, -50%)", background: n.c, color: "#fff", padding: n.p ? "8px 16px" : "12px 22px", borderRadius: 999, fontWeight: n.p ? 600 : 800, fontSize: n.p ? 14 : 16, whiteSpace: "nowrap", cursor: "grab", touchAction: "none", userSelect: "none", boxShadow: sel === n.id ? "0 0 0 3px var(--surface), 0 0 0 6px var(--text)" : "0 2px 6px rgba(13,27,42,0.2)" }}>{n.t || " "}</div>
          ))}
        </div>
      </div>
    </div>
  );
}

function StudyHub({ sharedDecks, user, notify, onGo }) {
  const [sub, setSub] = useLocalState("preplist:studySub", "cards");
  return (
    <div>
      <div className="pp-seg" role="tablist" aria-label="Study hub sections" style={{ marginBottom: 20, maxWidth: "100%", overflowX: "auto" }}>
        {[["cards", "Flashcards"], ["blurt", "Blurt"], ["cornell", "Cornell notes"], ["mindmap", "Mind maps"], ["techniques", "Study techniques"]].map(([id, label]) => (
          <button key={id} role="tab" aria-selected={sub === id} onClick={() => setSub(id)}>{label}</button>
        ))}
      </div>
      {sub === "techniques" ? <TechniquesView onGo={onGo} onSwitchToCards={() => setSub("cards")} onSwitchSub={setSub} />
        : sub === "blurt" ? <BlurtView notify={notify} />
        : sub === "cornell" ? <CornellView notify={notify} />
        : sub === "mindmap" ? <MindMapView notify={notify} />
        : <FlashcardsView sharedDecks={sharedDecks} user={user} notify={notify} />}
    </div>
  );
}

function FlashcardsView({ sharedDecks, user, notify }) {
  useEffect(() => { const id = setTimeout(() => { loadTesseract().catch(() => {}); }, 1200); return () => clearTimeout(id); }, []);
  const [localDecks, setDecks] = useLocalState("preplist:flashcards", []);
  const [boxes, setBoxes] = useLocalState("preplist:flashBoxes", {});
  const [deckId, setDeckId] = useState("");
  const [newDeck, setNewDeck] = useState("");
  const [newSubject, setNewSubject] = useState("");
  const [newGrade, setNewGrade] = useState(user.grade || "");
  const [shareIt, setShareIt] = useState(true);
  const [fSubject, setFSubject] = useState("");
  const [fGrade, setFGrade] = useState("");
  const myUid = auth && auth.currentUser ? auth.currentUser.uid : null;
  const staff = hasElevatedAccess(user);
  const shared = useMemo(() => (sharedDecks || [])
    .filter((d) => (user.grade ? (d.grade === user.grade || d.grade === ALL_GRADES) : !fGrade || d.grade === fGrade || d.grade === ALL_GRADES) && (!fSubject || d.subject === fSubject))
    .map((d) => ({ ...d, id: `s:${d.id}`, sid: d.id, shared: true, cards: (d.cards || []).map((c) => ({ ...c, box: boxes[c.id] || 0 })) }))
    .sort((a, b) => a.subject.localeCompare(b.subject) || b.createdAt - a.createdAt), [sharedDecks, user.grade, fGrade, fSubject, boxes]);
  const decks = useMemo(() => [...shared, ...(localDecks || [])], [shared, localDecks]);
  const canEdit = (d) => !d.shared || staff || (myUid && d.authorUid === myUid);
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [studying, setStudying] = useState(false);
  const [card, setCard] = useState(null);
  const [flipped, setFlipped] = useState(false);
  const [done, setDone] = useState(0);
  const deck = decks.find((d) => d.id === deckId);
  const [ocrMsg, setOcrMsg] = useState("");
  const [ocrBusy, setOcrBusy] = useState(false);
  const [proposals, setProposals] = useState(null);
  const [rawText, setRawText] = useState("");
  const [showNew, setShowNew] = useState(false);

  async function readPhoto(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setProposals(null); setRawText(""); setOcrBusy(true); setOcrMsg("Loading the text reader (first time takes a few seconds)…");
    try {
      const T = await loadTesseract();
      const img = await resizeImageToDataUrl(file, 1800, 0.92);
      const res = await T.recognize(img, "eng", { logger: (m) => { if (m.status === "recognizing text") setOcrMsg(`Reading the photo… ${Math.round((m.progress || 0) * 100)}%`); } });
      const text = res.data.text || "";
      setRawText(text);
      const { cards, skipped } = cardsFromText(text);
      setProposals({ cards: cards.map((c) => ({ ...c, on: true })), skipped });
      setOcrMsg("");
    } catch {
      setOcrMsg("Couldn't read that photo. Check your connection and try a clearer, well-lit picture.");
    }
    setOcrBusy(false);
  }
  function addProposals() {
    const picked = proposals.cards.filter((c) => c.on && c.front.trim() && c.back.trim()).map((c) => ({ id: uid(), front: c.front.trim(), back: c.back.trim(), box: 0 }));
    if (!picked.length) return;
    addCards(picked);
    setProposals(null); setRawText("");
  }

  async function addDeck() {
    if (!newDeck.trim()) return;
    if (shareIt) {
      if (!newSubject || !newGrade) { notify({ kind: "error", text: "Pick a subject and grade so other students can find your deck." }); return; }
      await sessionPromise;
      const ref = db.collection("flashDecks").doc();
      notify({ kind: "info", sticky: true, text: "Setting up your deck for everyone…" });
      ref.set({ name: newDeck.trim(), subject: newSubject, grade: newGrade, cards: [], authorUid: auth.currentUser ? auth.currentUser.uid : null, authorRole: user.role, createdAt: Date.now() })
        .then(() => notify({ kind: "ok", text: "Deck is live for your grade." }))
        .catch((e) => notify({ kind: "error", text: friendlyDbError(e) }));
      setDeckId(`s:${ref.id}`); setNewDeck(""); setShowNew(false);
      return;
    }
    const d = { id: uid(), name: newDeck.trim(), cards: [] };
    setDecks((prev) => [...(prev || []), d]); setDeckId(d.id); setNewDeck(""); setShowNew(false);
  }
  async function addCards(list) {
    if (deck && deck.shared) {
      db.collection("flashDecks").doc(deck.sid).update({ cards: firebase.firestore.FieldValue.arrayUnion(...list.map(({ id, front, back }) => ({ id, front, back }))) })
        .then(() => notify({ kind: "ok", text: list.length > 1 ? "Cards added." : "Card added." }))
        .catch((e) => notify({ kind: "error", text: friendlyDbError(e) }));
    } else updateDeck((d) => ({ ...d, cards: [...d.cards, ...list] }));
  }
  async function removeCard(c) {
    if (deck.shared) {
      db.collection("flashDecks").doc(deck.sid).update({ cards: deck.cards.filter((x) => x.id !== c.id).map(({ id, front, back }) => ({ id, front, back })) })
        .catch((e) => notify({ kind: "error", text: friendlyDbError(e) }));
    } else updateDeck((d) => ({ ...d, cards: d.cards.filter((x) => x.id !== c.id) }));
  }
  async function removeDeck() {
    if (deck.shared) {
      if (!window.confirm(`Delete "${deck.name}" for everyone?`)) return;
      db.collection("flashDecks").doc(deck.sid).delete().catch((e) => notify({ kind: "error", text: friendlyDbError(e) }));
      setDeckId("");
    } else { setDecks((prev) => prev.filter((d) => d.id !== deck.id)); setDeckId(""); }
  }
  function updateDeck(fn) { setDecks((prev) => prev.map((d) => (d.id === deckId ? fn(d) : d))); }
  function addCard() {
    if (!front.trim() || !back.trim()) return;
    addCards([{ id: uid(), front: front.trim(), back: back.trim(), box: 0 }]);
    setFront(""); setBack("");
  }
  function pickCard(list) {
    if (!list.length) return null;
    const weights = list.map((c) => 1 / (1 + c.box * 2));
    let r = Math.random() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < list.length; i++) { r -= weights[i]; if (r <= 0) return list[i]; }
    return list[0];
  }
  function startStudy() { setDone(0); setStudying(true); setFlipped(false); setCard(pickCard(deck.cards)); }
  function grade(known) {
    const id = card.id;
    const cards = deck.cards.map((c) => (c.id === id ? { ...c, box: known ? Math.min(c.box + 1, 4) : 0 } : c));
    if (deck.shared) setBoxes((b) => ({ ...b, [id]: known ? Math.min((b[id] || 0) + 1, 4) : 0 }));
    else updateDeck((d) => ({ ...d, cards }));
    markStudiedToday();
    setDone((n) => n + 1); setFlipped(false);
    const others = cards.length > 1 ? cards.filter((c) => c.id !== id) : cards;
    setCard(pickCard(others));
  }

  useEffect(() => {
    if (!(studying && deck && card)) return;
    const onKey = (e) => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (!flipped && (e.key === " " || e.key === "Enter")) { e.preventDefault(); setFlipped(true); }
      else if (flipped && (e.key === "1" || e.key === "ArrowLeft")) grade(false);
      else if (flipped && (e.key === "2" || e.key === "ArrowRight")) grade(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const mastered = deck ? deck.cards.filter((c) => c.box >= 3).length : 0;
  const pctOf = (d) => (d.cards.length ? (d.cards.filter((c) => c.box >= 3).length / d.cards.length) * 100 : 0);
  const canCreate = newDeck.trim() && (!shareIt || (newSubject && newGrade));

  if (studying && deck && card) {
    return (
      <div style={{ maxWidth: 640, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{deck.name}</div>
            <div className="pp-sub" style={{ fontSize: 12.5 }}>{done} reviewed · {mastered} of {deck.cards.length} mastered</div>
          </div>
          <button className="pp-btn pp-btn-ghost" style={{ padding: "7px 14px", fontSize: 13 }} onClick={() => setStudying(false)}>Finish</button>
        </div>
        <div className="pp-bar" style={{ marginBottom: 18 }}><i style={{ width: `${pctOf(deck)}%` }} /></div>
        <div className="pp-card" onClick={() => setFlipped(true)} style={{ padding: "36px 28px", minHeight: 270, display: "flex", flexDirection: "column", justifyContent: "center", textAlign: "center", cursor: flipped ? "default" : "pointer", background: flipped ? "color-mix(in srgb, var(--accent) 7%, var(--surface))" : "var(--surface)" }}>
          <div className="pp-eyebrow" style={{ marginBottom: 14 }}>{flipped ? "Answer" : "Question"}</div>
          <div style={{ fontSize: 22, fontWeight: 600, lineHeight: 1.45, letterSpacing: "-0.01em" }}><MathText text={flipped ? card.back : card.front} /></div>
          {!flipped && <div className="pp-sub" style={{ marginTop: 18, fontSize: 12.5 }}>Tap the card to reveal</div>}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 14, minHeight: 50 }}>
          {flipped && <>
            <button className="pp-btn pp-btn-ghost" style={{ padding: "13px 0", fontSize: 15 }} onClick={() => grade(false)}>Again</button>
            <button className="pp-btn pp-btn-primary" style={{ padding: "13px 0", fontSize: 15 }} onClick={() => grade(true)}>Got it</button>
          </>}
        </div>
      </div>
    );
  }

  const deckTiles = (list) => (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 14 }}>
      {list.map((d) => {
        const c = subjectColor(d.shared ? d.subject : "");
        return (
          <button key={d.id} className="pp-card pp-deck" onClick={() => setDeckId(d.id)}>
            <div style={{ background: c.bg, color: c.fg, padding: "9px 14px", fontSize: 12, fontWeight: 700, display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span>{d.shared ? d.subject : "Private"}</span><span>{d.shared ? d.grade : "This device"}</span>
            </div>
            <div style={{ padding: "14px 14px 16px", display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
              <div style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.3, letterSpacing: "-0.01em" }}>{d.name}</div>
              <div className="pp-sub" style={{ fontSize: 12.5 }}>{d.cards.length} card{d.cards.length === 1 ? "" : "s"}</div>
              <div className="pp-bar" style={{ marginTop: "auto" }}><i style={{ width: `${pctOf(d)}%` }} /></div>
            </div>
          </button>
        );
      })}
    </div>
  );

  return (
    <div>
      {!deck ? (
        <>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
            <div style={{ flex: 1, minWidth: 220 }}>
              <div className="pp-h">Flashcards</div>
              <div className="pp-sub" style={{ marginTop: 2 }}>Decks from other students for your grade. Cards you miss come back sooner. Use $...$ for maths.</div>
            </div>
            <button className="pp-btn pp-btn-primary" style={{ padding: "9px 16px", fontSize: 14, display: "inline-flex", alignItems: "center", gap: 6 }} onClick={() => setShowNew(true)}><Plus size={15} /> New deck</button>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 18 }}>
            <div style={{ width: 168 }}><SubjectSelect value={fSubject} onChange={setFSubject} includeAll /></div>
            {!user.grade && <div style={{ width: 150 }}><GradeSelect value={fGrade} onChange={setFGrade} includeAll /></div>}
          </div>
          {shared.length === 0 && (localDecks || []).length === 0 && (
            <EmptyState icon={Star} title="No decks yet" body="Make the first one and everyone in your grade can study it." />
          )}
          {shared.length > 0 && <div style={{ marginBottom: 22 }}>
            <div className="pp-eyebrow" style={{ marginBottom: 10 }}>{user.grade ? `Shared · ${gradeLabel(user.grade)}` : "Shared decks"}</div>
            {deckTiles(shared)}
          </div>}
          {(localDecks || []).length > 0 && <div>
            <div className="pp-eyebrow" style={{ marginBottom: 10 }}>Private · this device only</div>
            {deckTiles(localDecks)}
          </div>}
        </>
      ) : (
        <div>
          <button className="pp-btn pp-btn-ghost" style={{ padding: "6px 12px", fontSize: 13, marginBottom: 14 }} onClick={() => setDeckId("")}>← All decks</button>
          <div className="pp-card pp-sec" style={{ marginBottom: 16 }}>
            <div style={{ display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 200 }}>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                  {deck.shared && <Tag text={deck.subject} />}
                  <GradeTag text={deck.shared ? deck.grade : "Private · this device"} />
                </div>
                <div style={{ fontSize: 21, fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.25 }}>{deck.name}</div>
                <div className="pp-sub" style={{ marginTop: 4 }}>{deck.cards.length} card{deck.cards.length === 1 ? "" : "s"} · {mastered} mastered</div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                {canEdit(deck) && <button className="pp-btn pp-btn-ghost" style={{ padding: "9px 11px" }} onClick={removeDeck} aria-label="Delete deck"><Trash size={15} /></button>}
                <button className="pp-btn pp-btn-primary" style={{ padding: "9px 22px", opacity: deck.cards.length ? 1 : 0.5 }} disabled={!deck.cards.length} onClick={startStudy}>Study deck</button>
              </div>
            </div>
            <div className="pp-bar" style={{ marginTop: 16 }}><i style={{ width: `${pctOf(deck)}%` }} /></div>
          </div>
          {canEdit(deck) && (
            <div className="pp-card pp-sec" style={{ marginBottom: 16 }}>
              <div className="pp-eyebrow" style={{ marginBottom: 10 }}>Add a card</div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <input className="pp-input pp-field" style={{ flex: 1, minWidth: 160 }} placeholder="Front (question or term)" value={front} onChange={(e) => setFront(e.target.value)} />
                <input className="pp-input pp-field" style={{ flex: 1, minWidth: 160 }} placeholder="Back (answer)" value={back} onChange={(e) => setBack(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addCard(); }} />
                <button className="pp-btn pp-btn-primary" style={{ padding: "9px 18px", opacity: front.trim() && back.trim() ? 1 : 0.5 }} disabled={!(front.trim() && back.trim())} onClick={addCard}>Add</button>
              </div>
              <details style={{ marginTop: 14 }}>
                <summary style={{ fontSize: 13, fontWeight: 600, cursor: "pointer", color: "var(--accent-ink)" }}>Make cards from a photo of your notes</summary>
                <div className="pp-sub" style={{ margin: "8px 0 10px", fontSize: 12.5 }}>The text is read on your device and turned into suggested cards from lines like "Term: definition". You check them before they're added. Works best on clear, printed text.</div>
                <input type="file" accept="image/*" onChange={readPhoto} disabled={ocrBusy} className="pp-file-input" aria-label="Photo of notes" />
                {ocrMsg && <div style={{ fontSize: 12.5, marginTop: 8 }}>{ocrMsg}</div>}
                {proposals && (
                  <div style={{ marginTop: 10 }}>
                    {proposals.cards.length === 0 ? (
                      <div style={{ fontSize: 13 }}>I couldn't spot any term and definition pairs in that photo. Try lines written like "Osmosis: movement of water across a membrane", then check the text I read below.</div>
                    ) : (
                      <>
                        <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>{proposals.cards.length} suggested card{proposals.cards.length === 1 ? "" : "s"}. Fix anything wrong and untick what you don't want.</div>
                        {proposals.cards.map((c, i) => (
                          <div key={i} style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 6, flexWrap: "wrap" }}>
                            <input type="checkbox" checked={c.on} onChange={() => setProposals((p) => ({ ...p, cards: p.cards.map((x, k) => (k === i ? { ...x, on: !x.on } : x)) }))} aria-label={`Include card ${i + 1}`} style={{ accentColor: "var(--accent)" }} />
                            <input className="pp-input" style={{ flex: 1, minWidth: 130, padding: "6px 8px", fontSize: 13 }} value={c.front} onChange={(e) => setProposals((p) => ({ ...p, cards: p.cards.map((x, k) => (k === i ? { ...x, front: e.target.value } : x)) }))} />
                            <input className="pp-input" style={{ flex: 1, minWidth: 130, padding: "6px 8px", fontSize: 13 }} value={c.back} onChange={(e) => setProposals((p) => ({ ...p, cards: p.cards.map((x, k) => (k === i ? { ...x, back: e.target.value } : x)) }))} />
                          </div>
                        ))}
                        <button className="pp-btn pp-btn-primary" style={{ padding: "8px 16px", marginTop: 4 }} onClick={addProposals}>Add {proposals.cards.filter((c) => c.on).length} card{proposals.cards.filter((c) => c.on).length === 1 ? "" : "s"}</button>
                      </>
                    )}
                    <details style={{ marginTop: 8 }}><summary style={{ fontSize: 12, color: "var(--muted)", cursor: "pointer" }}>Text I read from the photo</summary><pre style={{ whiteSpace: "pre-wrap", fontSize: 12, margin: "6px 0 0" }}>{rawText || "(nothing)"}</pre></details>
                  </div>
                )}
              </details>
            </div>
          )}
          {deck.cards.length === 0 ? (
            <div className="pp-sub" style={{ textAlign: "center", padding: "24px 0" }}>No cards yet. Add your first one above.</div>
          ) : (
            <div className="pp-card" style={{ padding: "4px 18px" }}>
              {deck.cards.map((c, i) => (
                <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 0", borderTop: i ? "1px solid var(--border)" : "none" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.4 }}><MathText text={c.front} /></div>
                    <div className="pp-sub" style={{ fontSize: 13 }}><MathText text={c.back} /></div>
                  </div>
                  <GradeTag text={`Box ${c.box + 1}`} />
                  {canEdit(deck) && <button className="pp-btn pp-btn-ghost" style={{ padding: 5, borderRadius: 999 }} onClick={() => removeCard(c)} aria-label="Delete card"><X size={12} /></button>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {showNew && (
        <Modal title="New deck" onClose={() => setShowNew(false)}>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <label className="pp-sub" style={{ display: "block" }}>Deck name
              <input className="pp-input pp-field" style={{ width: "100%", marginTop: 4, color: "var(--text)" }} placeholder="e.g. Cells and organelles" value={newDeck} onChange={(e) => setNewDeck(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && canCreate) addDeck(); }} autoFocus />
            </label>
            <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5 }}>
              <input type="checkbox" checked={shareIt} onChange={(e) => setShareIt(e.target.checked)} style={{ accentColor: "var(--accent)" }} /> Share with everyone in that grade and subject
            </label>
            {shareIt && (
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <div style={{ flex: 1, minWidth: 150 }}><SubjectSelect value={newSubject} onChange={setNewSubject} /></div>
                <div style={{ flex: 1, minWidth: 150 }}><select className="pp-select" aria-label="Grade" style={{ padding: "9px 10px", fontSize: 14, width: "100%" }} value={newGrade} onChange={(e) => setNewGrade(e.target.value)}>
                  <option value="" disabled>Grade…</option>
                  <option value={ALL_GRADES}>All grades</option>
                  {GRADES.map((g) => <option key={g} value={g}>{gradeLabel(g)}</option>)}
                </select></div>
              </div>
            )}
            <button className="pp-btn pp-btn-primary" style={{ padding: "11px 0", fontSize: 14.5, opacity: canCreate ? 1 : 0.5 }} disabled={!canCreate} onClick={addDeck}>Create deck</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Tools — exam countdown, study timer, and SAT pacing. Everything here   */
/* is personal and stored on this device.                                 */
/* ---------------------------------------------------------------------- */

function daysUntil(dateStr) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const target = new Date(`${dateStr}T00:00:00`);
  return Math.round((target - today) / 86400000);
}

function markStudiedToday() {
  try {
    const d = new Date(); const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const days = readLocal("preplist:studyDays", []);
    if (!days.includes(key)) { days.push(key); localStorage.setItem("preplist:studyDays", JSON.stringify(days.slice(-400))); }
    window.dispatchEvent(new Event("pp-studied"));
  } catch { /* best-effort */ }
}
function computeStreak(days) {
  const set = new Set(days); const d = new Date(); let n = 0;
  const fmt = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  if (!set.has(fmt(d))) d.setDate(d.getDate() - 1);
  while (set.has(fmt(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fmtDate = (s) => new Date(`${s}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });

function StatTile({ label, foot, children }) {
  return (
    <div className="pp-card" style={{ padding: "16px 18px", display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
      <div className="pp-eyebrow">{label}</div>
      {children}
      {foot && <div className="pp-sub" style={{ fontSize: 12.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{foot}</div>}
    </div>
  );
}

function TodayStrip({ exams }) {
  const [days, setDays] = useState(() => readLocal("preplist:studyDays", []));
  useEffect(() => {
    const h = () => setDays(readLocal("preplist:studyDays", []));
    window.addEventListener("pp-studied", h);
    return () => window.removeEventListener("pp-studied", h);
  }, []);
  const set = new Set(days);
  const week = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (6 - i)); return { k: dayKey(d), l: "SMTWTFS"[d.getDay()], on: set.has(dayKey(d)) }; });
  const streak = computeStreak(days);
  const next = [...exams].filter((e) => daysUntil(e.date) >= 0).sort((a, b) => a.date.localeCompare(b.date))[0];
  const nd = next ? daysUntil(next.date) : null;
  const big = { fontSize: 34, fontWeight: 700, lineHeight: 1.05, letterSpacing: "-0.03em" };
  const unit = { fontSize: 15, fontWeight: 600, color: "var(--muted)", marginLeft: 6, letterSpacing: 0 };
  return (
    <div className="pp-strip">
      <StatTile label="Study streak" foot="Study daily to keep it">
        <div style={big}>{streak}<span style={unit}>day{streak === 1 ? "" : "s"}</span></div>
      </StatTile>
      <StatTile label="Next exam" foot={next ? next.name : "Add one below"}>
        <div style={big}>{nd === null ? "–" : nd === 0 ? "Today" : nd}{nd > 0 && <span style={unit}>day{nd === 1 ? "" : "s"}</span>}</div>
      </StatTile>
      <StatTile label="This week" foot={`${week.filter((w) => w.on).length} of 7 days studied`}>
        <div style={{ display: "flex", gap: 6, marginTop: 2 }}>
          {week.map((w) => (
            <div key={w.k} style={{ flex: 1, textAlign: "center" }}>
              <div style={{ height: 24, borderRadius: 8, background: w.on ? "var(--accent)" : "color-mix(in srgb, var(--text) 7%, transparent)" }} />
              <div className="pp-sub" style={{ fontSize: 10.5, marginTop: 4 }}>{w.l}</div>
            </div>
          ))}
        </div>
      </StatTile>
    </div>
  );
}

const examTone = (d) => (d < 0 ? { bg: "var(--bg)", fg: "var(--muted)" } : d <= 7 ? { bg: "#F6DEDE", fg: "#8A3434" } : d <= 30 ? { bg: "#FDE7D6", fg: "#8A4A16" } : { bg: "#D9E8F5", fg: "#2A5578" });
function DayBadge({ d }) {
  const t = examTone(d);
  return (
    <div style={{ width: 54, height: 54, borderRadius: 14, background: t.bg, color: t.fg, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      <div style={{ fontSize: d > 0 ? 19 : 12.5, fontWeight: 700, lineHeight: 1 }}>{d < 0 ? "Done" : d === 0 ? "Today" : d}</div>
      {d > 0 && <div style={{ fontSize: 10, fontWeight: 600, opacity: 0.8 }}>day{d === 1 ? "" : "s"}</div>}
    </div>
  );
}
const SESSION_LABEL = { AM: "Morning", PM: "Afternoon", EV: "Evening", Window: "Exam window" };
const CAM_ZONES = ["3", "1", "2", "4", "5", "6"];
const DATE_BOARDS = [["cambridge", "Cambridge"], ["edexcel", "Edexcel"], ["ap", "AP"], ["sat", "SAT"], ["aqa", "AQA"]];
function longDate(iso) { return new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" }); }

function ExamDatesModal({ existing, onAdd, onClose }) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [board, setBoard] = useState("cambridge");
  const [zone, setZone] = useState("3");
  const [level, setLevel] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    fetch("exams-2027.json" + (window.__ppVersion ? "?v=" + encodeURIComponent(window.__ppVersion) : "")).then((r) => r.json()).then(setData).catch(() => setFailed(true));
  }, []);
  useEffect(() => { setLevel(""); setQ(""); }, [board]);

  // Every board is turned into the same row shape: what to add, its date, the line shown, and a note.
  const all = useMemo(() => {
    if (!data) return [];
    if (board === "cambridge") return (data.cambridge[zone] || []).map(([ql, subj, code, date, ses]) => ({ level: ql, name: `Cambridge ${ql} · ${subj} ${code}`, title: subj, sub: `${ql} · ${code}`, date, ses }));
    if (board === "edexcel") return [["igcse", "Int. GCSE"], ["ial", "Int. A Level"]].flatMap(([k, ql]) => (data.edexcel[k] || []).map(([subj, code, date, ses, ti]) => ({ level: ql, name: `Edexcel ${ql} · ${subj} ${code}`, title: subj, sub: `${ql} · ${code} · ${ti}`, date, ses })));
    if (board === "ap") return (data.ap || []).map(([subj, date]) => ({ level: "", name: `AP ${subj}`, title: `AP ${subj}`, sub: "AP exam", date, ses: "" }));
    if (board === "sat") return (data.sat || []).map(([date, reg, soon]) => ({ level: soon ? "Expected" : "Confirmed", name: "SAT", title: "SAT", sub: soon ? "Expected date. Not confirmed yet." : `Register by ${longDate(reg)}`, date, ses: "" }));
    return [];
  }, [data, board, zone]);
  const levels = useMemo(() => Array.from(new Set(all.map((r) => r.level).filter(Boolean))), [all]);
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return all.filter((r) => (!level || r.level === level) && (!t || `${r.title} ${r.sub}`.toLowerCase().includes(t))).sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  }, [all, level, q]);
  const has = (r) => existing.some((e) => e.name === r.name && e.date === r.date);
  const addable = rows.filter((r) => !has(r));
  const NOTE = {
    cambridge: "From Cambridge's final June 2027 timetables. UAE schools are normally in Zone 3. Not sure? Ask your school's exams officer.",
    edexcel: "From Pearson's final Summer 2027 timetables. Start times depend on your country, so check Pearson's start-times page.",
    ap: "From College Board's 2027 AP schedule. Start times depend on your school's location. Late testing is May 17 to 21, 2027.",
    sat: "From College Board's SAT dates page. Dates apply to the US and international students.",
  };
  return (
    <Modal title="2027 exam dates" onClose={onClose} wide>
      <div className="pp-chips" style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
        {DATE_BOARDS.map(([id, label]) => <button key={id} className={`pp-chip ${board === id ? "selected" : ""}`} onClick={() => setBoard(id)}>{label}</button>)}
      </div>
      {board === "aqa" ? (
        <div className="pp-sub" style={{ fontSize: 13.5 }}>
          I couldn't get AQA's or OxfordAQA's day-by-day timetable, so I haven't listed their papers rather than guess dates. OxfordAQA says its May/June 2027 series begins on 26 April 2027, with papers timetabled from 11 May to 8 June 2027. For your exact paper dates, use the timetable on <a href="https://www.oxfordaqa.com/dates-and-timetables/" target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent)" }}>OxfordAQA's dates page</a>, then add each date with the Add button on the Exams page.
        </div>
      ) : failed ? <div className="pp-sub">Couldn't load the dates. Check your connection and try again.</div> : !data ? <Loading label="Loading dates…" /> : (
        <>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            {board === "cambridge" && (
              <select className="pp-select pp-field" aria-label="Cambridge zone" value={zone} onChange={(e) => setZone(e.target.value)} style={{ flex: "1 1 150px" }}>
                {CAM_ZONES.map((z) => <option key={z} value={z}>Zone {z}{z === "3" ? " (UAE)" : ""}</option>)}
              </select>
            )}
            {levels.length > 1 && (
              <select className="pp-select pp-field" aria-label="Level" value={level} onChange={(e) => setLevel(e.target.value)} style={{ flex: "1 1 150px" }}>
                <option value="">All levels</option>
                {levels.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            )}
            {board !== "sat" && <input className="pp-input pp-field" aria-label="Search subject" placeholder="Search a subject, e.g. Physics" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: "2 1 180px" }} />}
          </div>
          <div className="pp-sub" style={{ fontSize: 12, marginBottom: 10 }}>{NOTE[board]} Always check your own timetable with your school.</div>
          {board !== "sat" && addable.length > 1 && addable.length <= 20 && (
            <button className="pp-btn pp-btn-primary" style={{ width: "100%", padding: "9px 0", marginBottom: 10 }} onClick={() => addable.forEach((r) => onAdd(r.name, r.date))}>Add all {addable.length} shown</button>
          )}
          <div style={{ maxHeight: "50dvh", overflowY: "auto" }}>
            {rows.length === 0 ? <div className="pp-sub" style={{ padding: "8px 0" }}>{board === "cambridge" || board === "edexcel" ? "Nothing matches. Try another subject or level." : "Nothing matches."}</div> : rows.slice(0, 120).map((r, i) => {
              const added = has(r);
              return (
                <div key={`${r.name}|${r.date}|${i}`} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderTop: i ? "1px solid var(--border)" : "none" }}>
                  <DayBadge d={daysUntil(r.date)} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>{r.title}</div>
                    <div className="pp-sub" style={{ fontSize: 12 }}>{r.sub}</div>
                    <div style={{ fontSize: 12.5, marginTop: 2 }}>{longDate(r.date)}</div>
                  </div>
                  <button className="pp-btn pp-btn-ghost" style={{ padding: "6px 12px", fontSize: 12.5, opacity: added ? 0.55 : 1 }} disabled={added} onClick={() => onAdd(r.name, r.date)}>{added ? "Added" : "Add"}</button>
                </div>
              );
            })}
            {rows.length > 120 && <div className="pp-sub" style={{ padding: "10px 0", fontSize: 12.5 }}>Showing the first 120. Search or pick a level to narrow it down.</div>}
          </div>
        </>
      )}
    </Modal>
  );
}

function CountdownCard({ items, setItems }) {
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date));
  const [showDates, setShowDates] = useState(false);
  const addOfficial = (n, d) => setItems((prev) => ((prev || []).some((e) => e.name === n && e.date === d) ? prev : [...(prev || []), { id: uid(), name: n, date: d }]));
  function add() {
    if (!name.trim() || !date) return;
    setItems((prev) => [...(prev || []), { id: uid(), name: name.trim(), date }]);
    setName(""); setDate("");
  }
  return (
    <div className="pp-card pp-sec">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div className="pp-eyebrow">Exam countdown</div>
        <button className="pp-btn pp-btn-ghost" style={{ padding: "6px 12px", fontSize: 12.5 }} onClick={() => setShowDates(true)}>Browse 2027 exam dates</button>
      </div>
      {showDates && <ExamDatesModal existing={items} onAdd={addOfficial} onClose={() => setShowDates(false)} />}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "12px 0 6px" }}>
        <input className="pp-input pp-field" style={{ flex: "1 1 100%" }} placeholder="Exam, e.g. Physics Paper 4" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="pp-input pp-field" type="date" aria-label="Exam date" style={{ flex: 1, minWidth: 130 }} value={date} onChange={(e) => setDate(e.target.value)} />
        <button className="pp-btn pp-btn-primary" style={{ padding: "9px 16px", opacity: name.trim() && date ? 1 : 0.5 }} disabled={!(name.trim() && date)} onClick={add}>Add</button>
      </div>
      {sorted.length === 0 ? <div className="pp-sub" style={{ padding: "6px 0 2px" }}>Add your exam dates and they'll count down here. Check them with your school or the exam board.</div> : sorted.map((it, i) => {
        const d = daysUntil(it.date);
        return (
          <div key={it.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderTop: i ? "1px solid var(--border)" : "none", marginTop: i ? 0 : 6 }}>
            <DayBadge d={d} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it.name}</div>
              <div className="pp-sub" style={{ fontSize: 12.5 }}>{fmtDate(it.date)}</div>
            </div>
            <button className="pp-btn pp-btn-ghost" style={{ padding: 5, borderRadius: 999 }} onClick={() => setItems((prev) => prev.filter((x) => x.id !== it.id))} aria-label="Remove exam"><X size={13} /></button>
          </div>
        );
      })}
    </div>
  );
}

function UpcomingCard({ exams, onManage }) {
  const list = [...exams].filter((e) => daysUntil(e.date) >= 0).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3);
  return (
    <div className="pp-card pp-sec">
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div className="pp-eyebrow" style={{ flex: 1 }}>Coming up</div>
        <button className="pp-btn pp-btn-ghost" style={{ padding: "5px 12px", fontSize: 12.5 }} onClick={onManage}>{exams.length ? "Manage" : "Add exam"}</button>
      </div>
      {list.length === 0 ? <div className="pp-sub" style={{ marginTop: 12 }}>No upcoming exams. Add your dates and they'll show here.</div> : list.map((it, i) => (
        <div key={it.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderTop: i ? "1px solid var(--border)" : "none", marginTop: i ? 0 : 6 }}>
          <DayBadge d={daysUntil(it.date)} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it.name}</div>
            <div className="pp-sub" style={{ fontSize: 12.5 }}>{fmtDate(it.date)}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

function StudyTimerCard() {
  const [focusMin, setFocusMin] = useState(25);
  const [breakMin, setBreakMin] = useState(5);
  const [mode, setMode] = useState("focus");
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [sessions, setSessions] = useState(0);
  const endRef = useRef(0);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      const left = Math.round((endRef.current - Date.now()) / 1000);
      if (left > 0) { setSecondsLeft(left); return; }
      try { navigator.vibrate && navigator.vibrate(300); } catch { /* optional */ }
      setRunning(false);
      if (mode === "focus") { addStudyLog(focusMin, ""); setSessions((n) => n + 1); setMode("break"); setSecondsLeft(breakMin * 60); }
      else { setMode("focus"); setSecondsLeft(focusMin * 60); }
    }, 500);
    return () => clearInterval(t);
  }, [running, mode, focusMin, breakMin]);

  useEffect(() => {
    if (!running) return;
    const old = document.title;
    document.title = `${fmtClock(secondsLeft)} · ${mode === "focus" ? "Focus" : "Break"} — PrepList Pro`;
    return () => { document.title = old; };
  }, [running, secondsLeft, mode]);

  function toggle() {
    if (running) { setRunning(false); return; }
    endRef.current = Date.now() + secondsLeft * 1000;
    setRunning(true);
  }
  function reset() { setRunning(false); setMode("focus"); setSecondsLeft(focusMin * 60); }
  function preset(f, b) { setFocusMin(f); setBreakMin(b); if (!running) { setMode("focus"); setSecondsLeft(f * 60); } }
  function changeFocus(v) { const n = Math.max(1, Math.min(120, Number(v) || 25)); setFocusMin(n); if (!running && mode === "focus") setSecondsLeft(n * 60); }
  function changeBreak(v) { const n = Math.max(1, Math.min(60, Number(v) || 5)); setBreakMin(n); if (!running && mode === "break") setSecondsLeft(n * 60); }

  const total = (mode === "focus" ? focusMin : breakMin) * 60;
  const R = 66, C = 2 * Math.PI * R;
  const frac = Math.max(0, Math.min(1, secondsLeft / total));
  return (
    <div className="pp-card pp-sec" style={{ textAlign: "center" }}>
      <div className="pp-eyebrow" style={{ textAlign: "left" }}>Focus timer</div>
      <div style={{ position: "relative", width: 168, height: 168, margin: "12px auto 14px" }}>
        <svg width="168" height="168" viewBox="0 0 168 168" style={{ transform: "rotate(-90deg)" }}>
          <circle cx="84" cy="84" r={R} fill="none" strokeWidth="9" style={{ stroke: "color-mix(in srgb, var(--text) 8%, transparent)" }} />
          <circle cx="84" cy="84" r={R} fill="none" strokeWidth="9" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} style={{ stroke: mode === "focus" ? "var(--accent)" : "var(--sage)", transition: "stroke-dashoffset 0.5s linear" }} />
        </svg>
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
          <div style={{ fontSize: 38, fontWeight: 700, letterSpacing: "-0.03em", fontVariantNumeric: "tabular-nums", lineHeight: 1 }}>{fmtClock(secondsLeft)}</div>
          <div className="pp-sub" style={{ fontSize: 12.5, marginTop: 4 }}>{mode === "focus" ? "Focus" : "Break"}</div>
        </div>
      </div>
      <div style={{ display: "flex", gap: 8, justifyContent: "center", marginBottom: 14 }}>
        <button className="pp-btn pp-btn-primary" style={{ padding: "10px 0", width: 120, fontSize: 14.5 }} onClick={toggle}>{running ? "Pause" : "Start"}</button>
        <button className="pp-btn pp-btn-ghost" style={{ padding: "10px 16px" }} onClick={reset}>Reset</button>
      </div>
      <div style={{ display: "flex", gap: 6, justifyContent: "center", flexWrap: "wrap" }}>
        {[[25, 5], [50, 10], [15, 3]].map(([f, b]) => (
          <button key={f} className={`pp-chip${focusMin === f && breakMin === b ? " selected" : ""}`} onClick={() => preset(f, b)}>{f} / {b} min</button>
        ))}
      </div>
      <div className="pp-sub" style={{ fontSize: 12.5, marginTop: 12 }}>{sessions} block{sessions === 1 ? "" : "s"} done today</div>
      <details style={{ marginTop: 8, textAlign: "left" }}>
        <summary className="pp-sub" style={{ fontSize: 12.5, cursor: "pointer", textAlign: "center" }}>Custom lengths</summary>
        <div style={{ display: "flex", gap: 12, justifyContent: "center", marginTop: 8, fontSize: 12.5 }}>
          <label>Focus min <input className="pp-input" type="number" min="1" max="120" value={focusMin} onChange={(e) => changeFocus(e.target.value)} style={{ width: 60, padding: "6px 8px", fontSize: 13 }} /></label>
          <label>Break min <input className="pp-input" type="number" min="1" max="60" value={breakMin} onChange={(e) => changeBreak(e.target.value)} style={{ width: 60, padding: "6px 8px", fontSize: 13 }} /></label>
        </div>
      </details>
    </div>
  );
}

const DEFAULT_GRADE_SETUP = { final: 50, ca: 30, nCA: 2, nP: 4 };
const MARK_TYPES = [{ id: "periodic", label: "Periodic" }, { id: "ca", label: "CA" }];

// Term grade = final (default 50%) + term exams (50%). Term exams = CAs (30%) + periodics (70%).
// One mark's worth = its category's share of the grade divided by how many of that category the term has
// (e.g. 4 periodics share 35%, so each is worth 8.75% of the whole grade).
// Marks you haven't entered yet are assumed to match the term average you started with.
function gradeSetup(s) {
  const n = (v, d, lo, hi) => { const x = Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
  const final = n(s && s.final, 50, 0, 100), ca = n(s && s.ca, 30, 0, 100);
  return { final, ca, nCA: Math.round(n(s && s.nCA, 2, 1, 20)), nP: Math.round(n(s && s.nP, 4, 1, 20)) };
}
function markWorth(type, s) {
  const termW = 100 - s.final;
  return type === "ca" ? (termW * s.ca) / 100 / s.nCA : (termW * (100 - s.ca)) / 100 / s.nP;
}
function planResult(plan, s) {
  const termW = 100 - s.final;
  const X = Number(plan.avg);
  const marks = (plan.marks || []).map((m) => ({ ...m, pct: (m.score / m.max) * 100, worth: markWorth(m.type, s) }));
  const delta = marks.reduce((a, m) => a + (m.worth * (m.pct - X)) / 100, 0);
  const termPoints = (termW * X) / 100 + delta;
  const finalW = s.final / 100;
  return {
    marks,
    term: termW > 0 ? (termPoints / termW) * 100 : X,
    best: termPoints + s.final,
    worst: termPoints,
    need: finalW > 0 ? (Number(plan.target) - termPoints) / finalW : null
  };
}

const clampPct = (n) => Math.max(0, Math.min(100, Number(n) || 0));
const VERDICT_TONE = { ok: { bg: "#DCEFD9", fg: "#33662F" }, warn: { bg: "#F5EBC2", fg: "#7A611A" }, bad: { bg: "#F6DEDE", fg: "#8A3434" } };

function GradeTrackerCard() {
  const [plans, setPlans] = useLocalState("preplist:gradePlans", []);
  const [setupRaw, setSetupRaw] = useLocalState("preplist:gradeSetup", DEFAULT_GRADE_SETUP);
  const [subject, setSubject] = useState("");
  const [target, setTarget] = useState("90");
  const [avg, setAvg] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [showSet, setShowSet] = useState(false);
  const s = gradeSetup(setupRaw);
  const fmt = (n) => (Math.round(n * 100) / 100).toString();
  const canAdd = subject.trim() && avg !== "" && Number(avg) >= 0 && Number(avg) <= 100 && target !== "" && Number(target) > 0;
  function addPlan() {
    if (!canAdd) return;
    setPlans((prev) => [...(prev || []), { id: uid(), subject: subject.trim(), target: Number(target), avg: Number(avg), marks: [] }]);
    setSubject(""); setAvg(""); setShowAdd(false);
  }
  const setField = (key) => (e) => setSetupRaw({ ...setupRaw, [key]: e.target.value === "" ? "" : Number(e.target.value) });
  const lab = { fontSize: 12, color: "var(--muted)", display: "block" };
  const num = { width: "100%", marginTop: 4, color: "var(--text)" };
  return (
    <div className="pp-card pp-sec">
      <div style={{ display: "flex", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div className="pp-eyebrow">Grade planner</div>
          <div className="pp-h" style={{ marginTop: 2 }}>What do I need on the final?</div>
        </div>
        <button className="pp-btn pp-btn-primary" style={{ padding: "8px 14px", fontSize: 13.5, display: "inline-flex", alignItems: "center", gap: 6 }} onClick={() => setShowAdd((v) => !v)}>{showAdd ? <><X size={14} /> Close</> : <><Plus size={14} /> Subject</>}</button>
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginTop: 12 }}>
        <GradeTag text={`Final ${fmt(s.final)}%`} />
        <GradeTag text={`CAs ${fmt(markWorth("ca", s))}% each`} />
        <GradeTag text={`Periodics ${fmt(markWorth("periodic", s))}% each`} />
        <button className="pp-chip" style={{ padding: "3px 11px", fontSize: 12 }} onClick={() => setShowSet((v) => !v)}>{showSet ? "Done" : "Edit weights"}</button>
      </div>
      {showSet && (
        <div style={{ marginTop: 12, padding: 14, borderRadius: 14, background: "var(--bg)", border: "1px solid var(--border)" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 10 }}>
            <label style={lab}>Final %<input className="pp-input pp-field" type="number" min="0" max="100" value={setupRaw.final} onChange={setField("final")} style={num} /></label>
            <label style={lab}>CAs % of term<input className="pp-input pp-field" type="number" min="0" max="100" value={setupRaw.ca} onChange={setField("ca")} style={num} /></label>
            <label style={lab}>CAs in the term<input className="pp-input pp-field" type="number" min="1" max="20" value={setupRaw.nCA} onChange={setField("nCA")} style={num} /></label>
            <label style={lab}>Periodics in the term<input className="pp-input pp-field" type="number" min="1" max="20" value={setupRaw.nP} onChange={setField("nP")} style={num} /></label>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
            <span className="pp-sub" style={{ fontSize: 12, flex: 1, minWidth: 180 }}>Match these to your school. This is your own estimate, not an official grade.</span>
            <button className="pp-btn pp-btn-ghost" style={{ padding: "5px 12px", fontSize: 12.5 }} onClick={() => setSetupRaw(DEFAULT_GRADE_SETUP)}>Reset</button>
          </div>
        </div>
      )}
      {showAdd && (
        <div style={{ marginTop: 12, padding: 14, borderRadius: 14, background: "var(--bg)", border: "1px solid var(--border)" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 10, alignItems: "end" }}>
            <label style={lab}>Subject
              <input className="pp-input pp-field" list="pp-grade-subjects" style={num} placeholder="e.g. Math" value={subject} onChange={(e) => setSubject(e.target.value)} />
            </label>
            <datalist id="pp-grade-subjects">{PAPER_SUBJECTS.map((x) => <option key={x} value={x} />)}</datalist>
            <label style={lab}>Target %
              <input className="pp-input pp-field" type="number" style={num} value={target} onChange={(e) => setTarget(e.target.value)} />
            </label>
            <label style={lab}>Term average now %
              <input className="pp-input pp-field" type="number" style={num} placeholder="e.g. 78" value={avg} onChange={(e) => setAvg(e.target.value)} />
            </label>
            <button className="pp-btn pp-btn-primary" style={{ padding: "10px 16px", opacity: canAdd ? 1 : 0.5 }} disabled={!canAdd} onClick={addPlan}>Add subject</button>
          </div>
        </div>
      )}
      {plans.length === 0
        ? <div className="pp-sub" style={{ marginTop: 16 }}>Add a subject with your target and your term average, then enter each mark as it comes back. The planner shows what you still need on the final.</div>
        : <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(310px, 1fr))", gap: 14, marginTop: 14, alignItems: "start" }}>{plans.map((pl) => <PlanCard key={pl.id} plan={pl} setup={s} fmt={fmt} onPatch={(fn) => setPlans((prev) => prev.map((p) => (p.id === pl.id ? fn(p) : p)))} onRemove={() => setPlans((prev) => prev.filter((p) => p.id !== pl.id))} />)}</div>}
    </div>
  );
}

function PlanCard({ plan, setup, fmt, onPatch, onRemove }) {
  const [name, setName] = useState("");
  const [type, setType] = useState("periodic");
  const [score, setScore] = useState("");
  const [max, setMax] = useState("100");
  const [showMark, setShowMark] = useState(false);
  const r = planResult(plan, setup);
  const canAdd = name.trim() && score !== "" && Number(max) > 0;
  function addMark() {
    if (!canAdd) return;
    onPatch((p) => ({ ...p, marks: [...(p.marks || []), { id: uid(), name: name.trim(), type, score: Number(score), max: Number(max) }] }));
    setName(""); setScore(""); setShowMark(false);
  }
  const r1 = (n) => Math.round(n * 10) / 10;
  let verdict, tone;
  if (r.need === null) { verdict = r.term >= plan.target ? "Your term average is already at your target." : "With no final, your target isn't reachable."; tone = r.term >= plan.target ? "ok" : "bad"; }
  else if (r.need <= 0) { verdict = `You've already secured ${plan.target}%. Even a 0% final keeps you there.`; tone = "ok"; }
  else if (r.need > 100) { verdict = `Out of reach. Even a perfect final gives about ${r1(r.best)}%.`; tone = "bad"; }
  else if (r.need >= 90) { verdict = `Tough but possible: you need about ${Math.ceil(r.need)}% on the final.`; tone = "warn"; }
  else { verdict = `You need about ${Math.ceil(r.need)}% on the final.`; tone = "ok"; }
  const vc = VERDICT_TONE[tone];
  const sc = subjectColor(plan.subject);
  const count = (ty) => r.marks.filter((m) => m.type === ty).length;
  const tooMany = count("periodic") > setup.nP ? "periodics" : count("ca") > setup.nCA ? "CAs" : null;
  return (
    <div style={{ border: "1px solid var(--border)", borderRadius: 16, padding: 16, background: "var(--bg)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{ width: 10, height: 10, borderRadius: 99, background: sc.fg, flexShrink: 0 }} />
        <b style={{ fontSize: 15.5, flex: 1, minWidth: 0 }}>{plan.subject}</b>
        <button className="pp-btn pp-btn-ghost" style={{ padding: 5, borderRadius: 999 }} onClick={() => { if (window.confirm(`Remove ${plan.subject}?`)) onRemove(); }} aria-label={`Remove ${plan.subject}`}><X size={13} /></button>
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
        <span style={{ fontSize: 32, fontWeight: 700, letterSpacing: "-0.03em", lineHeight: 1 }}>{r1(r.term)}%</span>
        <span className="pp-sub" style={{ fontSize: 13 }}>term average · target {plan.target}%</span>
      </div>
      <div className="pp-bar" style={{ marginTop: 14, overflow: "visible" }}>
        <i style={{ width: `${clampPct(r.term)}%` }} />
        <span title={`Target ${plan.target}%`} style={{ position: "absolute", left: `${clampPct(plan.target)}%`, top: -4, bottom: -4, width: 3, marginLeft: -1.5, borderRadius: 3, background: "var(--text)" }} />
      </div>
      <div style={{ display: "inline-block", marginTop: 14, padding: "7px 12px", borderRadius: 10, background: vc.bg, color: vc.fg, fontSize: 13.5, fontWeight: 600, lineHeight: 1.4 }}>{verdict}</div>
      {r.need !== null && r.need > 0 && r.need <= 100 && <div className="pp-sub" style={{ fontSize: 12.5, marginTop: 8 }}>Best case {r1(r.best)}% · worst case {r1(r.worst)}%</div>}
      {tooMany && <div style={{ fontSize: 12, color: "#8A6A12", marginTop: 8 }}>You've added more {tooMany} than the term has. Check "Edit weights".</div>}
      {r.marks.length > 0 && (
        <div style={{ marginTop: 14, borderTop: "1px solid var(--border)" }}>
          {r.marks.map((m) => {
            const effect = (m.worth * (m.pct - Number(plan.avg))) / 100;
            return (
              <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderBottom: "1px solid var(--border)", flexWrap: "wrap" }}>
                <div style={{ flex: 1, minWidth: 130 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>{m.name}</div>
                  <div className="pp-sub" style={{ fontSize: 12 }}>{m.type === "ca" ? "CA" : "Periodic"} · worth {fmt(m.worth)}% of grade</div>
                </div>
                <span style={{ fontSize: 13.5, fontWeight: 600 }}>{m.score}/{m.max} <span className="pp-sub" style={{ fontWeight: 500 }}>({Math.round(m.pct)}%)</span></span>
                <span style={{ fontSize: 13, fontWeight: 600, color: effect >= 0 ? "#2F6B3F" : "#8A3434", minWidth: 52, textAlign: "right" }}>{effect >= 0 ? "+" : ""}{fmt(effect)}%</span>
                <button className="pp-btn pp-btn-ghost" style={{ padding: 4, borderRadius: 999 }} onClick={() => onPatch((p) => ({ ...p, marks: p.marks.filter((x) => x.id !== m.id) }))} aria-label="Remove mark"><X size={12} /></button>
              </div>
            );
          })}
        </div>
      )}
      {showMark ? (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
          <select className="pp-select pp-field" aria-label="Type of mark" value={type} onChange={(e) => setType(e.target.value)}>
            {MARK_TYPES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
          <input className="pp-input pp-field" style={{ flex: 1, minWidth: 120 }} placeholder="Name, e.g. Periodic 3" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="pp-input pp-field" type="number" aria-label="Score" style={{ width: 76 }} placeholder="Score" value={score} onChange={(e) => setScore(e.target.value)} />
          <input className="pp-input pp-field" type="number" aria-label="Out of" style={{ width: 76 }} placeholder="Out of" value={max} onChange={(e) => setMax(e.target.value)} />
          <button className="pp-btn pp-btn-primary" style={{ padding: "9px 16px", opacity: canAdd ? 1 : 0.5 }} disabled={!canAdd} onClick={addMark}>Add</button>
        </div>
      ) : (
        <button className="pp-btn pp-btn-ghost" style={{ padding: "7px 13px", fontSize: 13, marginTop: 12, display: "inline-flex", alignItems: "center", gap: 6 }} onClick={() => setShowMark(true)}><Plus size={13} /> Add a mark</button>
      )}
    </div>
  );
}

function SatPacingCard() {
  const tile = (title, big, foot) => (
    <div style={{ padding: 14, borderRadius: 14, background: "var(--bg)", border: "1px solid var(--border)" }}>
      <div style={{ fontSize: 12.5, fontWeight: 600 }}>{title}</div>
      <div style={{ fontSize: 26, fontWeight: 700, letterSpacing: "-0.03em", margin: "4px 0 2px", lineHeight: 1.1 }}>{big}</div>
      <div className="pp-sub" style={{ fontSize: 12 }}>per question · {foot}</div>
    </div>
  );
  return (
    <div className="pp-card pp-sec">
      <div className="pp-eyebrow">Digital SAT pacing</div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 12 }}>
        {tile("Reading and Writing", "71 s", "54 questions, 64 min")}
        {tile("Math", "95 s", "44 questions, 70 min")}
      </div>
      <div className="pp-sub" style={{ fontSize: 12, marginTop: 12 }}>Check College Board for the latest format and test dates.</div>
    </div>
  );
}

function readStudyLog() { const v = readLocal("preplist:studyLog", []); return Array.isArray(v) ? v : []; }
function addStudyLog(min, subject) {
  try {
    const log = readStudyLog();
    log.push({ id: uid(), day: dayKey(new Date()), min: Math.round(min), subject: subject || "" });
    localStorage.setItem("preplist:studyLog", JSON.stringify(log.slice(-1500)));
    window.dispatchEvent(new Event("pp-studylog"));
  } catch { /* best-effort */ }
  markStudiedToday();
}
const fmtMins = (m) => { m = Math.round(m); const h = Math.floor(m / 60), r = m % 60; return h ? (r ? `${h}h ${r}m` : `${h}h`) : `${r}m`; };

function StudyLogCard() {
  const [log, setLog] = useState(readStudyLog);
  const [subject, setSubject] = useState("");
  const [h, setH] = useState("");
  const [m, setM] = useState("");
  useEffect(() => {
    const f = () => setLog(readStudyLog());
    window.addEventListener("pp-studylog", f);
    return () => window.removeEventListener("pp-studylog", f);
  }, []);
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (6 - i)); return { k: dayKey(d), l: "SMTWTFS"[d.getDay()] }; });
  const perDay = days.map((d) => log.filter((e) => e.day === d.k).reduce((a, e) => a + e.min, 0));
  const week = perDay.reduce((a, b) => a + b, 0);
  const today = perDay[6];
  const max = Math.max(60, ...perDay);
  const bySubject = {};
  log.filter((e) => days.some((d) => d.k === e.day)).forEach((e) => { const k = e.subject || "No subject"; bySubject[k] = (bySubject[k] || 0) + e.min; });
  const subjects = Object.entries(bySubject).sort((a, b) => b[1] - a[1]);
  const total = (Number(h) || 0) * 60 + (Number(m) || 0);
  function add() { if (total <= 0 || total > 24 * 60) return; addStudyLog(total, subject); setH(""); setM(""); }
  function quick(n) { addStudyLog(n, subject); }
  function undo() { const l = readStudyLog(); l.pop(); localStorage.setItem("preplist:studyLog", JSON.stringify(l)); setLog(l); }
  return (
    <div className="pp-card pp-sec">
      <div className="pp-eyebrow">Hours studied</div>
      <div style={{ display: "flex", gap: 22, margin: "10px 0 14px", flexWrap: "wrap" }}>
        <div><div style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-0.03em", lineHeight: 1.1 }}>{fmtMins(today)}</div><div className="pp-sub" style={{ fontSize: 12 }}>today</div></div>
        <div><div style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-0.03em", lineHeight: 1.1 }}>{fmtMins(week)}</div><div className="pp-sub" style={{ fontSize: 12 }}>last 7 days</div></div>
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "flex-end", height: 84, marginBottom: 14 }} role="img" aria-label="Minutes studied each of the last 7 days">
        {days.map((d, i) => (
          <div key={d.k} style={{ flex: 1, textAlign: "center" }}>
            <div style={{ height: 64, display: "flex", alignItems: "flex-end" }}>
              <div title={fmtMins(perDay[i])} style={{ width: "100%", height: `${Math.max(perDay[i] ? 6 : 3, (perDay[i] / max) * 100)}%`, borderRadius: 6, background: perDay[i] ? "var(--accent)" : "color-mix(in srgb, var(--text) 8%, transparent)" }} />
            </div>
            <div className="pp-sub" style={{ fontSize: 10.5, marginTop: 4 }}>{d.l}</div>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        <select className="pp-select pp-field" aria-label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} style={{ flex: "1 1 100%" }}>
          <option value="">Subject (optional)</option>
          {SUBJECTS.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
        <input className="pp-input pp-field" type="number" min="0" max="24" inputMode="numeric" placeholder="Hours" aria-label="Hours" value={h} onChange={(e) => setH(e.target.value)} style={{ flex: 1, minWidth: 70 }} />
        <input className="pp-input pp-field" type="number" min="0" max="59" inputMode="numeric" placeholder="Minutes" aria-label="Minutes" value={m} onChange={(e) => setM(e.target.value)} style={{ flex: 1, minWidth: 70 }} />
        <button className="pp-btn pp-btn-primary" style={{ padding: "9px 16px", opacity: total > 0 ? 1 : 0.5 }} disabled={total <= 0} onClick={add}>Log</button>
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        {[15, 30, 60].map((n) => <button key={n} className="pp-chip" onClick={() => quick(n)}>+{fmtMins(n)}</button>)}
        {log.length > 0 && <button className="pp-btn pp-btn-ghost" style={{ padding: "5px 11px", fontSize: 12.5, marginLeft: "auto" }} onClick={undo}>Undo last</button>}
      </div>
      {subjects.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <div className="pp-eyebrow" style={{ marginBottom: 8 }}>This week by subject</div>
          {subjects.slice(0, 6).map(([k, v]) => (
            <div key={k} style={{ display: "flex", alignItems: "center", gap: 10, margin: "6px 0" }}>
              <div style={{ width: 110, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{k}</div>
              <div className="pp-bar" style={{ flex: 1 }}><i style={{ width: `${(v / subjects[0][1]) * 100}%` }} /></div>
              <div className="pp-sub" style={{ fontSize: 12, width: 54, textAlign: "right" }}>{fmtMins(v)}</div>
            </div>
          ))}
        </div>
      )}
      <div className="pp-sub" style={{ fontSize: 12, marginTop: 14 }}>Finished focus timer sessions are added here automatically. Everything is saved on this device only.</div>
    </div>
  );
}

// Rough starting points, not research. Everyone studies at a different speed, so the pace buttons scale the numbers.
const PLAN_ACTIVITIES = [
  { id: "read", label: "Read and make notes", unit: "pages", per: 8, hint: "about 8 min a page" },
  { id: "cards", label: "Learn with flashcards", unit: "cards", per: 0.6, hint: "about 35 sec a card" },
  { id: "questions", label: "Practice questions", unit: "questions", per: 4, hint: "about 4 min a question" },
  { id: "paper", label: "Past papers", unit: "papers", per: 120, hint: "about 2 hours with marking" },
  { id: "chapter", label: "Revise a whole chapter", unit: "chapters", per: 120, hint: "about 2 hours each" }
];
const PLAN_PACE = [["Quicker", 0.75], ["Normal", 1], ["Slower", 1.5]];
function StudyPlanCard() {
  const [act, setAct] = useLocalState("preplist:planAct", "read");
  const [count, setCount] = useLocalState("preplist:planCount", "10");
  const [pace, setPace] = useLocalState("preplist:planPace", 1);
  const [daily, setDaily] = useLocalState("preplist:planDaily", "60");
  const a = PLAN_ACTIVITIES.find((x) => x.id === act) || PLAN_ACTIVITIES[0];
  const n = Math.max(0, Number(count) || 0);
  const mins = n * a.per * pace;
  const perDay = Math.max(0, Number(daily) || 0);
  const days = perDay > 0 ? Math.ceil(mins / perDay) : 0;
  return (
    <div className="pp-card pp-sec">
      <div className="pp-eyebrow">How long will it take?</div>
      <div className="pp-sub" style={{ margin: "6px 0 12px", fontSize: 12.5 }}>A rough guide to plan your time. These are ballpark numbers, not research, so change the pace to match how you study.</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <select className="pp-select pp-field" aria-label="What are you studying" value={act} onChange={(e) => setAct(e.target.value)} style={{ flex: "2 1 170px" }}>
          {PLAN_ACTIVITIES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
        </select>
        <input className="pp-input pp-field" type="number" min="0" inputMode="numeric" aria-label={`Number of ${a.unit}`} placeholder={a.unit} value={count} onChange={(e) => setCount(e.target.value)} style={{ flex: "1 1 80px" }} />
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
        {PLAN_PACE.map(([l, v]) => <button key={l} className={`pp-chip ${pace === v ? "selected" : ""}`} onClick={() => setPace(v)}>{l}</button>)}
      </div>
      <div style={{ padding: 14, borderRadius: 14, background: "var(--bg)", border: "1px solid var(--border)" }}>
        <div style={{ fontSize: 26, fontWeight: 700, letterSpacing: "-0.03em" }}>{n ? `About ${fmtMins(mins)}` : "–"}</div>
        <div className="pp-sub" style={{ fontSize: 12.5 }}>{n} {a.unit} · {a.hint}{pace !== 1 ? `, ${pace < 1 ? "quicker" : "slower"} pace` : ""}</div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
        <span style={{ fontSize: 13.5 }}>I can study</span>
        <input className="pp-input pp-field" type="number" min="0" inputMode="numeric" aria-label="Minutes per day" value={daily} onChange={(e) => setDaily(e.target.value)} style={{ width: 80 }} />
        <span style={{ fontSize: 13.5 }}>minutes a day</span>
      </div>
      {n > 0 && perDay > 0 && <div style={{ fontSize: 14, fontWeight: 600, marginTop: 10 }}>That's about {days} day{days === 1 ? "" : "s"}.</div>}
    </div>
  );
}

function ToolsView() {
  const [exams, setExams] = useLocalState("preplist:countdowns", []);
  const [sub, setSub] = useLocalState("preplist:trackerSub", "today");
  const SECTIONS = [["today", "Today"], ["time", "Study time"], ["grades", "Grades"], ["exams", "Exams"]];
  return (
    <div>
      <div className="pp-seg" role="tablist" aria-label="Tracker sections" style={{ marginBottom: 20 }}>
        {SECTIONS.map(([id, label]) => <button key={id} role="tab" aria-selected={sub === id} onClick={() => setSub(id)}>{label}</button>)}
      </div>
      {sub === "grades" && (
        <div>
          <div className="pp-sub" style={{ fontSize: 12.5, marginBottom: 14 }}>
            The grade tracker is made for students following the SABIS curriculum. This is an independent student project and is not affiliated with, endorsed by or sponsored by SABIS. SABIS is a trademark of its owner.
          </div>
          <GradeTrackerCard />
        </div>
      )}
      {sub === "time" && (
        <div className="pp-two">
          <StudyLogCard />
          <StudyPlanCard />
        </div>
      )}
      {sub === "exams" && (
        <div className="pp-two">
          <CountdownCard items={exams} setItems={setExams} />
          <SatPacingCard />
        </div>
      )}
      {(sub === "today" || !SECTIONS.some(([id]) => id === sub)) && (
        <div>
          <TodayStrip exams={exams} />
          <div className="pp-two">
            <StudyTimerCard />
            <UpcomingCard exams={exams} onManage={() => setSub("exams")} />
          </div>
        </div>
      )}
    </div>
  );
}

function SurveyChoiceChips({ options, value, onChange, multiple, label }) {
  return (
    <div role={multiple ? "group" : "radiogroup"} aria-label={label} style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      {options.map(([v, l]) => {
        const selected = multiple ? value.includes(v) : value === v;
        return (
          <button key={v} type="button" className={`pp-chip ${selected ? "selected" : ""}`}
            role={multiple ? undefined : "radio"} aria-checked={multiple ? undefined : selected} aria-pressed={multiple ? selected : undefined}
            onClick={() => onChange(v)} style={{ padding: "7px 13px", fontSize: 13 }}>{l}</button>
        );
      })}
    </div>
  );
}

function SurveyScale({ min, max, value, onChange, low, high, label }) {
  const values = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  return (
    <div>
      <div role="radiogroup" aria-label={label} style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
        {values.map((n) => (
          <button key={n} type="button" role="radio" aria-checked={value === n} className={`pp-chip ${value === n ? "selected" : ""}`}
            onClick={() => onChange(n)} style={{ minWidth: 38, padding: "7px 9px", fontSize: 13 }}>{n}</button>
        ))}
      </div>
      <div className="pp-sub" style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginTop: 6 }}>
        <span>{low}</span><span>{high}</span>
      </div>
    </div>
  );
}

function SurveyQuestion({ n, title, hint, children }) {
  return (
    <div style={{ paddingTop: n === 1 ? 0 : 18, marginTop: n === 1 ? 0 : 18, borderTop: n === 1 ? "none" : "1px solid var(--border)" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 9 }}>
        <span className="pp-eyebrow" style={{ flexShrink: 0 }}>{String(n).padStart(2, "0")}</span>
        <div style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.45 }}>{title}{hint && <span className="pp-sub" style={{ fontWeight: 400 }}> · {hint}</span>}</div>
      </div>
      {children}
    </div>
  );
}

function SurveyView({ user }) {
  const notify = useToast();
  const [saved, setSaved] = useLocalState("preplist:mySurvey", null);
  const [draft, setDraft] = useLocalState("preplist:surveyDraft", null);
  const initial = draft || saved || {};
  const [frequency, setFrequency] = useState(initial.frequency || "");
  const [featuresUsed, setFeaturesUsed] = useState(Array.isArray(initial.featuresUsed) ? initial.featuresUsed : []);
  const [mostUseful, setMostUseful] = useState(initial.mostUseful || "");
  const [improveFirst, setImproveFirst] = useState(initial.improveFirst || "");
  const [ease, setEase] = useState(initial.ease || 0);
  const [usefulness, setUsefulness] = useState(initial.usefulness || 0);
  const [recommend, setRecommend] = useState(initial.recommend == null ? null : initial.recommend);
  const [biggestIssue, setBiggestIssue] = useState(initial.biggestIssue || "");
  const [subjectNeed, setSubjectNeed] = useState(initial.subjectNeed || "");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [suggestionBusy, setSuggestionBusy] = useState(false);

  useEffect(() => {
    setDraft({ frequency, featuresUsed, mostUseful, improveFirst, ease, usefulness, recommend, biggestIssue, subjectNeed });
  }, [frequency, featuresUsed, mostUseful, improveFirst, ease, usefulness, recommend, biggestIssue, subjectNeed, setDraft]);

  const required = [!!frequency, featuresUsed.length > 0, !!mostUseful, !!improveFirst, ease > 0, usefulness > 0, recommend !== null && recommend >= 0];
  const answered = required.filter(Boolean).length;
  const complete = answered === required.length;

  function toggleFeature(v) {
    setFeaturesUsed((prev) => {
      if (v === "none") return prev.includes("none") ? [] : ["none"];
      const next = prev.includes(v) ? prev.filter((x) => x !== v) : [...prev.filter((x) => x !== "none"), v];
      return next;
    });
  }

  async function submitSurvey() {
    if (!complete || busy) return;
    const current = auth && auth.currentUser;
    if (!current) { notify({ kind: "error", text: "Your session is still starting. Please try again in a moment." }); return; }
    setBusy(true);
    try {
      const now = Date.now();
      const payload = {
        authorUid: current.uid,
        role: user.role,
        grade: user.grade || "",
        surveyVersion: SURVEY_VERSION,
        frequency,
        featuresUsed,
        mostUseful,
        improveFirst,
        ease,
        usefulness,
        recommend,
        biggestIssue: biggestIssue.trim().slice(0, 400),
        subjectNeed: subjectNeed.trim().slice(0, 120),
        createdAt: saved && saved.createdAt ? saved.createdAt : now,
        updatedAt: now
      };
      await db.collection("surveyResponses").doc(current.uid).set(payload, { merge: true });
      setSaved(payload);
      setDraft(null);
      notify({ kind: "ok", text: saved ? "Your response has been updated." : "Thank you for your response!" });
    } catch (e) {
      notify({ kind: "error", text: friendlyDbError(e) });
    }
    setBusy(false);
  }

  async function sendSuggestion() {
    const text = message.trim();
    if (!text || suggestionBusy) return;
    const current = auth && auth.currentUser;
    if (!current) { notify({ kind: "error", text: "Your session is still starting. Please try again in a moment." }); return; }
    setSuggestionBusy(true);
    try {
      const now = Date.now();
      await db.collection("suggestions").add({
        authorUid: current.uid,
        role: user.role,
        grade: user.grade || "",
        message: text.slice(0, 500),
        status: "new",
        surveyVersion: SURVEY_VERSION,
        createdAt: now,
        updatedAt: now
      });
      setMessage("");
      notify({ kind: "ok", text: "Suggestion sent. Thank you!" });
    } catch (e) {
      notify({ kind: "error", text: friendlyDbError(e) });
    }
    setSuggestionBusy(false);
  }

  return (
    <div>
      <div className="pp-card pp-sec" style={{ maxWidth: 760, margin: "0 auto 16px" }}>
        <div className="pp-eyebrow">Student survey · about 2 minutes</div>
        <div className="pp-h" style={{ fontSize: 24, marginTop: 4 }}>Help us build what you need.</div>
        <div className="pp-sub" style={{ marginTop: 6, maxWidth: 580 }}>
          Your answers are anonymous. Please don't include your name, email, or other personal details.
          {user.grade ? ` This response is linked to ${gradeLabel(user.grade)}.` : ""}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 16 }}>
          <div className="pp-bar" style={{ flex: 1 }}><i style={{ width: `${(answered / required.length) * 100}%` }} /></div>
          <span className="pp-sub" style={{ fontSize: 12, whiteSpace: "nowrap" }}>{answered} / {required.length} answered</span>
        </div>
        {saved && <div className="pp-sub" style={{ marginTop: 8, color: "var(--sage-ink)" }}>You already sent a response. You can update it below.</div>}
      </div>

      <div className="pp-card pp-sec" style={{ maxWidth: 760, margin: "0 auto 16px" }}>
        <div className="pp-eyebrow">How you use PrepList Pro</div>
        <SurveyQuestion n={1} title="How often do you use PrepList Pro?">
          <SurveyChoiceChips label="How often do you use PrepList Pro" options={SURVEY_FREQUENCY_OPTIONS} value={frequency} onChange={setFrequency} />
        </SurveyQuestion>
        <SurveyQuestion n={2} title="Which parts have you used?" hint="choose all that apply">
          <SurveyChoiceChips label="Which parts have you used" options={SURVEY_FEATURE_OPTIONS} value={featuresUsed} onChange={toggleFeature} multiple />
        </SurveyQuestion>
        <SurveyQuestion n={3} title="Which part has helped you most?">
          <SurveyChoiceChips label="Which part has helped you most" options={SURVEY_MOST_OPTIONS} value={mostUseful} onChange={setMostUseful} />
        </SurveyQuestion>
      </div>

      <div className="pp-card pp-sec" style={{ maxWidth: 760, margin: "0 auto 16px" }}>
        <div className="pp-eyebrow">What we should improve</div>
        <SurveyQuestion n={4} title="What should we improve first?">
          <SurveyChoiceChips label="What should we improve first" options={SURVEY_IMPROVE_OPTIONS} value={improveFirst} onChange={setImproveFirst} />
        </SurveyQuestion>
        <SurveyQuestion n={5} title="How easy is it to find what you need?">
          <SurveyScale label="How easy is it to find what you need" min={1} max={5} value={ease} onChange={setEase} low="Very hard" high="Very easy" />
        </SurveyQuestion>
        <SurveyQuestion n={6} title="How useful is the content for your studies?">
          <SurveyScale label="How useful is the content for your studies" min={1} max={5} value={usefulness} onChange={setUsefulness} low="Not useful" high="Very useful" />
        </SurveyQuestion>
        <SurveyQuestion n={7} title="How likely are you to recommend PrepList Pro to a classmate?">
          <SurveyScale label="How likely are you to recommend PrepList Pro" min={0} max={10} value={recommend} onChange={setRecommend} low="Not likely" high="Very likely" />
        </SurveyQuestion>
      </div>

      <div className="pp-card pp-sec" style={{ maxWidth: 760, margin: "0 auto 16px" }}>
        <div className="pp-eyebrow">Optional details</div>
        <SurveyQuestion n={8} title="What is the biggest problem you've had?" hint="optional">
          <textarea className="pp-input" maxLength={400} style={{ width: "100%", padding: "9px 12px", fontSize: 14, minHeight: 86, resize: "vertical", fontFamily: "inherit" }}
            placeholder="Tell us what got in the way." value={biggestIssue} onChange={(e) => setBiggestIssue(e.target.value)} />
          <div className="pp-sub" style={{ textAlign: "right", fontSize: 11.5, marginTop: 3 }}>{biggestIssue.length}/400</div>
        </SurveyQuestion>
        <SurveyQuestion n={9} title="Which subject or grade needs more resources?" hint="optional">
          <input className="pp-input" maxLength={120} style={{ width: "100%", padding: "9px 12px", fontSize: 14 }}
            placeholder="e.g. Grade 10 Physics" value={subjectNeed} onChange={(e) => setSubjectNeed(e.target.value)} />
        </SurveyQuestion>
      </div>

      <div className="pp-card pp-sec" style={{ maxWidth: 760, margin: "0 auto 16px" }}>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <button className="pp-btn pp-btn-primary" style={{ padding: "10px 20px", opacity: complete && !busy ? 1 : 0.5 }} disabled={!complete || busy} onClick={submitSurvey}>
            {busy ? "Saving…" : saved ? "Update my response" : "Send my response"}
          </button>
          <span className="pp-sub" style={{ fontSize: 12.5 }}>
            {complete ? "Your answers are ready to send." : `Answer ${required.length - answered} more required question${required.length - answered === 1 ? "" : "s"}.`}
          </span>
        </div>
      </div>

      <div className="pp-card pp-sec" style={{ maxWidth: 760, margin: "0 auto" }}>
        <div className="pp-eyebrow">Suggestions</div>
        <div className="pp-h" style={{ marginTop: 2 }}>Have an idea or found a problem?</div>
        <div className="pp-sub" style={{ marginTop: 4, marginBottom: 10 }}>Send a free-text suggestion to the team. You don't have to complete the survey first.</div>
        <textarea className="pp-input" maxLength={500} style={{ width: "100%", padding: "9px 12px", fontSize: 14, minHeight: 80, resize: "vertical", fontFamily: "inherit" }}
          placeholder="What should we add, fix, or improve?" value={message} onChange={(e) => setMessage(e.target.value)} />
        <div style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between", marginTop: 8, flexWrap: "wrap" }}>
          <span className="pp-sub" style={{ fontSize: 11.5 }}>{message.length}/500 · Please don't include personal details.</span>
          <button className="pp-btn pp-btn-primary" style={{ padding: "9px 18px", opacity: message.trim() && !suggestionBusy ? 1 : 0.5 }} disabled={!message.trim() || suggestionBusy} onClick={sendSuggestion}>
            {suggestionBusy ? "Sending…" : "Send suggestion"}
          </button>
        </div>
      </div>
    </div>
  );
}

function surveyCountRows(responses, options, field) {
  const counts = new Map(options.map(([v]) => [v, 0]));
  responses.forEach((r) => {
    const values = field === "featuresUsed" ? (r.featuresUsed || []) : [r[field]];
    values.forEach((v) => { if (counts.has(v)) counts.set(v, counts.get(v) + 1); });
  });
  return options.map(([value, label]) => ({ value, label, count: counts.get(value) || 0 }));
}

function SurveyBars({ title, rows, total }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="pp-card pp-sec">
      <div className="pp-eyebrow">{title}</div>
      <div style={{ marginTop: 12 }}>
        {rows.map((r) => {
          const pct = total ? Math.round((r.count / total) * 100) : 0;
          return (
            <div key={r.value} style={{ marginBottom: 11 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13 }}>
                <span>{r.label}</span><span className="pp-sub" style={{ fontSize: 12 }}>{r.count} · {pct}%</span>
              </div>
              <div className="pp-bar" style={{ marginTop: 5 }}><i style={{ width: `${(r.count / max) * 100}%` }} /></div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SuggestionStatusPill({ status }) {
  const tone = SUGGESTION_STATUS_TONE[status] || SUGGESTION_STATUS_TONE.new;
  return <span style={{ background: tone.bg, color: tone.fg, padding: "2px 9px", borderRadius: 999, fontSize: 11.5, fontWeight: 700, whiteSpace: "nowrap" }}>{surveyLabel(SUGGESTION_STATUS_OPTIONS, status || "new")}</span>;
}

/* Visitor counter. Each device (one anonymous Firebase login, shared by every tab of that browser)
   owns exactly one `presence/{uid}` document, so two tabs on one device count once. */
const PRESENCE_ACTIVE_MS = 5 * 60 * 1000;
function usePresenceHeartbeat(grade) {
  useEffect(() => {
    if (!FIREBASE_READY) return;
    const beat = async () => {
      if (document.visibilityState !== "visible") return;
      const last = Number(readLocal("preplist:presenceAt", 0)) || 0;
      if (Date.now() - last < 60000) return; // another tab on this device already reported
      try { localStorage.setItem("preplist:presenceAt", JSON.stringify(Date.now())); } catch { /* best-effort */ }
      try {
        await sessionPromise;
        const u = auth.currentUser;
        if (!u || !u.isAnonymous) return; // admins are not counted as visitors
        // Once per device per UTC day: a marker (rules refuse a second one) plus the day's counter, written together.
        const day = new Date().toISOString().slice(0, 10);
        if (readLocal("preplist:visitDay", "") !== day) {
          try { localStorage.setItem("preplist:visitDay", JSON.stringify(day)); } catch { /* best-effort */ }
          try {
            const b = db.batch();
            b.set(db.collection("visitMarks").doc(`${day}_${u.uid}`), { day });
            b.set(db.collection("visitDays").doc(day), { day, count: firebase.firestore.FieldValue.increment(1) }, { merge: true });
            await b.commit();
          } catch { /* already counted today, or counting unavailable */ }
        }
        await db.collection("presence").doc(u.uid).set({ lastSeen: firebase.firestore.FieldValue.serverTimestamp(), grade: grade || "" });
      } catch { /* counting is best-effort */ }
    };
    beat();
    const timer = setInterval(beat, 90000);
    document.addEventListener("visibilitychange", beat);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", beat); };
  }, [grade]);
}

/* Time-on-tab stats. Counts only seconds where the page is visible and the person did something in the last 2 minutes.
   Anonymous: one `usage/{uid}` document per device holding seconds and opens per tab. */
const USAGE_TABS = ["home", "notes", "videos", "files", "papers", "flashcards", "tools", "saved", "survey", "contact"];
function useUsageTracker(tab, grade) {
  const acc = useRef({ t: {}, o: {} });
  const tabRef = useRef(tab);
  tabRef.current = tab;
  useEffect(() => { if (USAGE_TABS.includes(tab)) acc.current.o[tab] = (acc.current.o[tab] || 0) + 1; }, [tab]);
  useEffect(() => {
    if (!FIREBASE_READY) return;
    const sum = (m) => Object.values(m).reduce((x, y) => x + y, 0);
    const clean = (m) => { const out = {}; if (m && typeof m === "object") USAGE_TABS.forEach((k) => { const n = Number(m[k]); if (Number.isFinite(n) && n > 0) out[k] = Math.min(Math.floor(n), 100000); }); return out; };
    const pend = readLocal("preplist:usagePending", null);
    try { localStorage.removeItem("preplist:usagePending"); } catch { /* best-effort */ }
    if (pend) { const t = clean(pend.t), o = clean(pend.o); Object.keys(t).forEach((k) => { acc.current.t[k] = (acc.current.t[k] || 0) + t[k]; }); Object.keys(o).forEach((k) => { acc.current.o[k] = (acc.current.o[k] || 0) + o[k]; }); }
    let lastInput = Date.now();
    const poke = () => { lastInput = Date.now(); };
    const evs = ["pointerdown", "keydown", "scroll", "touchstart", "mousemove"];
    evs.forEach((e) => window.addEventListener(e, poke, { passive: true, capture: true }));
    const tick = setInterval(() => {
      if (document.visibilityState !== "visible" || Date.now() - lastInput > 120000) return;
      const k = tabRef.current;
      if (USAGE_TABS.includes(k)) acc.current.t[k] = (acc.current.t[k] || 0) + 5;
    }, 5000);
    const save = () => { const a = acc.current; if (sum(a.t) || sum(a.o)) { try { localStorage.setItem("preplist:usagePending", JSON.stringify(a)); } catch { /* best-effort */ } } };
    const flush = async () => {
      const a = acc.current;
      const secs = sum(a.t);
      if (!secs) return;
      if (Date.now() - (Number(readLocal("preplist:usageAt", 0)) || 0) < 60000) return; // another tab just reported
      try { localStorage.setItem("preplist:usageAt", JSON.stringify(Date.now())); } catch { /* best-effort */ }
      acc.current = { t: {}, o: {} };
      const inc = (m) => { const out = {}; Object.keys(m).forEach((k) => { out[k] = firebase.firestore.FieldValue.increment(m[k]); }); return out; };
      try {
        await sessionPromise;
        const u = auth.currentUser;
        if (!u || !u.isAnonymous) return;
        await db.collection("usage").doc(u.uid).set({ t: inc(a.t), o: Object.keys(a.o).length ? inc(a.o) : { home: firebase.firestore.FieldValue.increment(0) }, total: firebase.firestore.FieldValue.increment(secs), lastFlush: firebase.firestore.FieldValue.serverTimestamp(), grade: grade || "" }, { merge: true });
      } catch (e) {
        if (!e || e.code !== "permission-denied") { Object.keys(a.t).forEach((k) => { acc.current.t[k] = (acc.current.t[k] || 0) + a.t[k]; }); Object.keys(a.o).forEach((k) => { acc.current.o[k] = (acc.current.o[k] || 0) + a.o[k]; }); }
      }
    };
    const timer = setInterval(flush, 120000);
    const onHide = () => {
      if (document.visibilityState === "hidden") { flush(); save(); }
      else { try { localStorage.removeItem("preplist:usagePending"); } catch { /* best-effort */ } }
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", save);
    return () => { clearInterval(tick); clearInterval(timer); evs.forEach((e) => window.removeEventListener(e, poke, true)); document.removeEventListener("visibilitychange", onHide); window.removeEventListener("pagehide", save); };
  }, [grade]);
}

function VisitorsChart({ counts }) {
  const DAYS = 183;
  const series = useMemo(() => {
    const out = [];
    for (let i = DAYS - 1; i >= 0; i--) { const k = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10); out.push({ k, n: counts[k] || 0 }); }
    return out;
  }, [counts]);
  const W = 640, H = 220, L = 34, R = 10, T = 12, B = 26;
  const top = Math.max(4, Math.ceil(Math.max(...series.map((p) => p.n)) / 4) * 4);
  const x = (i) => L + (i / (DAYS - 1)) * (W - L - R);
  const y = (n) => T + (1 - n / top) * (H - T - B);
  const line = series.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.n).toFixed(1)}`).join(" ");
  const area = `${line} L${x(DAYS - 1).toFixed(1)} ${y(0)} L${x(0).toFixed(1)} ${y(0)} Z`;
  const months = series.map((p, i) => ({ p, i })).filter(({ p }) => p.k.slice(8) === "01");
  const monthName = (k) => new Date(`${k}T00:00:00Z`).toLocaleString(undefined, { month: "short", timeZone: "UTC" });
  const total = series.reduce((a, p) => a + p.n, 0);
  return (
    <div className="pp-card pp-sec">
      <div className="pp-eyebrow">Daily visitors, last 6 months</div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Daily visitors over the last 6 months. ${total} visits in total.`} style={{ width: "100%", height: "auto", marginTop: 10, display: "block" }}>
        {[0, 0.5, 1].map((f) => <g key={f}><line x1={L} x2={W - R} y1={y(top * f)} y2={y(top * f)} stroke="var(--border)" strokeWidth="1" /><text x={L - 6} y={y(top * f) + 4} textAnchor="end" fontSize="11" fill="var(--muted)">{Math.round(top * f)}</text></g>)}
        <path d={area} fill="var(--accent)" fillOpacity="0.14" />
        <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {months.map(({ p, i }) => <text key={p.k} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--muted)">{monthName(p.k)}</text>)}
        {series.map((p, i) => <rect key={p.k} x={x(i) - (W - L - R) / DAYS / 2} y={T} width={(W - L - R) / DAYS} height={H - T - B} fill="transparent"><title>{`${p.k}: ${p.n} ${p.n === 1 ? "device" : "devices"}`}</title></rect>)}
      </svg>
      <div className="pp-sub" style={{ fontSize: 12, marginTop: 8 }}>Each device counts once per day (UTC). History starts the day this was switched on, so earlier months are empty.</div>
    </div>
  );
}

function UsageStats({ usage, visits }) {
  const label = (k) => (TABS.find((t) => t.id === k) || { label: k }).label;
  const hours = usage.total / 3600;
  const fmtHours = hours >= 10 ? Math.round(hours).toLocaleString() : hours.toFixed(1);
  const minsRows = USAGE_TABS.map((k) => ({ value: k, label: label(k), count: Math.round((usage.secs[k] || 0) / 60) })).filter((r) => r.count).sort((a, b) => b.count - a.count);
  const openRows = USAGE_TABS.map((k) => ({ value: k, label: label(k), count: usage.opens[k] || 0 })).filter((r) => r.count).sort((a, b) => b.count - a.count);
  const big = { fontSize: 32, fontWeight: 700, lineHeight: 1.05, letterSpacing: "-0.03em" };
  const stat = (name, value, note) => <div className="pp-card pp-sec"><div className="pp-eyebrow">{name}</div><div style={{ ...big, marginTop: 10 }}>{value}</div>{note && <div className="pp-sub" style={{ fontSize: 12, marginTop: 6 }}>{note}</div>}</div>;
  if (!usage.people) return <div className="pp-card"><EmptyState icon={Clock} title="No usage stats yet" body="Time spent per section appears here as students use the site. Make sure the latest Firestore rules are published." /></div>;
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 16 }}>
        {stat("Students helped", usage.people.toLocaleString(), "Devices that studied here")}
        {stat("Study hours", fmtHours, "Active time on the site")}
        {stat("Avg per student", `${Math.round(usage.total / usage.people / 60)} min`, "Active time per device")}
        {stat("Visits", visits.toLocaleString(), "Device-days, last 6 months")}
        {minsRows[0] && stat("Most used", minsRows[0].label, `${minsRows[0].count.toLocaleString()} min total`)}
      </div>
      {minsRows.length > 0 && <SurveyBars title="Minutes spent by section" rows={minsRows} total={Math.max(1, minsRows.reduce((a, r) => a + r.count, 0))} />}
      {openRows.length > 0 && <SurveyBars title="Times each section was opened" rows={openRows} total={Math.max(1, openRows.reduce((a, r) => a + r.count, 0))} />}
      <div className="pp-sub" style={{ fontSize: 12 }}>Stats count only time with the page visible and recent activity. They are anonymous, per device, and measured in the visitor's browser.</div>
    </>
  );
}

function VisitorsView() {
  const notify = useToast();
  const [hist, setHist] = useState(null);
  const [usage, setUsage] = useState(null);
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setBusy(true);
    try {
      const cutoff = firebase.firestore.Timestamp.fromMillis(Date.now() - 24 * 3600 * 1000);
      const snap = await db.collection("presence").where("lastSeen", ">", cutoff).get({ source: "server" });
      setRows(snap.docs.map((d) => { const x = d.data(); return { seen: x.lastSeen && x.lastSeen.toMillis ? x.lastSeen.toMillis() : 0, grade: x.grade || "" }; }));
    } catch (e) { notify({ kind: "error", text: friendlyDbError(e) }); }
    try {
      const from = new Date(Date.now() - 184 * 86400000).toISOString().slice(0, 10);
      const snap = await db.collection("visitDays").where("day", ">=", from).get({ source: "server" });
      const m = {}; snap.docs.forEach((d) => { const x = d.data(); if (x && typeof x.count === "number") m[d.id] = x.count; });
      setHist(m);
    } catch { setHist((h) => h || {}); }
    setBusy(false);
  }, [notify]);
  const loadUsage = useCallback(async () => {
    try {
      const snap = await db.collection("usage").get({ source: "server" });
      const secs = {}, opens = {}; let total = 0, people = 0;
      snap.docs.forEach((d) => {
        const x = d.data(); if (!x || typeof x.total !== "number") return;
        people++; total += x.total;
        USAGE_TABS.forEach((k) => { secs[k] = (secs[k] || 0) + (Number(x.t && x.t[k]) || 0); opens[k] = (opens[k] || 0) + (Number(x.o && x.o[k]) || 0); });
      });
      setUsage({ secs, opens, total, people });
    } catch { setUsage((u) => u || { secs: {}, opens: {}, total: 0, people: 0, none: true }); }
  }, []);
  useEffect(() => { load(); loadUsage(); const t = setInterval(load, 120000); return () => clearInterval(t); }, [load, loadUsage]);

  if (!rows) return <Loading label="Counting visitors…" />;
  const now = Date.now();
  const active = rows.filter((r) => now - r.seen <= PRESENCE_ACTIVE_MS);
  const lastHour = rows.filter((r) => now - r.seen <= 3600 * 1000).length;
  const gradeRows = [...GRADES, ""].map((g) => ({ value: g || "none", label: g ? gradeLabel(g) : "No grade picked", count: active.filter((r) => r.grade === g).length })).filter((r) => r.count);
  const big = { fontSize: 32, fontWeight: 700, lineHeight: 1.05, letterSpacing: "-0.03em" };
  const stat = (label, value) => <div className="pp-card pp-sec"><div className="pp-eyebrow">{label}</div><div style={{ ...big, marginTop: 10 }}>{value}</div></div>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div className="pp-sub" style={{ flex: 1, fontSize: 13 }}>One device counts once, even with several tabs open. Updates every 2 minutes.</div>
        <button className="pp-btn pp-btn-ghost" onClick={() => { load(); loadUsage(); }} disabled={busy}>{busy ? "Refreshing…" : "Refresh"}</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 16 }}>
        {stat("Online now", active.length)}
        {stat("Last hour", lastHour)}
        {stat("Last 24 hours", rows.length)}
      </div>
      {hist && <VisitorsChart counts={hist} />}
      {usage && <UsageStats usage={usage} visits={hist ? Object.values(hist).reduce((a, b) => a + b, 0) : 0} />}
      {gradeRows.length ? <SurveyBars title="Online now, by grade" rows={gradeRows} total={active.length} /> : <div className="pp-card"><EmptyState icon={Users} title="Nobody online right now" body="Students show up here while they have the site open." /></div>}
    </div>
  );
}

function SurveyInboxView({ responses, suggestions }) {
  const notify = useToast();
  const [view, setView] = useLocalState("preplist:surveyInboxView", "overview");
  const [gradeFilter, setGradeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const allResponses = responses || [];
  const allSuggestions = suggestions || [];
  const filtered = useMemo(() => allResponses.filter((r) => !gradeFilter || r.grade === gradeFilter), [allResponses, gradeFilter]);
  const featureRows = useMemo(() => surveyCountRows(filtered, SURVEY_FEATURE_OPTIONS, "featuresUsed"), [filtered]);
  const mostRows = useMemo(() => surveyCountRows(filtered, SURVEY_MOST_OPTIONS, "mostUseful"), [filtered]);
  const improveRows = useMemo(() => surveyCountRows(filtered, SURVEY_IMPROVE_OPTIONS, "improveFirst"), [filtered]);
  const avg = (key) => filtered.length ? filtered.reduce((sum, r) => sum + (Number(r[key]) || 0), 0) / filtered.length : 0;
  const avgEase = avg("ease");
  const avgUsefulness = avg("usefulness");
  const avgRecommend = avg("recommend");
  const promoters = filtered.filter((r) => Number(r.recommend) >= 9).length;
  const passives = filtered.filter((r) => Number(r.recommend) >= 7 && Number(r.recommend) <= 8).length;
  const detractors = filtered.filter((r) => Number(r.recommend) <= 6).length;
  const nps = filtered.length ? Math.round(((promoters - detractors) / filtered.length) * 100) : 0;
  const npsBreakdown = `${promoters} promoter${promoters === 1 ? "" : "s"}, ${passives} passive${passives === 1 ? "" : "s"}, ${detractors} detractor${detractors === 1 ? "" : "s"}`;
  const suggestionsShown = allSuggestions.filter((s) => statusFilter === "all" || (s.status || "new") === statusFilter);
  const latestSuggestions = [...allSuggestions].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 3);
  const big = { fontSize: 32, fontWeight: 700, lineHeight: 1.05, letterSpacing: "-0.03em" };
  const unit = { fontSize: 14, fontWeight: 600, color: "var(--muted)", marginLeft: 5, letterSpacing: 0 };

  const whenText = (ts) => (ts ? new Date(ts).toLocaleString() : "");
  const topRows = (rows) => rows.filter((r) => r.count).sort((a, b) => b.count - a.count).slice(0, 4).map((r) => `${r.label} (${r.count})`).join(", ") || "None";

  function copyReport() {
    const issues = filtered.filter((r) => r.biggestIssue).slice(0, 8);
    const needs = filtered.filter((r) => r.subjectNeed).slice(0, 8);
    const lines = [
      `PrepList Pro - Survey v${SURVEY_VERSION}`,
      `Responses: ${filtered.length}`,
      `Average ease: ${filtered.length ? avgEase.toFixed(1) : "—"} / 5`,
      `Average usefulness: ${filtered.length ? avgUsefulness.toFixed(1) : "—"} / 5`,
      `Average recommendation: ${filtered.length ? avgRecommend.toFixed(1) : "—"} / 10`,
      `NPS: ${filtered.length ? (nps > 0 ? `+${nps}` : nps) : "—"} (${npsBreakdown})`,
      `Top features: ${topRows(featureRows)}`,
      `Most useful: ${topRows(mostRows)}`,
      `Improve first: ${topRows(improveRows)}`,
      "",
      "Written feedback:",
      ...(issues.length ? issues.map((r) => `- ${r.grade || "No grade"}: ${r.biggestIssue}`) : ["- None"]),
      "",
      "More resources requested:",
      ...(needs.length ? needs.map((r) => `- ${r.grade || "No grade"}: ${r.subjectNeed}`) : ["- None"]),
      "",
      "Suggestions:",
      ...(allSuggestions.length ? allSuggestions.slice(0, 20).map((s) => `- [${surveyLabel(SUGGESTION_STATUS_OPTIONS, s.status || "new")}] ${s.grade || "No grade"}: ${s.message}`) : ["- None"])
    ];
    copyText(lines.join("\n"), notify, "Survey report copied for the dev team.");
  }

  function downloadResponses() {
    const header = ["Grade", "Sent", "Updated", "Frequency", "Features used", "Most useful", "Improve first", "Ease /5", "Usefulness /5", "Recommend /10", "Biggest issue", "More resources"];
    const rows = filtered.map((r) => [
      r.grade || "",
      whenText(r.createdAt),
      whenText(r.updatedAt),
      surveyLabel(SURVEY_FREQUENCY_OPTIONS, r.frequency),
      (r.featuresUsed || []).map((v) => surveyLabel(SURVEY_FEATURE_OPTIONS, v)).join("; "),
      surveyLabel(SURVEY_MOST_OPTIONS, r.mostUseful),
      surveyLabel(SURVEY_IMPROVE_OPTIONS, r.improveFirst),
      r.ease || "",
      r.usefulness || "",
      r.recommend == null ? "" : r.recommend,
      r.biggestIssue || "",
      r.subjectNeed || ""
    ]);
    downloadTextFile(`preplist-survey-responses-${new Date().toISOString().slice(0, 10)}.csv`, [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n"), "text/csv;charset=utf-8");
    notify({ kind: "ok", text: "Survey responses downloaded." });
  }

  function downloadSuggestions() {
    const header = ["Grade", "Status", "Sent", "Message"];
    const rows = suggestionsShown.map((s) => [
      s.grade || "",
      surveyLabel(SUGGESTION_STATUS_OPTIONS, s.status || "new"),
      whenText(s.createdAt),
      s.message || ""
    ]);
    downloadTextFile(`preplist-survey-suggestions-${new Date().toISOString().slice(0, 10)}.csv`, [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n"), "text/csv;charset=utf-8");
    notify({ kind: "ok", text: "Suggestions downloaded." });
  }

  async function setSuggestionStatus(id, status) {
    try {
      await db.collection("suggestions").doc(id).update({ status, updatedAt: Date.now() });
      notify({ kind: "ok", text: "Suggestion status updated." });
    } catch (e) {
      notify({ kind: "error", text: friendlyDbError(e) });
    }
  }

  async function removeSuggestion(id) {
    if (!window.confirm("Delete this suggestion?")) return;
    try {
      await db.collection("suggestions").doc(id).delete();
      notify({ kind: "ok", text: "Suggestion deleted." });
    } catch (e) {
      notify({ kind: "error", text: friendlyDbError(e) });
    }
  }

  function renderOverview() {
    if (!filtered.length) {
      return <div className="pp-card"><EmptyState icon={ListChecks} title="No responses yet" body="Share the Survey tab with students and their answers will appear here." /></div>;
    }
    return (
      <div className="pp-grid-tools">
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <SurveyBars title="Which parts students use" rows={featureRows} total={filtered.length} />
          <SurveyBars title="Which part helped most" rows={mostRows} total={filtered.length} />
          <SurveyBars title="What to improve first" rows={improveRows} total={filtered.length} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="pp-card pp-sec">
            <div className="pp-eyebrow">Ratings</div>
            {[
              ["Ease of finding", avgEase, 5],
              ["Content usefulness", avgUsefulness, 5],
              ["Would recommend", avgRecommend, 10]
            ].map(([label, value, max]) => (
              <div key={label} style={{ marginTop: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                  <span>{label}</span><span className="pp-sub">{value.toFixed(1)} / {max}</span>
                </div>
                <div className="pp-bar" style={{ marginTop: 5 }}><i style={{ width: `${(value / max) * 100}%` }} /></div>
              </div>
            ))}
          </div>
          <div className="pp-card pp-sec">
            <div className="pp-eyebrow">Would recommend</div>
            <div style={{ ...big, marginTop: 6 }}>{avgRecommend.toFixed(1)}<span style={unit}>/ 10</span></div>
            <div className="pp-sub" style={{ marginTop: 6 }}>NPS {nps > 0 ? `+${nps}` : nps} · {npsBreakdown}</div>
          </div>
          <div className="pp-card pp-sec">
            <div className="pp-eyebrow">Recent suggestions</div>
            {latestSuggestions.length ? latestSuggestions.map((s) => (
              <div key={s.id} style={{ paddingTop: 10, marginTop: 10, borderTop: "1px solid var(--border)" }}>
                <div style={{ display: "flex", gap: 7, alignItems: "center", flexWrap: "wrap" }}>
                  <SuggestionStatusPill status={s.status || "new"} />
                  <span className="pp-sub" style={{ fontSize: 11.5 }}>{s.grade || "No grade"} · {timeAgo(s.createdAt || Date.now())}</span>
                </div>
                <div style={{ fontSize: 13, marginTop: 5, lineHeight: 1.45 }}>{s.message}</div>
              </div>
            )) : <div className="pp-sub" style={{ marginTop: 8 }}>No suggestions yet.</div>}
          </div>
        </div>
      </div>
    );
  }

  function renderResponses() {
    if (!filtered.length) {
      return <div className="pp-card"><EmptyState icon={ListChecks} title="No responses yet" body="Student survey responses will appear here as soon as they are sent." /></div>;
    }
    return (
      <div>
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
          <button className="pp-btn pp-btn-ghost" style={{ padding: "7px 12px", fontSize: 13, display: "inline-flex", alignItems: "center", gap: 6 }} onClick={downloadResponses}>
            <Download size={14} /> Download responses CSV
          </button>
        </div>
        {filtered.map((r) => (
          <div key={r.id} className="pp-card pp-sec" style={{ marginBottom: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <GradeTag text={r.grade} />
              {r.role === "admin" && <span className="pp-sub" style={{ fontSize: 11.5 }}>Admin test</span>}
              <span className="pp-sub" style={{ fontSize: 11.5 }}>{timeAgo(r.updatedAt || r.createdAt || Date.now())}</span>
              <span className="pp-sub" style={{ fontSize: 11.5 }}>Survey v{r.surveyVersion || 1}</span>
            </div>
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 10 }}>
              <div><div className="pp-eyebrow">Uses</div><div style={{ fontSize: 13.5, marginTop: 2 }}>{surveyLabel(SURVEY_FREQUENCY_OPTIONS, r.frequency)}</div></div>
              <div><div className="pp-eyebrow">Ease</div><div style={{ fontSize: 13.5, marginTop: 2 }}>{r.ease || "—"} / 5</div></div>
              <div><div className="pp-eyebrow">Useful</div><div style={{ fontSize: 13.5, marginTop: 2 }}>{r.usefulness || "—"} / 5</div></div>
              <div><div className="pp-eyebrow">Recommend</div><div style={{ fontSize: 13.5, marginTop: 2 }}>{r.recommend == null ? "—" : r.recommend} / 10</div></div>
            </div>
            <div className="pp-sub" style={{ marginTop: 10, fontSize: 13 }}><b>Most useful:</b> {surveyLabel(SURVEY_MOST_OPTIONS, r.mostUseful)} · <b>Improve first:</b> {surveyLabel(SURVEY_IMPROVE_OPTIONS, r.improveFirst)}</div>
            <div className="pp-sub" style={{ marginTop: 4, fontSize: 12.5 }}><b>Used:</b> {(r.featuresUsed || []).map((v) => surveyLabel(SURVEY_FEATURE_OPTIONS, v)).join(", ") || "—"}</div>
            {r.biggestIssue && <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--border)" }}><div className="pp-eyebrow">Biggest problem</div><div style={{ fontSize: 13.5, marginTop: 4, lineHeight: 1.5 }}>{r.biggestIssue}</div></div>}
            {r.subjectNeed && <div style={{ marginTop: 8 }}><div className="pp-eyebrow">More resources requested</div><div style={{ fontSize: 13.5, marginTop: 4 }}>{r.subjectNeed}</div></div>}
          </div>
        ))}
      </div>
    );
  }

  function renderSuggestions() {
    return (
      <div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
          <button className={`pp-chip ${statusFilter === "all" ? "selected" : ""}`} onClick={() => setStatusFilter("all")}>All <span style={{ opacity: 0.6 }}>{allSuggestions.length}</span></button>
          {SUGGESTION_STATUS_OPTIONS.map(([value, label]) => {
            const count = allSuggestions.filter((s) => (s.status || "new") === value).length;
            return <button key={value} className={`pp-chip ${statusFilter === value ? "selected" : ""}`} onClick={() => setStatusFilter(value)}>{label} <span style={{ opacity: 0.6 }}>{count}</span></button>;
          })}
          <div style={{ flex: 1 }} />
          <button className="pp-btn pp-btn-ghost" style={{ padding: "7px 12px", fontSize: 13, display: "inline-flex", alignItems: "center", gap: 6 }} onClick={downloadSuggestions}>
            <Download size={14} /> Download CSV
          </button>
        </div>
        {!suggestionsShown.length ? (
          <div className="pp-card"><EmptyState icon={MessageSquare} title="No suggestions yet" body="Free-text ideas and problems sent from the Survey tab will appear here." /></div>
        ) : suggestionsShown.map((s) => (
          <div key={s.id} className="pp-card pp-sec" style={{ marginBottom: 12 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <SuggestionStatusPill status={s.status || "new"} />
              <GradeTag text={s.grade} />
              <span className="pp-sub" style={{ fontSize: 11.5 }}>{timeAgo(s.createdAt || Date.now())}</span>
              <div style={{ flex: 1 }} />
              <button className="pp-btn pp-btn-ghost" style={{ padding: "5px 10px", fontSize: 12 }} onClick={() => copyText(s.message || "", notify, "Suggestion copied.")}>Copy</button>
              <button className="pp-btn pp-btn-ghost" style={{ padding: 5, borderRadius: 999 }} onClick={() => removeSuggestion(s.id)} aria-label="Delete suggestion" title="Delete suggestion"><Trash size={13} /></button>
            </div>
            <div style={{ fontSize: 14, lineHeight: 1.6, marginTop: 10, whiteSpace: "pre-wrap" }}>{s.message}</div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10 }}>
              <span className="pp-sub" style={{ fontSize: 12 }}>Status</span>
              <select className="pp-select" style={{ padding: "5px 8px", fontSize: 12.5 }} value={s.status || "new"} onChange={(e) => setSuggestionStatus(s.id, e.target.value)}>
                {SUGGESTION_STATUS_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 14, flexWrap: "wrap", marginBottom: 16 }}>
        <div>
          <div className="pp-eyebrow">Admin only</div>
          <div className="pp-h" style={{ fontSize: 24, marginTop: 4 }}>Survey Inbox</div>
          <div className="pp-sub" style={{ marginTop: 4, maxWidth: 560 }}>Anonymous survey answers and free-text suggestions from students.</div>
        </div>
        <button className="pp-btn pp-btn-primary" style={{ padding: "9px 16px" }} onClick={copyReport}>Copy report</button>
      </div>

      <div className="pp-strip">
        <StatTile label="Responses" foot="Anonymous student replies"><div style={big}>{filtered.length}</div></StatTile>
        <StatTile label="Usefulness" foot={`Ease ${filtered.length ? avgEase.toFixed(1) : "—"} / 5`}><div style={big}>{filtered.length ? avgUsefulness.toFixed(1) : "—"}<span style={unit}>/ 5</span></div></StatTile>
        <StatTile label="Suggestions" foot={`${allSuggestions.filter((s) => (s.status || "new") !== "done").length} still open`}><div style={big}>{allSuggestions.length}</div></StatTile>
      </div>

      {view !== "suggestions" && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 16 }}>
          <div style={{ width: 180 }}><GradeSelect value={gradeFilter} onChange={setGradeFilter} includeAll label="Filter by grade" /></div>
          <span className="pp-sub" style={{ fontSize: 12 }}>{filtered.length} of {allResponses.length} response{allResponses.length === 1 ? "" : "s"}</span>
        </div>
      )}

      <div className="pp-seg" role="tablist" aria-label="Survey inbox sections" style={{ marginBottom: 20 }}>
        {[["overview", "Overview"], ["responses", "Responses"], ["suggestions", "Suggestions"]].map(([id, label]) => (
          <button key={id} role="tab" aria-selected={view === id} onClick={() => setView(id)}>{label}</button>
        ))}
      </div>

      {view === "overview" && renderOverview()}
      {view === "responses" && renderResponses()}
      {view === "suggestions" && renderSuggestions()}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Global search — one search box that looks across Notes, Videos, Past   */
/* Papers, and the Checklist at once.                                     */
/* ---------------------------------------------------------------------- */

function SearchResultGroup({ label, icon: SectionIcon, items, labelKey, onPick }) {
  if (items.length === 0) return null;
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--muted)", textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}>
        <SectionIcon size={12} /> {label}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        {items.slice(0, 8).map((it) => (
          <div key={it.id} className="pp-search-row" onClick={() => onPick(it)} style={{ padding: "7px 8px", borderRadius: 7, fontSize: 13.5, cursor: "pointer" }}>
            {labelKey ? it[labelKey] : it.title} <span style={{ color: "var(--muted)", fontSize: 11.5 }}>· {it.subject}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function GlobalSearchModal({ notes, videos, files, onClose, onJump }) {
  const [q, setQ] = useState("");
  const s = q.trim().toLowerCase();
  const noteMatches = s ? notes.filter((n) => n.title.toLowerCase().includes(s) || n.subject.toLowerCase().includes(s)) : [];
  const videoMatches = s ? videos.filter((v) => v.title.toLowerCase().includes(s) || v.subject.toLowerCase().includes(s)) : [];
  const fileMatches = s ? files.filter((f) => (f.title || "").toLowerCase().includes(s) || (f.fileName || "").toLowerCase().includes(s) || (f.subject || "").toLowerCase().includes(s)) : [];
  const totalMatches = noteMatches.length + videoMatches.length + fileMatches.length;

  function pick(tabId, elId) { onJump(tabId, elId); onClose(); }

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(20,16,10,0.45)", display: "flex", alignItems: "flex-start", justifyContent: "center", zIndex: 70, padding: "10vh 16px 16px" }} onClick={onClose}>
      <div className="pp-card pp-pop" onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 560, maxHeight: "75vh", overflowY: "auto", borderRadius: 14, padding: 18 }}>
        <div style={{ position: "relative" }}>
          <Search size={15} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
          <input autoFocus className="pp-input" style={{ width: "100%", padding: "10px 12px 10px 34px", fontSize: 15 }} placeholder="Search notes, videos and files…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {s && (
          <div style={{ marginTop: 14 }}>
            {totalMatches === 0 ? (
              <div style={{ fontSize: 13, color: "var(--muted)", padding: "10px 2px" }}>No matches for "{q}".</div>
            ) : (
              <>
                <SearchResultGroup label="Notes" icon={BookOpen} items={noteMatches} onPick={(n) => pick("notes", `note-${n.id}`)} />
                <SearchResultGroup label="Videos" icon={VideoIcon} items={videoMatches} onPick={(v) => pick("videos", `video-${v.id}`)} />
                <SearchResultGroup label="Files" icon={Folder} items={fileMatches} onPick={(f) => pick("files", `file-${f.id}`)} />
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function FeedbackCard({ isAdmin, feedback }) {
  const notify = useToast();
  const [deviceId, setDeviceId] = useLocalState("preplist:deviceId", null);
  const [saved, setSaved] = useLocalState("preplist:myFeedback", null);
  const [rating, setRating] = useState((saved && saved.rating) || 0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState((saved && saved.comment) || "");
  const [busy, setBusy] = useState(false);
  async function submit() {
    if (!rating || busy) return;
    setBusy(true);
    try {
      let id = deviceId;
      if (!id) { id = uid(); setDeviceId(id); }
      await db.collection("feedback").doc(id).set({ rating, comment: comment.trim().slice(0, 300), updatedAt: Date.now() });
      setSaved({ rating, comment: comment.trim() });
      notify({ kind: "ok", text: "Thank you for your feedback!" });
    } catch (e) { notify({ kind: "error", text: friendlyDbError(e) }); }
    setBusy(false);
  }
  const shown = hover || rating;
  const avg = feedback && feedback.length ? feedback.reduce((a, f) => a + f.rating, 0) / feedback.length : 0;
  return (
    <div className="pp-card" style={{ borderRadius: 10, padding: 20, maxWidth: 560, marginTop: 16 }}>
      <div className="pp-serif" style={{ fontSize: 18, fontWeight: 700, marginBottom: 4 }}>Rate PrepList Pro</div>
      <div style={{ fontSize: 13.5, color: "var(--muted)", marginBottom: 10 }}>How are we doing? Tap a star out of 5.</div>
      <div style={{ display: "flex", gap: 4, marginBottom: 12 }} role="radiogroup" aria-label="Rating out of 5 stars">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} role="radio" aria-checked={rating === n} aria-label={`${n} star${n === 1 ? "" : "s"}`} className="pp-btn pp-btn-ghost"
            style={{ padding: 6, borderRadius: 8, border: "none", background: "transparent" }}
            onMouseEnter={() => setHover(n)} onMouseLeave={() => setHover(0)} onClick={() => setRating(n)}>
            <Star size={30} fill={n <= shown ? "#E2A92B" : "none"} style={{ color: n <= shown ? "#E2A92B" : "var(--muted)" }} />
          </button>
        ))}
      </div>
      <textarea className="pp-input" maxLength={300} style={{ width: "100%", padding: "9px 12px", fontSize: 14, minHeight: 70, resize: "vertical", fontFamily: "inherit" }}
        placeholder="Anything we should improve? (optional — please don't include personal details)" value={comment} onChange={(e) => setComment(e.target.value)} />
      <button className="pp-btn pp-btn-primary" style={{ marginTop: 10, padding: "9px 20px", opacity: rating && !busy ? 1 : 0.5 }} disabled={!rating || busy} onClick={submit}>{saved ? "Update my feedback" : "Send feedback"}</button>
      {isAdmin && (
        <div style={{ marginTop: 18, borderTop: "1px solid var(--border)", paddingTop: 12 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700 }}>Admin view: {feedback && feedback.length ? `${avg.toFixed(1)} / 5 from ${feedback.length} rating${feedback.length === 1 ? "" : "s"}` : "no ratings yet"}</div>
          {(feedback || []).filter((f) => f.comment).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 10).map((f) => (
            <div key={f.id} style={{ fontSize: 13, padding: "6px 0", borderTop: "1px solid var(--border)" }}>{"★".repeat(f.rating)}{"☆".repeat(5 - f.rating)} — {f.comment} <span style={{ color: "var(--muted)", fontSize: 11.5 }}>· {timeAgo(f.updatedAt)}</span></div>
          ))}
        </div>
      )}
    </div>
  );
}

function ContactView({ isAdmin, feedback }) {
  const notify = useToast();
  const email = "preplistpro@gmail.com";
  function copy() {
    const done = () => notify({ kind: "ok", text: "Email address copied." });
    const fail = () => notify({ kind: "error", text: "Couldn't copy — please copy it by hand." });
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(email).then(done, fail);
    else fail();
  }
  return (
    <div>
    <div className="pp-card" style={{ borderRadius: 10, padding: 20, maxWidth: 560 }}>
      <div className="pp-serif" style={{ fontSize: 20, fontWeight: 700, marginBottom: 6 }}>Contact us</div>
      <div style={{ fontSize: 14, lineHeight: 1.6, marginBottom: 14 }}>
        Found a bug? Have an idea for a feature? Want to help write notes or make videos? Email us — we read every message.
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <a className="pp-btn pp-btn-primary" href={`mailto:${email}`} style={{ padding: "10px 18px", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 8 }}><Mail size={15} /> {email}</a>
        <button className="pp-btn pp-btn-ghost" style={{ padding: "10px 16px", fontSize: 13.5 }} onClick={copy}>Copy email</button>
      </div>
      <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 16 }}>PrepList Pro is an independent student project and is not affiliated with or endorsed by any school or organisation.</div>
    </div>
    <FeedbackCard isAdmin={isAdmin} feedback={feedback} />
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* App shell                                                              */
/* ---------------------------------------------------------------------- */

/* ---------------------------------------------------------------------- */
/* Game Mode: animated hospital diagnosis game (IGCSE Biology)             */
/* ---------------------------------------------------------------------- */

// A symptom ending in * is a general one (tiredness, fever...) that several diseases share. It can be a true
// symptom, but is never used as a wrong answer, so a wrong option is never secretly right.
// "aka" are the other names accepted when typing. "near" are related words that are NOT accepted, with a hint why.
const DX_IGCSE = [
  { id: "cholera", name: "Cholera", aka: [], near: [["vibriocholerae", "That is the bacterium that causes it. The question asks for the disease."]], cat: "bacteria",
    clue: "I drank water from a flooded well last week.",
    sym: ["severe watery diarrhoea", "vomiting", "muscle cramps", "dehydration*"],
    cause: "The bacterium Vibrio cholerae.", spread: "Drinking water or eating food contaminated with sewage.",
    treat: "Oral rehydration (water, salts and sugar). Clean water and good sewage treatment prevent it." },
  { id: "malaria", name: "Malaria", aka: [], near: [["plasmodium", "Plasmodium is the organism that causes it. The question asks for the disease."]], cat: "protist",
    clue: "I was bitten by lots of mosquitoes while travelling in a hot, tropical region.",
    sym: ["recurring high fever*", "shivering and chills", "a headache", "sweating*", "tiredness*"],
    cause: "Plasmodium, a single-celled protist.", spread: "The bite of an infected female Anopheles mosquito.",
    treat: "Antimalarial drugs. Prevent it with mosquito nets, repellent and by removing standing water where mosquitoes breed." },
  { id: "hiv", name: "HIV/AIDS", aka: ["hiv", "aids"], near: [], cat: "virus",
    clue: "My body seems to be getting weaker and weaker at fighting off infections.",
    sym: ["a flu-like illness at first", "swollen glands", "weight loss*", "catching infections again and again", "tiredness*"],
    cause: "HIV, a virus that attacks white blood cells (lymphocytes).", spread: "Unprotected sex, shared needles, infected blood, and from a mother to her baby.",
    treat: "Antiretroviral drugs control it but do not cure it. Condoms and screened blood help prevent its spread." },
  { id: "tb", name: "Tuberculosis", aka: ["tb"], near: [], cat: "bacteria",
    clue: "Someone in my crowded home has had a bad cough for months.",
    sym: ["a cough that lasts for weeks*", "coughing up blood", "night sweats*", "weight loss*", "fever*", "chest pain*"],
    cause: "The bacterium Mycobacterium tuberculosis.", spread: "Droplets in the air when an infected person coughs or sneezes.",
    treat: "A long course of antibiotics. The BCG vaccine helps protect against it." },
  { id: "scurvy", name: "Scurvy", aka: [], near: [["vitamincdeficiency", "That is the cause. The question asks for the disease."]], cat: "deficiency",
    clue: "I have eaten almost no fresh fruit or vegetables for months.",
    sym: ["bleeding gums", "bruising easily", "wounds that heal slowly*", "tiredness*"],
    cause: "Not enough vitamin C in the diet.", spread: "Not infectious. It is a deficiency disease.",
    treat: "Eat foods rich in vitamin C, such as citrus fruit and tomatoes." },
  { id: "rickets", name: "Rickets", aka: [], near: [["vitaminddeficiency", "That is the cause. The question asks for the disease."]], cat: "deficiency",
    clue: "I am a child who rarely plays outside in the sun and drinks very little milk.",
    sym: ["soft, weak bones", "bowed legs", "bone pain*", "slow growth*"],
    cause: "Not enough vitamin D (and calcium) for bones to harden properly.", spread: "Not infectious. It is a deficiency disease.",
    treat: "Vitamin D and calcium from oily fish, eggs and dairy foods, plus some sunlight." },
  { id: "kwashiorkor", name: "Kwashiorkor", aka: [], near: [["proteindeficiency", "That is the cause. The question asks for the disease."]], cat: "deficiency",
    clue: "My meals are mostly starchy food with almost no meat, fish, eggs or beans.",
    sym: ["a swollen belly", "very thin arms and legs", "swollen feet and face*", "feeling listless*", "slow growth*"],
    cause: "Not enough protein in the diet.", spread: "Not infectious. It is a deficiency disease.",
    treat: "Foods rich in protein, such as meat, fish, eggs, beans and milk." },
  { id: "anaemia", name: "Anaemia", aka: ["anemia", "iron deficiency anaemia", "iron deficiency anemia"], near: [["irondeficiency", "That is the cause. The question asks for the disease."]], cat: "deficiency",
    clue: "I hardly ever eat red meat or green leafy vegetables.",
    sym: ["pale skin", "feeling tired all the time*", "getting out of breath easily*", "dizziness"],
    cause: "Not enough iron, so the blood makes too little haemoglobin.", spread: "Not infectious. It is a deficiency disease.",
    treat: "Iron-rich foods such as red meat and spinach, or iron tablets." },
  { id: "diabetes1", name: "Type 1 diabetes", aka: ["diabetes type 1", "type one diabetes"], near: [["diabetes", "Which type? Type 1 or type 2."], ["type1", "Name the disease, not just the type."]], cat: "body",
    clue: "I am slim and was diagnosed as a teenager. I drink huge amounts of water and my blood glucose is always very high.",
    sym: ["feeling extremely thirsty*", "passing urine very often", "high blood glucose", "feeling tired*", "losing weight without trying*"],
    cause: "The pancreas does not make enough insulin, so blood glucose stays too high.", spread: "Not infectious.",
    treat: "Insulin injections, a controlled diet and regular exercise." },
  { id: "diabetes2", name: "Type 2 diabetes", aka: ["diabetes type 2", "type two diabetes"], near: [["diabetes", "Which type? Type 1 or type 2."], ["type2", "Name the disease, not just the type."]], cat: "body",
    clue: "I am overweight, eat a lot of sugary food and rarely exercise. My body cells no longer respond well to insulin.",
    sym: ["feeling extremely thirsty*", "passing urine very often", "high blood glucose", "feeling tired*"],
    cause: "Body cells stop responding properly to insulin, so blood glucose stays high. Obesity and little exercise raise the risk.", spread: "Not infectious.",
    treat: "A healthier diet, weight loss and exercise. Tablets, or sometimes insulin, if needed." },
  { id: "chd", name: "Coronary heart disease", aka: ["chd"], near: [["heartdisease", "Too general. The disease is coronary heart disease."], ["heartattack", "A heart attack is a result of it, not the name of the disease."], ["coronaryarterydisease", "Close, but the name to give here is coronary heart disease."]], cat: "body",
    clue: "I am 55, I smoke, I eat lots of fatty food and I hardly ever exercise.",
    sym: ["chest pain or pressure*", "pain spreading to the arm or jaw", "feeling out of breath*", "swollen ankles*", "a heart attack if an artery is fully blocked"],
    cause: "Fatty deposits (cholesterol) block the coronary arteries that supply the heart muscle.", spread: "Not infectious. Smoking, a fatty diet and little exercise raise the risk.",
    treat: "A healthy diet, exercise, stopping smoking, medicines, or surgery such as a stent or bypass." },
  { id: "emphysema", name: "Emphysema", aka: [], near: [["copd", "COPD is a wider group of lung diseases. The disease here is emphysema."], ["chronicbronchitis", "That is a different lung disease. Think about damage to the alveoli."]], cat: "lung",
    clue: "I have smoked twenty cigarettes a day for thirty years and my breathing is getting worse and worse.",
    sym: ["constant breathlessness", "wheezing", "struggling to breathe even when resting", "a tight chest*"],
    cause: "Smoking damages the walls of the alveoli, so there is less surface area for gas exchange.", spread: "Not infectious.",
    treat: "Stop smoking. Inhalers and extra oxygen help, but the lung damage cannot be reversed." },
  { id: "bronchitis", name: "Chronic bronchitis", aka: ["bronchitis"], near: [["emphysema", "That is a different lung disease. Think about mucus and damaged cilia."]], cat: "lung",
    clue: "I smoke heavily and have a 'smoker's cough' that brings up lots of phlegm every morning.",
    sym: ["a persistent cough with mucus*", "wheezing", "frequent chest infections*", "shortness of breath*"],
    cause: "Smoking: tar damages the cilia and makes the lining of the bronchi produce too much mucus.", spread: "Not infectious.",
    treat: "Stop smoking. Medicines can open the airways, but the damage to the airways cannot be fully reversed." },
  { id: "lungcancer", name: "Lung cancer", aka: [], near: [["cancer", "Too general. Which organ is affected?"]], cat: "lung",
    clue: "I have smoked for decades. I have a cough that will not go away and a shadow showed up on my chest X-ray.",
    sym: ["a cough that lasts for weeks*", "coughing up blood*", "chest pain*", "weight loss*", "shortness of breath*", "a tumour showing on an X-ray"],
    cause: "Chemicals in tobacco smoke (such as tar) cause mutations, so lung cells divide uncontrollably and form a tumour.", spread: "Not infectious. Not smoking prevents most cases.",
    treat: "Surgery, radiotherapy and chemotherapy." },
  { id: "sickle", name: "Sickle cell anaemia", aka: ["sickle cell", "sickle cell disease", "sickle cell anemia"], near: [], cat: "genetic",
    clue: "Both my parents are healthy carriers, my red blood cells look curved like sickles, and my family comes from a region where malaria is common.",
    sym: ["painful episodes in the bones and joints*", "tiredness*", "pale skin", "shortness of breath*", "swollen hands and feet*"],
    cause: "A mutation in the haemoglobin gene (a recessive allele) makes abnormal haemoglobin, so red blood cells become sickle-shaped and carry less oxygen.", spread: "Inherited from parents. Not infectious. Carriers are more resistant to malaria.",
    treat: "Pain relief, blood transfusions and drugs to control it. A bone marrow transplant can cure some patients." },
  { id: "cf", name: "Cystic fibrosis", aka: ["cf"], near: [], cat: "genetic",
    clue: "I have had chest infections since I was a baby. My parents are both healthy carriers.",
    sym: ["thick, sticky mucus in the lungs*", "frequent chest infections*", "difficulty digesting food", "poor growth*", "a cough that lasts for weeks*"],
    cause: "A faulty recessive allele of a gene means the mucus becomes thick and sticky.", spread: "Inherited. A child gets it only if both parents pass on the faulty allele. Not infectious.",
    treat: "Physiotherapy to clear mucus, antibiotics for infections and enzyme tablets to help digestion." }
];

const DX_ALEVEL = [
  { id: "cholera", name: "Cholera", aka: [], near: [["vibriocholerae", "That is the bacterium that causes it. The question asks for the disease."]], cat: "bacteria",
    clue: "I drank water from a flooded well. I am producing huge volumes of pale, watery stools.",
    sym: ["severe watery diarrhoea", "vomiting", "muscle cramps", "dehydration*"],
    cause: "Vibrio cholerae. Its toxin makes the cells lining the gut secrete chloride ions, so water leaves the cells by osmosis into the gut.", spread: "Water or food contaminated with faeces. Not passed by direct contact.",
    treat: "Oral rehydration solution (glucose and salts, using sodium-glucose co-transport). Clean water and sewage treatment control it." },
  { id: "malaria", name: "Malaria", aka: [], near: [["plasmodium", "Plasmodium is the organism that causes it. The question asks for the disease."]], cat: "protist",
    clue: "I came back from a tropical country and my fever returns in waves every few days.",
    sym: ["recurring high fever*", "shivering and chills", "a headache", "sweating*", "tiredness*"],
    cause: "Plasmodium, a protoctist. It multiplies in liver cells and then bursts out of red blood cells.", spread: "The Anopheles mosquito acts as the vector, passing Plasmodium in its saliva.",
    treat: "Antimalarial drugs. Control the vector with nets, insecticides and by draining breeding sites. Sickle cell carriers are more resistant." },
  { id: "tb", name: "Tuberculosis", aka: ["tb"], near: [], cat: "bacteria",
    clue: "I live in a crowded city and have had a cough and night sweats for months.",
    sym: ["a cough that lasts for weeks*", "coughing up blood", "night sweats*", "weight loss*", "fever*", "chest pain*"],
    cause: "Mycobacterium tuberculosis (and M. bovis from infected cattle).", spread: "Airborne droplets from coughs and sneezes. Overcrowding and a weak immune system raise the risk.",
    treat: "A long course of several antibiotics. Stopping early lets resistant strains develop. The BCG vaccine gives some protection." },
  { id: "hiv", name: "HIV/AIDS", aka: ["hiv", "aids"], near: [], cat: "virus",
    clue: "My helper T cell count is falling and I keep catching infections that healthy people fight off easily.",
    sym: ["swollen glands", "catching infections again and again", "weight loss*", "tiredness*", "a flu-like illness at first"],
    cause: "HIV, a retrovirus. It uses reverse transcriptase to copy its RNA into DNA inside helper T cells, which it destroys.", spread: "Body fluids: unprotected sex, shared needles, infected blood, and from mother to baby. Not by casual contact.",
    treat: "Antiretroviral drugs. There is no vaccine, partly because the virus mutates so fast." },
  { id: "measles", name: "Measles", aka: [], near: [["mmr", "That is the vaccine. The question asks for the disease."]], cat: "virus",
    clue: "I was never vaccinated. I have a high temperature, red eyes and a rash that started on my face.",
    sym: ["a red rash that spreads", "a high fever*", "red, watery eyes", "small white spots inside the mouth", "a runny nose*"],
    cause: "The measles virus.", spread: "Airborne droplets from coughs and sneezes. Very infectious.",
    treat: "No specific cure. The MMR vaccine prevents it, and herd immunity protects people who cannot be vaccinated." },
  { id: "vcjd", name: "Variant CJD", aka: ["vcjd", "cjd", "bse"], near: [], cat: "prion",
    clue: "I ate beef from cattle with BSE years ago. Now I have memory loss, mood changes and trouble with balance.",
    sym: ["memory loss", "changes in mood and personality", "involuntary jerky movements", "difficulty walking and speaking", "loss of coordination*"],
    cause: "A prion, an abnormally folded protein that makes normal proteins fold the wrong way, damaging the brain.", spread: "Eating beef from cattle with BSE.",
    treat: "No cure. Banning infected material from the food chain prevents it." },
  { id: "chd", name: "Coronary heart disease", aka: ["chd"], near: [["atherosclerosis", "That is the process that causes it. The question asks for the disease."], ["heartattack", "A heart attack is a result of it, not the name of the disease."]], cat: "body",
    clue: "I have high blood pressure and high LDL cholesterol. I smoke and I have chest pain when I climb stairs.",
    sym: ["chest pain on exertion", "pain spreading to the arm or jaw", "feeling out of breath*", "swollen ankles*", "a heart attack if an artery is fully blocked"],
    cause: "Atheroma (fatty plaques) builds up in the coronary arteries, narrowing them and starving heart muscle of oxygen. Clots can block them completely.", spread: "Not infectious. Smoking, high blood pressure and high LDL cholesterol raise the risk.",
    treat: "Statins, aspirin, blood pressure drugs, diet and exercise, and surgery such as a bypass or stent." },
  { id: "emphysema", name: "Emphysema", aka: [], near: [["copd", "COPD is a wider group of lung diseases. The disease here is emphysema."]], cat: "lung",
    clue: "I smoked for thirty years. I feel as if I can never get enough air.",
    sym: ["constant breathlessness", "wheezing", "struggling to breathe even when resting", "a tight chest*"],
    cause: "Smoke triggers white blood cells to release elastase, which breaks down elastic fibres in the alveoli walls, so less surface area is left for gas exchange.", spread: "Not infectious.",
    treat: "Stop smoking, inhalers and extra oxygen. The damage cannot be reversed." },
  { id: "lungcancer", name: "Lung cancer", aka: [], near: [["cancer", "Too general. Which organ is affected?"]], cat: "lung",
    clue: "I smoked for decades. I have been coughing up blood and my chest X-ray shows a mass.",
    sym: ["a cough that lasts for weeks*", "coughing up blood*", "chest pain*", "weight loss*", "shortness of breath*", "a tumour showing on an X-ray"],
    cause: "Carcinogens in tobacco smoke cause mutations in genes controlling cell division, so cells divide uncontrollably and form a tumour.", spread: "Not infectious.",
    treat: "Surgery, radiotherapy and chemotherapy. Not smoking prevents most cases." },
  { id: "diabetes1", name: "Type 1 diabetes", aka: ["diabetes type 1", "type one diabetes"], near: [["diabetes", "Which type? Type 1 or type 2."]], cat: "body",
    clue: "I was diagnosed as a child. My own immune system has destroyed the cells in my pancreas that make insulin.",
    sym: ["feeling extremely thirsty*", "passing urine very often", "high blood glucose", "feeling tired*", "losing weight without trying*"],
    cause: "An autoimmune attack destroys the beta cells of the islets of Langerhans, so little or no insulin is made.", spread: "Not infectious.",
    treat: "Insulin injections or a pump, plus monitoring blood glucose and controlling diet." },
  { id: "diabetes2", name: "Type 2 diabetes", aka: ["diabetes type 2", "type two diabetes"], near: [["diabetes", "Which type? Type 1 or type 2."]], cat: "body",
    clue: "I am overweight and middle-aged. I make insulin, but my cells no longer respond to it properly.",
    sym: ["feeling extremely thirsty*", "passing urine very often", "high blood glucose", "feeling tired*"],
    cause: "Target cells lose sensitivity to insulin (fewer or less responsive receptors), so glucose stays high in the blood. Obesity is a major risk factor.", spread: "Not infectious.",
    treat: "A healthier diet, weight loss and exercise. Drugs that improve insulin sensitivity, and sometimes insulin." },
  { id: "sickle", name: "Sickle cell anaemia", aka: ["sickle cell", "sickle cell disease", "sickle cell anemia"], near: [], cat: "genetic",
    clue: "I am homozygous for a mutated haemoglobin allele. My red blood cells become curved when oxygen is low.",
    sym: ["painful episodes in the bones and joints*", "tiredness*", "pale skin", "shortness of breath*", "swollen hands and feet*"],
    cause: "A point mutation changes one amino acid in the beta globin chain, so haemoglobin sticks together at low oxygen and distorts red blood cells.", spread: "Inherited (codominant/recessive allele). Heterozygotes are more resistant to malaria, so the allele is common where malaria is.",
    treat: "Pain relief, blood transfusions and drugs. A bone marrow transplant can cure some patients." },
  { id: "cf", name: "Cystic fibrosis", aka: ["cf"], near: [], cat: "genetic",
    clue: "My skin tastes very salty and I have had lung infections since I was a baby. My parents are healthy.",
    sym: ["thick, sticky mucus in the lungs*", "frequent chest infections*", "difficulty digesting food", "salty-tasting skin", "poor growth*"],
    cause: "A recessive allele of the CFTR gene makes a faulty chloride ion channel, so mucus is thick and sticky and the pancreas ducts block.", spread: "Inherited. Both parents must be carriers for a child to have a 1 in 4 chance. Not infectious.",
    treat: "Physiotherapy, antibiotics, enzyme tablets and a high-energy diet. Gene therapy is being researched." },
  { id: "huntington", name: "Huntington's disease", aka: ["huntingtons disease", "huntington disease", "huntingtons"], near: [], cat: "genetic",
    clue: "I am 40. My father had the same problem. I have started to make jerky movements I cannot control, and my memory is getting worse.",
    sym: ["involuntary jerky movements", "memory loss", "changes in mood and personality", "difficulty walking and speaking"],
    cause: "A dominant allele of the HTT gene with extra repeats of a three-base sequence, which damages nerve cells in the brain.", spread: "Inherited. A child of an affected parent has a 50% chance of inheriting it. Symptoms usually start in adulthood.",
    treat: "No cure. Drugs and therapy can ease the symptoms." },
  { id: "haemophilia", name: "Haemophilia", aka: ["hemophilia"], near: [], cat: "genetic",
    clue: "I am a boy. When I cut myself the bleeding will not stop, and my joints swell after small bumps. My mother is a healthy carrier.",
    sym: ["bleeding that is slow to stop*", "bruising easily", "swollen, painful joints from internal bleeding*", "frequent nosebleeds"],
    cause: "A recessive sex-linked allele on the X chromosome means a blood clotting factor (such as factor VIII) is missing.", spread: "Inherited, mostly affecting males. Not infectious.",
    treat: "Injections of the missing clotting factor." },
  { id: "down", name: "Down syndrome", aka: ["downs syndrome", "down's syndrome", "trisomy 21"], near: [], cat: "chromosome",
    clue: "My karyotype shows 47 chromosomes. I have three copies of chromosome 21.",
    sym: ["learning difficulties*", "low muscle tone", "a flattened facial profile", "heart defects"],
    cause: "Non-disjunction during meiosis gives the egg or sperm an extra copy of chromosome 21. The risk rises with the mother's age.", spread: "Usually not inherited. It is not infectious.",
    treat: "No cure. Medical care, education and therapy support the person throughout life." }
];

const DX_AP = [
  { id: "sickle", name: "Sickle cell anemia", aka: ["sickle cell", "sickle cell disease", "sickle cell anaemia"], near: [], cat: "genetic",
    clue: "I have two copies of a mutated beta globin allele. My red blood cells become crescent-shaped.",
    sym: ["painful crises in the joints and bones*", "tiredness*", "swelling of the hands and feet", "shortness of breath*", "red blood cells shaped like crescents"],
    cause: "A point mutation replaces one amino acid in hemoglobin, so it clumps at low oxygen and distorts red blood cells.", spread: "Autosomal recessive inheritance. Heterozygotes have an advantage against malaria (heterozygote advantage).",
    treat: "Pain relief, transfusions and drugs. A bone marrow transplant can cure some patients." },
  { id: "cf", name: "Cystic fibrosis", aka: ["cf"], near: [], cat: "genetic",
    clue: "My skin tastes salty and I get frequent lung infections. Neither of my parents has the disease.",
    sym: ["thick, sticky mucus in the lungs*", "frequent lung infections*", "trouble digesting food", "salty-tasting skin", "poor growth*"],
    cause: "A mutation in the CFTR gene produces a faulty chloride ion channel protein.", spread: "Autosomal recessive. Two carrier parents have a 25% chance of an affected child.",
    treat: "Chest physiotherapy, antibiotics and digestive enzyme supplements." },
  { id: "huntington", name: "Huntington's disease", aka: ["huntingtons disease", "huntington disease", "huntingtons"], near: [], cat: "genetic",
    clue: "I am 38 and my father has the same condition. My symptoms began in adulthood.",
    sym: ["involuntary jerky movements", "memory loss", "mood changes", "trouble walking and speaking"],
    cause: "A dominant allele with an expanded repeat of a three-base sequence damages neurons in the brain.", spread: "Autosomal dominant. A child of an affected parent has a 50% chance of inheriting it.",
    treat: "No cure. Treatment manages symptoms." },
  { id: "taysachs", name: "Tay-Sachs disease", aka: ["tay sachs", "taysachs"], near: [], cat: "genetic",
    clue: "I am a baby who was developing normally, but now I have lost the ability to sit up, and I startle very strongly at sounds.",
    sym: ["loss of motor skills", "an exaggerated startle response", "loss of vision", "seizures*"],
    cause: "A recessive mutation means the enzyme hexosaminidase A is missing, so lipids build up in nerve cells and destroy them.", spread: "Autosomal recessive inheritance.",
    treat: "No cure. Care focuses on comfort." },
  { id: "down", name: "Down syndrome", aka: ["downs syndrome", "down's syndrome", "trisomy 21"], near: [], cat: "chromosome",
    clue: "My karyotype shows three copies of chromosome 21.",
    sym: ["learning difficulties*", "low muscle tone", "a flattened facial profile", "heart defects"],
    cause: "Nondisjunction during meiosis produces a gamete with an extra copy of chromosome 21 (trisomy 21).", spread: "Usually not inherited. Risk rises with maternal age.",
    treat: "No cure. Medical care and education support development." },
  { id: "turner", name: "Turner syndrome", aka: ["turners syndrome", "turner's syndrome", "monosomy x"], near: [], cat: "chromosome",
    clue: "I am a girl and my karyotype shows only one X chromosome (XO).",
    sym: ["short height", "infertility", "a webbed neck", "delayed puberty"],
    cause: "Nondisjunction means a female has only one X chromosome (monosomy).", spread: "Not usually inherited.",
    treat: "Growth hormone and estrogen treatment." },
  { id: "klinefelter", name: "Klinefelter syndrome", aka: ["klinefelters syndrome", "klinefelter's syndrome", "xxy"], near: [], cat: "chromosome",
    clue: "I am a male and my karyotype shows XXY.",
    sym: ["tall height with long limbs", "small testes", "low testosterone", "infertility"],
    cause: "Nondisjunction gives a male an extra X chromosome (XXY).", spread: "Not usually inherited.",
    treat: "Testosterone replacement therapy." },
  { id: "hemophilia", name: "Hemophilia", aka: ["haemophilia"], near: [], cat: "genetic",
    clue: "I am a boy. My bleeding will not stop and my joints swell. My mother is a carrier.",
    sym: ["bleeding that is slow to stop*", "bruising easily", "swollen, painful joints from internal bleeding*", "frequent nosebleeds"],
    cause: "An X-linked recessive allele means a blood clotting factor is missing.", spread: "X-linked recessive inheritance, so it affects males more often.",
    treat: "Injections of the missing clotting factor." },
  { id: "colorblind", name: "Red-green color blindness", aka: ["color blindness", "colour blindness", "red green color blindness", "red-green colour blindness"], near: [], cat: "genetic",
    clue: "I am a man. I otherwise feel completely healthy, but I cannot tell red from green. My mother's father had the same.",
    sym: ["difficulty telling red from green", "confusing red and green traffic lights", "otherwise normal vision and health", "trouble reading the numbers in colored dot tests"],
    cause: "An X-linked recessive allele leads to faulty light-sensing pigments in cone cells.", spread: "X-linked recessive inheritance, so it is more common in males.",
    treat: "No cure. Special lenses or apps can help." },
  { id: "pku", name: "Phenylketonuria", aka: ["pku"], near: [], cat: "genetic",
    clue: "My newborn heel-prick screening test came back positive.",
    sym: ["learning difficulties if untreated*", "seizures*", "a musty body odor", "lighter skin and hair"],
    cause: "A recessive mutation means the enzyme phenylalanine hydroxylase does not work, so phenylalanine builds up and damages the brain.", spread: "Autosomal recessive inheritance.",
    treat: "A lifelong diet low in phenylalanine." },
  { id: "diabetes1", name: "Type 1 diabetes", aka: ["diabetes type 1", "type one diabetes"], near: [["diabetes", "Which type? Type 1 or type 2."]], cat: "body",
    clue: "I was diagnosed as a child. My immune system attacked the beta cells in my pancreas.",
    sym: ["feeling extremely thirsty*", "passing urine very often", "high blood glucose", "feeling tired*", "losing weight without trying*"],
    cause: "An autoimmune attack destroys the beta cells that make insulin, so the negative feedback loop controlling blood glucose fails.", spread: "Not infectious.",
    treat: "Insulin injections and monitoring blood glucose." },
  { id: "diabetes2", name: "Type 2 diabetes", aka: ["diabetes type 2", "type two diabetes"], near: [["diabetes", "Which type? Type 1 or type 2."]], cat: "body",
    clue: "I am overweight and my cells have stopped responding to insulin.",
    sym: ["feeling extremely thirsty*", "passing urine very often", "high blood glucose", "feeling tired*"],
    cause: "Target cells become resistant to insulin: the insulin receptor signal is weak, so glucose uptake falls and blood glucose stays high.", spread: "Not infectious. Obesity and little exercise raise the risk.",
    treat: "Diet, exercise and weight loss. Medicines, and sometimes insulin." },
  { id: "cholera", name: "Cholera", aka: [], near: [["vibriocholerae", "That is the bacterium that causes it. The question asks for the disease."]], cat: "bacteria",
    clue: "I drank contaminated water. I am losing huge amounts of watery stool.",
    sym: ["severe watery diarrhea", "vomiting", "muscle cramps", "dehydration*"],
    cause: "A toxin from Vibrio cholerae locks a G protein in its active state, so cAMP stays high and chloride ions and water pour into the gut.", spread: "Water or food contaminated with feces.",
    treat: "Oral rehydration solution. Clean water and sewage treatment prevent it." },
  { id: "hiv", name: "HIV/AIDS", aka: ["hiv", "aids"], near: [], cat: "virus",
    clue: "My helper T cell count is falling and I keep getting infections that healthy people normally fight off.",
    sym: ["swollen lymph nodes", "catching infections again and again", "weight loss*", "tiredness*"],
    cause: "HIV is a retrovirus. Reverse transcriptase makes DNA from its RNA, and the DNA joins the host genome in helper T cells.", spread: "Body fluids: unprotected sex, shared needles, infected blood, and from mother to baby.",
    treat: "Antiretroviral drugs, including reverse transcriptase inhibitors." },
  { id: "influenza", name: "Influenza", aka: ["flu", "the flu"], near: [], cat: "virus",
    clue: "It is winter and half my class has the same illness. Each year I need a new vaccine.",
    sym: ["a sudden high fever*", "muscle aches", "chills", "a sore throat", "a cough that lasts for weeks*"],
    cause: "The influenza virus, an RNA virus. Mutations (antigenic drift) and reassortment (antigenic shift) of its surface proteins hemagglutinin and neuraminidase let it avoid immunity.", spread: "Airborne droplets.",
    treat: "A yearly vaccine matched to circulating strains. Antiviral drugs and rest." },
  { id: "cancer", name: "Cancer", aka: [], near: [], cat: "cancer",
    clue: "A biopsy shows cells dividing without control and a lump forming. Genes such as p53 are mutated.",
    sym: ["a lump or tumor", "unexplained weight loss*", "constant tiredness*", "unusual bleeding*"],
    cause: "Mutations in proto-oncogenes and tumor suppressor genes (such as p53) break the controls on the cell cycle, so cells divide uncontrollably.", spread: "Not infectious. Tumor cells can spread to other tissues (metastasis).",
    treat: "Surgery, radiotherapy and chemotherapy." }
];


/* ---------------------------------------------------------------------- */
/* Game Mode: chemistry lab (IGCSE, A Level, AP)                            */
/* ---------------------------------------------------------------------- */

// Each row: [group, goal, method, act, result, why, no]
// goal   = what the scientist says they want to do ("Choose the test" mode). method = the correct test, with its positive sign.
// act    = what the scientist is doing ("Predict the result" mode). result = what you would see.
// no     = other texts that are also correct for this row, so they are never used as a wrong option.
const chemRows = (rows) => rows.map(([g, goal, method, act, result, why, no], i) => ({ id: String(i), g, goal, method, act, result, why, no: no || [] }));

const CHEM_IGCSE = chemRows([
  ["Gas tests", "I collected a colourless gas from zinc and dilute acid. How can I check that it is hydrogen?", "Hold a lit splint at the open end of the tube: it goes out with a squeaky pop", "I hold a lit splint at the mouth of a tube of hydrogen.", "The flame goes out with a squeaky pop", "Hydrogen burns rapidly in air, making a small explosion and water.", ["Add zinc to dilute sulfuric acid"]],
  ["Gas tests", "I made a gas by adding manganese(IV) oxide to hydrogen peroxide. How can I check that it is oxygen?", "Put a glowing splint into the gas: it relights", "I put a glowing splint into a tube of oxygen.", "The glowing splint relights", "Oxygen supports burning, so the splint glows brighter and relights."],
  ["Gas tests", "Bubbles of gas came off when I added acid to marble chips. How can I check that it is carbon dioxide?", "Bubble the gas through limewater: it turns milky", "I bubble carbon dioxide through limewater.", "The limewater turns milky", "Carbon dioxide reacts with calcium hydroxide to make insoluble calcium carbonate.", ["Add dilute hydrochloric acid: it fizzes and the gas turns limewater milky"]],
  ["Gas tests", "A pale yellow-green gas formed at the anode when I electrolysed brine. How can I check that it is chlorine?", "Hold damp litmus paper in the gas: it is bleached white", "I hold damp litmus paper in chlorine gas.", "The litmus paper is bleached white", "Chlorine reacts with the water on the paper and bleaches the dye."],
  ["Gas tests", "A pungent gas came off when I warmed an ammonium salt with sodium hydroxide. How can I check that it is ammonia?", "Hold damp red litmus paper in the gas: it turns blue", "I hold damp red litmus paper in ammonia gas.", "The red litmus paper turns blue", "Ammonia is an alkaline gas, so it turns damp red litmus paper blue.", ["Warm with aqueous sodium hydroxide: ammonia gas is given off and turns damp red litmus paper blue", "Warm with aqueous sodium hydroxide and aluminium foil: ammonia gas is given off and turns damp red litmus paper blue", "Ammonia gas is given off and turns the damp red litmus paper blue", "Dip red litmus paper in it: it turns blue"]],
  ["Water", "I want to show that a colourless liquid contains water, using a white powder.", "Add anhydrous copper(II) sulfate: the white powder turns blue", "I add anhydrous copper(II) sulfate to a liquid that contains water.", "The white powder turns blue", "The anhydrous salt takes in water to form blue hydrated copper(II) sulfate.", ["Dip blue cobalt(II) chloride paper into the liquid: it turns pink"]],
  ["Water", "I want to show that a liquid contains water, using a blue paper.", "Dip blue cobalt(II) chloride paper into the liquid: it turns pink", "I dip dry blue cobalt(II) chloride paper into water.", "The blue paper turns pink", "Cobalt(II) chloride changes from blue to pink when it takes in water.", ["Add anhydrous copper(II) sulfate: the white powder turns blue"]],
  ["Water", "I want to show that a clear liquid is pure water and not a solution.", "Measure its boiling point: pure water boils at exactly 100 °C", "I heat pure water at normal pressure and watch the thermometer.", "It boils at exactly 100 °C and the temperature stays constant", "Impurities change the boiling point, so a sharp boiling point shows a pure substance."],
  ["Flame tests", "A white salt might contain lithium ions. How can I check?", "Do a flame test: a crimson (red) flame", "I put a lithium compound into a roaring Bunsen flame.", "A crimson (red) flame", "Each metal ion gives out its own colour of light when heated."],
  ["Flame tests", "A white salt might contain sodium ions. How can I check?", "Do a flame test: a yellow flame", "I put a sodium compound into a roaring Bunsen flame.", "A yellow flame", "Each metal ion gives out its own colour of light when heated."],
  ["Flame tests", "A white salt might contain potassium ions. How can I check?", "Do a flame test: a lilac flame", "I put a potassium compound into a roaring Bunsen flame.", "A lilac flame", "Each metal ion gives out its own colour of light when heated."],
  ["Flame tests", "A green-blue solid might contain copper(II) ions. How can I check using a flame?", "Do a flame test: a blue-green flame", "I put a copper(II) compound into a roaring Bunsen flame.", "A blue-green flame", "Each metal ion gives out its own colour of light when heated."],
  ["Metal ions", "A solution is pale blue. How can I check that it contains copper(II) ions?", "Add aqueous sodium hydroxide: a light blue precipitate forms that does not dissolve in excess", "I add aqueous sodium hydroxide, a little at a time and then in excess, to a solution of copper(II) ions.", "A light blue precipitate forms and does not dissolve in excess", "The precipitate is copper(II) hydroxide.", ["Add aqueous ammonia, then excess: a light blue precipitate forms that dissolves to give a deep blue solution"]],
  ["Metal ions", "A pale blue solution might contain copper(II) ions. I want to check using aqueous ammonia.", "Add aqueous ammonia, then excess: a light blue precipitate forms that dissolves to give a deep blue solution", "I add aqueous ammonia, a little at a time and then in excess, to a solution of copper(II) ions.", "A light blue precipitate forms, then dissolves in excess to give a deep blue solution", "A soluble deep blue complex ion forms in excess ammonia.", ["Add aqueous sodium hydroxide: a light blue precipitate forms that does not dissolve in excess"]],
  ["Metal ions", "A pale green solution might contain iron(II) ions. How can I check?", "Add aqueous sodium hydroxide: a green precipitate forms", "I add aqueous sodium hydroxide to a solution of iron(II) ions.", "A green precipitate forms", "The precipitate is iron(II) hydroxide."],
  ["Metal ions", "A yellow-brown solution might contain iron(III) ions. How can I check?", "Add aqueous sodium hydroxide: a red-brown precipitate forms", "I add aqueous sodium hydroxide to a solution of iron(III) ions.", "A red-brown precipitate forms", "The precipitate is iron(III) hydroxide."],
  ["Metal ions", "A colourless solution might contain calcium ions. How can I check?", "Add aqueous sodium hydroxide: a white precipitate forms that does not dissolve in excess", "I add aqueous sodium hydroxide, then excess, to a solution of calcium ions.", "A white precipitate forms and does not dissolve in excess", "Calcium hydroxide is only slightly soluble."],
  ["Metal ions", "A colourless solution might contain aluminium or zinc ions. How can I check using sodium hydroxide?", "Add aqueous sodium hydroxide: a white precipitate forms that dissolves in excess to give a colourless solution", "I add aqueous sodium hydroxide, then excess, to a solution of aluminium ions.", "A white precipitate forms, then dissolves in excess to give a colourless solution", "Aluminium and zinc hydroxides both dissolve in excess sodium hydroxide."],
  ["Metal ions", "A solution gives a white precipitate with sodium hydroxide that dissolves in excess. I want to show that the ion is aluminium and not zinc.", "Add aqueous ammonia: a white precipitate forms that does not dissolve in excess", "I add aqueous ammonia, then excess, to a solution of aluminium ions.", "A white precipitate forms and does not dissolve in excess", "Aluminium hydroxide does not dissolve in excess ammonia, but zinc hydroxide does."],
  ["Metal ions", "A solution gives a white precipitate with sodium hydroxide that dissolves in excess. I want to show that the ion is zinc and not aluminium.", "Add aqueous ammonia: a white precipitate forms that dissolves in excess to give a colourless solution", "I add aqueous ammonia, then excess, to a solution of zinc ions.", "A white precipitate forms, then dissolves in excess to give a colourless solution", "Zinc hydroxide dissolves in excess ammonia, but aluminium hydroxide does not."],
  ["Metal ions", "A salt might contain ammonium ions. How can I check?", "Warm with aqueous sodium hydroxide: ammonia gas is given off and turns damp red litmus paper blue", "I warm an ammonium salt with aqueous sodium hydroxide and hold damp red litmus paper above it.", "Ammonia gas is given off and turns the damp red litmus paper blue", "Alkali releases ammonia gas from ammonium salts.", ["The red litmus paper turns blue", "Hold damp red litmus paper in the gas: it turns blue", "Warm with aqueous sodium hydroxide and aluminium foil: ammonia gas is given off and turns damp red litmus paper blue"]],
  ["Non-metal ions", "A white solid might be a carbonate. How can I check?", "Add dilute hydrochloric acid: it fizzes and the gas turns limewater milky", "I add dilute hydrochloric acid to a carbonate and pass the gas into limewater.", "It fizzes and the limewater turns milky", "Acids react with carbonates to make carbon dioxide.", ["Bubble the gas through limewater: it turns milky"]],
  ["Non-metal ions", "A colourless solution might contain chloride ions. How can I check?", "Add dilute nitric acid, then aqueous silver nitrate: a white precipitate forms", "I add dilute nitric acid and then aqueous silver nitrate to a solution of chloride ions.", "A white precipitate of silver chloride forms", "The nitric acid removes carbonate ions that could also give a precipitate."],
  ["Non-metal ions", "A colourless solution might contain bromide ions. How can I check?", "Add dilute nitric acid, then aqueous silver nitrate: a cream precipitate forms", "I add dilute nitric acid and then aqueous silver nitrate to a solution of bromide ions.", "A cream precipitate of silver bromide forms", "Silver bromide is cream coloured."],
  ["Non-metal ions", "A colourless solution might contain iodide ions. How can I check?", "Add dilute nitric acid, then aqueous silver nitrate: a yellow precipitate forms", "I add dilute nitric acid and then aqueous silver nitrate to a solution of iodide ions.", "A yellow precipitate of silver iodide forms", "Silver iodide is yellow."],
  ["Non-metal ions", "A colourless solution might contain sulfate ions. How can I check?", "Add dilute hydrochloric acid, then aqueous barium chloride: a white precipitate forms", "I add dilute hydrochloric acid and then aqueous barium chloride to a solution of sulfate ions.", "A white precipitate of barium sulfate forms", "Barium sulfate is insoluble."],
  ["Non-metal ions", "A colourless solution might contain nitrate ions. How can I check?", "Warm with aqueous sodium hydroxide and aluminium foil: ammonia gas is given off and turns damp red litmus paper blue", "I warm a nitrate solution with aqueous sodium hydroxide and aluminium foil and hold damp red litmus paper above it.", "Ammonia gas is given off and turns the damp red litmus paper blue", "Aluminium reduces nitrate ions to ammonia in alkaline solution.", ["The red litmus paper turns blue", "Hold damp red litmus paper in the gas: it turns blue", "Warm with aqueous sodium hydroxide: ammonia gas is given off and turns damp red litmus paper blue"]],
  ["Acids and alkalis", "I want to show that a solution is acidic using litmus paper.", "Dip blue litmus paper in it: it turns red", "I dip blue litmus paper into dilute hydrochloric acid.", "The blue litmus paper turns red", "Acids turn blue litmus red."],
  ["Acids and alkalis", "I want to show that a solution is alkaline using litmus paper.", "Dip red litmus paper in it: it turns blue", "I dip red litmus paper into sodium hydroxide solution.", "The red litmus paper turns blue", "Alkalis turn red litmus blue.", ["Hold damp red litmus paper in the gas: it turns blue"]],
  ["Acids and alkalis", "I want to find the approximate pH of a colourless solution.", "Add universal indicator and match the colour to the pH chart", "I add universal indicator to pure water.", "The indicator turns green (pH 7)", "Universal indicator changes colour from red (acid) through green (neutral) to purple (alkali)."],
  ["Acids and alkalis", "I want to show that a solution is alkaline using a colourless indicator.", "Add phenolphthalein: it turns pink", "I add phenolphthalein to dilute sodium hydroxide.", "The colourless indicator turns pink", "Phenolphthalein is pink in alkali and colourless in acid."],
  ["Acids and alkalis", "I want to show that a solution is acidic using an orange indicator.", "Add methyl orange: it turns red", "I add methyl orange to dilute hydrochloric acid.", "The indicator turns red", "Methyl orange is red in acid and yellow in alkali."],
  ["Organic tests", "I want to show that a hydrocarbon is an alkene (unsaturated).", "Shake with bromine water: the orange colour disappears", "I shake ethene with orange bromine water.", "The bromine water turns from orange to colourless", "Alkenes have a C=C double bond that reacts with bromine."],
  ["Organic tests", "I want to show that hexane is an alkane (saturated).", "Shake with bromine water: it stays orange", "I shake hexane with orange bromine water.", "The bromine water stays orange", "Alkanes are saturated and do not react with bromine water."],
  ["Separation", "I want to find out if a green ink is a mixture of dyes.", "Do paper chromatography: a mixture separates into several spots", "I run a pure dye and a mixed ink on chromatography paper.", "The pure dye gives one spot and the mixed ink gives several spots", "Different dyes travel different distances up the paper."],
  ["Separation", "I want to separate insoluble sand from a mixture of sand and water.", "Filter the mixture: the sand stays on the filter paper", "I pour a mixture of sand and water through filter paper.", "The sand stays on the filter paper and the water passes through", "Sand particles are too big to pass through the filter paper."],
  ["Separation", "I want to get solid copper(II) sulfate crystals from copper(II) sulfate solution.", "Heat gently to evaporate some water, then leave to cool and crystallise", "I gently heat copper(II) sulfate solution to concentrate it, then leave it to cool.", "Blue crystals form as the solution cools", "A saturated hot solution cannot hold as much solute when cold."],
  ["Separation", "I want to get pure water from salty water.", "Use simple distillation: the water boils off, condenses and is collected", "I heat salty water in a distillation flask with a condenser.", "Pure water collects in the receiver and salt stays behind in the flask", "Water boils off and is cooled back to a liquid in the condenser."],
  ["Separation", "I want to separate ethanol and water, which have different boiling points.", "Use fractional distillation: the liquid with the lower boiling point distils first", "I heat a mixture of ethanol and water in a fractionating column.", "Ethanol, with the lower boiling point, distils first", "The fractionating column gives a better separation of liquids with different boiling points."],
  ["Electrolysis", "I want to make copper at the cathode using copper(II) sulfate solution.", "Electrolyse copper(II) sulfate solution with carbon electrodes", "I pass a current through copper(II) sulfate solution using carbon electrodes.", "Pink-brown copper coats the cathode, oxygen bubbles at the anode and the blue colour fades", "Copper ions gain electrons at the cathode, and water loses electrons at the anode."],
  ["Electrolysis", "I want to make hydrogen, chlorine and sodium hydroxide from brine.", "Electrolyse concentrated sodium chloride solution", "I pass a current through concentrated sodium chloride solution.", "Hydrogen forms at the cathode, chlorine forms at the anode and sodium hydroxide is left in solution", "Hydrogen ions are discharged instead of sodium ions."],
  ["Electrolysis", "I want to split a molten salt, lead(II) bromide, into its elements.", "Electrolyse molten lead(II) bromide", "I pass a current through molten lead(II) bromide.", "Lead forms at the cathode and brown bromine vapour forms at the anode", "Metals form at the cathode and non-metals at the anode."],
  ["Reactions", "I want to show that iron is more reactive than copper.", "Put an iron nail in copper(II) sulfate solution", "I place an iron nail in blue copper(II) sulfate solution.", "The nail becomes coated with brown copper and the solution turns pale green", "A more reactive metal displaces a less reactive metal from its salt."],
  ["Reactions", "I want to show that copper(II) carbonate breaks down when heated.", "Heat it strongly and pass the gas into limewater", "I heat green copper(II) carbonate strongly and pass the gas into limewater.", "The green powder turns black and the limewater turns milky", "Copper(II) carbonate decomposes to copper(II) oxide and carbon dioxide."],
  ["Reactions", "I want to show that both oxygen and water are needed for iron to rust.", "Compare nails in air and water, in dry air and in boiled water under oil", "I leave one nail in air and water, one in dry air and one in boiled water under a layer of oil.", "Only the nail in air and water rusts", "Rusting needs both oxygen and water."],
  ["Reactions", "I want to make hydrogen in the lab.", "Add zinc to dilute sulfuric acid", "I add zinc granules to dilute sulfuric acid.", "Bubbles of gas form and the zinc dissolves; the gas gives a squeaky pop with a lit splint", "Zinc displaces hydrogen from the acid.", ["The flame goes out with a squeaky pop", "Hold a lit splint at the open end of the tube: it goes out with a squeaky pop"]],
  ["Group 1 and 7", "", "", "I drop a small piece of lithium into water.", "It fizzes steadily, floats and moves slowly on the surface", "Lithium is the least reactive of the first three alkali metals."],
  ["Group 1 and 7", "", "", "I drop a small piece of sodium into water.", "It floats, fizzes quickly, melts into a ball and moves around on the surface", "Sodium reacts with water to make hydrogen and sodium hydroxide."],
  ["Group 1 and 7", "", "", "I drop a small piece of potassium into water.", "It fizzes very fast and the hydrogen burns with a lilac flame", "Reactivity increases down Group 1."],
  ["Group 1 and 7", "I want to show that chlorine is more reactive than bromine.", "Add chlorine water to potassium bromide solution", "I add chlorine water to potassium bromide solution.", "The solution turns orange as bromine is made", "A more reactive halogen displaces a less reactive halogen."],
  ["Group 1 and 7", "I want to show that chlorine is more reactive than iodine.", "Add chlorine water to potassium iodide solution", "I add chlorine water to potassium iodide solution.", "The solution turns brown as iodine is made", "A more reactive halogen displaces a less reactive halogen."],
  ["Rates and titration", "I want to measure how fast a reaction makes a gas.", "Collect the gas in a gas syringe and record its volume at regular times", "I react magnesium with dilute acid and record the gas volume every 10 seconds.", "The gas volume rises fastest at the start, then levels off when the reaction stops", "The reaction slows as the reactants are used up."],
  ["Rates and titration", "I want to find exactly how much acid neutralises an alkali.", "Do a titration with a burette and an indicator until the colour changes", "I add acid from a burette to alkali with phenolphthalein until it just changes.", "The pink alkali turns colourless at the end-point", "The indicator changes colour when the acid has exactly neutralised the alkali."],
  ["Rates and titration", "I want to make pure dry copper(II) sulfate crystals from copper(II) oxide.", "Add excess copper(II) oxide to warm dilute sulfuric acid, filter, then crystallise", "I add black copper(II) oxide to warm dilute sulfuric acid until no more dissolves.", "The black solid dissolves to give a blue solution and the excess black solid is filtered off", "An excess of an insoluble base makes sure all the acid is used up."],
  ["Rates and titration", "I want to make an insoluble salt, lead(II) iodide.", "Mix lead(II) nitrate solution and potassium iodide solution, then filter", "I mix colourless lead(II) nitrate and potassium iodide solutions.", "A bright yellow precipitate of lead(II) iodide forms", "Precipitation makes an insoluble salt from two soluble salts."]
]);

const CHEM_ALEVEL = chemRows([
  ["Gas tests", "I made a choking gas by adding acid to a sulfite. How can I check that it is sulfur dioxide?", "Hold paper dipped in acidified potassium manganate(VII) in the gas: it turns from purple to colourless", "I hold paper dipped in acidified potassium manganate(VII) in sulfur dioxide.", "The purple paper turns colourless", "Sulfur dioxide reduces manganate(VII) ions to manganese(II) ions."],
  ["Gas tests", "Bubbles of a gas formed when I added acid to a carbonate. How can I check that it is carbon dioxide?", "Bubble the gas through limewater: it turns milky", "I bubble carbon dioxide through limewater.", "The limewater turns milky", "Calcium carbonate is formed as a white precipitate.", ["Add sodium carbonate: it fizzes and the gas turns limewater milky"]],
  ["Gas tests", "A pungent gas came off when I warmed an ammonium salt with aqueous sodium hydroxide. How can I check that it is ammonia?", "Hold damp red litmus paper in the gas: it turns blue", "I hold damp red litmus paper in ammonia gas.", "The red litmus paper turns blue", "Ammonia is an alkaline gas."],
  ["Metal ions", "A solution might contain barium ions. How can I check?", "Add dilute sulfuric acid: a white precipitate forms", "I add dilute sulfuric acid to a solution of barium ions.", "A white precipitate of barium sulfate forms", "Barium sulfate is insoluble."],
  ["Metal ions", "A solid might contain calcium ions. How can I check using a flame?", "Do a flame test: a brick-red flame", "I put a calcium compound into a flame.", "A brick-red flame", "Excited electrons give out light of a particular colour when they fall back."],
  ["Metal ions", "A pale blue solution might contain copper(II) ions. How can I check using aqueous sodium hydroxide?", "Add aqueous sodium hydroxide: a pale blue precipitate forms that does not dissolve in excess", "I add aqueous sodium hydroxide, then excess, to a solution of copper(II) ions.", "A pale blue precipitate forms and does not dissolve in excess", "The precipitate is copper(II) hydroxide."],
  ["Metal ions", "A pale blue solution might contain copper(II) ions. I want to see the colour of the complex ion formed with excess aqueous ammonia.", "Add aqueous ammonia, then excess: a pale blue precipitate forms that dissolves to give a deep blue solution", "I add aqueous ammonia, then excess, to a solution of copper(II) ions.", "A pale blue precipitate forms, then dissolves to give a deep blue solution", "Ammonia replaces water ligands to make the deep blue [Cu(NH3)4(H2O)2]2+ complex ion."],
  ["Metal ions", "A pale green solution might contain iron(II) ions. How can I check using aqueous sodium hydroxide?", "Add aqueous sodium hydroxide: a green precipitate forms that turns brown on standing in air", "I add aqueous sodium hydroxide to a solution of iron(II) ions and leave it in air.", "A green precipitate forms and slowly turns brown in air", "Iron(II) hydroxide is oxidised to iron(III) hydroxide by oxygen."],
  ["Metal ions", "A yellow-brown solution might contain iron(III) ions. How can I check using aqueous sodium hydroxide?", "Add aqueous sodium hydroxide: a red-brown precipitate forms", "I add aqueous sodium hydroxide to a solution of iron(III) ions.", "A red-brown precipitate of iron(III) hydroxide forms", "Iron(III) hydroxide is insoluble in excess alkali."],
  ["Metal ions", "A green solution might contain chromium(III) ions. How can I check using aqueous sodium hydroxide?", "Add aqueous sodium hydroxide, then excess: a green precipitate forms that dissolves to give a dark green solution", "I add aqueous sodium hydroxide, then excess, to a solution of chromium(III) ions.", "A green precipitate forms, then dissolves in excess to give a dark green solution", "Chromium(III) hydroxide is amphoteric."],
  ["Metal ions", "A colourless solution might contain magnesium ions. How can I check using aqueous sodium hydroxide?", "Add aqueous sodium hydroxide: a white precipitate forms that does not dissolve in excess", "I add aqueous sodium hydroxide, then excess, to a solution of magnesium ions.", "A white precipitate forms and does not dissolve in excess", "Magnesium hydroxide is insoluble and is not amphoteric."],
  ["Metal ions", "A colourless solution might contain aluminium ions. How can I check using aqueous sodium hydroxide?", "Add aqueous sodium hydroxide: a white precipitate forms that dissolves in excess to give a colourless solution", "I add aqueous sodium hydroxide, then excess, to a solution of aluminium ions.", "A white precipitate forms, then dissolves in excess to give a colourless solution", "Aluminium hydroxide is amphoteric, so it dissolves in excess alkali."],
  ["Halide ions", "A white precipitate formed when I added acidified silver nitrate. I want to confirm it is silver chloride.", "Add dilute aqueous ammonia: the white precipitate dissolves", "I add dilute aqueous ammonia to a white precipitate of silver chloride.", "The white precipitate dissolves", "Silver chloride forms a soluble complex with dilute ammonia."],
  ["Halide ions", "A cream precipitate formed when I added acidified silver nitrate. I want to confirm it is silver bromide.", "Add concentrated aqueous ammonia: the cream precipitate dissolves (it does not dissolve in dilute ammonia)", "I add dilute and then concentrated aqueous ammonia to a cream precipitate of silver bromide.", "It stays in dilute ammonia but dissolves in concentrated ammonia", "Silver bromide is less soluble than silver chloride."],
  ["Halide ions", "A yellow precipitate formed when I added acidified silver nitrate. I want to confirm it is silver iodide.", "Add concentrated aqueous ammonia: the yellow precipitate does not dissolve", "I add concentrated aqueous ammonia to a yellow precipitate of silver iodide.", "The yellow precipitate does not dissolve", "Silver iodide is too insoluble to form a complex with ammonia."],
  ["Organic tests", "I want to show that a compound is an alkene.", "Shake with bromine water: the orange colour disappears", "I shake an alkene with orange bromine water.", "The bromine water turns colourless", "Bromine adds across the C=C double bond."],
  ["Organic tests", "I want to show that an alcohol is primary or secondary and not tertiary.", "Warm with acidified potassium dichromate(VII): the orange solution turns green", "I warm propan-2-ol with acidified potassium dichromate(VII).", "The orange solution turns green", "Primary and secondary alcohols are oxidised, so chromium(VI) is reduced to chromium(III)."],
  ["Organic tests", "I want to show that an alcohol is tertiary.", "Warm with acidified potassium dichromate(VII): the solution stays orange", "I warm 2-methylpropan-2-ol with acidified potassium dichromate(VII).", "The solution stays orange", "Tertiary alcohols are not oxidised by acidified dichromate(VI)."],
  ["Organic tests", "I want to tell propanal from propanone using a silver compound.", "Warm with Tollens' reagent: a silver mirror forms with propanal only", "I warm propanal with Tollens' reagent.", "A silver mirror forms on the inside of the tube", "Aldehydes reduce silver ions to silver, but ketones do not.", ["Warm with Fehling's solution: a brick-red precipitate forms with propanal only"]],
  ["Organic tests", "I want to tell propanal from propanone using a blue copper reagent.", "Warm with Fehling's solution: a brick-red precipitate forms with propanal only", "I warm propanal with Fehling's solution.", "The blue solution gives a brick-red precipitate", "Aldehydes reduce copper(II) ions to copper(I) oxide, but ketones do not.", ["Warm with Tollens' reagent: a silver mirror forms with propanal only"]],
  ["Organic tests", "I want to show that an unknown compound contains a carbonyl group (an aldehyde or a ketone).", "Add 2,4-dinitrophenylhydrazine: an orange precipitate forms", "I add 2,4-dinitrophenylhydrazine to propanone.", "An orange precipitate forms", "It forms an orange solid by a condensation reaction with the C=O group."],
  ["Organic tests", "I want to show that a compound is a carboxylic acid.", "Add sodium carbonate: it fizzes and the gas turns limewater milky", "I add ethanoic acid to sodium carbonate solution and pass the gas into limewater.", "It fizzes and the limewater turns milky", "Carboxylic acids are strong enough to release carbon dioxide from carbonates.", ["Bubble the gas through limewater: it turns milky"]],
  ["Organic tests", "I want to show that a compound contains a CH3CO– or CH3CH(OH)– group.", "Warm with iodine and aqueous sodium hydroxide: a pale yellow precipitate forms", "I warm propanone with iodine and aqueous sodium hydroxide.", "A pale yellow precipitate of triiodomethane forms, with an antiseptic smell", "This is the triiodomethane (iodoform) test."],
  ["Organic tests", "I want to show that an aromatic compound is a phenol, using bromine water.", "Add bromine water: the orange colour disappears and a white precipitate forms", "I add bromine water to a solution of phenol.", "The bromine water is decolourised and a white precipitate forms", "The ring is activated, so it reacts with bromine at room temperature to make 2,4,6-tribromophenol."],
  ["Organic tests", "I want to show that a compound is a phenol, using a neutral iron(III) solution.", "Add neutral iron(III) chloride solution: a purple colour forms", "I add neutral iron(III) chloride solution to phenol.", "A purple (violet) colour forms", "Phenols form a coloured complex with iron(III) ions."],
  ["Organic tests", "I want to show that a halogenoalkane contains bromine.", "Warm with aqueous sodium hydroxide, acidify with nitric acid, then add silver nitrate: a cream precipitate forms", "I hydrolyse bromoethane, acidify with nitric acid and add silver nitrate.", "A cream precipitate of silver bromide forms", "Hydrolysis releases bromide ions, which give a cream precipitate with silver ions."],
  ["Organic tests", "I want to compare how fast chloro-, bromo- and iodoalkanes hydrolyse.", "Warm each with aqueous silver nitrate in ethanol and time the precipitate", "I warm 1-chlorobutane, 1-bromobutane and 1-iodobutane with aqueous silver nitrate.", "The yellow precipitate forms first, then cream, and the white precipitate forms slowest", "The C–I bond is the weakest, so iodoalkanes hydrolyse fastest."],
  ["Organic tests", "I want to make an ester from ethanol.", "Warm ethanol with ethanoic acid and a little concentrated sulfuric acid", "I warm ethanol with ethanoic acid and a few drops of concentrated sulfuric acid.", "A sweet, fruity smell of the ester is produced", "Esterification is reversible, and the acid is a catalyst."],
  ["Organic tests", "I want to oxidise a primary alcohol all the way to a carboxylic acid.", "Heat under reflux with excess acidified potassium dichromate(VII)", "I heat ethanol under reflux with excess acidified potassium dichromate(VII).", "The orange solution turns green and ethanoic acid is formed", "Reflux stops the aldehyde from escaping before it is oxidised further."],
  ["Organic tests", "I want to oxidise a primary alcohol only as far as the aldehyde.", "Warm with limited acidified potassium dichromate(VII) and distil off the product as it forms", "I warm ethanol gently with acidified potassium dichromate(VII) and distil the product out as it forms.", "The orange solution turns green and ethanal distils off", "Distilling the aldehyde out stops it being oxidised further."],
  ["Redox and titrations", "I want to find the concentration of iron(II) ions using a purple solution that acts as its own indicator.", "Titrate with acidified potassium manganate(VII): the end-point is the first permanent pale pink", "I add acidified potassium manganate(VII) from a burette to iron(II) ions.", "The purple colour disappears as it is added; the end-point is the first permanent pale pink", "Manganate(VII) is reduced to colourless manganese(II) ions until the iron(II) is used up."],
  ["Redox and titrations", "I want to find the amount of iodine using sodium thiosulfate, with starch as the indicator.", "Titrate with sodium thiosulfate, adding starch near the end: the blue-black colour disappears", "I titrate iodine with sodium thiosulfate and add starch when the colour is pale yellow.", "The blue-black colour of the iodine-starch complex disappears at the end-point", "Thiosulfate reduces iodine to colourless iodide ions."],
  ["Redox and titrations", "I want to see the oxidation states of vanadium by reducing a yellow solution of vanadium(V).", "Add zinc to the acidified solution and watch the colour changes", "I add zinc to acidified yellow vanadate(V) solution.", "The colour changes from yellow to blue to green to violet", "Zinc reduces vanadium step by step from +5 to +4 to +3 to +2."],
  ["Redox and titrations", "I want to choose an indicator to titrate ethanoic acid (a weak acid) with sodium hydroxide.", "Use phenolphthalein, which changes colour above pH 7", "", "", "The equivalence point of a weak acid with a strong base is above pH 7."],
  ["Redox and titrations", "I want to choose an indicator to titrate ammonia (a weak base) with hydrochloric acid.", "Use methyl orange, which changes colour below pH 7", "", "", "The equivalence point of a strong acid with a weak base is below pH 7."],
  ["Physical chemistry", "I want to measure the standard electrode potential of a zinc/copper cell.", "Connect the two half-cells with a salt bridge and a high-resistance voltmeter under standard conditions", "I connect a zinc half-cell and a copper half-cell with a salt bridge and a voltmeter.", "The voltmeter reads about 1.10 V", "A high-resistance voltmeter measures the e.m.f. without drawing a current."],
  ["Physical chemistry", "I want to find how the rate of a reaction depends on concentration using a colour change.", "Do an iodine clock reaction and time how long until the blue-black colour appears", "I mix the reagents of an iodine clock reaction with starch and start a timer.", "After a delay the mixture suddenly turns blue-black", "Rate is proportional to 1/time for the same amount of reaction."],
  ["Physical chemistry", "I want to find the enthalpy change of combustion of a fuel.", "Burn the fuel under a metal can of water and measure the temperature rise", "I burn ethanol under a copper can of water and record the temperature change and the mass of fuel used.", "The water temperature rises; q = mcΔT gives the heat released", "Some heat is lost, so the value is less exothermic than the data-book value."],
  ["Physical chemistry", "I want to identify amino acids in a mixture using thin-layer chromatography.", "Run a TLC plate, develop the spots and calculate the Rf values", "I run a mixture of amino acids on a TLC plate and develop it.", "Separate spots appear, and Rf = distance moved by the spot ÷ distance moved by the solvent front", "Compounds with different Rf values have different affinities for the stationary and mobile phases."],
  ["Physical chemistry", "I want to compare the thermal stability of magnesium carbonate and barium carbonate.", "Heat equal amounts and time how long until the gas turns limewater milky", "I heat magnesium carbonate and barium carbonate and pass the gas into limewater.", "Magnesium carbonate decomposes faster; the limewater turns milky sooner", "Thermal stability of Group 2 carbonates increases down the group."]
]);

const CHEM_AP = chemRows([
  ["Qualitative tests", "I want to identify a metal using a flame test. The flame is bright yellow.", "", "I put a sodium compound into a flame.", "A bright yellow flame", "Excited electrons give out light of a certain wavelength when they drop to lower energy levels."],
  ["Qualitative tests", "I want to identify a metal using a flame test. The flame is lilac (violet).", "", "I put a potassium compound into a flame.", "A lilac (violet) flame", "Each element has its own emission wavelengths."],
  ["Qualitative tests", "I want to identify a metal using a flame test. The flame is blue-green.", "", "I put a copper compound into a flame.", "A blue-green flame", "Each element has its own emission wavelengths."],
  ["Qualitative tests", "I collected a gas from zinc and acid. How can I show that it is hydrogen?", "Hold a burning splint at the opening: it makes a pop", "I hold a burning splint at the opening of a test tube of hydrogen.", "The gas burns with a pop", "Hydrogen reacts rapidly with oxygen."],
  ["Qualitative tests", "I want to show that a solution contains chloride ions.", "Add silver nitrate solution: a white precipitate forms", "I add silver nitrate to a solution of sodium chloride.", "A white precipitate of silver chloride forms", "AgCl is insoluble.", ["Add lead(II) nitrate solution: a white precipitate forms"]],
  ["Qualitative tests", "I want to show that a solution contains iodide ions.", "Add lead(II) nitrate solution: a bright yellow precipitate forms", "I add lead(II) nitrate to a solution of potassium iodide.", "A bright yellow precipitate of lead(II) iodide forms", "PbI2 is insoluble."],
  ["Qualitative tests", "I want to show that a solution contains sulfate ions.", "Add barium chloride solution: a white precipitate forms that does not dissolve in acid", "I add barium chloride to a solution of sodium sulfate.", "A white precipitate of barium sulfate forms", "BaSO4 is insoluble."],
  ["Qualitative tests", "I want to show that a solution contains copper(II) ions.", "Add sodium hydroxide: a pale blue precipitate forms", "I add sodium hydroxide to a solution of copper(II) sulfate.", "A pale blue precipitate of copper(II) hydroxide forms", "Cu(OH)2 is insoluble."],
  ["Qualitative tests", "I want to show that a solution contains iron(III) ions.", "Add sodium hydroxide: a rust-brown precipitate forms", "I add sodium hydroxide to a solution of iron(III) chloride.", "A rust-brown precipitate of iron(III) hydroxide forms", "Fe(OH)3 is insoluble."],
  ["Acids and bases", "I want to find the concentration of an acid with a strong base using phenolphthalein.", "Titrate and stop at the first faint pink that lasts for 30 seconds", "I add sodium hydroxide from a burette to acid with phenolphthalein.", "The solution stays colourless until the end-point, then turns faint pink and stays pink", "One drop past the equivalence point makes the solution basic."],
  ["Acids and bases", "I want to know the pH at the equivalence point of a strong acid titrated with a strong base.", "Use a pH meter and plot a titration curve", "I titrate hydrochloric acid with sodium hydroxide and record the pH.", "The pH rises steeply and is about 7 at the equivalence point", "The salt formed does not change the pH of water."],
  ["Acids and bases", "I want to find the pKa of a weak acid from a titration curve.", "Read the pH at the half-equivalence point of the titration curve", "I titrate a weak acid with a strong base and find the pH at half the equivalence volume.", "The pH at the half-equivalence point equals the pKa", "At half-equivalence [HA] = [A–], so pH = pKa."],
  ["Acids and bases", "I want to show that a solution is a buffer.", "Add a small amount of strong acid and compare the pH change with water", "I add a few drops of hydrochloric acid to an ethanoic acid/ethanoate buffer and to pure water.", "The buffer's pH changes only slightly, but the water's pH drops a lot", "The conjugate base neutralises the added acid."],
  ["Equilibrium", "I want to show that a reaction is at equilibrium and shifts with temperature, using a pink cobalt(II) solution.", "Heat and cool the [Co(H2O)6]2+ / [CoCl4]2– mixture and watch the colour", "I heat a pink cobalt(II) chloride solution containing chloride ions, then cool it in ice.", "It turns blue when heated and back to pink when cooled", "The forward reaction to the blue complex is endothermic."],
  ["Equilibrium", "I want to see Le Chatelier's principle in the iron(III) thiocyanate system.", "Add more iron(III) ions to the red equilibrium mixture", "I add more Fe3+ to a red mixture of Fe3+, SCN– and FeSCN2+.", "The solution becomes a deeper red", "The equilibrium shifts to the right to use up the extra Fe3+."],
  ["Equilibrium", "I want to see the effect of removing a product on an equilibrium.", "Add silver ions to the iron(III) thiocyanate mixture", "I add silver nitrate to a red mixture of Fe3+, SCN– and FeSCN2+.", "The red colour becomes paler", "Silver ions remove SCN– as a precipitate, so the equilibrium shifts left."],
  ["Energy changes", "I want to find the enthalpy change of a reaction in solution.", "Mix the solutions in a coffee-cup calorimeter and record the temperature change", "I mix hydrochloric acid and sodium hydroxide in a coffee-cup calorimeter.", "The temperature rises, and q = mcΔT gives the heat released", "Neutralisation is exothermic."],
  ["Energy changes", "I want to find the percentage of water in a hydrate.", "Heat the hydrate in a crucible to constant mass and find the mass lost", "I heat blue copper(II) sulfate pentahydrate in a crucible until the mass stops changing.", "The blue crystals turn white and lose about 36% of their mass", "The mass lost is the water of crystallisation."],
  ["Energy changes", "I want to measure the effect of a solute on the freezing point of water.", "Record cooling curves for pure water and for a solution", "I cool pure water and a salt solution and record the temperature over time.", "The solution freezes at a lower temperature than pure water", "ΔTf = i·Kf·m, a colligative property."],
  ["Spectroscopy and kinetics", "I want to find the concentration of a coloured solution using a spectrophotometer.", "Measure absorbance at λmax for standards, plot a calibration curve and read the unknown", "I measure the absorbance of several known concentrations of a coloured solution.", "A straight line through the origin: absorbance is proportional to concentration", "Beer–Lambert law: A = εbc."],
  ["Spectroscopy and kinetics", "I want to find out if a reaction is first order in a reactant.", "Plot ln[A] against time: a straight line shows first order", "I follow the concentration of a reactant over time and plot ln[A] against time.", "A straight line with a negative slope equal to –k", "For a first-order reaction ln[A] = ln[A]0 – kt."],
  ["Spectroscopy and kinetics", "I want to find the order of a reaction using initial rates.", "Change one concentration at a time and compare the initial rates", "I double the concentration of reactant A, keeping B constant, and the initial rate quadruples.", "The reaction is second order in A", "Rate ∝ [A]2 when doubling gives four times the rate."],
  ["Electrochemistry", "I want to measure the voltage of a zinc/copper galvanic cell.", "Connect the half-cells with a salt bridge and a voltmeter", "I connect a Zn/Zn2+ half-cell and a Cu/Cu2+ half-cell with a salt bridge.", "The voltmeter reads about +1.10 V; zinc is the anode and loses mass, copper is the cathode and gains mass", "Oxidation happens at the anode and reduction at the cathode."],
  ["Electrochemistry", "I want to find how much copper is plated during electrolysis.", "Use m = (I × t × M) ÷ (n × F) with the current and time", "I pass 2.00 A through copper(II) sulfate solution for 10 minutes.", "About 0.40 g of copper plates onto the cathode", "Moles of electrons = It/F, and Cu2+ needs 2 electrons."],
  ["Gases and separation", "I want to find the moles of hydrogen made by magnesium and acid, collecting over water.", "Record the volume, temperature and pressure, and subtract the water vapor pressure", "I collect hydrogen over water and read the barometric pressure.", "The pressure of dry hydrogen is the barometric pressure minus the water's vapor pressure", "Dalton's law of partial pressures."],
  ["Gases and separation", "I want to show that pressure and volume are inversely related.", "Use a gas syringe connected to a pressure sensor at constant temperature", "I halve the volume of a gas in a syringe at constant temperature.", "The pressure doubles", "Boyle's law: PV = constant."],
  ["Gases and separation", "I want to separate the dyes in a black ink.", "Do paper chromatography and calculate the Rf values", "I run a black ink on chromatography paper.", "Different dyes separate; Rf = distance moved by the spot ÷ distance moved by the solvent front", "Dyes that are more attracted to the mobile phase travel further."],
  ["Gases and separation", "I want to separate two liquids with different boiling points.", "Do distillation and collect the fraction that boils first", "I heat a mixture of two liquids and watch the thermometer.", "The lower-boiling liquid distils first at a steady temperature", "The liquids have different boiling points."],
  ["Synthesis", "I want to check the purity of my aspirin for leftover salicylic acid.", "Add iron(III) chloride: a purple colour shows salicylic acid is still present", "I add iron(III) chloride to my aspirin product.", "A purple colour forms if salicylic acid is still there", "Salicylic acid has a phenol group, which makes a purple complex with iron(III) ions."]
]);

/* ---------------------------------------------------------------------- */
/* Game Mode: business and economics (boardroom)                           */
/* ---------------------------------------------------------------------- */

// Each row: [topic, kind, scenario, question, correct answer, [3 wrong answers], explanation]
// kind: "case" = identify the concept or decision, "effect" = work out the consequence, "calc" = do the maths.
const bizRows = (rows) => rows.map(([g, kind, scenario, q, a, w, why], i) => ({ id: String(i), g, kind, scenario, q, a, w, why }));

const BIZ_IGCSE_BUS = bizRows([
  ["Business activity", "case", "Sana opens a bakery using her own savings. If it fails, she could lose her house as well as her savings.", "Which type of ownership is Sana most likely to have?", "Sole trader, because she has unlimited liability", ["Private limited company, because shareholders have limited liability", "Public limited company, because it can sell shares publicly", "Co-operative, because profits are shared equally"], "A sole trader and the business are the same legal person, so owners' personal assets are at risk."],
  ["Business activity", "case", "A farmer grows wheat, a mill turns the wheat into flour, and a supermarket sells bread made from that flour.", "In which sector does the mill operate?", "Secondary sector, because it manufactures a product", ["Primary sector, because it uses a natural raw material", "Tertiary sector, because it supplies the supermarket", "Quaternary sector, because it uses technology"], "Secondary firms turn raw materials into finished or semi-finished goods."],
  ["Business activity", "case", "A new café has $8,000 to spend. It can buy an espresso machine or run an advertising campaign, but not both.", "What is the opportunity cost of buying the machine?", "The advertising campaign it could have paid for instead", ["$8,000, the price of the machine", "The resale value of the machine", "The profit the machine will earn"], "Opportunity cost is the next best alternative given up, not the money spent."],
  ["People in business", "case", "A factory pays workers a set amount for every unit made. Output has risen, but the number of defective units has also risen.", "Which weakness of piece-rate pay does this show?", "Workers may rush, so quality can fall", ["Workers have no reason to work faster", "Wages stay the same however much is produced", "It increases the fixed costs of the factory"], "Pay linked to quantity can reduce quality if workers hurry."],
  ["People in business", "case", "A manager puts each important decision to a staff vote and follows the majority.", "Which leadership style is this?", "Democratic", ["Autocratic", "Laissez-faire", "Paternalistic"], "Democratic leaders involve employees in decisions; autocratic leaders decide alone."],
  ["Marketing", "effect", "A phone company cuts the price of an older model from $300 to $250. Sales rise only from 1,000 to 1,050 units.", "What does this show about demand and revenue?", "Demand is price inelastic, so total revenue falls", ["Demand is price elastic, so total revenue rises", "Demand is unit elastic, so revenue stays the same", "Demand is perfectly elastic, so revenue doubles"], "Revenue fell from $300,000 to $262,500. A 17% price cut caused only a 5% rise in quantity."],
  ["Marketing", "case", "A luxury watch brand sells only in a few exclusive shops, with a very high price and glossy magazine adverts.", "Which element of the marketing mix is shown by choosing only exclusive shops?", "Place", ["Product", "Price", "Promotion"], "Place is about where and how the product is distributed."],
  ["Marketing", "case", "Before launching a new energy drink, a firm surveys 500 teenagers about taste and price.", "What is one advantage of this primary research?", "The data answers the firm's own specific questions", ["It is nearly always cheaper than secondary research", "It is already published, so it can be used immediately", "It is always more reliable than secondary data"], "Primary research is collected first-hand for the firm's own purpose, though it costs more time and money."],
  ["Operations", "calc", "A firm sells its product for $20. Variable cost per unit is $12. Fixed costs are $16,000.", "How many units must it sell to break even?", "2,000 units", ["800 units", "1,333 units", "4,000 units"], "Contribution per unit = 20 - 12 = $8. Break-even = 16,000 / 8 = 2,000."],
  ["Operations", "case", "A factory makes one identical product in very large quantities on a continuous moving line.", "Which production method is this?", "Flow production", ["Job production", "Batch production", "Cell production"], "Flow production is continuous and suits standardised, high-volume goods."],
  ["Finance", "calc", "A business has revenue of $250,000, cost of sales of $150,000 and expenses of $60,000.", "What is its net profit margin?", "16%", ["40%", "24%", "60%"], "Net profit = 250,000 - 150,000 - 60,000 = 40,000. 40,000 / 250,000 = 16%."],
  ["Finance", "calc", "A company made an operating profit of $30,000 and has capital employed of $200,000.", "What is the return on capital employed (ROCE)?", "15%", ["6.7%", "30%", "1.5%"], "ROCE = operating profit / capital employed x 100 = 30,000 / 200,000 = 15%."],
  ["Finance", "effect", "A business is highly profitable but cannot pay its suppliers on time. Its customers pay 60 days after delivery, but suppliers must be paid in 30 days.", "What best explains the problem?", "Profit is not the same as cash: money arrives later than it must be paid out", ["Profit and cash flow are always the same", "The business must actually be making a loss", "Its fixed costs must be zero"], "A firm can be profitable but run out of cash because of timing, which is a cash-flow problem."],
  ["External influences", "effect", "Interest rates rise sharply. A building firm has borrowed heavily to buy land.", "What is the most likely effect on the firm?", "Higher loan repayments cut its profit, and fewer people can afford to buy houses", ["Lower costs and higher demand for houses", "No effect, because loan repayments never change", "Imports become cheaper, so costs fall"], "Higher interest raises the cost of borrowing for both the firm and its customers."],
  ["External influences", "effect", "The local currency strengthens against the US dollar. A local firm sells its goods abroad and is paid in dollars.", "What is the effect on the exporter?", "Each dollar earned buys less local currency, so revenue falls or prices must rise", ["Exports become cheaper abroad, so sales rise", "Imported materials become more expensive, so costs rise", "There is no effect on exporters"], "A stronger currency makes exports less competitive."]
]);

const BIZ_IGCSE_ECON = bizRows([
  ["The basic problem", "case", "A government has a limited budget. It can build a new hospital or a new motorway, but not both.", "Which concept does this choice show?", "Scarcity and opportunity cost", ["Surplus and deficit", "Market equilibrium", "Division of labour"], "Limited resources force choices, and the best alternative given up is the opportunity cost."],
  ["Demand and supply", "effect", "A poor harvest reduces the supply of rice. Demand does not change.", "What happens to the price and the quantity traded?", "The price rises and the quantity traded falls", ["The price falls and the quantity traded rises", "The price rises and the quantity traded rises", "Neither changes"], "Supply shifts left, so price rises and the quantity bought and sold falls."],
  ["Demand and supply", "effect", "A health report shows a popular snack causes illness. Consumers' tastes change.", "What happens to the market for the snack?", "Demand falls, so the price and the quantity both fall", ["Demand rises, so the price and the quantity both rise", "Supply falls, so the price rises", "Only the quantity falls, the price stays the same"], "A fall in demand shifts the demand curve left, lowering equilibrium price and quantity."],
  ["Elasticity", "calc", "The price of a good rises from $10 to $12. The quantity demanded falls from 100 to 90 units.", "What is the price elasticity of demand (ignoring the sign)?", "0.5, which is price inelastic", ["2.0, which is price elastic", "0.2, which is price inelastic", "1.0, which is unit elastic"], "%ΔQ = 10%, %ΔP = 20%, so PED = 10 / 20 = 0.5."],
  ["Elasticity", "effect", "A firm sells a good with inelastic demand and raises its price by 10%.", "What happens to its total revenue?", "It rises, because quantity falls by less than 10%", ["It falls, because quantity falls by more than 10%", "It stays the same", "It cannot change"], "With inelastic demand, the % fall in quantity is smaller than the % rise in price."],
  ["Firms and costs", "case", "A large bakery buys flour in huge quantities and gets a lower price per kilogram.", "Which economy of scale is this?", "Purchasing (bulk-buying)", ["Financial", "Technical", "Marketing"], "Large firms can negotiate lower prices from suppliers by ordering in bulk."],
  ["Firms and costs", "calc", "A firm's total cost of making 100 units is $5,000. Its fixed costs are $2,000.", "What is the average variable cost?", "$30", ["$50", "$20", "$70"], "Total variable cost = 5,000 - 2,000 = 3,000. 3,000 / 100 = $30."],
  ["Government and the economy", "effect", "A government cuts income tax and raises its spending, paying for it by borrowing.", "What type of policy is this, and what is one likely effect?", "Expansionary fiscal policy, which raises demand and output but can raise inflation", ["Contractionary fiscal policy, which cuts demand", "Expansionary monetary policy, which cuts interest rates", "Supply-side policy, which lowers prices immediately"], "Lower taxes and higher spending increase aggregate demand."],
  ["Government and the economy", "case", "A central bank raises its interest rate to bring inflation down.", "Which type of policy is this?", "Contractionary monetary policy", ["Expansionary fiscal policy", "Supply-side policy", "Protectionist trade policy"], "Monetary policy uses interest rates and money supply to control demand."],
  ["Government and the economy", "calc", "The consumer price index rises from 120 to 126 over a year.", "What is the rate of inflation?", "5%", ["6%", "4.8%", "26%"], "(126 - 120) / 120 x 100 = 5%."],
  ["Government and the economy", "case", "A factory closes because robots replace workers, and the laid-off workers do not have the digital skills the new jobs need.", "Which type of unemployment is this?", "Structural unemployment", ["Cyclical unemployment", "Frictional unemployment", "Seasonal unemployment"], "Structural unemployment comes from a mismatch between skills and available jobs."],
  ["Development and trade", "case", "A country has low literacy, poor health care and low incomes. A researcher wants a measure of living standards that is better than GDP per head alone.", "Which measure should she use?", "The Human Development Index, which adds life expectancy and education to income", ["Total GDP", "The inflation rate", "The balance of payments"], "HDI combines income, health and education."],
  ["Development and trade", "effect", "A country puts a 20% tariff on imported steel.", "What is the effect on domestic steel producers and consumers?", "Domestic producers gain, but consumers pay higher prices", ["Domestic producers lose, and consumers pay less", "Both producers and consumers gain", "There is no effect on prices"], "Tariffs make imports dearer, protecting local producers at the consumers' expense."],
  ["Development and trade", "effect", "A country's currency depreciates against others.", "What is the likely effect on the price of its exports and imports?", "Exports become cheaper for foreigners, and imports become dearer", ["Exports become dearer, and imports become cheaper", "Both become cheaper", "Neither price changes"], "A weaker currency lowers export prices abroad and raises the cost of imports."]
]);

const BIZ_ALEVEL_BUS = bizRows([
  ["Business and its environment", "case", "A shareholder-owned firm closes a profitable local factory to cut costs. Investors are pleased, but workers and the town are angry.", "Which concept best describes the clash?", "Conflicting objectives between shareholders and other stakeholders", ["Economies of scale", "A lack of market research", "Limited liability"], "Stakeholders can have objectives that cannot all be met at once."],
  ["Business and its environment", "case", "A business has a strong brand but customer interest in its whole product category is falling.", "In a SWOT analysis, how are these two points classified?", "The brand is a strength and falling interest is a threat", ["The brand is a weakness and falling interest is an opportunity", "Both are weaknesses", "Both are opportunities"], "Strengths and weaknesses are internal; opportunities and threats are external."],
  ["People in organisations", "effect", "A firm replaces annual bonuses with a higher fixed salary.", "Using Herzberg's theory, what is the likely effect on motivation?", "Pay is a hygiene factor, so it reduces dissatisfaction but may not motivate", ["Pay is a motivator, so motivation rises strongly", "Pay is a self-actualisation need, so effort doubles", "There is no link between pay and satisfaction"], "In Herzberg's theory, pay prevents dissatisfaction but does not by itself motivate."],
  ["People in organisations", "effect", "A business has many layers of management and a narrow span of control.", "What is the most likely effect?", "Slower decision-making and higher management costs", ["Faster communication", "Greater delegation to staff", "Lower overhead costs"], "Tall structures lengthen the chain of command and add management costs."],
  ["People in organisations", "case", "Employees resist a new computer system because 'we have always done it this way'.", "What is the best way to reduce the resistance?", "Involve staff early, explain the benefits and train them", ["Announce it suddenly and enforce it", "Offer no training to save money", "Threaten dismissal"], "Communication, involvement and training reduce resistance to change."],
  ["Marketing", "case", "A product's sales growth has levelled off, competition is intense and profits are at their peak.", "Which stage of the product life cycle is this?", "Maturity", ["Introduction", "Growth", "Decline"], "Sales are high but flattening, with many competitors."],
  ["Marketing", "case", "A firm sells its existing products in new countries.", "Which Ansoff matrix strategy is this?", "Market development", ["Market penetration", "Product development", "Diversification"], "Existing products in new markets is market development."],
  ["Marketing", "case", "A product has a low market share in a fast-growing market and uses a lot of cash.", "Which category of the Boston matrix is it?", "Question mark (problem child)", ["Star", "Cash cow", "Dog"], "Low share in a high-growth market is a question mark."],
  ["Operations", "effect", "A firm adopts just-in-time production. A key supplier delivers late.", "What is the main risk?", "Production stops because there are no buffer stocks", ["Excess finished goods build up", "Warehouse costs rise sharply", "Quality improves automatically"], "JIT holds minimal stock, so supply delays stop production."],
  ["Operations", "calc", "A factory produced 8,400 units last month. Its maximum capacity is 12,000 units.", "What is its capacity utilisation?", "70%", ["30%", "143%", "84%"], "8,400 / 12,000 x 100 = 70%."],
  ["Finance", "calc", "A project costs $200,000. Net cash flows are $60k in year 1, $80k in year 2, $90k in year 3 and $50k in year 4.", "What is the payback period?", "2 years and 8 months", ["3 years", "2 years and 4 months", "2 years and 6 months"], "After 2 years $140k is recovered. $60k is still needed from year 3: 60 / 90 x 12 = 8 months."],
  ["Finance", "calc", "A project costs $200,000 and the total net cash returns over 4 years are $280,000.", "What is the average rate of return (ARR)?", "10%", ["40%", "14%", "7.1%"], "Total profit = 280,000 - 200,000 = 80,000. Average annual profit = 20,000. 20,000 / 200,000 = 10%."],
  ["Finance", "calc", "A firm has current assets of $90,000, of which $30,000 is inventories, and current liabilities of $60,000.", "What is the acid-test (quick) ratio?", "1.0 : 1", ["1.5 : 1", "0.5 : 1", "3.0 : 1"], "(90,000 - 30,000) / 60,000 = 1.0."],
  ["Finance", "effect", "A firm's gearing ratio rises from 30% to 60% after it takes out a large loan.", "What is the main risk?", "Higher interest commitments make it more vulnerable if profits fall or rates rise", ["Dividends must rise", "Shareholders lose all control", "Liquidity always improves"], "Higher gearing means more debt interest that must be paid whatever the profit."]
]);

const BIZ_ALEVEL_ECON = bizRows([
  ["Basic economic ideas", "case", "A country moves from a point inside its production possibility curve to a point on the curve.", "What does this show?", "Unused or inefficiently used resources are now being fully employed", ["Economic growth has shifted the curve outwards", "Scarcity has been eliminated", "Opportunity cost has fallen to zero"], "A shift outwards is growth; a move to the curve means better use of existing resources."],
  ["Price and the market", "effect", "The price of coffee, a substitute for tea, rises sharply.", "What is the effect on the market for tea?", "Demand for tea rises, so the price and the quantity both rise", ["Demand for tea falls, so the price falls", "Supply of tea rises, so the price falls", "There is no change in the tea market"], "A higher price for a substitute raises demand for the other good."],
  ["Price and the market", "calc", "Incomes rise by 5%. The quantity demanded of a good rises by 12%.", "What is the income elasticity of demand?", "+2.4, so it is a normal luxury good", ["+0.42, so it is a normal necessity", "-2.4, so it is an inferior good", "+7, so it is a Giffen good"], "YED = %ΔQ / %Δincome = 12 / 5 = +2.4. A value above 1 is a luxury."],
  ["Price and the market", "calc", "The cross elasticity of demand between goods A and B is -1.5.", "What is the relationship between A and B?", "They are complements", ["They are substitutes", "They are unrelated", "A is an inferior good"], "Negative XED means that a rise in the price of one reduces demand for the other."],
  ["Market failure", "case", "A factory pollutes a river and imposes costs on fishers, who receive no compensation.", "Which concept does this show?", "A negative externality, where social cost exceeds private cost", ["A positive externality", "A public good problem", "A merit good with information failure"], "The firm ignores the external cost, so it over-produces."],
  ["Market failure", "case", "Street lighting cannot be withheld from non-payers, and one person's use does not reduce what is left for others.", "Why will a free market not provide it adequately?", "It is a public good, so there is a free-rider problem", ["It has negative externalities", "It is a merit good with information failure", "Its demand is perfectly elastic"], "Non-excludable and non-rival goods are under-provided by private firms."],
  ["Government intervention", "effect", "A per-unit tax is placed on cigarettes, which have inelastic demand.", "Who bears most of the burden of the tax?", "Consumers, because demand is inelastic", ["Producers, because supply is elastic", "The burden is shared equally", "The government"], "When demand is less elastic than supply, consumers bear most of the tax."],
  ["Government intervention", "effect", "A government sets a maximum rent below the equilibrium rent.", "What is the result?", "Excess demand (a shortage) and possibly a black market", ["A surplus of rental housing", "No change in the market", "A higher quantity supplied"], "A price ceiling below equilibrium creates a shortage."],
  ["The macroeconomy", "effect", "Consumer confidence falls sharply and households cut their spending. The economy has spare capacity.", "What is the effect on aggregate demand and output?", "AD shifts left, reducing real GDP", ["AD shifts right, raising real GDP", "LRAS shifts left", "SRAS shifts right"], "Lower consumption reduces AD, so equilibrium output falls."],
  ["The macroeconomy", "calc", "The marginal propensity to consume is 0.75. Investment rises by $2 billion.", "What is the total increase in national income?", "$8 billion", ["$2 billion", "$6 billion", "$1.5 billion"], "Multiplier = 1 / (1 - 0.75) = 4. 4 x $2bn = $8bn."],
  ["The macroeconomy", "case", "A central bank buys government bonds from banks to increase the money supply.", "Which policy is this?", "Expansionary monetary policy (quantitative easing)", ["Contractionary monetary policy", "Contractionary fiscal policy", "A supply-side policy"], "Buying bonds adds reserves and lowers interest rates."],
  ["The macroeconomy", "case", "A government invests in education and training and cuts unnecessary regulation to raise productive capacity.", "Which type of policy is this?", "Supply-side policy, which shifts LRAS to the right", ["Expansionary monetary policy", "Demand-side policy", "Protectionism"], "Supply-side policies raise the economy's productive potential."],
  ["The international economy", "effect", "A country's currency depreciates, but demand for its exports and imports is inelastic in the short run.", "What is the likely effect on the current account?", "It may worsen at first (the J-curve) as import costs rise before volumes adjust", ["It improves immediately", "It is unaffected", "It always improves because exports are cheaper"], "Marshall-Lerner needs demand to be elastic enough, which takes time."],
  ["The international economy", "case", "Country A can make cloth at a lower opportunity cost than wine, and Country B can make wine at a lower opportunity cost than cloth.", "According to the theory of comparative advantage, what should they do?", "Each should specialise in the good with the lower opportunity cost and trade", ["Both should make both goods to be self-sufficient", "Country A should make everything", "They should use tariffs to protect both industries"], "Comparative advantage gives gains from trade even if one country is better at both."]
]);

const BIZ_AP_MICRO = bizRows([
  ["Basic concepts", "calc", "Maya has 5 hours free. She can work at $12 an hour or study. She decides to study.", "What is her opportunity cost?", "$60 in forgone wages", ["$12", "$5", "$0, because studying is free"], "Opportunity cost = 5 hours x $12 = $60."],
  ["Supply and demand", "effect", "The price of gasoline rises sharply. Gasoline and large SUVs are complements.", "What happens in the market for SUVs?", "Demand falls, so the equilibrium price and quantity fall", ["Demand rises, so the price and quantity rise", "Supply falls, so the price rises", "There is no change"], "A higher price of a complement reduces demand."],
  ["Supply and demand", "effect", "The government sets a binding price floor above the equilibrium price of wheat.", "What is the result?", "A surplus of wheat", ["A shortage of wheat", "No change in the market", "A lower price"], "A binding price floor above equilibrium creates excess supply."],
  ["Supply and demand", "calc", "A price rises from $8 to $12. The quantity demanded falls from 60 to 40.", "Using the midpoint method, what is the price elasticity of demand?", "1.0, which is unit elastic", ["0.5, which is inelastic", "2.0, which is elastic", "1.5, which is elastic"], "%ΔP = 4 / 10 = 40%. %ΔQ = 20 / 50 = 40%. PED = 1."],
  ["Costs and production", "case", "A firm's marginal cost is below its average total cost.", "What is happening to average total cost?", "It is falling", ["It is rising", "It is at its minimum", "It is constant"], "If the marginal value is below the average, the average falls."],
  ["Costs and production", "calc", "Producing 10 units costs $200 in total. Total fixed cost is $50.", "What is the average variable cost?", "$15", ["$20", "$5", "$25"], "Total variable cost = 150. 150 / 10 = $15."],
  ["Market structures", "case", "A perfectly competitive firm sells at $10, but its marginal cost at the current output is $12.", "What should it do to maximise profit?", "Reduce output until marginal cost equals the price", ["Increase output", "Raise its price", "Shut down immediately"], "Produce where P = MC. At MC above P, cutting output raises profit."],
  ["Market structures", "case", "A monopolist faces a downward-sloping demand curve.", "How does it choose its output and price?", "Produce where MR = MC, then charge the price on the demand curve at that quantity", ["Produce where price = MC", "Produce where MR = ATC", "Charge a price equal to MC"], "Monopolists maximise profit at MR = MC, then read the price from demand."],
  ["Market structures", "effect", "Firms in monopolistic competition are earning economic profits in the short run.", "What happens in the long run?", "New firms enter, demand for each firm falls, and profit falls to zero", ["Firms leave and profit rises", "Profits keep growing", "Price falls to marginal cost"], "Free entry removes economic profit."],
  ["Market structures", "case", "Two oligopoly firms each choose a high or a low price. Both would earn most if both chose high, but each gains by undercutting the other.", "What does this describe?", "A prisoner's dilemma, where both end up choosing the low price", ["A stable perfect collusion", "A monopoly", "Price discrimination"], "Each firm's dominant strategy is to undercut, so both end up worse off."],
  ["Factor markets", "case", "A competitive firm decides how many workers to hire.", "How many will it hire?", "Up to the point where the marginal revenue product equals the wage", ["Until the average product is zero", "Until total cost equals revenue", "Until the wage is zero"], "Hire while the extra revenue from a worker exceeds the wage."],
  ["Market failure", "case", "A person who gets a flu vaccine also protects others from catching it.", "What type of market failure is this?", "A positive externality, so the market under-provides it", ["A negative externality", "A public good problem only", "Monopoly power"], "External benefits mean the social benefit exceeds the private benefit."],
  ["Market failure", "effect", "A government places a tax equal to the marginal external cost on a polluting good.", "What is the effect?", "It internalises the externality and moves output towards the socially optimal quantity", ["It increases the deadweight loss", "It eliminates all pollution", "It lowers the marginal social cost"], "A Pigouvian tax makes the producer pay the full social cost."],
  ["Market failure", "case", "National defence benefits everyone, and no one can be excluded from it.", "Why is it usually provided by the government?", "It is non-excludable and non-rival, so private firms face free riders", ["It has very elastic demand", "It generates negative externalities", "It is a normal good"], "Free riders mean that private markets under-provide public goods."]
]);

const BIZ_AP_MACRO = bizRows([
  ["Basic concepts", "case", "Country X can produce wheat at a lower opportunity cost than country Y.", "What should country X do?", "Specialise in wheat and trade for other goods", ["Make everything itself", "Ban wheat exports", "Import wheat from Y"], "Specialising by comparative advantage creates gains from trade."],
  ["Economic indicators", "calc", "Nominal GDP is $21,000 billion and the GDP deflator is 105.", "What is real GDP?", "$20,000 billion", ["$22,050 billion", "$21,105 billion", "$19,000 billion"], "Real GDP = nominal / deflator x 100 = 21,000 / 1.05 = 20,000."],
  ["Economic indicators", "calc", "The labour force is 160 million and 152 million are employed.", "What is the unemployment rate?", "5%", ["5.3%", "8%", "4.7%"], "Unemployed = 8 million. 8 / 160 = 5%."],
  ["Economic indicators", "case", "A full-time college student is not working and is not looking for a job.", "How is this person classified?", "Not in the labour force", ["Unemployed", "Employed", "Underemployed"], "Only people actively looking for work are counted as unemployed."],
  ["Aggregate demand and supply", "effect", "A sudden spike in oil prices raises firms' costs of production.", "What is the short-run effect?", "SRAS shifts left, raising the price level and lowering real GDP", ["AD shifts right, raising the price level and real GDP", "LRAS shifts right", "SRAS shifts right, lowering the price level"], "A negative supply shock causes stagflation."],
  ["Aggregate demand and supply", "effect", "Consumer confidence rises sharply.", "What is the effect on the economy?", "AD shifts right, raising the price level and real GDP", ["AD shifts left", "SRAS shifts right", "LRAS shifts left"], "More consumption increases aggregate demand."],
  ["Aggregate demand and supply", "calc", "The marginal propensity to consume is 0.8. The government raises spending by $50 billion.", "What is the maximum change in real GDP?", "$250 billion", ["$200 billion", "$40 billion", "$62.5 billion"], "Multiplier = 1 / (1 - 0.8) = 5. 5 x 50 = 250."],
  ["The financial sector", "case", "The Federal Reserve buys government bonds on the open market.", "What is the effect on the money supply and interest rates?", "Bank reserves rise, the money supply increases and interest rates fall", ["The money supply falls and interest rates rise", "Reserves fall and interest rates rise", "There is no effect"], "Open-market purchases add reserves."],
  ["The financial sector", "calc", "The required reserve ratio is 20%. The Fed adds $10 billion of reserves.", "What is the maximum increase in the money supply?", "$50 billion", ["$2 billion", "$20 billion", "$100 billion"], "Money multiplier = 1 / 0.20 = 5. 5 x 10 = 50."],
  ["The financial sector", "effect", "The government borrows heavily to fund a larger budget deficit.", "What happens in the loanable funds market?", "Demand for loanable funds rises, so the interest rate rises and private investment falls (crowding out)", ["Supply of loanable funds rises, so the interest rate falls", "The interest rate is unaffected", "Private investment rises"], "Government borrowing competes with private borrowers."],
  ["Policy and the long run", "effect", "The economy moves up along its short-run Phillips curve because of expansionary policy.", "What happens to inflation and unemployment?", "Inflation rises and unemployment falls", ["Inflation falls and unemployment rises", "Both rise", "Both fall"], "In the short run there is a trade-off between inflation and unemployment."],
  ["Policy and the long run", "case", "The economy is in a deep recession and unemployment is high.", "Which fiscal policy is most appropriate?", "Increase government spending or cut taxes", ["Raise taxes", "Cut government spending", "Sell government bonds to the public"], "Expansionary fiscal policy raises aggregate demand."],
  ["The open economy", "effect", "US interest rates rise relative to those in other countries.", "What happens to the dollar and net exports?", "The dollar appreciates and net exports fall", ["The dollar depreciates and net exports rise", "The dollar appreciates and net exports rise", "There is no effect"], "Higher rates attract foreign capital, raising demand for the dollar."],
  ["The open economy", "effect", "The dollar depreciates against other currencies.", "What happens to net exports?", "Exports rise and imports fall, so net exports increase", ["Exports fall and imports rise", "Both exports and imports rise", "There is no change"], "A weaker currency makes US goods cheaper abroad."]
]);

const GAME_COURSES = [
  { id: "igcse", label: "IGCSE Biology", blurb: "Diseases from IGCSE Biology: infections, deficiencies, smoking, diabetes and inherited disorders.", dx: DX_IGCSE },
  { id: "alevel", label: "A Level Biology", blurb: "A Level diseases, with the biology behind them: toxins, retroviruses, prions and genetics.", dx: DX_ALEVEL },
  { id: "ap", label: "AP Biology", blurb: "Diseases and disorders AP Biology uses as examples: genetics, chromosomes, cell signalling and viruses.", dx: DX_AP },
  { id: "chem-igcse", kind: "lab", label: "IGCSE Chemistry", blurb: "Gas, ion and organic tests, separation methods, electrolysis and reactions.", items: CHEM_IGCSE },
  { id: "chem-alevel", kind: "lab", label: "A Level Chemistry", blurb: "Organic and inorganic tests, redox titrations, transition metals and practical methods.", items: CHEM_ALEVEL },
  { id: "chem-ap", kind: "lab", label: "AP Chemistry", blurb: "Qualitative tests, titrations, equilibrium, calorimetry, spectroscopy and electrochemistry labs.", items: CHEM_AP },
  { id: "biz-igcse", kind: "biz", label: "IGCSE Business Studies", blurb: "Business activity, people, marketing, operations, finance and the outside world.", items: BIZ_IGCSE_BUS },
  { id: "econ-igcse", kind: "biz", label: "IGCSE Economics", blurb: "Scarcity, demand and supply, elasticity, costs, government policy and trade.", items: BIZ_IGCSE_ECON },
  { id: "biz-alevel", kind: "biz", label: "A Level Business", blurb: "Stakeholders, motivation theory, marketing models, investment appraisal and strategy.", items: BIZ_ALEVEL_BUS },
  { id: "econ-alevel", kind: "biz", label: "A Level Economics", blurb: "Elasticities, market failure, intervention, the multiplier, AD/AS and trade.", items: BIZ_ALEVEL_ECON },
  { id: "econ-ap-micro", kind: "biz", label: "AP Microeconomics", blurb: "Opportunity cost, costs, market structures, factor markets and externalities.", items: BIZ_AP_MICRO },
  { id: "econ-ap-macro", kind: "biz", label: "AP Macroeconomics", blurb: "GDP and unemployment, AD/AS, money, policy and the open economy.", items: BIZ_AP_MACRO }
];
[DX_IGCSE, DX_ALEVEL, DX_AP].forEach((list) => list.forEach((d) => { d.syms = d.sym.map((t) => ({ t: t.replace(/\*$/, ""), g: t.endsWith("*") })); }));
const GM_ROUNDS = 8;
const GM_SKIN = ["#F2C9A5", "#DDA877", "#B07A52", "#7A4B2E"];
const GM_SHIRT = ["#4F8FD9", "#E07A5F", "#6BBF8A", "#F2B134", "#9B7ED9"];
const GM_HAIR = ["#2B2118", "#5B3A21", "#1B1B1B", "#8A5A2B", "#B8B8B8"];
const gmShuffle = (a) => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
const gmPick = (a) => a[Math.floor(Math.random() * a.length)];
const gmNorm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
function gmLev(a, b) {
  const m = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) m[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return m[a.length][b.length];
}
// Only the disease name (or a listed accepted alternative) counts. No guessing at spellings: a different or
// vaguer word is marked wrong, as it would be in a mark scheme.
function gmAccepted(d) { return [d.name, ...d.aka]; }
function gmMatches(input, d) {
  const x = gmNorm(input);
  return !!x && gmAccepted(d).some((n) => gmNorm(n) === x);
}
function gmNearMiss(input, d) {
  const x = gmNorm(input);
  const hit = (d.near || []).find(([k]) => k === x);
  return hit ? hit[1] : "";
}
function gmBuildRound(mode, d, pool) {
  const others = pool.filter((o) => o.id !== d.id);
  if (mode === "diagnose") {
    const specific = gmShuffle(d.syms.filter((s) => !s.g)), general = gmShuffle(d.syms.filter((s) => s.g));
    const shown = gmShuffle([...specific.slice(0, 2), ...gmShuffle([...specific.slice(2), ...general])].slice(0, 3)).map((s) => s.t);
    const same = gmShuffle(others.filter((o) => o.cat === d.cat)), rest = gmShuffle(others.filter((o) => o.cat !== d.cat));
    const choices = gmShuffle([d, ...[...same.slice(0, 2), ...rest].slice(0, 3)]);
    return { shown, choices };
  }
  const trueOnes = gmShuffle(d.syms).slice(0, 4).map((s) => s.t);
  const mine = new Set(d.syms.map((s) => s.t));
  const fake = gmShuffle([...new Set(others.flatMap((o) => o.syms.filter((s) => !s.g && !mine.has(s.t)).map((s) => s.t)))]).slice(0, 4);
  return { options: gmShuffle([...trueOnes.map((t) => ({ t, ok: true })), ...fake.map((t) => ({ t, ok: false }))]) };
}

function GmPerson({ skin, shirt, hair, mood, doctor, lab, biz }) {
  const face = mood === "happy" ? "M-7 -139 q7 7 14 0" : mood === "sad" ? "M-7 -134 q7 -6 14 0" : mood === "sick" ? "M-7 -135 q3.5 -3 7 0 t7 0" : "M-6 -136 h12";
  return (
    <g>
      <g className="gm-leg gm-leg-a" style={{ transformBox: "fill-box", transformOrigin: "50% 0%" }}><rect x="-15" y="-48" width="12" height="46" rx="5" fill={doctor ? "#3B4A66" : "#47526B"} /><rect x="-17" y="-6" width="18" height="8" rx="4" fill="#222" /></g>
      <g className="gm-leg gm-leg-b" style={{ transformBox: "fill-box", transformOrigin: "50% 0%" }}><rect x="3" y="-48" width="12" height="46" rx="5" fill={doctor ? "#3B4A66" : "#47526B"} /><rect x="1" y="-6" width="18" height="8" rx="4" fill="#222" /></g>
      <g className="gm-arm gm-arm-a" style={{ transformBox: "fill-box", transformOrigin: "50% 0%" }}><rect x="-33" y="-108" width="11" height="48" rx="5" fill={doctor ? "#FFFFFF" : shirt} /><circle cx="-27.5" cy="-58" r="6" fill={skin} /></g>
      <g className="gm-arm gm-arm-b" style={{ transformBox: "fill-box", transformOrigin: "50% 0%" }}><rect x="22" y="-108" width="11" height="48" rx="5" fill={doctor ? "#FFFFFF" : shirt} /><circle cx="27.5" cy="-58" r="6" fill={skin} /></g>
      <rect x="-24" y="-116" width="48" height="72" rx="12" fill={doctor ? "#FFFFFF" : shirt} stroke={doctor || lab ? "#D5DCE6" : "none"} />
      {lab && <><rect x="6" y="-92" width="13" height="15" rx="2" fill="none" stroke="#C3CCD8" strokeWidth="2" /><path d="M-6 -116 l6 14 l6 -14" fill="none" stroke="#D5DCE6" strokeWidth="2.5" /></>}
      {doctor && <path d="M-9 -112 q9 22 18 0" fill="none" stroke="#6C7A92" strokeWidth="3" strokeLinecap="round" />}
      {doctor && <circle cx="0" cy="-86" r="4.5" fill="#6C7A92" />}
      {biz && <><path d="M-10 -116 l10 14 l10 -14z" fill="#FFFFFF" /><path d="M-3 -112 l3 5 l3 -5 l-1.4 24 l-1.6 3 l-1.6 -3z" fill="#E5484D" /></>}
      <rect x="-5" y="-139" width="10" height="9" fill={skin} />
      <circle cx="0" cy="-146" r="21" fill={skin} />
      <path d={`M-22 -148 q2 -24 22 -24 q20 0 22 24 q-8 -12 -22 -12 q-14 0 -22 12z`} fill={hair} />
      <circle cx="-7" cy="-147" r="2.4" fill="#222" /><circle cx="7" cy="-147" r="2.4" fill="#222" />
      {lab && <><rect x="-16" y="-154" width="32" height="13" rx="6.5" fill="rgba(120,200,255,0.35)" stroke="#2D6CDF" strokeWidth="2.4" /><path d="M-16 -148 h-5 M16 -148 h5" stroke="#2D6CDF" strokeWidth="2.4" strokeLinecap="round" /></>}
      <path d={face} fill="none" stroke="#222" strokeWidth="2.2" strokeLinecap="round" />
      {mood === "sick" && <><path d="M17 -158 q4 7 0 10 q-4 -3 0 -10z" fill="#7CC3F0" className="gm-sweat" /><circle cx="-13" cy="-141" r="4" fill="#9CCB7A" opacity="0.5" /><circle cx="13" cy="-141" r="4" fill="#9CCB7A" opacity="0.5" /></>}
    </g>
  );
}

const GAME_TOPICS = {
  igcse: [["Infectious diseases", ["cholera", "malaria", "hiv", "tb"]], ["Nutrition and deficiency", ["scurvy", "rickets", "kwashiorkor", "anaemia"]], ["Smoking and lung disease", ["emphysema", "bronchitis", "lungcancer"]], ["Heart disease and diabetes", ["chd", "diabetes1", "diabetes2"]], ["Inherited conditions", ["sickle", "cf"]]],
  alevel: [["Infectious diseases", ["cholera", "malaria", "tb", "hiv", "measles", "vcjd"]], ["Heart, lungs and cancer", ["chd", "emphysema", "lungcancer"]], ["Diabetes", ["diabetes1", "diabetes2"]], ["Genetics and inheritance", ["sickle", "cf", "huntington", "haemophilia", "down"]]],
  ap: [["Single-gene disorders", ["sickle", "cf", "huntington", "taysachs", "hemophilia", "colorblind", "pku"]], ["Chromosome disorders", ["down", "turner", "klinefelter"]], ["Cell signalling and metabolism", ["diabetes1", "diabetes2", "cholera"]], ["Viruses and cancer", ["hiv", "influenza", "cancer"]]]
};
function gmTopicList(course) {
  if (course.kind === "lab" || course.kind === "biz") {
    const out = [];
    course.items.forEach((x) => { let t = out.find((o) => o[0] === x.g); if (!t) { t = [x.g, []]; out.push(t); } t[1].push(x.id); });
    return out;
  }
  return GAME_TOPICS[course.id] || [];
}
function gmScoped(course, selected, list) {
  if (!selected.length) return list;
  const ids = new Set(gmTopicList(course).filter(([n]) => selected.includes(n)).flatMap(([, v]) => v));
  const out = list.filter((x) => ids.has(x.id));
  return out.length ? out : list;
}
function gmReadTopics(courseId) { const v = readLocal(`preplist:gameTopics:${courseId}`, []); return Array.isArray(v) ? v : []; }
function gmWriteTopics(courseId, v) { try { localStorage.setItem(`preplist:gameTopics:${courseId}`, JSON.stringify(v)); } catch { /* optional */ } }
function GameTopics({ course, selected, onChange }) {
  const topics = gmTopicList(course);
  const toggle = (n) => { const next = selected.includes(n) ? selected.filter((x) => x !== n) : [...selected, n]; onChange(next.length >= topics.length ? [] : next); };
  const count = selected.length ? topics.filter(([n]) => selected.includes(n)).reduce((a, [, v]) => a + v.length, 0) : topics.reduce((a, [, v]) => a + v.length, 0);
  return (
    <div style={{ marginBottom: 16 }}>
      <div className="pp-eyebrow" style={{ marginBottom: 8 }}>What do you want to study?</div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button className={`pp-chip ${selected.length === 0 ? "selected" : ""}`} aria-pressed={selected.length === 0} onClick={() => onChange([])}>Everything</button>
        {topics.map(([n, v]) => <button key={n} className={`pp-chip ${selected.includes(n) ? "selected" : ""}`} aria-pressed={selected.includes(n)} onClick={() => toggle(n)}>{n} ({v.length})</button>)}
      </div>
      <div className="pp-sub" style={{ fontSize: 12, marginTop: 6 }}>{selected.length ? `Only ${selected.join(", ")}: ${count} to practise.` : `Everything in ${course.label}: ${count} to practise.`}</div>
    </div>
  );
}

// Diseases whose causes, spread or treatments overlap, so one is never used as a wrong option for another.
const GM_TWINS = [["diabetes1", "diabetes2"], ["emphysema", "bronchitis", "lungcancer"], ["hemophilia", "haemophilia", "colorblind"], ["sickle", "cf", "taysachs", "pku", "huntington"]];
function gmBuildExam(d, pool) {
  const kinds = [["cause", `Doctor, I have been told I have ${d.name}. What causes it?`], ["treat", `Doctor, how can ${d.name} be treated, controlled or prevented?`]];
  if (["bacteria", "virus", "protist", "prion"].includes(d.cat)) kinds.push(["spread", `Doctor, how did I get ${d.name}, or how is it passed on?`]);
  const [field, prompt] = gmPick(kinds);
  const nrm = (x) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
  const nc = nrm(d[field]);
  const twins = GM_TWINS.find((g) => g.includes(d.id)) || [];
  const okOther = (o) => { if (o.id === d.id || twins.includes(o.id)) return false; const t = nrm(o[field]); return t !== nc && !t.includes(nc) && !nc.includes(t) && t.slice(0, 10) !== nc.slice(0, 10); };
  const same = gmShuffle(pool.filter((o) => o.cat === d.cat && okOther(o))), rest = gmShuffle(pool.filter((o) => o.cat !== d.cat && okOther(o)));
  const picked = [];
  for (const o of [...same.slice(0, 2), ...rest, ...same.slice(2)]) { if (picked.length >= 3) break; if (picked.some((p) => nrm(p[field]) === nrm(o[field]))) continue; picked.push(o); }
  return { prompt, options: gmShuffle([{ t: d[field], ok: true }, ...picked.map((o) => ({ t: o[field], ok: false }))]) };
}

function gmWeakKey(course) { return `preplist:gameWeak:${course}`; }
function gmReadWeak(course) { const v = readLocal(gmWeakKey(course), []); return Array.isArray(v) ? v : []; }
function gmWriteWeak(course, ids) { try { localStorage.setItem(gmWeakKey(course), JSON.stringify(ids)); } catch { /* optional */ } }

function GameModeView() {
  const reduced = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [course, setCourse] = useState(null);
  const [screen, setScreen] = useState("menu");
  const [mode, setMode] = useState("diagnose");
  const [queue, setQueue] = useState([]);
  const [idx, setIdx] = useState(0);
  const [lives, setLives] = useState(3);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [phase, setPhase] = useState("walking");
  const [round, setRound] = useState(null);
  const [look, setLook] = useState({ skin: GM_SKIN[0], shirt: GM_SHIRT[0], hair: GM_HAIR[0] });
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState([]);
  const [result, setResult] = useState(null);
  const [note, setNote] = useState("");
  const [review, setReview] = useState([]);
  const [rightCount, setRightCount] = useState(0);
  const [weakTick, setWeakTick] = useState(0);
  const [topics, setTopics] = useState([]);
  const [best, setBest] = useLocalState("preplist:gameBest", {});
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const pool = course && course.dx ? course.dx : [];
  const d = queue[idx];
  const weakIds = useMemo(() => (course ? gmReadWeak(course.id) : []), [course, weakTick, screen]);
  const bestHere = (course && best && best[course.id]) || 0;

  function begin(i, q, m) {
    const dis = q[i];
    setIdx(i); setRound(m === "exam" ? gmBuildExam(dis, pool) : gmBuildRound(m, dis, pool)); setResult(null); setNote(""); setText(""); setPicked([]);
    setLook({ skin: gmPick(GM_SKIN), shirt: gmPick(GM_SHIRT), hair: gmPick(GM_HAIR) });
    setPhase("walking");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setPhase("ask"), reduced ? 300 : 2300);
  }
  function start(m, onlyWeak) {
    const scoped = onlyWeak ? pool : gmScoped(course, topics, pool);
    const n = Math.min(GM_ROUNDS, scoped.length);
    let q;
    if (onlyWeak) {
      const weak = gmShuffle(pool.filter((x) => weakIds.includes(x.id)));
      q = [...weak, ...gmShuffle(pool.filter((x) => !weakIds.includes(x.id)))].slice(0, Math.max(n, 1));
      q = q.slice(0, Math.max(Math.min(weak.length, n), Math.min(4, n)));
    } else q = gmShuffle(scoped).slice(0, n);
    setMode(m); setQueue(q); setLives(3); setScore(0); setStreak(0); setReview([]); setRightCount(0); setScreen("play");
    begin(0, q, m);
  }
  function markWeak(id, bad) {
    const cur = gmReadWeak(course.id);
    const nextIds = bad ? (cur.includes(id) ? cur : [...cur, id]) : cur.filter((x) => x !== id);
    gmWriteWeak(course.id, nextIds); setWeakTick((t) => t + 1);
  }
  function finish(ok, points, extra) {
    if (ok) { setScore((s) => s + points); setStreak((s) => s + 1); setRightCount((c) => c + 1); } else { setLives((l) => l - 1); setStreak(0); }
    if (!ok || (extra && extra.shaky)) setReview((r) => [...r, { d, shaky: !!(extra && extra.shaky), missedSyms: (extra && extra.missedSyms) || [], wrongSyms: (extra && extra.wrongSyms) || [], typed: (extra && extra.typed) || "" }]);
    markWeak(d.id, !ok || !!(extra && extra.shaky));
    setResult({ ok, points, partial: !!(extra && extra.shaky) });
    setPhase("result");
  }
  function answerChoice(id) { if (phase !== "ask") return; setNote(""); finish(id === d.id, 10 + Math.min(streak, 3) * 2); }
  function answerText() {
    if (phase !== "ask" || !text.trim()) return;
    const ok = gmMatches(text, d);
    setNote(ok ? "" : gmNearMiss(text, d));
    finish(ok, 10 + Math.min(streak, 3) * 2 + 3, { typed: text.trim() });
  }
  function answerExam(i) {
    if (phase !== "ask") return;
    const o = round.options[i];
    setPicked([o.t]);
    finish(o.ok, 10 + Math.min(streak, 3) * 2);
  }
  function answerSymptoms() {
    if (phase !== "ask" || picked.length === 0) return;
    const missedSyms = round.options.filter((o) => o.ok && !picked.includes(o.t)).map((o) => o.t);
    const wrongSyms = round.options.filter((o) => !o.ok && picked.includes(o.t)).map((o) => o.t);
    const mistakes = missedSyms.length + wrongSyms.length;
    if (mistakes === 0) finish(true, 10 + Math.min(streak, 3) * 2);
    else if (mistakes === 1) finish(true, 5, { shaky: true, missedSyms, wrongSyms });
    else finish(false, 0, { missedSyms, wrongSyms });
  }
  function next() {
    const over = lives <= 0 || idx + 1 >= queue.length;
    setPhase("leaving");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (over) { setScreen("over"); setBest((b) => ({ ...(b || {}), [course.id]: Math.max((b && b[course.id]) || 0, score) })); }
      else begin(idx + 1, queue, mode);
    }, reduced ? 100 : 850);
  }
  const togglePick = (t) => { if (phase === "ask") setPicked((p) => (p.includes(t) ? p.filter((x) => x !== t) : [...p, t])); };

  if (course && course.kind === "lab") return <LabGameView course={course} onBack={() => setCourse(null)} />;
  if (course && course.kind === "biz") return <BizGameView course={course} onBack={() => setCourse(null)} />;
  if (!course) {
    const sections = [["Biology", "Hospital Rush: diagnose patients to learn the diseases.", GAME_COURSES.filter((c) => c.kind !== "lab")], ["Chemistry", "Lab Rush: pick the right test or predict the result, and set off the experiments.", GAME_COURSES.filter((c) => c.kind === "lab")], ["Business and economics", "Boardroom Rush: advise managers on real-world problems and watch the chart.", GAME_COURSES.filter((c) => c.kind === "biz")]];
    return (
      <div>
        <div className="pp-serif" style={{ fontSize: 26, fontWeight: 700 }}>Game Mode</div>
        <div className="pp-sub" style={{ margin: "4px 0 6px", fontSize: 14 }}>Pick your subject and course.</div>
        {sections.map(([title, sub, list]) => (
          <div key={title} style={{ marginTop: 18 }}>
            <div className="pp-h">{title}</div>
            <div className="pp-sub" style={{ margin: "2px 0 10px", fontSize: 13 }}>{sub}</div>
            <div className="pp-home-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))" }}>
              {list.map((c) => (
                <button key={c.id} className="pp-card pp-tile" onClick={() => { setCourse(c); setTopics(gmReadTopics(c.id)); setScreen("menu"); }}>
                  <span className="pp-tile-ic"><Sparkles size={20} /></span>
                  <span>
                    <span style={{ display: "block", fontSize: 16, fontWeight: 700 }}>{c.label}</span>
                    <span className="pp-sub" style={{ display: "block", fontSize: 12.5, marginTop: 3 }}>{c.blurb}</span>
                    <span className="pp-sub" style={{ display: "block", fontSize: 12, marginTop: 6 }}>{c.kind === "lab" ? `${c.items.length} experiments and tests` : c.kind === "biz" ? `${c.items.length} scenarios` : `${c.dx.length} diseases`}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  const hearts = <span aria-label={`${Math.max(0, lives)} lives left`} style={{ letterSpacing: 2, color: "#E5484D", fontSize: 18 }}>{"♥".repeat(Math.max(0, lives))}<span style={{ color: "color-mix(in srgb, var(--text) 18%, transparent)" }}>{"♥".repeat(Math.max(0, 3 - Math.max(0, lives)))}</span></span>;
  const mood = phase === "result" ? (result && result.ok ? "happy" : "sad") : phase === "walking" || phase === "leaving" ? "walk" : "sick";
  const patientClass = phase === "walking" ? "gm-in gm-walking" : phase === "leaving" ? "gm-out gm-walking" : phase === "result" ? (result && result.ok ? "gm-jump" : "gm-shake") : "gm-idle";
  const bubble = phase === "result" ? (result && result.ok ? (result.partial ? "Nearly! Thank you, doctor." : "Thank you, doctor! I feel better already.") : "Oh no... that doesn't sound right.")
    : mode === "exam" ? (round ? round.prompt : "") : mode === "diagnose" ? `Doctor, I have ${round ? round.shown.join(", ").replace(/, ([^,]*)$/, " and $1") : ""}.` : d ? `Doctor, I think I have ${d.name}!` : "";

  if (screen === "menu" || screen === "over") {
    const weakNames = pool.filter((x) => weakIds.includes(x.id));
    return (
      <div>
        <button className="pp-btn pp-btn-ghost" style={{ padding: "6px 12px", fontSize: 12.5, marginBottom: 12 }} onClick={() => { setCourse(null); setScreen("menu"); }}>← All courses</button>
        {screen === "over" && (
          <div className="pp-card pp-sec" style={{ marginBottom: 14 }}>
            <div style={{ textAlign: "center" }}>
              <div className="pp-serif" style={{ fontSize: 26, fontWeight: 700 }}>{lives <= 0 ? "The ward is closed for the day" : "Shift complete!"}</div>
              <div style={{ fontSize: 40, fontWeight: 800, letterSpacing: "-0.03em", margin: "6px 0" }}>{score} <span style={{ fontSize: 15, color: "var(--muted)", fontWeight: 600 }}>points</span></div>
              <div className="pp-sub" style={{ fontSize: 13 }}>{rightCount} of {queue.length} patients right · Best score: {Math.max(bestHere, score)}</div>
            </div>
            <div style={{ marginTop: 16 }}>
              {review.length === 0 ? <div style={{ textAlign: "center", fontWeight: 600 }}>No gaps this time. Every patient was right!</div> : (
                <>
                  <div className="pp-eyebrow" style={{ marginBottom: 8 }}>What to revise ({review.length})</div>
                  {review.map((r, i) => (
                    <div key={`${r.d.id}-${i}`} style={{ padding: "12px 0", borderTop: i ? "1px solid var(--border)" : "none" }}>
                      <div style={{ fontWeight: 700, fontSize: 15 }}>{r.d.name} <span className="pp-sub" style={{ fontSize: 12, fontWeight: 600 }}>{r.shaky ? "· nearly there" : "· missed"}</span></div>
                      {r.typed && <div className="pp-sub" style={{ fontSize: 12.5 }}>You typed: {r.typed}</div>}
                      {r.missedSyms.length > 0 && <div style={{ fontSize: 13, marginTop: 3 }}><b>Symptoms you missed:</b> {r.missedSyms.join(", ")}.</div>}
                      {r.wrongSyms.length > 0 && <div style={{ fontSize: 13, marginTop: 3 }}><b>Not symptoms of it:</b> {r.wrongSyms.join(", ")}.</div>}
                      <div style={{ fontSize: 13, marginTop: 3 }}><b>All symptoms:</b> {r.d.syms.map((s) => s.t).join(", ")}.</div>
                      <div style={{ fontSize: 13, marginTop: 3 }}><b>Cause:</b> {r.d.cause}</div>
                      <div style={{ fontSize: 13, marginTop: 3 }}><b>How it spreads:</b> {r.d.spread}</div>
                      <div style={{ fontSize: 13, marginTop: 3 }}><b>Treatment and prevention:</b> {r.d.treat}</div>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
        )}
        <div className="pp-card pp-sec">
          <div className="pp-serif" style={{ fontSize: 24, fontWeight: 700 }}>Hospital Rush: {course.label}</div>
          <div className="pp-sub" style={{ margin: "4px 0 14px", fontSize: 13.5 }}>Patients walk into your hospital. Work out what is wrong with them. You have 3 lives and up to {Math.min(GM_ROUNDS, pool.length)} patients per shift.</div>
          <GameTopics course={course} selected={topics} onChange={(v) => { setTopics(v); gmWriteTopics(course.id, v); }} />
          <div className="pp-two">
            <button className="pp-card pp-deck" style={{ padding: 16 }} onClick={() => start("diagnose")}>
              <div style={{ fontWeight: 700, fontSize: 15.5 }}>Diagnose the patient</div>
              <div className="pp-sub" style={{ fontSize: 12.5, marginTop: 4 }}>The patient lists symptoms. Pick or type the disease.</div>
            </button>
            <button className="pp-card pp-deck" style={{ padding: 16 }} onClick={() => start("symptoms")}>
              <div style={{ fontWeight: 700, fontSize: 15.5 }}>Name the symptoms</div>
              <div className="pp-sub" style={{ fontSize: 12.5, marginTop: 4 }}>The patient names a disease. Choose the symptoms that go with it.</div>
            </button>
            <button className="pp-card pp-deck" style={{ padding: 16 }} onClick={() => start("exam")}>
              <div style={{ fontWeight: 700, fontSize: 15.5 }}>Exam questions</div>
              <div className="pp-sub" style={{ fontSize: 12.5, marginTop: 4 }}>The patient asks about the cause, how it spreads or how it is treated.</div>
            </button>
          </div>
          {weakNames.length > 0 && (
            <div style={{ marginTop: 14, padding: 14, borderRadius: 14, background: "var(--bg)", border: "1px solid var(--border)" }}>
              <div className="pp-eyebrow">Your revision list ({weakNames.length})</div>
              <div style={{ fontSize: 13.5, margin: "6px 0 10px" }}>{weakNames.map((x) => x.name).join(", ")}</div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button className="pp-btn pp-btn-ghost" style={{ padding: "7px 14px", fontSize: 13 }} onClick={() => start("diagnose", true)}>Practise these: diagnose</button>
                <button className="pp-btn pp-btn-ghost" style={{ padding: "7px 14px", fontSize: 13 }} onClick={() => start("symptoms", true)}>Practise these: symptoms</button>
                <button className="pp-btn pp-btn-ghost" style={{ padding: "7px 14px", fontSize: 13 }} onClick={() => { gmWriteWeak(course.id, []); setWeakTick((t) => t + 1); }}>Clear list</button>
              </div>
            </div>
          )}
          <div className="pp-sub" style={{ fontSize: 12, marginTop: 12 }}>Best score: {bestHere}. Diseases covered: {pool.map((x) => x.name).join(", ")}. Always check your own notes and mark scheme too.</div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 10, flexWrap: "wrap" }}>
        <div style={{ fontWeight: 700 }}>Patient {Math.min(idx + 1, queue.length)} of {queue.length}</div>
        {hearts}
        <div style={{ marginLeft: "auto", fontWeight: 700 }}>Score {score}{streak > 1 ? ` · ${streak} in a row` : ""}</div>
        <button className="pp-btn pp-btn-ghost" style={{ padding: "5px 11px", fontSize: 12.5 }} onClick={() => { clearTimeout(timer.current); setScreen("menu"); }}>Quit</button>
      </div>
      <div className="pp-card" style={{ position: "relative", overflow: "hidden", padding: 0 }}>
        <svg viewBox="0 0 640 270" style={{ display: "block", width: "100%", height: "auto" }} role="img" aria-label="A hospital room with a patient and a doctor">
          <defs><linearGradient id="gmSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#BFE3F7" /><stop offset="1" stopColor="#E8F5FC" /></linearGradient></defs>
          <rect width="640" height="270" fill="#EEF4F7" />
          <rect y="190" width="640" height="80" fill="#C9D6DE" />
          <rect y="186" width="640" height="6" fill="#B3C3CD" />
          <rect x="40" y="40" width="120" height="90" rx="6" fill="url(#gmSky)" stroke="#A7B8C4" strokeWidth="5" /><path d="M100 40v90M40 85h120" stroke="#A7B8C4" strokeWidth="4" />
          <circle cx="300" cy="62" r="24" fill="#fff" stroke="#A7B8C4" strokeWidth="4" /><path d="M300 62v-14M300 62l10 6" stroke="#46566A" strokeWidth="3" strokeLinecap="round" />
          <rect x="360" y="38" width="46" height="46" rx="8" fill="#fff" stroke="#E5484D" strokeWidth="3" /><path d="M383 47v28M369 61h28" stroke="#E5484D" strokeWidth="9" strokeLinecap="round" />
          <g transform="translate(440 146)"><rect width="150" height="22" rx="6" fill="#fff" stroke="#B3C3CD" strokeWidth="3" /><rect x="0" y="22" width="6" height="40" fill="#B3C3CD" /><rect x="144" y="22" width="6" height="40" fill="#B3C3CD" /><rect x="6" y="-14" width="42" height="16" rx="8" fill="#DCE9F2" stroke="#B3C3CD" strokeWidth="2" /></g>
          <g transform="translate(580 192)"><path d="M0 0l-6 -34h24l-6 34z" fill="#A0643C" /><path d="M6 -34c-18 -12 -14 -34 6 -38c-2 14 10 14 8 38z" fill="#4CAF6A" /><path d="M10 -36c14 -12 26 -4 20 14" fill="#5FC27E" /></g>
          <g transform="translate(250 236)" className="gm-shadow"><ellipse rx="34" ry="6" fill="rgba(0,0,0,0.12)" /></g>
          <g transform="translate(250 236)"><g className={patientClass} key={`${idx}-${phase === "walking" ? "w" : "x"}`}><GmPerson skin={look.skin} shirt={look.shirt} hair={look.hair} mood={mood} /></g></g>
          <g transform="translate(540 236)"><g className={phase === "result" && result && result.ok ? "gm-nod" : "gm-breathe"}><GmPerson skin="#E8B891" shirt="#fff" hair="#2B2118" mood={phase === "result" && result && !result.ok ? "sad" : "happy"} doctor /></g></g>
        </svg>
        {phase !== "walking" && phase !== "leaving" && bubble && (
          <div className="gm-bubble" key={`${idx}-${phase}`} style={{ position: "absolute", left: "4%", top: "5%", maxWidth: "62%", background: "#fff", color: "#1d2733", borderRadius: 14, padding: "10px 14px", fontSize: 14.5, fontWeight: 600, boxShadow: "0 6px 20px rgba(13,27,42,0.18)" }}>
            {bubble}
            {phase === "ask" && mode === "diagnose" && d && <div style={{ fontSize: 12.5, fontWeight: 500, fontStyle: "italic", color: "#5a6676", marginTop: 4 }}>{d.clue}</div>}
          </div>
        )}
        {phase === "result" && result && result.points > 0 && <div className="gm-float" style={{ position: "absolute", left: "40%", top: "30%", fontSize: 26, fontWeight: 800, color: "#2E9E5B" }}>+{result.points}</div>}
      </div>

      <div className="pp-card pp-sec" style={{ marginTop: 14, minHeight: 120 }}>
        {phase === "walking" || phase === "leaving" ? <div className="pp-sub">{phase === "walking" ? "A patient is walking in…" : "Next patient…"}</div> : null}
        {phase === "ask" && mode === "diagnose" && round && (
          <div>
            <div className="pp-eyebrow" style={{ marginBottom: 8 }}>What is wrong with the patient?</div>
            {!typing ? (
              <div className="pp-two" style={{ gap: 8 }}>
                {round.choices.map((c) => <button key={c.id} className="pp-btn pp-btn-ghost" style={{ padding: "12px 14px", textAlign: "left", fontSize: 14.5, fontWeight: 600 }} onClick={() => answerChoice(c.id)}>{c.name}</button>)}
              </div>
            ) : (
              <div style={{ display: "flex", gap: 8 }}>
                <input className="pp-input pp-field" autoFocus placeholder="Type the disease" aria-label="Type the disease" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") answerText(); }} style={{ flex: 1 }} />
                <button className="pp-btn pp-btn-primary" style={{ padding: "9px 18px", opacity: text.trim() ? 1 : 0.5 }} disabled={!text.trim()} onClick={answerText}>Diagnose</button>
              </div>
            )}
            <button className="pp-btn pp-btn-ghost" style={{ padding: "5px 11px", fontSize: 12.5, marginTop: 10 }} onClick={() => setTyping((t) => !t)}>{typing ? "Show choices instead" : "Type the answer instead (+3 bonus, exact name only)"}</button>
          </div>
        )}
        {phase === "ask" && mode === "exam" && round && (
          <div>
            <div className="pp-eyebrow" style={{ marginBottom: 8 }}>Choose the correct answer</div>
            <div style={{ display: "grid", gap: 8 }}>
              {round.options.map((o, i) => <button key={i} className="pp-btn pp-btn-ghost" style={{ padding: "11px 14px", textAlign: "left", fontSize: 14, fontWeight: 600, lineHeight: 1.4 }} onClick={() => answerExam(i)}>{o.t}</button>)}
            </div>
          </div>
        )}
        {phase === "ask" && mode === "symptoms" && round && (
          <div>
            <div className="pp-eyebrow" style={{ marginBottom: 8 }}>Which symptoms does {d.name} cause? Choose all that apply.</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {round.options.map((o) => <button key={o.t} className={`pp-chip ${picked.includes(o.t) ? "selected" : ""}`} style={{ padding: "9px 14px", fontSize: 13.5 }} aria-pressed={picked.includes(o.t)} onClick={() => togglePick(o.t)}>{o.t}</button>)}
            </div>
            <button className="pp-btn pp-btn-primary" style={{ marginTop: 12, padding: "10px 22px", opacity: picked.length ? 1 : 0.5 }} disabled={!picked.length} onClick={answerSymptoms}>Check</button>
          </div>
        )}
        {phase === "result" && d && result && (
          <div>
            <div style={{ fontSize: 17, fontWeight: 700, color: result.ok ? "#2E9E5B" : "#C8454A" }}>{result.ok ? (result.partial ? "Almost! One slip." : "Correct!") : mode === "diagnose" ? `Not quite. It was ${d.name}.` : "Not quite."}</div>
            {note && <div className="pp-sub" style={{ fontSize: 13, margin: "4px 0 0" }}>{note}</div>}
            {(mode === "symptoms" || mode === "exam") && <div style={{ margin: "8px 0", display: "flex", gap: 6, flexWrap: "wrap" }}>
              {round.options.map((o) => <span key={o.t} style={{ padding: "5px 10px", borderRadius: 999, fontSize: 12.5, fontWeight: 600, background: o.ok ? "#DDF3E4" : "color-mix(in srgb, var(--text) 7%, transparent)", color: o.ok ? "#1F6B3C" : "var(--muted)", border: picked.includes(o.t) && !o.ok ? "1.5px solid #C8454A" : "1.5px solid transparent", textDecoration: picked.includes(o.t) && !o.ok ? "line-through" : "none" }}>{o.ok ? "✓ " : ""}{o.t}</span>)}
            </div>}
            <div style={{ fontSize: 13.5, lineHeight: 1.55, margin: "8px 0 12px" }}>
              <div><b>{d.name}</b></div>
              <div><b>Cause:</b> {d.cause}</div>
              <div><b>How it spreads:</b> {d.spread}</div>
              <div><b>Treatment and prevention:</b> {d.treat}</div>
              {mode === "diagnose" && <div><b>Accepted answers:</b> {gmAccepted(d).join(", ")}.</div>}
              {mode === "diagnose" && <div><b>Symptoms:</b> {d.syms.map((s) => s.t).join(", ")}.</div>}
            </div>
            <button className="pp-btn pp-btn-primary" style={{ padding: "10px 22px" }} onClick={next}>{lives <= 0 || idx + 1 >= queue.length ? "See results" : "Next patient"}</button>
          </div>
        )}
      </div>
    </div>
  );
}

function chemBuildRound(mode, it, pool) {
  const field = mode === "test" ? "method" : mode === "result" ? "result" : "why";
  const correct = it[field];
  const nrm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const nc = nrm(correct);
  const bad = new Set([correct, ...(it.no || [])].map(nrm));
  const okOther = (o) => {
    if (o.id === it.id || !o[field]) return false;
    const t = nrm(o[field]);
    if (bad.has(t) || t.includes(nc) || nc.includes(t)) return false;
    if ((o.no || []).map(nrm).includes(nc)) return false;
    return true;
  };
  const same = gmShuffle(pool.filter((o) => o.g === it.g && okOther(o)));
  const rest = gmShuffle(pool.filter((o) => o.g !== it.g && okOther(o)));
  const picked = [];
  for (const o of [...same.slice(0, 3), ...rest, ...same.slice(3)]) {
    if (picked.length >= 3) break;
    if (picked.some((p) => nrm(p[field]) === nrm(o[field]))) continue;
    picked.push(o);
  }
  return {
    prompt: mode === "test" ? it.goal : mode === "result" ? it.act : `${it.act} Why does this happen?`,
    options: gmShuffle([{ t: correct, ok: true }, ...picked.map((o) => ({ t: o[field], ok: false }))])
  };
}

function LabScene({ phase, result, idx, look, mood, patientClass }) {
  const liquid = ["#6FD3A5", "#F2B134", "#8E7CF0", "#E5609A", "#4FB3E8"][idx % 5];
  const boomColors = ["#FFD23F", "#FF7A3D", "#E5484D", "#6FD3F2", "#9B7ED9", "#7CE07A"];
  const parts = Array.from({ length: 18 }, (_, i) => { const a = (i / 18) * Math.PI * 2; const r = 46 + (i % 3) * 22; return { dx: Math.round(Math.cos(a) * r), dy: Math.round(Math.sin(a) * r) - 14, c: boomColors[i % boomColors.length], r: 3 + (i % 3) * 1.6 }; });
  const win = phase === "result" && result;
  return (
    <svg viewBox="0 0 640 270" style={{ display: "block", width: "100%", height: "auto" }} role="img" aria-label="A chemistry lab with a scientist at a lab bench">
      <rect width="640" height="270" fill="#E8EFF5" />
      <rect y="190" width="640" height="80" fill="#C5D1DA" />
      <rect y="186" width="640" height="6" fill="#AEBDC9" />
      <g transform="translate(24 28)">
        <rect width="150" height="92" rx="6" fill="#fff" stroke="#A7B8C4" strokeWidth="3" />
        {Array.from({ length: 50 }, (_, i) => <rect key={i} x={8 + (i % 10) * 13.4} y={10 + Math.floor(i / 10) * 15} width="11" height="12.5" rx="2" fill={["#F6C5C5", "#C9E6D3", "#C7DDF2", "#F3E3B3", "#D9CBF0"][(i * 3 + Math.floor(i / 10)) % 5]} />)}
      </g>
      <rect x="200" y="100" width="190" height="6" rx="3" fill="#A58B6A" />
      {[["#4FB3E8", 212], ["#E5609A", 244], ["#F2B134", 276], ["#6FD3A5", 308], ["#9B7ED9", 340]].map(([c, x], i) => <g key={i}><rect x={x} y={72} width="20" height="28" rx="5" fill={c} opacity="0.9" /><rect x={x + 5} y={64} width="10" height="9" rx="2" fill="#5D6B78" /></g>)}
      <rect x="440" y="30" width="170" height="86" rx="6" fill="#DDEFFA" stroke="#A7B8C4" strokeWidth="4" /><path d="M525 30v86M440 73h170" stroke="#A7B8C4" strokeWidth="3" />
      <rect x="318" y="168" width="316" height="22" rx="4" fill="#5E7486" />
      <rect x="326" y="190" width="300" height="50" fill="#8CA0B0" /><path d="M476 190v50" stroke="#728A9B" strokeWidth="3" />
      <g transform="translate(350 168)">
        <ellipse cx="0" cy="0" rx="14" ry="3.5" fill="#556675" /><rect x="-3" y="-34" width="6" height="34" fill="#7C8C99" />
        <g style={{ transformBox: "fill-box", transformOrigin: "50% 100%" }} className="gm-breathe"><path d="M0 -34 q-9 -12 0 -26 q3 8 9 12 q3 8 -9 14z" fill="#FF8A1F" /><path d="M0 -36 q-4 -6 0 -14 q3 5 5 8 q1 4 -5 6z" fill="#FFE27A" /></g>
      </g>
      <g transform="translate(398 168)">
        <rect x="0" y="-34" width="64" height="34" rx="3" fill="#9FB4C4" opacity="0.6" />
        {[6, 26, 46].map((x, i) => <g key={i}><rect x={x} y="-46" width="12" height="40" rx="5" fill="#EAF6FF" stroke="#7F98AB" strokeWidth="1.5" /><rect x={x + 1.5} y={-26 + i * 3} width="9" height={20 - i * 3} rx="4" fill={["#4FB3E8", "#E5609A", "#F2B134"][i]} /></g>)}
      </g>
      <g transform="translate(520 168)">
        <path d="M-8 -52 h16 v16 l22 36 h-60 l22 -36z" fill="#EAF6FF" stroke="#7F98AB" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M-17 -20 h34 l9 18 h-52z" fill={liquid} opacity="0.9" />
        {[[-8, 0], [4, 0.5], [-1, 1], [10, 1.5]].map(([x, d], i) => <circle key={i} className="lab-bubble" style={{ animationDelay: `${d}s` }} cx={x} cy={-10} r={2.4} fill="#fff" opacity="0.85" />)}
      </g>
      <g transform="translate(588 168)"><rect x="-14" y="-34" width="28" height="34" rx="4" fill="#EAF6FF" stroke="#7F98AB" strokeWidth="2" /><rect x="-12" y="-18" width="24" height="16" rx="3" fill="#7CE07A" opacity="0.85" /></g>
      <ellipse cx="220" cy="236" rx="34" ry="6" fill="rgba(0,0,0,0.12)" />
      <g transform="translate(220 236)"><g className={patientClass} key={`${idx}-${phase === "walking" ? "w" : "x"}`}><GmPerson skin={look.skin} shirt="#FFFFFF" hair={look.hair} mood={mood} lab /></g></g>
      {win && result.ok && (
        <g key={`boom-${idx}`} transform="translate(520 128)">
          <circle className="lab-flash" r="30" fill="#FFE27A" />
          {parts.map((p, i) => <circle key={i} className="lab-p" r={p.r} fill={p.c} style={{ "--dx": `${p.dx}px`, "--dy": `${p.dy}px`, animationDelay: `${(i % 4) * 0.03}s` }} />)}
        </g>
      )}
      {win && !result.ok && (
        <g key={`smoke-${idx}`} transform="translate(520 120)">
          {[[-14, 0], [10, 0.15], [-2, 0.3], [18, 0.45]].map(([x, d], i) => <circle key={i} className="lab-smoke" cx={x} cy={0} r={13} fill="#7B8794" style={{ animationDelay: `${d}s` }} />)}
        </g>
      )}
    </svg>
  );
}

function LabGameView({ course, onBack }) {
  const reduced = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pool = course.items;
  const [screen, setScreen] = useState("menu");
  const [mode, setMode] = useState("test");
  const [queue, setQueue] = useState([]);
  const [idx, setIdx] = useState(0);
  const [lives, setLives] = useState(3);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [phase, setPhase] = useState("walking");
  const [round, setRound] = useState(null);
  const [look, setLook] = useState({ skin: GM_SKIN[0], hair: GM_HAIR[0] });
  const [chosen, setChosen] = useState(-1);
  const [result, setResult] = useState(null);
  const [review, setReview] = useState([]);
  const [rightCount, setRightCount] = useState(0);
  const [weakTick, setWeakTick] = useState(0);
  const [topics, setTopics] = useState(() => gmReadTopics(course.id));
  const [best, setBest] = useLocalState("preplist:gameBest", {});
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const it = queue[idx];
  const weakIds = useMemo(() => gmReadWeak(course.id), [course.id, weakTick, screen]);
  const bestHere = (best && best[course.id]) || 0;
  const eligible = (m) => pool.filter((x) => (m === "test" ? x.method : m === "result" ? x.result : x.act && x.why));

  function begin(i, q, m) {
    setIdx(i); setRound(chemBuildRound(m, q[i], pool)); setResult(null); setChosen(-1);
    setLook({ skin: gmPick(GM_SKIN), hair: gmPick(GM_HAIR) });
    setPhase("walking");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setPhase("ask"), reduced ? 300 : 2000);
  }
  function start(m, onlyWeak) {
    const all = eligible(m);
    const list = onlyWeak ? all : gmScoped(course, topics, all);
    const n = Math.min(GM_ROUNDS, list.length);
    let q;
    if (onlyWeak) {
      const weak = gmShuffle(list.filter((x) => weakIds.includes(x.id)));
      q = [...weak, ...gmShuffle(list.filter((x) => !weakIds.includes(x.id)))].slice(0, Math.max(Math.min(weak.length, n), Math.min(4, n)));
    } else q = gmShuffle(list).slice(0, n);
    setMode(m); setQueue(q); setLives(3); setScore(0); setStreak(0); setReview([]); setRightCount(0); setScreen("play");
    begin(0, q, m);
  }
  function markWeak(id, bad) {
    const cur = gmReadWeak(course.id);
    gmWriteWeak(course.id, bad ? (cur.includes(id) ? cur : [...cur, id]) : cur.filter((x) => x !== id));
    setWeakTick((t) => t + 1);
  }
  function answer(i) {
    if (phase !== "ask") return;
    const ok = round.options[i].ok;
    setChosen(i);
    if (ok) { setScore((s) => s + 10 + Math.min(streak, 3) * 2); setStreak((s) => s + 1); setRightCount((c) => c + 1); }
    else { setLives((l) => l - 1); setStreak(0); setReview((r) => [...r, { it, mode, picked: round.options[i].t, prompt: round.prompt, correct: round.options.find((o) => o.ok).t }]); }
    markWeak(it.id, !ok);
    setResult({ ok, points: ok ? 10 + Math.min(streak, 3) * 2 : 0 });
    setPhase("result");
  }
  function next() {
    const over = lives <= 0 || idx + 1 >= queue.length;
    setPhase("leaving");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (over) { setScreen("over"); setBest((b) => ({ ...(b || {}), [course.id]: Math.max((b && b[course.id]) || 0, score) })); }
      else begin(idx + 1, queue, mode);
    }, reduced ? 100 : 800);
  }

  const hearts = <span aria-label={`${Math.max(0, lives)} lives left`} style={{ letterSpacing: 2, color: "#E5484D", fontSize: 18 }}>{"♥".repeat(Math.max(0, lives))}<span style={{ color: "color-mix(in srgb, var(--text) 18%, transparent)" }}>{"♥".repeat(Math.max(0, 3 - Math.max(0, lives)))}</span></span>;

  if (screen === "menu" || screen === "over") {
    const weakItems = pool.filter((x) => weakIds.includes(x.id));
    return (
      <div>
        <button className="pp-btn pp-btn-ghost" style={{ padding: "6px 12px", fontSize: 12.5, marginBottom: 12 }} onClick={onBack}>← All courses</button>
        {screen === "over" && (
          <div className="pp-card pp-sec" style={{ marginBottom: 14 }}>
            <div style={{ textAlign: "center" }}>
              <div className="pp-serif" style={{ fontSize: 26, fontWeight: 700 }}>{lives <= 0 ? "The lab has been evacuated!" : "Experiments complete!"}</div>
              <div style={{ fontSize: 40, fontWeight: 800, letterSpacing: "-0.03em", margin: "6px 0" }}>{score} <span style={{ fontSize: 15, color: "var(--muted)", fontWeight: 600 }}>points</span></div>
              <div className="pp-sub" style={{ fontSize: 13 }}>{rightCount} of {queue.length} right · Best score: {Math.max(bestHere, score)}</div>
            </div>
            <div style={{ marginTop: 16 }}>
              {review.length === 0 ? <div style={{ textAlign: "center", fontWeight: 600 }}>No gaps this time. Every experiment was right!</div> : (
                <>
                  <div className="pp-eyebrow" style={{ marginBottom: 8 }}>What to revise ({review.length})</div>
                  {review.map((r, i) => (
                    <div key={`${r.it.id}-${i}`} style={{ padding: "12px 0", borderTop: i ? "1px solid var(--border)" : "none" }}>
                      <div style={{ fontWeight: 700, fontSize: 14.5 }}>{r.prompt}</div>
                      <div style={{ fontSize: 13, marginTop: 4 }}><b>You chose:</b> {r.picked}</div>
                      <div style={{ fontSize: 13, marginTop: 3 }}><b>{r.mode === "test" ? "Correct test:" : r.mode === "result" ? "Correct result:" : "Correct explanation:"}</b> {r.correct}</div>
                      <div style={{ fontSize: 13, marginTop: 3 }}><b>Why:</b> {r.it.why}</div>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
        )}
        <div className="pp-card pp-sec">
          <div className="pp-serif" style={{ fontSize: 24, fontWeight: 700 }}>Lab Rush: {course.label}</div>
          <div className="pp-sub" style={{ margin: "4px 0 14px", fontSize: 13.5 }}>You are the lab assistant. A scientist walks in with an experiment or a question. Get it right and the experiment goes off with a bang. You have 3 lives and up to {Math.min(GM_ROUNDS, pool.length)} experiments per shift.</div>
          <GameTopics course={course} selected={topics} onChange={(v) => { setTopics(v); gmWriteTopics(course.id, v); }} />
          <div className="pp-two">
            <button className="pp-card pp-deck" style={{ padding: 16 }} onClick={() => start("test")}>
              <div style={{ fontWeight: 700, fontSize: 15.5 }}>Choose the test</div>
              <div className="pp-sub" style={{ fontSize: 12.5, marginTop: 4 }}>The scientist says what they want to find out. Pick the right test or method.</div>
            </button>
            <button className="pp-card pp-deck" style={{ padding: 16 }} onClick={() => start("result")}>
              <div style={{ fontWeight: 700, fontSize: 15.5 }}>Predict the result</div>
              <div className="pp-sub" style={{ fontSize: 12.5, marginTop: 4 }}>The scientist does an experiment. Say what they will see.</div>
            </button>
            <button className="pp-card pp-deck" style={{ padding: 16 }} onClick={() => start("why")}>
              <div style={{ fontWeight: 700, fontSize: 15.5 }}>Explain why</div>
              <div className="pp-sub" style={{ fontSize: 12.5, marginTop: 4 }}>The scientist sees something happen. Pick the correct explanation.</div>
            </button>
          </div>
          {weakItems.length > 0 && (
            <div style={{ marginTop: 14, padding: 14, borderRadius: 14, background: "var(--bg)", border: "1px solid var(--border)" }}>
              <div className="pp-eyebrow">Your revision list ({weakItems.length})</div>
              <div style={{ fontSize: 13, margin: "6px 0 10px" }}>{weakItems.slice(0, 6).map((x) => x.goal || x.act).map((t, i) => <div key={i} style={{ margin: "3px 0" }}>• {t}</div>)}{weakItems.length > 6 ? <div className="pp-sub" style={{ fontSize: 12 }}>and {weakItems.length - 6} more</div> : null}</div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button className="pp-btn pp-btn-ghost" style={{ padding: "7px 14px", fontSize: 13 }} onClick={() => start("test", true)}>Practise these: tests</button>
                <button className="pp-btn pp-btn-ghost" style={{ padding: "7px 14px", fontSize: 13 }} onClick={() => start("result", true)}>Practise these: results</button>
                <button className="pp-btn pp-btn-ghost" style={{ padding: "7px 14px", fontSize: 13 }} onClick={() => { gmWriteWeak(course.id, []); setWeakTick((t) => t + 1); }}>Clear list</button>
              </div>
            </div>
          )}
          <div className="pp-sub" style={{ fontSize: 12, marginTop: 12 }}>Best score: {bestHere}. Topics: {Array.from(new Set(pool.map((x) => x.g))).join(", ")}. Always check your own notes and mark scheme too.</div>
        </div>
      </div>
    );
  }

  const mood = phase === "result" ? (result && result.ok ? "happy" : "sad") : phase === "walking" || phase === "leaving" ? "walk" : "ask";
  const patientClass = phase === "walking" ? "gm-in gm-walking" : phase === "leaving" ? "gm-out gm-walking" : phase === "result" ? (result && result.ok ? "gm-jump" : "gm-shake") : "gm-idle";
  const bubble = phase === "result" ? (result && result.ok ? "Brilliant! Stand back..." : "Oh no, that's not right...") : round ? (mode === "test" ? `I want to do this: ${round.prompt}` : mode === "result" ? `${round.prompt} What will I see?` : round.prompt) : "";
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 10, flexWrap: "wrap" }}>
        <div style={{ fontWeight: 700 }}>Experiment {Math.min(idx + 1, queue.length)} of {queue.length}</div>
        {hearts}
        <div style={{ marginLeft: "auto", fontWeight: 700 }}>Score {score}{streak > 1 ? ` · ${streak} in a row` : ""}</div>
        <button className="pp-btn pp-btn-ghost" style={{ padding: "5px 11px", fontSize: 12.5 }} onClick={() => { clearTimeout(timer.current); setScreen("menu"); }}>Quit</button>
      </div>
      <div className="pp-card" style={{ position: "relative", overflow: "hidden", padding: 0 }}>
        <LabScene phase={phase} result={result} idx={idx} look={look} mood={mood} patientClass={patientClass} />
        {phase !== "walking" && phase !== "leaving" && bubble && (
          <div className="gm-bubble" key={`${idx}-${phase}`} style={{ position: "absolute", left: "3%", top: "4%", maxWidth: "58%", background: "#fff", color: "#1d2733", borderRadius: 14, padding: "10px 14px", fontSize: 13.5, fontWeight: 600, lineHeight: 1.4, boxShadow: "0 6px 20px rgba(13,27,42,0.18)" }}>{bubble}</div>
        )}
        {phase === "result" && result && result.points > 0 && <div className="gm-float" style={{ position: "absolute", left: "44%", top: "26%", fontSize: 26, fontWeight: 800, color: "#2E9E5B" }}>+{result.points}</div>}
      </div>
      <div className="pp-card pp-sec" style={{ marginTop: 14, minHeight: 120 }}>
        {(phase === "walking" || phase === "leaving") && <div className="pp-sub">{phase === "walking" ? "A scientist is walking in…" : "Next experiment…"}</div>}
        {phase === "ask" && round && (
          <div>
            <div className="pp-eyebrow" style={{ marginBottom: 8 }}>{mode === "test" ? "Which test or method should they use?" : mode === "result" ? "What will they see?" : "Which explanation is correct?"}</div>
            <div style={{ display: "grid", gap: 8 }}>
              {round.options.map((o, i) => <button key={i} className="pp-btn pp-btn-ghost" style={{ padding: "11px 14px", textAlign: "left", fontSize: 14, fontWeight: 600, lineHeight: 1.4 }} onClick={() => answer(i)}>{o.t}</button>)}
            </div>
          </div>
        )}
        {phase === "result" && it && result && (
          <div>
            <div style={{ fontSize: 17, fontWeight: 700, color: result.ok ? "#2E9E5B" : "#C8454A" }}>{result.ok ? "Correct!" : "Not quite."}</div>
            <div style={{ margin: "8px 0", display: "grid", gap: 6 }}>
              {round.options.map((o, i) => <div key={i} style={{ padding: "8px 12px", borderRadius: 10, fontSize: 13.5, fontWeight: 600, background: o.ok ? "#DDF3E4" : "color-mix(in srgb, var(--text) 6%, transparent)", color: o.ok ? "#1F6B3C" : "var(--muted)", border: i === chosen && !o.ok ? "1.5px solid #C8454A" : "1.5px solid transparent", textDecoration: i === chosen && !o.ok ? "line-through" : "none" }}>{o.ok ? "✓ " : ""}{o.t}</div>)}
            </div>
            <div style={{ fontSize: 13.5, lineHeight: 1.55, margin: "8px 0 12px" }}><b>Why:</b> {it.why}</div>
            <button className="pp-btn pp-btn-primary" style={{ padding: "10px 22px" }} onClick={next}>{lives <= 0 || idx + 1 >= queue.length ? "See results" : "Next experiment"}</button>
          </div>
        )}
      </div>
    </div>
  );
}

function bizBuildRound(it) {
  return { prompt: `${it.scenario} ${it.q}`, options: gmShuffle([{ t: it.a, ok: true }, ...it.w.map((t) => ({ t, ok: false }))]) };
}
const BIZ_MODES = [["case", "Case studies", "The manager describes a situation. Pick the right concept or decision."], ["effect", "Cause and effect", "Something changes. Work out what happens next."], ["calc", "Do the maths", "Break-even, elasticity, multipliers and more. Pick the correct answer."]];

function BizScene({ phase, result, idx, look, mood, patientClass }) {
  const win = phase === "result" && result;
  const up = win && result.ok;
  const down = win && !result.ok;
  const coins = Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2; const r = 40 + (i % 3) * 26; return { dx: Math.round(Math.cos(a) * r), dy: Math.round(Math.sin(a) * r) - 28, d: (i % 5) * 0.04 }; });
  const line = up ? "20,92 60,80 100,86 140,60 180,66 220,34 260,16" : down ? "20,26 60,36 100,30 140,62 180,56 220,92 260,104" : "20,70 60,56 100,66 140,48 180,58 220,44 260,52";
  return (
    <svg viewBox="0 0 640 270" style={{ display: "block", width: "100%", height: "auto" }} role="img" aria-label="A boardroom with a manager and a chart on the wall">
      <defs><linearGradient id="bizSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#CFE6F7" /><stop offset="1" stopColor="#EAF4FB" /></linearGradient></defs>
      <rect width="640" height="270" fill="#EEF0F6" />
      <rect y="190" width="640" height="80" fill="#C9CFDA" /><rect y="186" width="640" height="6" fill="#B1B9C8" />
      <rect x="24" y="30" width="190" height="112" rx="6" fill="url(#bizSky)" stroke="#9AA7BA" strokeWidth="4" />
      {[[40, 70, 22, 72], [68, 54, 26, 88], [100, 80, 20, 62], [126, 44, 30, 98], [162, 66, 22, 76], [188, 84, 18, 58]].map(([x, y, w, h], i) => <rect key={i} x={x} y={y} width={w} height={h} fill={["#9FB3CC", "#8CA3C0", "#B3C3D8"][i % 3]} />)}
      <g transform="translate(300 30)">
        <rect width="300" height="130" rx="8" fill="#fff" stroke="#9AA7BA" strokeWidth="4" />
        <path d="M20 20h260M20 50h260M20 80h260M20 110h260" stroke="#E4E8F0" strokeWidth="1.5" />
        <g transform="translate(12 12)">
          <polyline key={`${idx}-${up ? "u" : down ? "d" : "n"}`} className="biz-line" points={line} fill="none" stroke={up ? "#2E9E5B" : down ? "#E5484D" : "#4F8FD9"} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        </g>
        <text x="20" y="124" fontSize="11" fill="#7C8798" fontFamily="sans-serif">Sales</text>
        {up && <path d="M262 24 l16 -14 l16 14" fill="none" stroke="#2E9E5B" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />}
        {down && <path d="M262 14 l16 14 l16 -14" fill="none" stroke="#E5484D" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />}
      </g>
      <g transform="translate(470 192)">
        <rect x="-4" y="-34" width="150" height="14" rx="4" fill="#5E6A80" /><rect x="6" y="-20" width="8" height="44" fill="#7A869A" /><rect x="126" y="-20" width="8" height="44" fill="#7A869A" />
        <rect x="24" y="-58" width="46" height="26" rx="3" fill="#2C3F57" /><rect x="28" y="-54" width="38" height="18" rx="2" fill="#6FB1E8" /><rect x="14" y="-34" width="66" height="4" rx="2" fill="#9AA7BA" />
        {[0, 1, 2].map((i) => <ellipse key={i} cx="108" cy={-38 - i * 6} rx="14" ry="4.5" fill="#F2C94C" stroke="#C99A1E" strokeWidth="1.5" />)}
      </g>
      <ellipse cx="220" cy="236" rx="34" ry="6" fill="rgba(0,0,0,0.12)" />
      <g transform="translate(220 236)"><g className={patientClass} key={`${idx}-${phase === "walking" ? "w" : "x"}`}><GmPerson skin={look.skin} shirt="#2C3F57" hair={look.hair} mood={mood} biz /></g></g>
      {up && (
        <g key={`coins-${idx}`} transform="translate(395 120)">
          <circle className="lab-flash" r="26" fill="#FFE27A" />
          {coins.map((p, i) => <g key={i} className="lab-p" style={{ "--dx": `${p.dx}px`, "--dy": `${p.dy}px`, animationDelay: `${p.d}s` }}><circle r="9" fill="#F2C94C" stroke="#C99A1E" strokeWidth="1.5" /><text y="3.5" textAnchor="middle" fontSize="10" fontWeight="700" fill="#8A6A0C" fontFamily="sans-serif">$</text></g>)}
        </g>
      )}
      {down && (
        <g key={`paper-${idx}`} transform="translate(395 110)">
          {[[-24, 0], [0, 0.1], [24, 0.2], [-10, 0.3], [14, 0.4]].map(([x, d], i) => <circle key={i} className="lab-smoke" cx={x} cy={0} r={11} fill="#fff" stroke="#B1B9C8" strokeWidth="2" style={{ animationDelay: `${d}s` }} />)}
        </g>
      )}
    </svg>
  );
}

function BizGameView({ course, onBack }) {
  const reduced = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pool = course.items;
  const [screen, setScreen] = useState("menu");
  const [mode, setMode] = useState("case");
  const [queue, setQueue] = useState([]);
  const [idx, setIdx] = useState(0);
  const [lives, setLives] = useState(3);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [phase, setPhase] = useState("walking");
  const [round, setRound] = useState(null);
  const [look, setLook] = useState({ skin: GM_SKIN[0], hair: GM_HAIR[0] });
  const [chosen, setChosen] = useState(-1);
  const [result, setResult] = useState(null);
  const [review, setReview] = useState([]);
  const [rightCount, setRightCount] = useState(0);
  const [weakTick, setWeakTick] = useState(0);
  const [topics, setTopics] = useState(() => gmReadTopics(course.id));
  const [best, setBest] = useLocalState("preplist:gameBest", {});
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const it = queue[idx];
  const weakIds = useMemo(() => gmReadWeak(course.id), [course.id, weakTick, screen]);
  const bestHere = (best && best[course.id]) || 0;
  const eligible = (m) => pool.filter((x) => x.kind === m);

  function begin(i, q) {
    setIdx(i); setRound(bizBuildRound(q[i])); setResult(null); setChosen(-1);
    setLook({ skin: gmPick(GM_SKIN), hair: gmPick(GM_HAIR) });
    setPhase("walking");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setPhase("ask"), reduced ? 300 : 1900);
  }
  function start(m, onlyWeak) {
    const all = m === "all" ? pool : eligible(m);
    let list = onlyWeak ? all : gmScoped(course, topics, all);
    const n = Math.min(GM_ROUNDS, list.length);
    let q;
    if (onlyWeak) {
      const weak = gmShuffle(all.filter((x) => weakIds.includes(x.id)));
      q = [...weak, ...gmShuffle(all.filter((x) => !weakIds.includes(x.id)))].slice(0, Math.max(Math.min(weak.length, n), Math.min(4, n)));
    } else q = gmShuffle(list).slice(0, n);
    setMode(m); setQueue(q); setLives(3); setScore(0); setStreak(0); setReview([]); setRightCount(0); setScreen("play");
    begin(0, q);
  }
  function markWeak(id, bad) {
    const cur = gmReadWeak(course.id);
    gmWriteWeak(course.id, bad ? (cur.includes(id) ? cur : [...cur, id]) : cur.filter((x) => x !== id));
    setWeakTick((t) => t + 1);
  }
  function answer(i) {
    if (phase !== "ask") return;
    const ok = round.options[i].ok;
    setChosen(i);
    const pts = 10 + Math.min(streak, 3) * 2;
    if (ok) { setScore((s) => s + pts); setStreak((s) => s + 1); setRightCount((c) => c + 1); }
    else { setLives((l) => l - 1); setStreak(0); setReview((r) => [...r, { it, picked: round.options[i].t }]); }
    markWeak(it.id, !ok);
    setResult({ ok, points: ok ? pts : 0 });
    setPhase("result");
  }
  function next() {
    const over = lives <= 0 || idx + 1 >= queue.length;
    setPhase("leaving");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (over) { setScreen("over"); setBest((b) => ({ ...(b || {}), [course.id]: Math.max((b && b[course.id]) || 0, score) })); }
      else begin(idx + 1, queue);
    }, reduced ? 100 : 800);
  }
  const hearts = <span aria-label={`${Math.max(0, lives)} lives left`} style={{ letterSpacing: 2, color: "#E5484D", fontSize: 18 }}>{"♥".repeat(Math.max(0, lives))}<span style={{ color: "color-mix(in srgb, var(--text) 18%, transparent)" }}>{"♥".repeat(Math.max(0, 3 - Math.max(0, lives)))}</span></span>;

  if (screen === "menu" || screen === "over") {
    const weakItems = pool.filter((x) => weakIds.includes(x.id));
    return (
      <div>
        <button className="pp-btn pp-btn-ghost" style={{ padding: "6px 12px", fontSize: 12.5, marginBottom: 12 }} onClick={onBack}>← All courses</button>
        {screen === "over" && (
          <div className="pp-card pp-sec" style={{ marginBottom: 14 }}>
            <div style={{ textAlign: "center" }}>
              <div className="pp-serif" style={{ fontSize: 26, fontWeight: 700 }}>{lives <= 0 ? "The company has gone bust!" : "A profitable quarter!"}</div>
              <div style={{ fontSize: 40, fontWeight: 800, letterSpacing: "-0.03em", margin: "6px 0" }}>{score} <span style={{ fontSize: 15, color: "var(--muted)", fontWeight: 600 }}>points</span></div>
              <div className="pp-sub" style={{ fontSize: 13 }}>{rightCount} of {queue.length} right · Best score: {Math.max(bestHere, score)}</div>
            </div>
            <div style={{ marginTop: 16 }}>
              {review.length === 0 ? <div style={{ textAlign: "center", fontWeight: 600 }}>No gaps this time. Every decision was right!</div> : (
                <>
                  <div className="pp-eyebrow" style={{ marginBottom: 8 }}>What to revise ({review.length})</div>
                  {review.map((r, i) => (
                    <div key={`${r.it.id}-${i}`} style={{ padding: "12px 0", borderTop: i ? "1px solid var(--border)" : "none" }}>
                      <div style={{ fontWeight: 700, fontSize: 14.5 }}>{r.it.g}</div>
                      <div style={{ fontSize: 13, marginTop: 4 }}>{r.it.scenario} <b>{r.it.q}</b></div>
                      <div style={{ fontSize: 13, marginTop: 4 }}><b>You chose:</b> {r.picked}</div>
                      <div style={{ fontSize: 13, marginTop: 3 }}><b>Correct answer:</b> {r.it.a}</div>
                      <div style={{ fontSize: 13, marginTop: 3 }}><b>Why:</b> {r.it.why}</div>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
        )}
        <div className="pp-card pp-sec">
          <div className="pp-serif" style={{ fontSize: 24, fontWeight: 700 }}>Boardroom Rush: {course.label}</div>
          <div className="pp-sub" style={{ margin: "4px 0 14px", fontSize: 13.5 }}>You are the new business adviser. A manager walks in with a real-world problem. Give the right advice and the profits roll in. You have 3 lives and up to {Math.min(GM_ROUNDS, pool.length)} decisions per shift.</div>
          <GameTopics course={course} selected={topics} onChange={(v) => { setTopics(v); gmWriteTopics(course.id, v); }} />
          <div className="pp-two">
            {BIZ_MODES.map(([k, label, sub]) => (
              <button key={k} className="pp-card pp-deck" style={{ padding: 16 }} onClick={() => start(k)} disabled={eligible(k).length === 0}>
                <div style={{ fontWeight: 700, fontSize: 15.5 }}>{label}</div>
                <div className="pp-sub" style={{ fontSize: 12.5, marginTop: 4 }}>{sub}</div>
              </button>
            ))}
            <button className="pp-card pp-deck" style={{ padding: 16 }} onClick={() => start("all")}>
              <div style={{ fontWeight: 700, fontSize: 15.5 }}>Mixed</div>
              <div className="pp-sub" style={{ fontSize: 12.5, marginTop: 4 }}>A bit of everything, like a real exam.</div>
            </button>
          </div>
          {weakItems.length > 0 && (
            <div style={{ marginTop: 14, padding: 14, borderRadius: 14, background: "var(--bg)", border: "1px solid var(--border)" }}>
              <div className="pp-eyebrow">Your revision list ({weakItems.length})</div>
              <div style={{ fontSize: 13, margin: "6px 0 10px" }}>{weakItems.slice(0, 6).map((x, i) => <div key={i} style={{ margin: "3px 0" }}>• {x.q}</div>)}{weakItems.length > 6 ? <div className="pp-sub" style={{ fontSize: 12 }}>and {weakItems.length - 6} more</div> : null}</div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button className="pp-btn pp-btn-ghost" style={{ padding: "7px 14px", fontSize: 13 }} onClick={() => start("all", true)}>Practise these</button>
                <button className="pp-btn pp-btn-ghost" style={{ padding: "7px 14px", fontSize: 13 }} onClick={() => { gmWriteWeak(course.id, []); setWeakTick((t) => t + 1); }}>Clear list</button>
              </div>
            </div>
          )}
          <div className="pp-sub" style={{ fontSize: 12, marginTop: 12 }}>Best score: {bestHere}. Always check your own notes and mark scheme too.</div>
        </div>
      </div>
    );
  }

  const mood = phase === "result" ? (result && result.ok ? "happy" : "sad") : phase === "walking" || phase === "leaving" ? "walk" : "ask";
  const patientClass = phase === "walking" ? "gm-in gm-walking" : phase === "leaving" ? "gm-out gm-walking" : phase === "result" ? (result && result.ok ? "gm-jump" : "gm-shake") : "gm-idle";
  const bubble = phase === "result" ? (result && result.ok ? "Excellent advice! The numbers are looking great." : "Hmm... that won't work. The numbers are dropping.") : round ? round.prompt : "";
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 10, flexWrap: "wrap" }}>
        <div style={{ fontWeight: 700 }}>Decision {Math.min(idx + 1, queue.length)} of {queue.length}</div>
        {hearts}
        <div style={{ marginLeft: "auto", fontWeight: 700 }}>Score {score}{streak > 1 ? ` · ${streak} in a row` : ""}</div>
        <button className="pp-btn pp-btn-ghost" style={{ padding: "5px 11px", fontSize: 12.5 }} onClick={() => { clearTimeout(timer.current); setScreen("menu"); }}>Quit</button>
      </div>
      <div className="pp-card" style={{ position: "relative", overflow: "hidden", padding: 0 }}>
        <BizScene phase={phase} result={result} idx={idx} look={look} mood={mood} patientClass={patientClass} />
        {phase === "result" && result && result.points > 0 && <div className="gm-float" style={{ position: "absolute", left: "58%", top: "20%", fontSize: 26, fontWeight: 800, color: "#2E9E5B" }}>+{result.points}</div>}
      </div>
      <div className="pp-card pp-sec" style={{ marginTop: 14, minHeight: 120 }}>
        {(phase === "walking" || phase === "leaving") && <div className="pp-sub">{phase === "walking" ? "A manager is walking in…" : "Next decision…"}</div>}
        {phase === "ask" && round && (
          <div>
            <div style={{ fontSize: 14.5, lineHeight: 1.55, marginBottom: 12 }}><div className="pp-eyebrow" style={{ marginBottom: 6 }}>{it.g}</div>{it.scenario}<div style={{ fontWeight: 700, marginTop: 6 }}>{it.q}</div></div>
            <div style={{ display: "grid", gap: 8 }}>
              {round.options.map((o, i) => <button key={i} className="pp-btn pp-btn-ghost" style={{ padding: "11px 14px", textAlign: "left", fontSize: 14, fontWeight: 600, lineHeight: 1.4 }} onClick={() => answer(i)}>{o.t}</button>)}
            </div>
          </div>
        )}
        {phase === "result" && it && result && (
          <div>
            <div style={{ fontSize: 17, fontWeight: 700, color: result.ok ? "#2E9E5B" : "#C8454A" }}>{result.ok ? "Correct!" : "Not quite."}</div>
            <div style={{ margin: "8px 0", display: "grid", gap: 6 }}>
              {round.options.map((o, i) => <div key={i} style={{ padding: "8px 12px", borderRadius: 10, fontSize: 13.5, fontWeight: 600, background: o.ok ? "#DDF3E4" : "color-mix(in srgb, var(--text) 6%, transparent)", color: o.ok ? "#1F6B3C" : "var(--muted)", border: i === chosen && !o.ok ? "1.5px solid #C8454A" : "1.5px solid transparent", textDecoration: i === chosen && !o.ok ? "line-through" : "none" }}>{o.ok ? "✓ " : ""}{o.t}</div>)}
            </div>
            <div style={{ fontSize: 13.5, lineHeight: 1.55, margin: "8px 0 12px" }}><b>Why:</b> {it.why}</div>
            <button className="pp-btn pp-btn-primary" style={{ padding: "10px 22px" }} onClick={next}>{lives <= 0 || idx + 1 >= queue.length ? "See results" : "Next decision"}</button>
          </div>
        )}
      </div>
    </div>
  );
}

const HOME_TILES = [
  { id: "notes", label: "Notes", sub: "Read and save class notes", icon: BookOpen },
  { id: "videos", label: "Videos", sub: "Watch lessons and walkthroughs", icon: VideoIcon },
  { id: "files", label: "Files", sub: "Worksheets, books and PDFs", icon: Folder },
  { id: "papers", label: "Past Papers", sub: "Find papers and mark schemes", icon: FileText },
  { id: "flashcards", label: "Study Hub", sub: "Flashcards and study techniques", icon: Star },
  { id: "tools", label: "Tracker", sub: "Streak, grades and exam countdowns", icon: Clock },
  { id: "survey", label: "Survey", sub: "Tell us how to make this better", icon: ListChecks },
  { id: "game", label: "Game Mode", sub: "Biology, chemistry, business and economics games", icon: Sparkles },
  { id: "contact", label: "Contact", sub: "Get in touch with us", icon: Mail }
];
const HOME_ADMIN_TILES = [
  { id: "survey-inbox", label: "Survey Inbox", sub: "Answers and suggestions", icon: MessageSquare },
  { id: "visitors", label: "Visitors", sub: "Who is using the site", icon: Users }
];

function Flame({ size = 56, on = true }) {
  return (
    <svg className={on ? "pp-flame" : ""} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={on ? undefined : { opacity: 0.45 }}>
      <defs>
        <linearGradient id="ppFlameOuter" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#FF3B2F" /><stop offset="0.55" stopColor="#FF8A1F" /><stop offset="1" stopColor="#FFC83D" />
        </linearGradient>
        <linearGradient id="ppFlameInner" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#FF9A1F" /><stop offset="1" stopColor="#FFF2A8" />
        </linearGradient>
      </defs>
      <path d="M12 1.5c.3 3.2 1.4 4.6 3 6.4 1.9 2.1 3.9 4.2 3.9 7.6a6.9 6.9 0 0 1-13.8 0c0-2.4 1-4.2 2.4-5.6.3 1.3.9 2.2 1.8 2.8C9 9 10.2 4.6 12 1.5z" fill={on ? "url(#ppFlameOuter)" : "none"} stroke={on ? "none" : "currentColor"} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M12 12.2c.2 1.5 1.1 2.1 1.9 3.1.7.9 1.2 1.7 1.2 2.7a3.1 3.1 0 0 1-6.2 0c0-1.2.6-2.1 1.3-2.9.3.6.6.9 1 1.1.1-1.3.4-2.6.8-4z" fill={on ? "url(#ppFlameInner)" : "none"} stroke={on ? "none" : "currentColor"} strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}

function HomeStreak({ onOpen }) {
  const [days, setDays] = useState(() => readLocal("preplist:studyDays", []));
  useEffect(() => {
    const h = () => setDays(readLocal("preplist:studyDays", []));
    window.addEventListener("pp-studied", h);
    return () => window.removeEventListener("pp-studied", h);
  }, []);
  const set = new Set(days);
  const streak = computeStreak(days);
  const today = dayKey(new Date());
  const doneToday = set.has(today);
  const week = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (6 - i)); return { k: dayKey(d), l: "SMTWTFS"[d.getDay()], on: set.has(dayKey(d)) }; });
  const msg = streak === 0 ? "Open a note, video or file to start your streak."
    : doneToday ? (streak >= 7 ? "You're on fire. Keep going!" : "Nice work. You studied today.")
    : "Study today to keep your streak alive!";
  return (
    <button className={`pp-card pp-streak ${streak > 0 ? "hot" : ""}`} onClick={onOpen} aria-label={`Study streak: ${streak} day${streak === 1 ? "" : "s"}. Open the tracker`}>
      <Flame size={58} on={streak > 0} />
      <span style={{ flex: "1 1 150px", minWidth: 0 }}>
        <span className="pp-eyebrow" style={{ display: "block" }}>Study streak</span>
        <span style={{ display: "block", fontSize: 30, fontWeight: 800, lineHeight: 1.1, letterSpacing: "-0.03em", margin: "2px 0" }}>
          {streak} <span style={{ fontSize: 16, fontWeight: 700, color: "var(--muted)", letterSpacing: 0 }}>day{streak === 1 ? "" : "s"}</span>
        </span>
        <span className="pp-sub" style={{ display: "block", fontSize: 13 }}>{msg}</span>
      </span>
      <span style={{ display: "flex", gap: 5, flexShrink: 0, marginLeft: "auto" }} aria-hidden="true">
        {week.map((w) => (
          <span key={w.k} style={{ textAlign: "center" }}>
            <span style={{ display: "block", width: 20, height: 28, borderRadius: 7, background: w.on ? "linear-gradient(180deg, #FFB43D, #FF5A2F)" : "color-mix(in srgb, var(--text) 8%, transparent)" }} />
            <span className="pp-sub" style={{ display: "block", fontSize: 10, marginTop: 3 }}>{w.l}</span>
          </span>
        ))}
      </span>
    </button>
  );
}

const RECENT_KINDS = [["notes", "note", "notes", BookOpen, "Note"], ["videos", "video", "videos", VideoIcon, "Video"], ["libraryFiles", "file", "files", Folder, "File"]];
function ago(ts) {
  const m = Math.floor((Date.now() - ts) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.floor(h / 24);
  return d < 30 ? `${d} day${d === 1 ? "" : "s"} ago` : new Date(ts).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}
// Shows the newest uploads for the signed-in grade. It reads only the latest few documents of each kind and keeps the
// result for 10 minutes, so opening Home does not use many database reads.
function HomeUpdates({ user, onJump }) {
  const [items, setItems] = useState(null);
  const [seen, setSeen] = useState(() => { const v = readLocal("preplist:notifSeen", 0); return typeof v === "number" && v > 0 ? v : Date.now() - 7 * 86400000; });
  const [all, setAll] = useState(false);
  useEffect(() => {
    let dead = false;
    const cached = (() => { try { const c = JSON.parse(sessionStorage.getItem("preplist:recentCache") || "null"); return c && Date.now() - c.t < 600000 ? c.items : null; } catch { return null; } })();
    if (cached) { setItems(cached); return; }
    if (!db) { setItems([]); return; }
    Promise.all(RECENT_KINDS.map(([coll, kind]) => db.collection(coll).orderBy("createdAt", "desc").limit(15).get().then((snap) => snap.docs.map((d) => ({ kind, id: d.id, ...d.data() }))).catch(() => [])))
      .then((lists) => {
        const flat = lists.flat().filter((x) => x.createdAt && x.title).map((x) => ({ kind: x.kind, id: x.id, title: x.title, subject: x.subject || "", grade: x.grade || "", academicYear: x.academicYear || "", createdAt: x.createdAt }));
        try { sessionStorage.setItem("preplist:recentCache", JSON.stringify({ t: Date.now(), items: flat })); } catch { /* optional */ }
        if (!dead) setItems(flat);
      });
    return () => { dead = true; };
  }, []);
  const mine = useMemo(() => (items || []).filter((x) => !user.grade || !x.grade || x.grade === user.grade || x.grade === ALL_GRADES).filter((x) => Date.now() - x.createdAt < 7 * 86400000).sort((a, b) => b.createdAt - a.createdAt), [items, user.grade]);
  const fresh = mine.filter((x) => x.createdAt > seen).length;
  const shown = all ? mine.slice(0, 20) : mine.slice(0, 5);
  function markRead() { const t = Date.now(); setSeen(t); try { localStorage.setItem("preplist:notifSeen", JSON.stringify(t)); } catch { /* optional */ } }
  return (
    <div className="pp-card pp-sec" style={{ marginBottom: 20 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div className="pp-eyebrow">What's new{user.grade ? ` for ${gradeLabel(user.grade)}` : ""}</div>
        {fresh > 0 && <span style={{ background: "var(--accent)", color: "var(--accent-fg)", borderRadius: 999, padding: "1px 9px", fontSize: 11.5, fontWeight: 700 }}>{fresh} new</span>}
        {fresh > 0 && <button className="pp-btn pp-btn-ghost" style={{ marginLeft: "auto", padding: "4px 10px", fontSize: 12 }} onClick={markRead}>Mark all as read</button>}
      </div>
      {items === null ? <div className="pp-sub" style={{ marginTop: 10 }}>Checking for new uploads…</div> : mine.length === 0 ? (
        <div className="pp-sub" style={{ marginTop: 10, fontSize: 13 }}>Nothing new in the last 7 days. New notes, videos and files for your grade will show up here.</div>
      ) : (
        <div style={{ marginTop: 8 }}>
          {shown.map((x, i) => {
            const [, , tab, Ic, label] = RECENT_KINDS.find((k) => k[1] === x.kind);
            const isNew = x.createdAt > seen;
            const today = Date.now() - x.createdAt < 86400000;
            return (
              <button key={`${x.kind}-${x.id}`} onClick={() => onJump(tab, `${x.kind}-${x.id}`)} style={{ appearance: "none", WebkitAppearance: "none", background: "none", border: 0, borderTop: i ? "1px solid var(--border)" : "none", color: "inherit", font: "inherit", textAlign: "left", cursor: "pointer", display: "flex", alignItems: "center", gap: 12, width: "100%", padding: today ? "10px 10px" : "10px 0", borderRadius: today ? 12 : 0, background: today ? "color-mix(in srgb, var(--accent) 11%, transparent)" : "none" }}>
                <span className="pp-tile-ic" style={{ width: 34, height: 34, borderRadius: 10, flexShrink: 0 }}><Ic size={16} /></span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 14, fontWeight: isNew ? 700 : 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{x.title}</span>
                  <span className="pp-sub" style={{ display: "block", fontSize: 12 }}>{label}{x.subject ? ` · ${x.subject}` : ""}{!user.grade && x.grade ? ` · ${gradeLabel(x.grade)}` : ""} · {today ? <b style={{ color: "var(--accent)" }}>{ago(x.createdAt)}</b> : ago(x.createdAt)}</span>
                </span>
                {isNew && <span aria-label="New" style={{ width: 9, height: 9, borderRadius: 99, background: "var(--accent)", flexShrink: 0 }} />}
              </button>
            );
          })}
          {mine.length > 5 && <button className="pp-btn pp-btn-ghost" style={{ marginTop: 6, padding: "6px 12px", fontSize: 12.5 }} onClick={() => setAll((a) => !a)}>{all ? "Show less" : `Show more (${Math.min(mine.length, 20) - 5})`}</button>}
        </div>
      )}
    </div>
  );
}

function HomeView({ isAdmin, onGo, user, onJump }) {
  const tiles = isAdmin ? [...HOME_TILES, ...HOME_ADMIN_TILES] : HOME_TILES;
  return (
    <div>
      <div style={{ textAlign: "center", maxWidth: 560, margin: "6px auto 28px" }}>
        <BookLogo size={56} style={{ margin: "0 auto 10px" }} />
        <div className="pp-serif" style={{ fontSize: 30, fontWeight: 700, lineHeight: 1.15 }}>What do you want to study today?</div>
        <div className="pp-sub" style={{ marginTop: 8, fontSize: 14 }}>Free study resources for grades 7 to 12. Pick a section to start.</div>
      </div>
      <HomeStreak onOpen={() => onGo("tools")} />
      <HomeUpdates user={user} onJump={onJump} />
      <div className="pp-home-grid">
        {tiles.map((t) => (
          <button key={t.id} className="pp-card pp-tile" onClick={() => onGo(t.id)}>
            <span className="pp-tile-ic"><t.icon size={20} /></span>
            <span>
              <span style={{ display: "block", fontSize: 15.5, fontWeight: 700, letterSpacing: "-0.01em" }}>{t.label}</span>
              <span className="pp-sub" style={{ display: "block", fontSize: 12.5, marginTop: 3 }}>{t.sub}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

const TABS = [
  { id: "home", label: "Home", icon: LayoutGrid },
  { id: "notes", label: "Notes", icon: BookOpen },
  { id: "videos", label: "Videos", icon: VideoIcon },
  { id: "files", label: "Files", icon: Folder },
  { id: "papers", label: "Past Papers", icon: FileText },
  { id: "flashcards", label: "Study Hub", icon: Star },
  { id: "tools", label: "Tracker", icon: Clock },
  { id: "saved", label: "Saved", icon: Bookmark },
  { id: "game", label: "Game Mode", icon: Sparkles },
  { id: "survey", label: "Survey", icon: ListChecks },
  { id: "contact", label: "Contact", icon: Mail },
  { id: "survey-inbox", label: "Survey Inbox", icon: MessageSquare, adminOnly: true },
  { id: "visitors", label: "Visitors", icon: Users, adminOnly: true }
];

function MainApp({ user, onChangeGrade, onSwitchRole, theme, setTheme }) {
  // Only subscribe to a collection once a tab that needs it is opened — keeps
  // the number of database reads per visitor (and the free-plan quota) low.
  const [wanted, setWanted] = useState(() => new Set());
  const want = useCallback((...names) => setWanted((prev) => (names.every((n) => prev.has(n)) ? prev : new Set([...prev, ...names]))), []);
  const [notes, notesReady] = useCollection("notes", undefined, wanted.has("notes"));
  const [videos, videosReady] = useCollection("videos", undefined, wanted.has("videos"));
  const [libraryFiles, libraryFilesReady] = useCollection("libraryFiles", undefined, wanted.has("files"));
  const [feedbackList] = useCollection("feedback", undefined, wanted.has("feedback"));
  const [flashDecks, flashDecksReady] = useCollection("flashDecks", undefined, wanted.has("flashcards"));
  const [surveyResponses, surveyResponsesReady] = useCollection("surveyResponses", { orderBy: "updatedAt" }, wanted.has("surveyResponses"));
  const [surveySuggestions, surveySuggestionsReady] = useCollection("suggestions", { orderBy: "createdAt" }, wanted.has("suggestions"));

  // Each tab gets a browser history entry, so the phone's Back gesture returns to the previous tab instead of leaving the site.
  const [tab, setTabRaw] = useState("home");
  const tabRef = useRef(tab);
  const setTab = useCallback((t) => {
    if (t === tabRef.current) return;
    tabRef.current = t;
    try { window.history.pushState({ ppTab: t }, ""); } catch { /* optional */ }
    setTabRaw(t);
  }, []);
  useEffect(() => {
    try { window.history.replaceState({ ppTab: tabRef.current }, ""); } catch { /* optional */ }
    const onPop = (e) => { const t = (e.state && e.state.ppTab) || "home"; tabRef.current = t; setTabRaw(t); };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  usePresenceHeartbeat(user.grade);
  useUsageTracker(tab, user.grade);
  // The tab bar scrolls sideways on narrow screens; fade its right edge while more tabs are hidden.
  const navRef = useRef(null);
  const [navMore, setNavMore] = useState(false);
  const checkNavMore = useCallback(() => { const n = navRef.current; if (n) setNavMore(n.scrollWidth - n.scrollLeft - n.clientWidth > 6); }, []);
  useEffect(() => { checkNavMore(); window.addEventListener("resize", checkNavMore); return () => window.removeEventListener("resize", checkNavMore); }, [checkNavMore, user.role, tab]);
  const [showSearch, setShowSearch] = useState(false);
  const [showGrade, setShowGrade] = useState(false);
  const notesShown = useMemo(() => (user.grade ? notes.filter((n) => n.grade === user.grade) : notes), [notes, user.grade]);
  const videosShown = useMemo(() => (user.grade ? videos.filter((v) => v.grade === user.grade) : videos), [videos, user.grade]);
  const filesShown = useMemo(() => (user.grade ? libraryFiles.filter((f) => !f.grade || f.grade === user.grade || f.grade === ALL_GRADES) : libraryFiles), [libraryFiles, user.grade]);
  const TAB_NEEDS = { home: [], game: [], notes: ["notes"], videos: ["videos"], files: ["files"], papers: [], saved: ["notes", "videos", "files"], tools: [], flashcards: ["flashcards"], survey: [], contact: [], visitors: [], "survey-inbox": ["surveyResponses", "suggestions"] };
  useEffect(() => { want(...(TAB_NEEDS[tab] || [])); if (tab === "contact" && user.role === "admin") want("feedback"); }, [tab, want]);
  useEffect(() => { if (showSearch) want("notes", "videos", "files"); }, [showSearch, want]);
  const [toast, setToast] = useState(null);
  const notify = useCallback((t) => setToast(t), []);
  // Shows a gentle "working on it" message that turns into a result when the write lands.
  const track = useCallback((promise, working, done) => {
    notify({ kind: "info", sticky: true, text: working });
    return Promise.resolve(promise).then(() => notify({ kind: "ok", text: done })).catch((e) => notify({ kind: "error", text: friendlyDbError(e) }));
  }, [notify]);
  useEffect(() => {
    if (!toast || toast.sticky) return;
    const t = setTimeout(() => setToast(null), toast.action ? 10000 : 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const [lastNoteId, setLastNoteId] = useLocalState("preplist:lastNote", null);
  const [lastVideoId, setLastVideoId] = useLocalState("preplist:lastVideo", null);
  const [lastFileId, setLastFileId] = useLocalState("preplist:lastFile", null);
  const [savedNoteIds, setSavedNoteIds] = useLocalState("preplist:savedNotes", []);
  const [savedVideoIds, setSavedVideoIds] = useLocalState("preplist:savedVideos", []);
  const [savedFileIds, setSavedFileIds] = useLocalState("preplist:savedFiles", []);
  const toggleSaved = (setList) => (id) => setList((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const onToggleSavedNote = useCallback(toggleSaved(setSavedNoteIds), [setSavedNoteIds]);
  const onToggleSavedVideo = useCallback(toggleSaved(setSavedVideoIds), [setSavedVideoIds]);
  const onToggleSavedFile = useCallback(toggleSaved(setSavedFileIds), [setSavedFileIds]);

  const [pendingScroll, setPendingScroll] = useState(null);
  useEffect(() => {
    if (!pendingScroll || pendingScroll.tab !== tab) return;
    const t = setTimeout(() => {
      document.getElementById(pendingScroll.elId)?.scrollIntoView({ behavior: "smooth", block: "center" });
      setPendingScroll(null);
    }, 80);
    return () => clearTimeout(t);
  }, [tab, pendingScroll]);
  const jumpTo = useCallback((tabId, elId) => { setTab(tabId); setPendingScroll({ tab: tabId, elId }); }, []);

  async function addNote(payload, onProgress) {
    try {
      let doc = { ...payload };
      if (payload.type === "image") {
        let done = 0;
        const total = payload.content.length;
        const [fileIds, thumb] = await Promise.all([Promise.all(payload.content.map((d) => saveFile(d).then((id) => { done++; if (onProgress) onProgress(done, total); return id; }))), makeThumb(payload.content[0])]);
        doc = { ...payload, fileId: fileIds[0], fileIds }; delete doc.content;
        if (thumb) doc.thumb = thumb;
      }
      const uploads = pendingUploads.splice(0);
      track(Promise.all([...uploads, db.collection("notes").add({ ...doc, authorRole: user.role, createdAt: Date.now() })]),
        "Sending your note out… it's already on your screen, just keep this tab open a little longer.", "Note published.");
      return true;
    }
    catch (e) { notify({ kind: "error", text: friendlyDbError(e) }); return false; }
  }
  async function updateItem(coll, id, patch) {
    track(db.collection(coll).doc(id).update(patch), "Saving your changes…", "Changes saved.");
    return true;
  }
  async function editNote(note, v) {
    try {
      const patch = { title: v.title, subject: v.subject, grade: v.grade, academicYear: v.academicYear || "", description: v.description };
      let removedIds = [];
      if (note.type === "text") patch.content = v.text;
      else {
        const keptIds = [];
        for (const x of v.existing) keptIds.push(x.id || await saveFile(x.inline));
        const newIds = await Promise.all(v.added.map((d) => saveFile(d)));
        const finalIds = [...keptIds, ...newIds];
        if (!finalIds.length) { notify({ kind: "error", text: "A photo note needs at least one photo." }); return false; }
        patch.fileIds = finalIds; patch.fileId = finalIds[0];
        if (note.content) patch.content = firebase.firestore.FieldValue.delete();
        const oldIds = noteFileIds(note);
        removedIds = oldIds.filter((id) => !finalIds.includes(id));
        if (finalIds[0] !== oldIds[0] || !note.thumb) {
          const firstSrc = (v.existing[0] && v.existing[0].inline) || fileCache.get(finalIds[0]) || (!v.existing.length ? v.added[0] : null);
          const thumb = firstSrc ? await makeThumb(firstSrc) : null;
          if (thumb) patch.thumb = thumb;
        }
      }
      await db.collection("notes").doc(note.id).update(patch);
      removedIds.forEach((id) => { fileCache.delete(id); db.collection("files").doc(id).delete().catch(() => {}); });
      notify({ kind: "ok", text: "Changes saved." });
      return true;
    } catch (e) { notify({ kind: "error", text: friendlyDbError(e) }); return false; }
  }
  async function addVideo(payload) {
    track(db.collection("videos").add({ ...payload, addedByRole: user.role, createdAt: Date.now() }), "Adding your video, almost there…", "Video added.");
    return true;
  }
  async function addLibraryFile(payload, onProgress) {
    let fileId = null;
    let chunkCount = 0;
    const writtenIndexes = [];
    try {
      const file = payload.file;
      if (!file) return false;
      if (!file.size) { notify({ kind: "error", text: "That file is empty — pick another one." }); return false; }
      if (file.size > MAX_LIBRARY_FILE_BYTES) {
        notify({ kind: "error", text: `That file is too large — the limit is ${formatBytes(MAX_LIBRARY_FILE_BYTES)}.` });
        return false;
      }
      const ref = db.collection("libraryFiles").doc();
      fileId = ref.id;
      chunkCount = Math.max(1, Math.ceil(file.size / LIBRARY_CHUNK_BYTES));
      for (let start = 0; start < chunkCount; start += 6) {
        const end = Math.min(start + 6, chunkCount);
        const batch = db.batch();
        for (let i = start; i < end; i++) {
          const from = i * LIBRARY_CHUNK_BYTES;
          const chunk = file.slice(from, Math.min(from + LIBRARY_CHUNK_BYTES, file.size));
          const data = await readBlobChunkBase64(chunk);
          batch.set(db.collection("libraryFileChunks").doc(libraryChunkId(fileId, i)), { fileId, index: i, data, createdAt: Date.now() });
          writtenIndexes.push(i);
        }
        await batch.commit();
        if (onProgress) onProgress(Math.round((end / chunkCount) * 100));
      }
      await ref.set({
        title: payload.title,
        subject: payload.subject,
        grade: payload.grade,
        academicYear: payload.academicYear || "",
        description: payload.description || "",
        fileName: file.name,
        mimeType: guessMimeType(file),
        size: file.size,
        chunkCount,
        addedByRole: user.role,
        createdAt: Date.now()
      });
      notify({ kind: "ok", text: "File uploaded." });
      return true;
    } catch (e) {
      if (fileId) {
        try {
          for (let i = 0; i < writtenIndexes.length; i += 400) {
            const batch = db.batch();
            writtenIndexes.slice(i, i + 400).forEach((idx) => batch.delete(db.collection("libraryFileChunks").doc(libraryChunkId(fileId, idx))));
            await batch.commit().catch(() => {});
          }
        } catch { /* best-effort cleanup */ }
      }
      notify({ kind: "error", text: friendlyDbError(e) });
      return false;
    }
  }
  async function downloadLibraryFile(file) {
    try {
      const blob = await fetchLibraryFileBlob(file);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = file.fileName || "file";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch {
      notify({ kind: "error", text: "Couldn't download that file — check your connection and try again." });
    }
  }
  async function deleteLibraryFile(file) {
    try {
      const { id, ...data } = file;
      await db.collection("libraryFiles").doc(id).delete();
      const chunkCount = Math.min(100, Math.max(1, Number(file.chunkCount) || 1));
      function purgeChunks() {
        libraryBlobCache.delete(id);
        for (let i = 0; i < chunkCount; i += 400) {
          const batch = db.batch();
          for (let j = i; j < Math.min(i + 400, chunkCount); j++) batch.delete(db.collection("libraryFileChunks").doc(libraryChunkId(id, j)));
          batch.commit().catch(() => {});
        }
      }
      const timer = setTimeout(purgeChunks, 12000);
      notify({
        kind: "ok", text: `Deleted "${file.title}".`,
        action: {
          label: "Undo",
          onClick: async () => {
            clearTimeout(timer);
            try {
              await db.collection("libraryFiles").doc(id).set(data);
              notify({ kind: "ok", text: `Restored "${file.title}".` });
            } catch (e) {
              purgeChunks();
              notify({ kind: "error", text: friendlyDbError(e) });
            }
          }
        }
      });
    } catch (e) { notify({ kind: "error", text: friendlyDbError(e) }); }
  }
  // Deletes documents but keeps a copy for ~10 seconds so "Undo" can put them back.
  async function deleteWithUndo(coll, items, label, fileIds = []) {
    if (!items.length) return;
    try {
      for (let i = 0; i < items.length; i += 400) {
        const batch = db.batch();
        items.slice(i, i + 400).forEach((it) => batch.delete(db.collection(coll).doc(it.id)));
        await batch.commit();
      }
      const timer = setTimeout(() => fileIds.forEach((fid) => db.collection("files").doc(fid).delete().catch(() => {})), 12000);
      notify({
        kind: "ok", text: `Deleted ${label}.`,
        action: {
          label: "Undo",
          onClick: async () => {
            clearTimeout(timer);
            try {
              for (let i = 0; i < items.length; i += 400) {
                const batch = db.batch();
                items.slice(i, i + 400).forEach((it) => { const { id, ...data } = it; batch.set(db.collection(coll).doc(id), data); });
                await batch.commit();
              }
              notify({ kind: "ok", text: `Restored ${label}.` });
            } catch (e) { notify({ kind: "error", text: friendlyDbError(e) }); }
          }
        }
      });
    } catch (e) { notify({ kind: "error", text: friendlyDbError(e) }); }
  }
  const deleteNote = (n) => deleteWithUndo("notes", [n], `"${n.title}"`, noteFileIds(n));
  const deleteVideo = (v) => deleteWithUndo("videos", [v], `"${v.title}"`);

  const READY = { notes: notesReady, videos: videosReady, files: libraryFilesReady, flashcards: flashDecksReady, surveyResponses: surveyResponsesReady, suggestions: surveySuggestionsReady };
  const dataReady = (TAB_NEEDS[tab] || []).every((n) => READY[n]);
  const visibleTabs = TABS.filter((t) => !t.adminOnly || user.role === "admin");

  return (
    <ToastContext.Provider value={notify}>
      <div className="pp-root" data-theme={theme} style={{ minHeight: "100dvh" }}>
        <GlobalStyle />
        <header style={{ borderBottom: "1px solid var(--border)", position: "sticky", top: 0, background: "color-mix(in srgb, var(--bg) 82%, transparent)", backdropFilter: "saturate(1.4) blur(14px)", WebkitBackdropFilter: "saturate(1.4) blur(14px)", zIndex: 40 }}>
          <div className="pp-header-row" style={{ maxWidth: 1040, margin: "0 auto", padding: "14px 20px", display: "flex", alignItems: "center", gap: 12 }}>
            <div className="pp-serif pp-header-title" role="button" tabIndex={0} title="Home" onClick={() => setTab("home")} onKeyDown={(e) => { if (e.key === "Enter") setTab("home"); }} style={{ fontSize: 19, fontWeight: 700, display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}><BookLogo size={26} /> PrepList Pro</div>
            <div style={{ flex: 1 }} />
            <button className="pp-btn pp-btn-ghost" style={{ padding: 8, borderRadius: 999 }} onClick={() => setShowSearch(true)} aria-label="Search everything"><Search size={16} /></button>
            <button className="pp-btn pp-btn-ghost" style={{ padding: 8, borderRadius: 999 }} onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-label="Toggle dark mode">{theme === "light" ? <Moon size={16} /> : <Sun size={16} />}</button>
            {user.grade && <button className="pp-btn pp-btn-ghost" style={{ padding: "6px 11px", fontSize: 13, fontWeight: 600, whiteSpace: "nowrap" }} onClick={() => setShowGrade(true)} title="Change your grade" aria-label={`${gradeLabel(user.grade)}. Change grade`}>{gradeLabel(user.grade)} ▾</button>}
            <button className="pp-btn pp-btn-ghost pp-role-pill" style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 10px 5px 5px" }} onClick={onSwitchRole} title="Switch role">
              <RoleBadge role={user.role} size={26} />
              <span style={{ fontSize: 13, fontWeight: 600 }}>{roleLabel(user.role)}</span>
              <LogOut size={13} style={{ color: "var(--muted)" }} />
            </button>
          </div>
          {tab !== "home" && <nav ref={navRef} onScroll={checkNavMore} className={`pp-scrollbar${navMore ? " pp-nav-more" : ""}${user.role === "admin" ? " pp-nav-admin" : ""}`} style={{ maxWidth: 1040, margin: "0 auto", padding: `0 ${user.role === "admin" ? 12 : 20}px 12px`, display: "flex", gap: user.role === "admin" ? 3 : 12, overflowX: "auto" }}>
            {visibleTabs.map((t) => (
              <div key={t.id} className={`pp-tab ${tab === t.id ? "active" : ""}`} style={{ padding: "10px 2px", fontSize: 14, display: "flex", alignItems: "center", gap: 6 }} onClick={() => setTab(t.id)}>
                <t.icon size={14} /> {t.label}
              </div>
            ))}
          </nav>}
        </header>

        <main style={{ maxWidth: 1040, margin: "0 auto", padding: "26px 20px 90px" }}>
          {!dataReady ? <Loading label="Loading…" /> : (
            <>
              {tab === "home" && <HomeView isAdmin={user.role === "admin"} onGo={setTab} user={user} onJump={jumpTo} />}
              {tab === "notes" && <NotesView notes={notesShown} user={user} onAddNote={addNote} onDeleteNote={deleteNote} onEditNote={editNote} lastNoteId={lastNoteId} setLastNoteId={setLastNoteId} savedNoteIds={savedNoteIds} onToggleSavedNote={onToggleSavedNote} />}
              {tab === "videos" && <VideosView videos={videosShown} user={user} onAddVideo={addVideo} onDeleteVideo={deleteVideo} onEditVideo={(v, patch) => updateItem("videos", v.id, patch)} lastVideoId={lastVideoId} setLastVideoId={setLastVideoId} savedVideoIds={savedVideoIds} onToggleSavedVideo={onToggleSavedVideo} />}
              {tab === "files" && <FilesView files={filesShown} user={user} onAddFile={addLibraryFile} onDeleteFile={deleteLibraryFile} onEditFile={(f, patch) => updateItem("libraryFiles", f.id, patch)} onDownloadFile={downloadLibraryFile} lastFileId={lastFileId} setLastFileId={setLastFileId} savedFileIds={savedFileIds} onToggleSavedFile={onToggleSavedFile} />}
              {tab === "papers" && <PastPapersView />}
              {tab === "tools" && <ToolsView />}
              {tab === "flashcards" && <StudyHub sharedDecks={flashDecks} user={user} notify={notify} onGo={setTab} />}
              {tab === "survey" && <SurveyView user={user} />}
              {tab === "survey-inbox" && user.role === "admin" && <SurveyInboxView responses={surveyResponses} suggestions={surveySuggestions} />}
              {tab === "game" && <GameModeView />}
              {tab === "visitors" && user.role === "admin" && <VisitorsView />}
              {tab === "contact" && <ContactView isAdmin={user.role === "admin"} feedback={feedbackList} />}
              {tab === "saved" && <SavedView notes={notes} videos={videos} files={libraryFiles}
                lastNoteId={lastNoteId} lastVideoId={lastVideoId} lastFileId={lastFileId}
                savedNoteIds={savedNoteIds} savedVideoIds={savedVideoIds} savedFileIds={savedFileIds}
                onToggleSavedNote={onToggleSavedNote} onToggleSavedVideo={onToggleSavedVideo} onToggleSavedFile={onToggleSavedFile}
                onJump={jumpTo} />}
            </>
          )}
        </main>

        {showGrade && <Modal title="Change your grade" onClose={() => setShowGrade(false)}>
          <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 14 }}>Notes and videos will switch to the grade you pick. This is saved on this device.</div>
          <GradeButtons value={user.grade} onPick={(g) => { onChangeGrade(g); setShowGrade(false); }} />
        </Modal>}
        {showSearch && <GlobalSearchModal notes={notesShown} videos={videosShown} files={filesShown} onClose={() => setShowSearch(false)} onJump={jumpTo} />}
        {window.__ppVersion && <div style={{ textAlign: "center", fontSize: 11, color: "var(--muted)", padding: "0 0 18px" }}>PrepList Pro · updated {window.__ppVersion}</div>}
        <Toast toast={toast} onClose={() => setToast(null)} />
      </div>
    </ToastContext.Provider>
  );
}

function PreplistProRoot() {
  const [theme, setTheme] = useLocalState("preplist:theme", "light");
  useEffect(() => { document.documentElement.style.background = document.body.style.background = theme === "dark" ? "#17181B" : "#F5F3E6"; }, [theme]);
  const [role, setRole] = useLocalState("preplist:role2", null);
  const [myGrade, setMyGrade] = useLocalState("preplist:myGrade", null);
  const sessionReady = useAnonymousSession();
  // An "admin" role stored on the device is only honoured while a real, allow-listed Google session exists.
  const [adminOk, setAdminOk] = useState(null);
  useEffect(() => {
    if (!FIREBASE_READY) return;
    return auth.onAuthStateChanged(async () => { setAdminOk(await checkAdmin()); });
  }, []);
  useEffect(() => { if (role === "admin" && adminOk === false && sessionReady) setRole(null); }, [role, adminOk, sessionReady]);

  if (!FIREBASE_READY) return <div className="pp-root" data-theme={theme} style={{ minHeight: "100dvh" }}><GlobalStyle /><SetupNeededScreen /></div>;
  if (role === "admin" && adminOk === null) return <div className="pp-root" data-theme={theme} style={{ minHeight: "100dvh" }}><GlobalStyle /><Loading label="Checking your admin sign-in…" /></div>;
  if (!role) return <div className="pp-root" data-theme={theme} style={{ minHeight: "100dvh" }}><GlobalStyle /><RoleGate onSelectRole={(r) => { if (r === "admin") setAdminOk(true); setRole(r); }} theme={theme} setTheme={setTheme} /></div>;

  if (role === "student" && !GRADE_CHOICES.some((g) => g.value === myGrade)) return <div className="pp-root" data-theme={theme} style={{ minHeight: "100dvh" }}><GlobalStyle /><GradeGate onPick={setMyGrade} onBack={() => setRole(null)} theme={theme} setTheme={setTheme} /></div>;

  return <MainApp user={{ role, grade: role === "student" ? myGrade : null }} onChangeGrade={setMyGrade} onSwitchRole={() => { if (role === "admin" && auth) auth.signOut(); setRole(null); }} theme={theme} setTheme={setTheme} />;
}

ReactDOM.createRoot(document.getElementById("root")).render(<PreplistProRoot />);