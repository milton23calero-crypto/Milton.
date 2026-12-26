const $ = id => document.getElementById(id);
const KEY = 'miEnergia', STORE = 'miEnergia.v2';
const blank = () => ({ name: '', salt: '', pass: '', face: null, moves: [], savings: [], tasks: [], goals: [] });
let store = { users: {} }, user = '', data = blank(), view = 'inicio', fails = 0, blockedUntil = 0, urls = [];
try { store = JSON.parse(localStorage.getItem(STORE)) || store; } catch {}
// Cuenta inicial. Solo se guarda la huella (hash) de la contraseña.
if (!store.users.milton) {
  let old = {};
  try { old = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {} // conserva registros de la versión anterior
  const { pin, salt, name, ...records } = old;
  store.users.milton = { ...blank(), ...records, name: 'Milton', salt: 'me-milton-7f3a', pass: '15ca7f07d7be4f5d97a823c57e3dcba383a4d17a7fe7b55de1ae9812d4ad52fd' };
}

const save = () => { try { localStorage.setItem(STORE, JSON.stringify(store)); } catch { toast('No se pudo guardar en este navegador'); } };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => 'C$ ' + Number(n).toLocaleString('es-NI', { maximumFractionDigits: 2 });
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const day = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
let toastT;
function toast(t) { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => $('toast').hidden = true, 3500); }
// SHA-256 propio: funciona también al abrir el archivo directo en el celular.
function sha256(text) {
  const rot = (x, n) => (x >>> n) | (x << (32 - n));
  const K = [], H = [];
  for (let n = 2; K.length < 64; n++) {
    let prime = true;
    for (let i = 2; i * i <= n; i++) if (n % i === 0) { prime = false; break; }
    if (!prime) continue;
    if (H.length < 8) H.push((Math.sqrt(n) % 1) * 2 ** 32 | 0);
    K.push((Math.cbrt(n) % 1) * 2 ** 32 | 0);
  }
  const bytes = Array.from(new TextEncoder().encode(text)), bits = bytes.length * 8;
  bytes.push(128);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(Math.floor(bits / 2 ** (8 * i)) % 256);
  for (let o = 0; o < bytes.length; o += 64) {
    const W = [];
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      if (i < 16) W[i] = bytes.slice(o + i * 4, o + i * 4 + 4).reduce((x, y) => (x << 8) | y, 0);
      else W[i] = (W[i - 16] + (rot(W[i - 15], 7) ^ rot(W[i - 15], 18) ^ (W[i - 15] >>> 3)) + W[i - 7] + (rot(W[i - 2], 17) ^ rot(W[i - 2], 19) ^ (W[i - 2] >>> 10))) | 0;
      const t1 = (h + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
      const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      [a, b, c, d, e, f, g, h] = [(t1 + t2) | 0, a, b, c, (d + t1) | 0, e, f, g];
    }
    [a, b, c, d, e, f, g, h].forEach((v, i) => H[i] = (H[i] + v) | 0);
  }
  return H.map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
}
function hash(pass, salt) {
  let d = sha256(salt + pass);
  for (let i = 1; i < 5000; i++) d = sha256(d + salt);
  return d;
}

