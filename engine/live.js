// Live mode: the audience follows the presenter's slide, and everyone can react and comment.
// Runs on Supabase Realtime broadcast (no database). Slide changes are signed with the
// presenter's private key (kept only in the presenter link), so nobody else can move the room.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';
import { initPoll } from './poll.js';

const SUPABASE_URL = 'https://vrffwhbrxsgvelqdnomx.supabase.co';
const SUPABASE_KEY = 'sb_publishable_3uEYQexf9H7pJkfPrIiD3Q_MjLhzhFP';
const PUBLIC_KEY = {"kty":"EC","crv":"P-256","x":"r-AsimZ7aI4a_ZhJotVXfrA0wdy2tX8fsMlNcSAG8pI","y":"fq89OvK3N-ewQvdjhf1BR1X8mlCmD3cBkeEUBvDXjoI"};
const EMOJIS = ['👏', '❤️', '🔥', '🤯', '😂', '🙌'];

// ---------- presenter key: read once from #k=..., keep for this browser tab, clean the address ----------
const m = location.hash.match(/k=([A-Za-z0-9_-]+)/);
if (m) { sessionStorage.setItem('deck-presenter-key', m[1]); history.replaceState(null, '', location.pathname + location.search + '#1'); }
const presenterKeyB64 = sessionStorage.getItem('deck-presenter-key');
const room = new URLSearchParams(location.search).get('room') || 'main';

const b64u = { enc: buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  dec: s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0)) };
const ALG = { name: 'ECDSA', namedCurve: 'P-256' }, SIG = { name: 'ECDSA', hash: 'SHA-256' };
const enc = new TextEncoder();
const verifyKey = crypto.subtle.importKey('jwk', { ...PUBLIC_KEY, ext: true }, ALG, false, ['verify']);
const signKey = presenterKeyB64 ? crypto.subtle.importKey('pkcs8', b64u.dec(presenterKeyB64), ALG, false, ['sign']).catch(() => null) : Promise.resolve(null);
async function sign(payload) { const k = await signKey; const data = JSON.stringify(payload); return { data, sig: b64u.enc(await crypto.subtle.sign(SIG, k, enc.encode(data))) }; }
async function verify(msg) {
  try { if (!msg || typeof msg.data !== 'string' || typeof msg.sig !== 'string') return null;
    const ok = await crypto.subtle.verify(SIG, await verifyKey, b64u.dec(msg.sig), enc.encode(msg.data)); return ok ? JSON.parse(msg.data) : null; } catch { return null; }
}

