import { Chess } from './chess.js';

const $ = s => document.querySelector(s);
const boardEl = $('#board'), promoEl = $('#promo'), btnSuggest = $('#suggest'), q = $('#q');
const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const PL = { K: 'K', Q: 'H', R: 'W', B: 'G', N: 'S' };
const pl = san => san.replace(/[KQRBN]/g, c => PL[c]);

// Tryby: n = liczba wariantów (MultiPV), ms = czas analizy, T = "temperatura" losowania (cp),
// loss = maks. strata względem najlepszego ruchu (cp), po której wariant jest odrzucany.
const MODES = [
  { name: 'Mocny',        n: 3, ms: 1200, T: 12,  loss: 30,  d: 'Prawie zawsze najlepszy ruch; bardzo rzadko równorzędna alternatywa.' },
  { name: 'Dobry',        n: 4, ms: 900,  T: 35,  loss: 80,  d: 'Solidne ruchy z lekkimi odchyleniami od najlepszego.' },
  { name: 'Naturalny',    n: 5, ms: 800,  T: 70,  loss: 150, d: 'Zwykle dobry ruch, czasem rozsądna alternatywa – jak u człowieka.' },
  { name: 'Niedoskonały', n: 6, ms: 700,  T: 130, loss: 300, d: 'Często nie najlepszy, czasem wyraźnie słabszy ruch – bez rażących błędów.' },
];

const game = new Chess();
let side = 'w', sel = null, targets = [], sug = null, drag = null;
let ready = false, busy = false, reqId = 0, waiter = null, infos = {};

/* ---------- Silnik Stockfish (Web Worker + WASM, wszystko lokalnie) ---------- */
let eng = null;
try {
  eng = new Worker('stockfish-19-lite-single.js');
  eng.onmessage = e => {
    const l = String(e.data);
    if (l === 'uciok') eng.postMessage('isready');
    else if (l === 'readyok') { ready = true; $('#engine').textContent = 'Silnik: Stockfish 19 (WASM, lokalnie) – gotowy'; buttons(); }
    else if (l.startsWith('info') && l.includes(' pv ') && !l.includes('bound')) {
      const m = l.match(/ depth (\d+) .*?multipv (\d+) score (cp|mate) (-?\d+).* pv (\S+)/);
      if (m) infos[m[1] + ':' + m[2]] = { d: +m[1], cp: toCp(m[3], +m[4]), mv: m[5] };
    } else if (l.startsWith('bestmove')) { const w = waiter; waiter = null; w && w(l.split(' ')[1]); }
  };
  eng.onerror = () => $('#engine').textContent = 'Silnik: błąd ładowania – uruchom przez start.bat / start.sh';
  eng.postMessage('uci');
} catch { $('#engine').textContent = 'Silnik: niedostępny – uruchom przez start.bat / start.sh'; }

const toCp = (t, v) => t === 'cp' ? v : Math.sign(v) * (30000 - Math.abs(v) * 100);
const fmt = c => Math.abs(c) > 20000 ? (c < 0 ? '-' : '') + 'M' + Math.round((30000 - Math.abs(c)) / 100) : (c > 0 ? '+' : '') + (c / 100).toFixed(2);

// Losowanie ważone softmaxem: P(ruch) ~ exp((ocena - najlepsza) / T), z odcięciem zbyt słabych wariantów.
function choose(c, mode) {
  c.sort((a, b) => b.cp - a.cp);
  const best = c[0].cp;
  c.forEach(x => x.w = best - x.cp <= mode.loss ? Math.exp((x.cp - best) / mode.T) : 0);
  const sum = c.reduce((s, x) => s + x.w, 0);
  c.forEach(x => x.p = x.w / sum);
  let r = Math.random() * sum;
  for (const x of c) { r -= x.w; if (r <= 0 && x.w > 0) return x; }
  return c[0];
}

