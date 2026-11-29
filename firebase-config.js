// Isi konfigurasi Firebase (Project settings > Web app). Jika kosong, game otomatis memakai mode LOKAL
// (localStorage + antar-tab satu browser) dan Bot, sehingga bisa langsung dimainkan.
export const FIREBASE_CONFIG = {
  apiKey: "",
  authDomain: "",
  databaseURL: "", // contoh: https://nama-proyek-default-rtdb.firebaseio.com
  projectId: "",
  appId: ""
};

const KEY = 'duel_db';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const keys = p => p.split('/').filter(Boolean);
const getPath = (o, p) => keys(p).reduce((a, k) => (a == null ? undefined : a[k]), o);
function setPath(o, p, v) {
  const ks = keys(p); let c = o;
  ks.slice(0, -1).forEach(k => { c = c[k] = (c[k] && typeof c[k] === 'object') ? c[k] : {}; });
  const last = ks[ks.length - 1];
  if (v === null || v === undefined) delete c[last]; else c[last] = v;
}

const listeners = new Set();
const notify = () => { const d = load(); listeners.forEach(l => l.cb(getPath(d, l.path))); };
addEventListener('storage', e => { if (e.key === KEY) notify(); });

const localStore = {
  mode: 'local',
  now: () => Date.now(),
  async get(p) { return getPath(load(), p); },
  async set(p, v) { const d = load(); setPath(d, p, v); localStorage.setItem(KEY, JSON.stringify(d)); notify(); },
  async update(p, obj) {
    const d = load();
    for (const k in obj) setPath(d, p + '/' + k, obj[k]);
    localStorage.setItem(KEY, JSON.stringify(d)); notify();
  },
  on(p, cb) { const l = { path: p, cb }; listeners.add(l); cb(getPath(load(), p)); return () => listeners.delete(l); }
};

async function initFirebase() {
  const base = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-';
  for (const s of ['app', 'database']) {
    await new Promise((res, rej) => {
      const e = document.createElement('script');
      e.src = base + s + '-compat.js'; e.onload = res; e.onerror = rej;
      document.head.appendChild(e);
    });
  }
  firebase.initializeApp(FIREBASE_CONFIG);
  const db = firebase.database();
  let off = 0;
  db.ref('.info/serverTimeOffset').on('value', s => { off = s.val() || 0; });
  return {
    mode: 'firebase',
    now: () => Date.now() + off,
    get: async p => (await db.ref(p).get()).val(),
    set: (p, v) => db.ref(p).set(v === undefined ? null : v),
    update: (p, o) => db.ref(p).update(o),
    on(p, cb) { const r = db.ref(p); const f = s => cb(s.val()); r.on('value', f); return () => r.off('value', f); }
  };
}

const useFb = !!(FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.databaseURL);
export const Store = useFb ? await initFirebase().catch(e => { console.warn('Firebase gagal, pakai lokal', e); return localStore; }) : localStore;