/* ---------- Archivos (IndexedDB) ---------- */
const dbp = new Promise((ok, no) => {
  const r = indexedDB.open(KEY, 1);
  r.onupgradeneeded = () => r.result.createObjectStore('files', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
dbp.catch(() => {});
async function files(mode, fn) {
  const db = await dbp;
  return new Promise((ok, no) => {
    const tx = db.transaction('files', mode), req = fn(tx.objectStore('files'));
    tx.oncomplete = () => ok(req?.result); tx.onerror = tx.onabort = () => no(tx.error);
  });
}

const myFiles = async () => (await files('readonly', s => s.getAll())).filter(f => (f.owner || 'milton') === user);

/* ---------- Acceso ---------- */
function panel(id) {
  ['welcome', 'loginForm', 'regForm'].forEach(x => $(x).hidden = x !== id);
  $('loginForm').reset(); $('regForm').reset();
  document.querySelectorAll('.pass input').forEach(i => i.type = 'password');
}
function showLogin() {
  charging++; $('charge').hidden = true;
  Face.stop(); urls.forEach(URL.revokeObjectURL); urls = [];
  user = ''; data = blank(); renderId++;
  $('bio').hidden = true; $('main').hidden = true; $('login').hidden = false; $('view').innerHTML = '';
  panel('welcome');
}
let charging = 0;
function charge(text, then) {
  const me = ++charging; let p = 0;
  $('charge').hidden = false; $('chargeMsg').textContent = text;
  (function step() {
    if (me !== charging) return;
    p = Math.min(100, p + 4);
    $('pct').textContent = p + '%'; $('fill').style.width = p + '%';
    if (p < 100) return setTimeout(step, 45);
    setTimeout(() => { if (me === charging) { $('charge').hidden = true; then(); } }, 200);
  })();
}
function enter(u) {
  charge('Cargando tu energía…', () => open_(u));
}
function paintAvatar(el) {
  const ok = String(data.photo || '').startsWith('data:image/');
  el.style.backgroundImage = ok ? `url("${data.photo}")` : '';
  el.textContent = ok ? '' : data.name.charAt(0).toUpperCase();
}
// recorta al centro y reduce la foto para que quepa en el navegador
async function setPhoto(file) {
  const img = new Image(), url = URL.createObjectURL(file);
  try {
    img.src = url; await img.decode();
    const c = document.createElement('canvas'), m = Math.min(img.width, img.height);
    c.width = c.height = 256;
    c.getContext('2d').drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, 256, 256);
    data.photo = c.toDataURL('image/jpeg', .85);
  } finally { URL.revokeObjectURL(url); }
  save(); paintAvatar($('avatar')); toast('Foto actualizada'); go(view);
}
function changePassword(f) {
  const { old, pass, pass2 } = f.elements;
  if (hash(old.value, data.salt) !== data.pass) return toast('La contraseña actual no es correcta');
  if (pass.value.length < 8) return toast('La nueva necesita 8 caracteres o más');
  if (pass.value !== pass2.value) return toast('Las contraseñas no coinciden');
  data.salt = uid(); data.pass = hash(pass.value, data.salt); save(); f.reset(); toast('Contraseña cambiada');
}
$('avatar').onclick = () => go('ajustes');
function open_(u) {
  user = u; data = store.users[u]; fails = 0; save();
  $('login').hidden = true; $('main').hidden = false;
  $('hello').textContent = 'Hola, ' + data.name;
  $('today').textContent = new Date().toLocaleDateString('es-NI', { weekday: 'long', day: 'numeric', month: 'long' });
  $('bio').hidden = !!data.face;
  paintAvatar($('avatar'));
  go('inicio');
}
async function register() {
  const u = user, samples = await Face.scan(null);
  if (!samples || user !== u) return;
  data.face = samples; save(); toast('Biometría activada'); go(view);
}
$('goLogin').onclick = () => panel('loginForm');
$('goRegister').onclick = () => panel('regForm');
document.querySelectorAll('.back').forEach(b => b.onclick = () => panel('welcome'));
document.querySelectorAll('.eye').forEach(b => b.onclick = () => {
  const i = b.previousElementSibling; i.type = i.type === 'password' ? 'text' : 'password';
});
$('loginForm').onsubmit = e => {
  e.preventDefault();
  const u = e.target.elements.user.value.trim().toLowerCase(), pass = e.target.elements.pass.value;
  if (Date.now() < blockedUntil) return toast('Demasiados intentos. Espera 30 segundos.');
  const account = Object.hasOwn(store.users, u) && store.users[u];
  if (account && hash(pass, account.salt) === account.pass) return enter(u);
  if (++fails >= 5) { blockedUntil = Date.now() + 30000; fails = 0; }
  toast('Usuario o contraseña incorrectos');
};
$('regForm').onsubmit = e => {
  e.preventDefault();
  const f = e.target.elements, name = f.user.value.trim(), u = name.toLowerCase();
  if (!/^[a-z0-9ñ]{3,20}$/.test(u)) return toast('Usuario: 3 a 20 letras o números, sin espacios');
  if (Object.hasOwn(store.users, u)) return toast('Ese usuario ya existe');
  if (f.pass.value.length < 8) return toast('La contraseña necesita 8 caracteres o más');
  if (f.pass.value !== f.pass2.value) return toast('Las contraseñas no coinciden');
  const salt = uid();
  store.users[u] = { ...blank(), name, salt, pass: hash(f.pass.value, salt) };
  enter(u);
};
$('faceBtn').onclick = async () => {
  const faces = Object.entries(store.users).flatMap(([u, a]) => (a.face || []).map(d => ({ user: u, d })));
  if (!faces.length) return toast('Primero ingresa con tu contraseña y registra tu rostro');
  const u = await Face.scan(faces);
  if (u) enter(u);
};
$('bioYes').onclick = () => { $('bio').hidden = true; register(); };
$('bioNo').onclick = () => $('bio').hidden = true;
$('scanCancel').onclick = () => Face.stop();
$('lockBtn').onclick = showLogin;

/* ---------- Vistas ---------- */
const del = (list, id) => `<button data-act="del" data-list="${list}" data-id="${id}" title="Borrar">🗑</button>`;
const card = (title, body) => `<div class="card"><h3>${title}</h3>${body}</div>`;
const empty = t => `<p class="muted">${t}</p>`;
const bar = p => `<div class="bar"><i style="width:${Math.min(100, p)}%"></i></div>`;

function totals() {
  const month = data.moves.filter(m => m.date.startsWith(day().slice(0, 7)));
  const sum = (a, t) => a.filter(m => m.type === t).reduce((s, m) => s + m.amount, 0);
  return { in: sum(month, 'ingreso'), out: sum(month, 'gasto'), saved: data.savings.reduce((s, g) => s + g.saved, 0) };
}
const taskRow = t => `<div class="row ${t.done ? 'done' : ''}"><button data-act="toggle" data-id="${t.id}" title="Completar">${t.done ? '✅' : '⬜'}</button>
  <div class="grow"><b>${esc(t.title)}</b><small>${esc(t.area)} · ${esc(t.date)} ${esc(t.time)}</small></div>${del('tasks', t.id)}</div>`;
const sortedTasks = () => [...data.tasks].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

const views = {
  inicio() {
    const t = totals(), done = data.tasks.filter(x => x.done).length;
    const p = data.tasks.length ? Math.round(done / data.tasks.length * 100) : 0;
    const next = sortedTasks().filter(x => !x.done).slice(0, 4);
    return (data.face ? '' : card('Biometría', '<p class="muted">Aún no has registrado tu rostro.</p><button class="btn" data-act="face">Registrar mi rostro</button>'))
      + card('Nivel de energía', `<div class="ringbox"><div class="ring" style="--p:${p}"><b>${p}%</b></div><p>${done} de ${data.tasks.length} actividades completadas</p></div>`)
      + card('Este mes', `<div class="stats"><div><b>${money(t.in)}</b><small>Ingresos</small></div><div><b>${money(t.out)}</b><small>Gastos</small></div><div><b>${money(t.saved)}</b><small>Ahorrado</small></div></div>`)
      + card('Próximas actividades', next.map(taskRow).join('') || empty('No hay actividades pendientes.'));
  },
  dinero() {
    return card('Nuevo movimiento', `<form data-form="moves"><div class="card" style="box-shadow:none;padding:0"><div class="two"><select name="type"><option value="gasto">Gasto</option><option value="ingreso">Ingreso</option></select><input name="amount" type="number" min="0.01" step="0.01" placeholder="Monto C$" required></div><input name="title" placeholder="Descripción" required><input name="date" type="date" value="${day()}" required><button class="btn">Guardar</button></div></form>`)
      + card('Metas de ahorro', `<form data-form="savings" class="two"><input name="title" placeholder="Meta (ej. laptop)" required><input name="target" type="number" min="1" placeholder="Objetivo C$" required><button class="btn" style="grid-column:1/-1">Crear meta</button></form>`
        + data.savings.map(g => `<div class="row"><div class="grow"><b>${esc(g.title)}</b><small>${money(g.saved)} de ${money(g.target)}</small>${bar(g.saved / g.target * 100)}</div><button data-act="add" data-id="${g.id}">➕</button>${del('savings', g.id)}</div>`).join(''))
      + card('Historial', [...data.moves].sort((a, b) => b.date.localeCompare(a.date)).map(m => `<div class="row"><div class="grow"><b>${esc(m.title)}</b><small>${esc(m.date)}</small></div><b style="color:${m.type === 'gasto' ? '#c00' : '#178a3a'}">${m.type === 'gasto' ? '−' : '+'}${money(m.amount)}</b>${del('moves', m.id)}</div>`).join('') || empty('Aún no hay movimientos.'));
  },
  agenda() {
    return card('Nueva actividad', `<form data-form="tasks" class="two"><input name="title" placeholder="Actividad" required style="grid-column:1/-1"><input name="date" type="date" value="${day()}" required><input name="time" type="time" value="08:00" required><select name="area" style="grid-column:1/-1"><option>Trabajo</option><option>Universidad</option><option>Personal</option></select><button class="btn" style="grid-column:1/-1">Agregar</button></form>`)
      + card('Cronograma', sortedTasks().map(taskRow).join('') || empty('Tu cronograma está vacío.'));
  },
  metas() {
    return card('Nueva meta del trabajo', `<form data-form="goals" class="two"><input name="title" placeholder="Meta" required style="grid-column:1/-1"><input name="date" type="date" required style="grid-column:1/-1"><button class="btn" style="grid-column:1/-1">Agregar meta</button></form>`)
      + card('Mis metas', data.goals.map(g => `<div class="row"><div class="grow"><b>${esc(g.title)}</b><small>Fecha límite ${esc(g.date)} · ${g.progress}%</small>${bar(g.progress)}</div><button data-act="step" data-id="${g.id}" title="Avanzar 10%">+10%</button>${del('goals', g.id)}</div>`).join('') || empty('Agrega tu primera meta.'));
  },
  async archivos() {
    const list = await myFiles();
    return card('Guardar archivo', `<input type="file" id="fileIn" multiple><p class="muted">Se guardan solo en este navegador. Haz respaldo desde Ajustes.</p>`)
      + card('Mis archivos', list.map(f => {
        const url = URL.createObjectURL(f.blob); urls.push(url);
        const thumb = f.blob.type.startsWith('image/') ? `<img src="${url}" alt="" width="48" height="48" style="object-fit:cover;border-radius:8px">` : '📄';
        return `<div class="row">${thumb}<div class="grow"><b>${esc(f.name)}</b><small>${(f.blob.size / 1048576).toFixed(2)} MB</small></div><a href="${url}" download="${esc(f.name)}">⬇️</a><button data-act="delfile" data-id="${f.id}">🗑</button></div>`;
      }).join('') || empty('No has guardado archivos.'));
  },
  ajustes() {
    return card('Mi perfil', `<div class="avatar big" id="bigAvatar"></div><label class="muted">Cambiar foto de perfil<input type="file" id="photoIn" accept="image/*"></label>${data.photo ? '<button class="btn alt" data-act="nophoto">Quitar foto</button>' : ''}`)
      + card('Cambiar contraseña', `<form id="passForm" class="two"><input name="old" type="password" placeholder="Contraseña actual" autocomplete="current-password" required style="grid-column:1/-1"><input name="pass" type="password" placeholder="Nueva" autocomplete="new-password" required><input name="pass2" type="password" placeholder="Repetir" autocomplete="new-password" required><button class="btn" style="grid-column:1/-1">Guardar contraseña</button></form>`)
      + card('Reconocimiento facial', `<p class="muted">${data.face ? 'Tu rostro está registrado.' : 'Todavía no has registrado tu rostro.'}</p><button class="btn" data-act="face">${data.face ? 'Registrar de nuevo' : 'Registrar mi rostro'}</button>${data.face ? '<button class="btn alt" data-act="noface">Borrar mi rostro</button>' : ''}`)
      + card('Respaldo', `<button class="btn alt" data-act="export">Descargar respaldo</button><label class="muted">Restaurar respaldo<input type="file" id="importIn" accept=".json"></label>`);
  }
};

let renderId = 0;
async function go(v) {
  view = v; const me = ++renderId;
  let html;
  try { html = await views[v](); } catch { html = card('Aviso', empty('Este navegador no permite guardar archivos.')); }
  if (me !== renderId || $('main').hidden) return;
  $('view').innerHTML = html;
  if ($('bigAvatar')) paintAvatar($('bigAvatar'));
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
}
$('nav').onclick = e => { const b = e.target.closest('button'); if (b) { urls.forEach(URL.revokeObjectURL); urls = []; go(b.dataset.v); } };

$('view').addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.id === 'passForm') return changePassword(e.target);
  const list = e.target.dataset.form, o = Object.fromEntries(new FormData(e.target));
  o.id = uid();
  if (list === 'moves') o.amount = Number(o.amount);
  if (list === 'savings') { o.target = Number(o.target); o.saved = 0; }
  if (list === 'goals') o.progress = 0;
  data[list].push(o); save(); go(view);
});