async function suggest() {
  if (!ready || busy || game.isGameOver()) return;
  const mode = MODES[+q.value], id = ++reqId, fen = game.fen(), legal = game.moves().length;
  busy = true; sug = null; infos = {}; $('#cands').innerHTML = ''; $('#note').textContent = '';
  render(); buttons(); $('#status').textContent = 'Silnik analizuje pozycję…';
  eng.postMessage('setoption name MultiPV value ' + mode.n);
  eng.postMessage('position fen ' + fen);
  eng.postMessage('go movetime ' + mode.ms);
  const fallback = await new Promise(r => waiter = r);
  busy = false;
  if (id !== reqId) return update();             // pozycja zmieniła się w trakcie analizy
  // Ostatnia iteracja mogła zostać przerwana limitem czasu: bierzemy najgłębszy poziom z kompletem wariantów.
  const by = {};
  Object.values(infos).forEach(x => (by[x.d] ||= []).push(x));
  const ds = Object.keys(by).map(Number).sort((a, b) => b - a), need = Math.min(mode.n, legal);
  let c = by[ds.find(d => by[d].length >= need) ?? ds[0]] || [];
  if (!c.length && fallback && fallback !== '(none)') c = [{ mv: fallback, cp: 0 }];
  if (!c.length) return update();
  c = c.map(x => {
    const g = new Chess(fen), m = g.move({ from: x.mv.slice(0, 2), to: x.mv.slice(2, 4), promotion: x.mv[4] });
    return { ...x, san: pl(m.san), from: m.from, to: m.to };
  });
  const pick = choose(c, mode);
  sug = { from: pick.from, to: pick.to };
  $('#cands').innerHTML = c.map(x => `<li class="${x === pick ? 'pick' : ''}" style="--p:${Math.round(x.p * 100)}%"><b>${x.san}</b><span>${fmt(x.cp)}</span><em>${Math.round(x.p * 100)}%</em></li>`).join('');
  update();
  $('#note').textContent = `Propozycja: ${pick.san} (${pick.from}→${pick.to}). Ruch nie został wykonany – zagraj go sam. Ocena z perspektywy strony na ruchu.`;
}

/* ---------- Plansza ---------- */
function kingSq(color) {
  const b = game.board();
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) if (b[r][f]?.type === 'k' && b[r][f].color === color) return 'abcdefgh'[f] + (8 - r);
}

function render() {
  const b = game.board(), flip = side === 'b';
  const last = game.history({ verbose: true }).at(-1);
  const chk = game.inCheck() ? kingSq(game.turn()) : null;
  let h = '';
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const rr = flip ? 7 - r : r, ff = flip ? 7 - f : f, sq = 'abcdefgh'[ff] + (8 - rr), p = b[rr][ff];
    const c = ['sq', (rr + ff) % 2 ? 'dk' : 'lt'];
    if (sq === sel) c.push('sel');
    if (last && (sq === last.from || sq === last.to)) c.push('last');
    if (sq === chk) c.push('chk');
    if (sug && sq === sug.from) c.push('sug');
    if (sug && sq === sug.to) c.push('sug', 'sug2');
    if (targets.includes(sq)) c.push(p ? 'cap' : 'mv');
    h += `<div class="${c.join(' ')}" data-sq="${sq}">${f === 0 ? `<i class="rk">${8 - rr}</i>` : ''}${r === 7 ? `<i class="fl">${'abcdefgh'[ff]}</i>` : ''}` +
      (p ? `<span class="pc ${p.color}" draggable="true" data-sq="${sq}">${GLYPH[p.type]}\uFE0E</span>` : '') + '</div>';
  }
  boardEl.innerHTML = h;
}

function select(sq) {
  const p = game.get(sq);
  if (p && p.color === game.turn()) { sel = sq; targets = game.moves({ square: sq, verbose: true }).map(m => m.to); }
  else { sel = null; targets = []; }
}

function tryMove(from, to) {
  const ms = game.moves({ square: from, verbose: true }).filter(m => m.to === to);
  if (!ms.length) { sel = null; targets = []; return render(); }
  if (ms[0].promotion) return askPromotion(from, to, ms[0].color);
  play({ from, to });
}

