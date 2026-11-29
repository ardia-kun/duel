import { Store } from './firebase-config.js';
export { Store };

export const CFG = { dur: 20, dmgBase: 100, dmgSpeed: 50, recoil: 75, crit: 1.5, critStreak: 3,
  hp: { duel: 1000, team: 1500 }, bossPer: 500, coalPer: 400 };
export const TEAMS = { A: 'Pandhawa', B: 'Kurawa' };
export const BOSS = 'Prabu Dasamuka';
export const opp = t => (t === 'A' ? 'B' : 'A');
export const vals = o => (o ? Object.values(o) : []);
export const genCode = () => String(Math.floor(100000 + Math.random() * 900000));
export const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const loadQuestions = async () => (await fetch('data/soal-unggah-ungguh.json')).json();
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const bar = (v, m, col = 'bg-green-600') => {
  const p = Math.max(0, Math.min(100, (v / (m || 1)) * 100));
  return `<div class="h-5 bg-black/30 rounded-full overflow-hidden"><div class="h-full ${p < 30 ? 'bg-red-600' : col} transition-all duration-700" style="width:${p}%"></div></div>`;
};
export const tLeft = room => Math.max(0, CFG.dur - (Store.now() - room.qStart) / 1000);
export const rank = ps => Object.entries(ps || {}).map(([id, p]) => ({ id, ...p }))
  .sort((a, b) => (b.score || 0) - (a.score || 0) || (b.correct || 0) - (a.correct || 0));
export function sideName(room, t) {
  if (room.mode === 'boss') return t === 'A' ? 'Koalisi Siswa' : BOSS;
  if (room.mode === 'team') return 'Tim ' + TEAMS[t];
  const p = vals(room.players).find(p => p.team === t);
  return p ? p.name : 'Pemain ' + t;
}
export function winner(r) {
  const a = r.hp.A / r.maxHp.A, b = r.hp.B / r.maxHp.B;
  return a === b ? null : (a > b ? 'A' : 'B');
}

// ok: true/false, atau null jika tidak menjawab (waktu habis)
export function calcAnswer(streak, ok, tMs) {
  if (ok === null) return { ok: false, timeout: true, dmgDeal: 0, dmgSelf: 0, streak: 0, crit: false };
  if (!ok) return { ok: false, dmgDeal: 0, dmgSelf: CFG.recoil, streak: 0, crit: false };
  const ns = streak + 1, crit = ns >= CFG.critStreak;
  const bonus = Math.round(CFG.dmgSpeed * Math.max(0, 1 - tMs / (CFG.dur * 1000)));
  return { ok: true, dmgDeal: Math.round((CFG.dmgBase + bonus) * (crit ? CFG.crit : 1)), dmgSelf: 0, streak: ns, crit };
}

export function startState(mode, players) {
  const n = Math.max(1, players.length);
  if (mode === 'boss') return { A: CFG.coalPer * n, B: CFG.bossPer * n };
  const h = mode === 'duel' ? CFG.hp.duel : CFG.hp.team;
  return { A: h, B: h };
}

// Dihitung host: menerapkan semua jawaban ronde ini berurutan menurut kecepatan
export function resolveRound(room, q, qi) {
  const hp = { ...room.hp };
  const ps = JSON.parse(JSON.stringify(room.players || {}));
  const ans = (room.answers && room.answers[qi]) || {};
  const res = {}; let wrong = 0, total = 0;
  const order = Object.keys(ps).sort((a, b) => ((ans[a] && ans[a].t) ?? 1e9) - ((ans[b] && ans[b].t) ?? 1e9));
  for (const id of order) {
    const p = ps[id], a = ans[id];
    const r = calcAnswer(p.streak || 0, a ? a.c === q.jawaban : null, a ? a.t : 0);
    if (a) { total++; if (!r.ok) wrong++; p.correct = (p.correct || 0) + (r.ok ? 1 : 0); p.wrong = (p.wrong || 0) + (r.ok ? 0 : 1); }
    hp[opp(p.team)] = Math.max(0, hp[opp(p.team)] - r.dmgDeal);
    hp[p.team] = Math.max(0, hp[p.team] - r.dmgSelf);
    p.streak = r.streak; p.score = (p.score || 0) + r.dmgDeal;
    res[id] = r;
  }
  return { hp, players: ps, res, wrong, total };
}

const autoTeam = (room, ps) => room.mode === 'boss' ? 'A'
  : room.mode === 'duel' ? (ps.some(p => p.team === 'A') ? 'B' : 'A')
  : (ps.filter(p => p.team === 'A').length <= ps.filter(p => p.team === 'B').length ? 'A' : 'B');

export async function createRoom(mode) {
  let code;
  do { code = genCode(); } while (await Store.get('rooms/' + code));
  await Store.set('rooms/' + code, { mode, status: 'lobby', created: Date.now() });
  return code;
}
export async function joinRoom(code, id, name, bot = false) {
  const r = await Store.get('rooms/' + code);
  if (!r) return { err: 'Kode room tidak ditemukan.' };
  if (r.players && r.players[id]) return { ok: true };
  if (r.status !== 'lobby') return { err: 'Permainan sudah dimulai.' };
  const ps = vals(r.players);
  if (r.mode === 'duel' && ps.length >= 2) return { err: 'Room duel sudah penuh (2 pemain).' };
  const p = { name, team: autoTeam(r, ps), score: 0, streak: 0, correct: 0, wrong: 0 };
  if (bot) p.bot = true;
  await Store.set(`rooms/${code}/players/${id}`, p);
  return { ok: true };
}
export const addBot = (code, room) => {
  const n = vals(room.players).filter(p => p.bot).length + 1;
  return joinRoom(code, 'bot' + Date.now() + n, 'Bot ' + n, true);
};
export const setTeam = (code, id, t) => Store.set(`rooms/${code}/players/${id}/team`, t);

export const startGame = (code, room, total) => {
  const hp = startState(room.mode, vals(room.players));
  return Store.update('rooms/' + code, { status: 'question', qi: 0, qStart: Store.now(),
    order: shuffle([...Array(total).keys()]), hp, maxHp: hp, over: false });
};
export const submitAnswer = (code, qi, id, c, t) => Store.set(`rooms/${code}/answers/${qi}/${id}`, { c, t });

export function botPlay(code, room, q) {
  Object.entries(room.players || {}).filter(([, p]) => p.bot).forEach(([id]) => {
    const t = Math.round(2500 + Math.random() * (CFG.dur * 1000 - 6000));
    const c = Math.random() < 0.65 ? q.jawaban : (q.jawaban + 1 + (Math.random() * 3 | 0)) % 4;
    setTimeout(() => submitAnswer(code, room.qi, id, c, t), t);
  });
}
export async function reveal(code, room, QS) {
  const qIdx = room.order[room.qi], r = resolveRound(room, QS[qIdx], room.qi);
  const over = r.hp.A <= 0 || r.hp.B <= 0 || room.qi >= room.order.length - 1;
  await Store.update('rooms/' + code, { status: 'reveal', hp: r.hp, players: r.players, res: r.res, over,
    ['qStats/' + room.qi]: { wrong: r.wrong, total: r.total, q: qIdx } });
}
export const nextRound = (code, room) => room.over
  ? Store.update('rooms/' + code, { status: 'finished' })
  : Store.update('rooms/' + code, { status: 'question', qi: room.qi + 1, qStart: Store.now(), res: null });