$('view').addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const { act, id, list } = b.dataset;
  if (act === 'del') { if (!confirm('¿Borrar este registro?')) return; data[list] = data[list].filter(x => x.id !== id); }
  if (act === 'toggle') { const t = data.tasks.find(x => x.id === id); t.done = !t.done; }
  if (act === 'step') { const g = data.goals.find(x => x.id === id); g.progress = Math.min(100, g.progress + 10); }
  if (act === 'add') { const n = Number(prompt('¿Cuánto vas a abonar? (C$)')); if (!(n > 0)) return; data.savings.find(x => x.id === id).saved += n; }
  if (act === 'delfile') { if (!confirm('¿Borrar este archivo?')) return; await files('readwrite', s => s.delete(id)); }
  if (act === 'face') return register();
  if (act === 'noface') data.face = null;
  if (act === 'nophoto') { delete data.photo; paintAvatar($('avatar')); }
  if (act === 'export') return backup();
  save(); go(view);
});

$('view').addEventListener('change', async e => {
  try {
    if (e.target.id === 'photoIn' && e.target.files[0]) await setPhoto(e.target.files[0]);
    if (e.target.id === 'fileIn') {
      for (const f of e.target.files) await files('readwrite', s => s.put({ id: uid(), owner: user, name: f.name, blob: f }));
      toast('Archivo guardado'); go(view);
    }
    if (e.target.id === 'importIn') await restore(e.target.files[0]);
  } catch { toast('No se pudo completar. Revisa el archivo o el espacio libre.'); }
});