function askPromotion(from, to, color) {
  promoEl.innerHTML = '<div class="pbox">' + ['q', 'r', 'b', 'n'].map(t => `<button data-p="${t}" aria-label="${t}"><span class="pc ${color}">${GLYPH[t]}\uFE0E</span></button>`).join('') + '</div>';
  promoEl.hidden = false;
  promoEl.onclick = e => {
    const t = e.target.closest('[data-p]')?.dataset.p;
    promoEl.hidden = true;
    if (t) play({ from, to, promotion: t }); else { sel = null; targets = []; render(); }
  };
}

function play(m) { game.move(m); changed(); }
function changed() { reqId++; if (busy && eng) eng.postMessage('stop'); sel = null; targets = []; sug = null; $('#cands').innerHTML = ''; $('#note').textContent = ''; update(); }

boardEl.addEventListener('click', e => {
  const sq = e.target.closest('.sq')?.dataset.sq;
  if (!sq || game.isGameOver()) return;
  if (sel && targets.includes(sq)) tryMove(sel, sq); else { select(sq); render(); }
});
boardEl.addEventListener('dragstart', e => {
  const sq = e.target.dataset?.sq, p = sq && game.get(sq);
  if (!p || p.color !== game.turn() || game.isGameOver()) return e.preventDefault();
  drag = sq; e.dataTransfer.setData('text/plain', sq); e.dataTransfer.effectAllowed = 'move';
  select(sq); setTimeout(render, 0);
});
boardEl.addEventListener('dragover', e => e.preventDefault());
boardEl.addEventListener('drop', e => {
  e.preventDefault();
  const to = e.target.closest('.sq')?.dataset.sq;
  if (drag && to && to !== drag) tryMove(drag, to); else render();
  drag = null;
});
boardEl.addEventListener('dragend', () => { if (drag) { drag = null; render(); } });

/* ---------- Interfejs ---------- */
function statusText() {
  const t = game.turn() === 'w' ? 'białych' : 'czarnych';
  if (game.isCheckmate()) return `Mat – wygrywają ${game.turn() === 'w' ? 'czarne' : 'białe'}`;
  if (game.isStalemate()) return 'Pat – remis';
  if (game.isThreefoldRepetition()) return 'Remis – trzykrotne powtórzenie pozycji';
  if (game.isInsufficientMaterial()) return 'Remis – za mało materiału do mata';
  if (game.isDrawByFiftyMoves()) return 'Remis – reguła 50 ruchów';
  return `Ruch ${t}` + (game.inCheck() ? ' – szach!' : '');
}

function buttons() {
  btnSuggest.disabled = !ready || busy || game.isGameOver();
  btnSuggest.textContent = busy ? 'Analizuję…' : 'Zaproponuj ruch';
  $('#undo').disabled = !game.history().length;
}

function update() {
  render(); buttons();
  $('#status').textContent = statusText();
  const h = game.history();
  let s = '';
  for (let i = 0; i < h.length; i += 2) s += `<b>${i / 2 + 1}.</b><span>${pl(h[i])}</span><span>${h[i + 1] ? pl(h[i + 1]) : ''}</span>`;
  $('#moves').innerHTML = s || '<p class="muted">Brak ruchów. Przeciągnij figurę lub kliknij pole.</p>';
  $('#moves').scrollTop = $('#moves').scrollHeight;
}

function mode() {
  const m = MODES[+q.value];
  $('#qname').textContent = m.name; $('#qdesc').textContent = m.d;
  document.querySelectorAll('#ticks button').forEach(b => b.classList.toggle('on', +b.dataset.i === +q.value));
}
q.addEventListener('input', mode);
$('#ticks').addEventListener('click', e => { const i = e.target.dataset.i; if (i) { q.value = i; mode(); } });
$('#side').addEventListener('click', e => {
  const s = e.target.dataset.side; if (!s) return;
  side = s; sel = null; targets = [];
  document.querySelectorAll('#side button').forEach(b => b.classList.toggle('on', b.dataset.side === s));
  render();
});
btnSuggest.addEventListener('click', suggest);
$('#undo').addEventListener('click', () => { if (game.undo()) changed(); });
$('#reset').addEventListener('click', () => {
  if (game.history().length && !confirm('Zacząć nową partię? Obecna zostanie utracona.')) return;
  game.reset(); changed();
});

mode(); update();