// ---------- tiny DOM helpers (all user text goes in via textContent) ----------
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export async function initLive(deck) {
  const isPresenter = !!(await signKey);
  if (presenterKeyB64 && !isPresenter) sessionStorage.removeItem('deck-presenter-key');

  // ---------- UI ----------
  const ui = el('div', 'live'); document.body.appendChild(ui);
  const badge = el('div', 'live-badge'); ui.appendChild(badge);
  const dot = el('span', 'live-dot'), label = el('span', 'live-label'), count = el('span', 'live-count');
  badge.append(dot, label, count);
  const bar = el('div', 'live-bar'); ui.appendChild(bar);
  EMOJIS.forEach(e => { const b = el('button', 'live-emoji', e); b.type = 'button'; b.setAttribute('aria-label', 'React ' + e); b.onclick = () => react(e); bar.appendChild(b); });
  const cBtn = el('button', 'live-cbtn', 'Comments'); cBtn.type = 'button'; const cNum = el('span', 'live-cnum', ''); cBtn.appendChild(cNum); bar.appendChild(cBtn);
  const panel = el('aside', 'live-panel'); panel.setAttribute('aria-label', 'Comments'); ui.appendChild(panel);
  const ph = el('div', 'live-ph'); ph.append(el('b', null, 'Comments'), el('span', 'live-hint', 'Everyone in the room sees these'));
  const close = el('button', 'live-x', '×'); close.type = 'button'; close.setAttribute('aria-label', 'Close comments'); ph.appendChild(close); panel.appendChild(ph);
  const list = el('div', 'live-list'); panel.appendChild(list);
  const form = el('form', 'live-form'); panel.appendChild(form);
  const chanRef = { c: null };
  let myName = localStorage.getItem('deck-name') || '';
  const asLine = el('div', 'live-as'); const asName = el('b'); const change = el('button', 'live-change', 'change'); change.type = 'button';
  asLine.append(document.createTextNode('Commenting as '), asName, document.createTextNode(' · '), change);
  const textIn = el('textarea'); textIn.placeholder = 'Say something or ask a question'; textIn.maxLength = 280; textIn.rows = 2;
  const send = el('button', 'live-send', 'Send'); send.type = 'submit';
  form.append(asLine, textIn, send);
  const showName = () => { asName.textContent = myName || 'Guest'; };
  showName();

  // welcome card: ask for a name once, when someone first opens the link
  const welcome = el('div', 'live-welcome'); const card = el('form', 'live-wcard');
  const wIn = el('input'); wIn.placeholder = 'Your first name'; wIn.maxLength = 30; wIn.setAttribute('aria-label', 'Your first name');
  const wGo = el('button', 'live-send', 'Join'); wGo.type = 'submit';
  const wSkip = el('button', 'live-change', 'Skip, join as Guest'); wSkip.type = 'button';
  const wRow = el('div', 'live-wrow'); wRow.append(wIn, wGo);
  card.append(el('div', 'live-wk', 'Welcome'), el('h3', null, 'What should we call you?'), el('p', null, 'Your name shows next to your comments. You can play with every slide, react and comment while the talk is on.'), wRow, wSkip);
  welcome.appendChild(card); ui.appendChild(welcome);
  const openWelcome = () => { wIn.value = myName; welcome.classList.add('open'); setTimeout(() => wIn.focus(), 50); };
  const closeWelcome = () => welcome.classList.remove('open');
  const setName = n => { myName = clip(n, 30); if (myName) localStorage.setItem('deck-name', myName); else localStorage.removeItem('deck-name'); showName(); if (chanRef.c) chanRef.c.track({ role: isPresenter ? 'presenter' : 'viewer', name: myName || 'Guest' }); };
  card.onsubmit = ev => { ev.preventDefault(); setName(wIn.value); closeWelcome(); };
  wSkip.onclick = () => { localStorage.setItem('deck-name-asked', '1'); closeWelcome(); };
  change.onclick = openWelcome;
  if (!isPresenter && !myName && !localStorage.getItem('deck-name-asked')) openWelcome();
  const toasts = el('div', 'live-toasts'); ui.appendChild(toasts);
  const floaters = el('div', 'live-floaters'); document.body.appendChild(floaters);
  let unread = 0;
  const setUnread = n => { unread = n; cNum.textContent = n ? ' · ' + n : ''; };
  cBtn.onclick = () => { panel.classList.toggle('open'); if (panel.classList.contains('open')) { setUnread(0); textIn.focus(); } };
  close.onclick = () => panel.classList.remove('open');

  // ---------- realtime ----------
  const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { realtime: { params: { eventsPerSecond: 20 } } });
  const me = Math.random().toString(36).slice(2, 10);
  const channel = sb.channel('threejs-talk:' + room, { config: { broadcast: { self: false }, presence: { key: me } } });
  chanRef.c = channel;
  const poll = initPoll({ isPresenter, room, me, sign, verify, broadcast: (event, payload) => channel.send({ type: 'broadcast', event, payload }) });

  // audience state
  let lastSeq = 0, lastHeard = 0, following = false;
  const comments = []; const seenComments = new Set();

  function setBadge() {
    const n = Object.keys(channel.presenceState() || {}).length;
    count.textContent = n ? ' · ' + n + ' here' : '';
    if (isPresenter) { badge.className = 'live-badge on'; label.textContent = 'You are presenting live'; }
    else if (following) { badge.className = 'live-badge on'; label.textContent = 'Live · following the presenter'; }
    else { badge.className = 'live-badge'; label.textContent = 'Not live · browse freely'; }
  }

  function addComment(c, fromHistory) {
    if (!c || seenComments.has(c.id)) return; seenComments.add(c.id);
    const item = { id: clip(c.id, 40), name: clip(c.name, 30) || 'Someone', text: clip(c.text, 280), slide: Math.max(1, Math.min(99, c.slide | 0)) };
    if (!item.text) return;
    comments.push(item); if (comments.length > 200) comments.shift();
    const row = el('div', 'live-c'); const meta = el('div', 'live-cm');
    meta.append(el('b', null, item.name), el('span', null, ' · slide ' + item.slide));
    row.append(meta, el('div', 'live-ct', item.text)); list.appendChild(row); list.scrollTop = list.scrollHeight;
    if (!fromHistory) {
      if (!panel.classList.contains('open')) setUnread(unread + 1);
      if (isPresenter || !panel.classList.contains('open')) {
        const t = el('div', 'live-toast'); t.append(el('b', null, item.name + ': '), document.createTextNode(item.text.length > 120 ? item.text.slice(0, 117) + '…' : item.text));
        toasts.appendChild(t); setTimeout(() => t.classList.add('out'), isPresenter ? 9000 : 5000); setTimeout(() => t.remove(), isPresenter ? 9600 : 5600);
      }
    }
  }

  function floatEmoji(e) {
    if (!EMOJIS.includes(e)) return;
    const f = el('div', 'live-float', e); f.style.left = (8 + Math.random() * 84) + 'vw';
    f.style.setProperty('--drift', ((Math.random() - 0.5) * 120) + 'px'); f.style.animationDuration = (3.2 + Math.random() * 1.6) + 's';
    floaters.appendChild(f); setTimeout(() => f.remove(), 5200);
  }

  // rate limits so one person can't flood the room
  const limiter = (n, ms) => { let ts = []; return () => { const now = Date.now(); ts = ts.filter(t => now - t < ms); if (ts.length >= n) return false; ts.push(now); return true; }; };
  const canReact = limiter(6, 3000), canComment = limiter(3, 20000);
  function react(e) { if (!canReact()) return; floatEmoji(e); channel.send({ type: 'broadcast', event: 'react', payload: { e } }); }
  form.onsubmit = ev => {
    ev.preventDefault();
    const name = myName || 'Guest', text = clip(textIn.value, 280);
    if (!text) return;
    if (!canComment()) { textIn.placeholder = 'Slow down a little, then try again'; return; }
    const c = { id: me + '-' + Date.now(), name, text, slide: deck.getCur() + 1 };
    textIn.value = ''; addComment(c, false); setUnread(0);
    channel.send({ type: 'broadcast', event: 'comment', payload: c });
  };
  textIn.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });

  // presenter: announce the slide (signed) on every change, plus a heartbeat for late joiners
  async function announce() {
    if (!isPresenter) return;
    const seq = Date.now();
    channel.send({ type: 'broadcast', event: 'state', payload: await sign({ room, slide: deck.getCur(), seq }) });
  }
  async function sendHistory() {
    if (!isPresenter) return;
    channel.send({ type: 'broadcast', event: 'history', payload: await sign({ room, seq: Date.now(), comments: comments.slice(-60) }) });
  }

  channel
    .on('broadcast', { event: 'state' }, async ({ payload }) => {
      if (isPresenter) return;
      const s = await verify(payload); if (!s || s.room !== room) return;
      if (s.seq < lastSeq || Math.abs(Date.now() - s.seq) > 10 * 60 * 1000) return;   // ignore replays and old messages
      lastSeq = s.seq; lastHeard = Date.now();
      if (!following) { following = true; deck.setLocked(true); setBadge(); }
      if (s.slide !== deck.getCur()) deck.go(s.slide, true);
    })
    .on('broadcast', { event: 'history' }, async ({ payload }) => {
      const h = await verify(payload); if (!h || h.room !== room || !Array.isArray(h.comments)) return;
      h.comments.forEach(c => addComment(c, true));
    })
    .on('broadcast', { event: 'hello' }, () => { announce(); sendHistory(); poll.onHello(); })
    .on('broadcast', { event: 'poll' }, ({ payload }) => poll.onPoll(payload))
    .on('broadcast', { event: 'vote' }, ({ payload }) => poll.onVote(payload))
    .on('broadcast', { event: 'react' }, ({ payload }) => floatEmoji(payload && payload.e))
    .on('broadcast', { event: 'comment' }, ({ payload }) => addComment(payload, false))
    .on('presence', { event: 'sync' }, setBadge)
    .subscribe(async status => {
      if (status !== 'SUBSCRIBED') return;
      await channel.track({ role: isPresenter ? 'presenter' : 'viewer', name: myName || (isPresenter ? 'Presenter' : 'Guest') });
      if (isPresenter) { announce(); } else channel.send({ type: 'broadcast', event: 'hello', payload: {} });
      setBadge();
    });

  if (isPresenter) {
    deck.onChange(() => announce());
    setInterval(announce, 3000);
    const copy = el('button', 'live-copy', 'Copy audience link'); copy.type = 'button';
    copy.onclick = async () => { const u = location.origin + location.pathname + (room !== 'main' ? '?room=' + encodeURIComponent(room) : ''); try { await navigator.clipboard.writeText(u); copy.textContent = 'Copied'; } catch { copy.textContent = u; } setTimeout(() => copy.textContent = 'Copy audience link', 2500); };
    badge.after(copy);
  } else {
    // if the presenter goes quiet, let people browse on their own
    setInterval(() => { if (following && Date.now() - lastHeard > 12000) { following = false; deck.setLocked(false); setBadge(); poll.presenterLeft(); } }, 2000);
  }
  setBadge();
}