/* ---------- Respaldo (sin PIN ni rostro) ---------- */
const toURL = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
async function backup() {
  const stored = await myFiles();
  const { moves, savings, tasks, goals } = data;
  const out = { moves, savings, tasks, goals, files: [] };
  for (const f of stored) out.files.push({ id: f.id, name: f.name, url: await toURL(f.blob) });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(out)], { type: 'application/json' }));
  a.download = `respaldo-mi-energia-${day()}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function restore(file) {
  const inp = JSON.parse(await file.text());
  const keys = ['moves', 'savings', 'tasks', 'goals'];
  if (!keys.every(k => Array.isArray(inp[k]))) throw new Error('formato');
  if (!confirm('Esto reemplaza tus registros actuales. ¿Continuar?')) return;
  // Los ids se insertan en el HTML: solo se aceptan letras y números.
  const safeId = x => /^[a-z0-9]+$/i.test(x.id) ? x.id : uid();
  keys.forEach(k => data[k] = inp[k].map(x => ({ ...x, id: safeId(x), ...(k === 'goals' && { progress: Number(x.progress) || 0 }) })));
  for (const f of inp.files || []) {
    if (!String(f.url).startsWith('data:')) continue;
    const blob = await (await fetch(f.url)).blob();
    let id = safeId(f);
    const prev = await files('readonly', s => s.get(id));
    if (prev && (prev.owner || 'milton') !== user) id = uid();
    await files('readwrite', s => s.put({ id, owner: user, name: String(f.name), blob }));
  }
  save(); toast('Respaldo restaurado'); go(view);
}

setTimeout(() => { $('splash').hidden = true; showLogin(); }, 1600);

/* ---------- Chispas y rayos del inicio ---------- */
(() => {
  const c = $('sky'), x = c.getContext('2d');
  if (!x || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const sparks = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), v: .002 + Math.random() * .006, s: 1 + Math.random() * 2.5 }));
  let bolt = null, life = 0;
  (function draw() {
    requestAnimationFrame(draw);
    if ($('login').hidden) return;
    const W = c.width = c.clientWidth, H = c.height = c.clientHeight;
    for (const p of sparks) {
      p.y -= p.v; if (p.y < 0) { p.y = 1; p.x = Math.random(); }
      x.fillStyle = p.s > 2.4 ? '#fff3b0' : '#ff8a1f';
      x.globalAlpha = p.y; x.fillRect(p.x * W, p.y * H, p.s, p.s * 3);
    }
    if (!bolt && Math.random() < .025) {
      let px = Math.random() < .5 ? W * .08 : W * .92, py = 0;
      bolt = [[px, py]]; life = 9;
      while (py < H * .8) { px += (Math.random() - .5) * 50; py += 20 + Math.random() * 25; bolt.push([px, py]); }
    }
    if (bolt) {
      x.globalAlpha = life / 9; x.strokeStyle = '#fff6c2'; x.lineWidth = 2.5; x.shadowColor = '#ffb21a'; x.shadowBlur = 18;
      x.beginPath(); bolt.forEach(([a, b]) => x.lineTo(a, b)); x.stroke();
      if (--life <= 0) bolt = null;
    }
    x.globalAlpha = 1;
  })();
})();
