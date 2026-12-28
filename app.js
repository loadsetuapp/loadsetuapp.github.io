// LoadSetu – customer, transporter & admin app (Firebase Auth + Firestore)
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, RecaptchaVerifier, signInWithPhoneNumber, signOut } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore, doc, getDoc, setDoc, updateDoc, addDoc, collection, query, where, onSnapshot, orderBy, limit } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { firebaseConfig, LOGIN, SUPPORT, UPI, BRAND } from './config.js';

/* ---------------- helpers ---------------- */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = v => '₹' + Math.round(+v || 0).toLocaleString('en-IN');
const now = () => Date.now();
const ago = t => { if (!t) return 'never'; const m = Math.round((now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };
const dt = t => t ? new Date(t).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–';
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const rnd = n => { const a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a, b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join(''); };
let toastT; const toast = m => { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3000); };

const CITIES = { 'Delhi': [28.61, 77.21], 'Gurugram': [28.46, 77.03], 'Manesar': [28.36, 76.94], 'Noida': [28.54, 77.39], 'Faridabad': [28.41, 77.32], 'Ghaziabad': [28.67, 77.45], 'Bahadurgarh': [28.69, 76.92], 'Sonipat': [28.99, 77.02], 'Panipat': [29.39, 76.97], 'Karnal': [29.69, 76.99], 'Ambala': [30.38, 76.78], 'Rohtak': [28.89, 76.61], 'Hisar': [29.15, 75.72], 'Rewari': [28.2, 76.62], 'Bhiwadi': [28.21, 76.86], 'Neemrana': [27.99, 76.38], 'Jaipur': [26.91, 75.79], 'Chandigarh': [30.73, 76.78], 'Ludhiana': [30.9, 75.85], 'Jalandhar': [31.33, 75.58], 'Amritsar': [31.63, 74.87], 'Dehradun': [30.32, 78.03], 'Haridwar': [29.95, 78.16], 'Meerut': [28.98, 77.71], 'Agra': [27.18, 78.01], 'Lucknow': [26.85, 80.95], 'Kanpur': [26.45, 80.33], 'Varanasi': [25.32, 82.97], 'Patna': [25.59, 85.14], 'Kolkata': [22.57, 88.36], 'Indore': [22.72, 75.86], 'Bhopal': [23.26, 77.41], 'Ahmedabad': [23.02, 72.57], 'Surat': [21.17, 72.83], 'Mumbai': [19.08, 72.88], 'Pune': [18.52, 73.86], 'Nagpur': [21.15, 79.09], 'Hyderabad': [17.39, 78.49], 'Bengaluru': [12.97, 77.59], 'Chennai': [13.08, 80.27] };
const CNAMES = Object.keys(CITIES);
const VEHICLES = ['Tata Ace / Mini (1 T)', 'Pickup 407 (2.5 T)', 'LCV 14 ft (4 T)', 'LCV 17 ft (7 T)', 'Truck 19 ft (9 T)', 'Truck 22 ft (12 T)', 'Container 32 ft SXL (7 T)', 'Container 32 ft MXL (15 T)', 'Trailer 40 ft (25 T)', 'Open body 10 wheel (21 T)', 'Open body 14 wheel (30 T)'];
const MS = [['confirmed', 'Booked'], ['assigned', 'Vehicle assigned'], ['reached_pickup', 'Reached pickup'], ['loaded', 'Loaded'], ['in_transit', 'In transit'], ['reached_destination', 'Reached destination'], ['delivered', 'Delivered']];
const msIdx = s => MS.findIndex(m => m[0] === s);
const msName = s => s === 'requested' ? 'Waiting for transporter' : s === 'declined' ? 'Declined by transporter' : (MS[msIdx(s)] || [s, s])[1];
const km = (a, b) => { const A = CITIES[a], B = CITIES[b]; if (!A || !B) return null; const r = x => x * Math.PI / 180, dLa = r(B[0] - A[0]), dLo = r(B[1] - A[1]); const h = Math.sin(dLa / 2) ** 2 + Math.cos(r(A[0])) * Math.cos(r(B[0])) * Math.sin(dLo / 2) ** 2; return Math.round(6371 * 2 * Math.asin(Math.sqrt(h)) * 1.25); };
const cap = v => { const m = /\(([\d.]+) T\)/.exec(v || ''); return m ? +m[1] : 0; };          // vehicle capacity in tonnes
const fitVehicles = w => VEHICLES.filter(v => cap(v) >= w);
const capCheck = (veh, w) => { const c = cap(veh); if (!c || !w || w <= c) return ''; const ok = fitVehicles(w); return `${w} T is more than ${veh} can carry (${c} T). ` + (ok.length ? 'Choose: ' + ok.join(', ') : 'Please split the load into more trucks.'); };
const gkm = (pos, city) => { const B = CITIES[city]; if (!pos || !B) return 1e9; const r = x => x * Math.PI / 180, dLa = r(B[0] - pos.lat), dLo = r(B[1] - pos.lng); const h = Math.sin(dLa / 2) ** 2 + Math.cos(r(pos.lat)) * Math.cos(r(B[0])) * Math.sin(dLo / 2) ** 2; return 6371 * 2 * Math.asin(Math.sqrt(h)); };
const GEO_KM = 20;   // truck within this distance of the city counts as "reached" (we only know the city, not the exact address)
const bothPaid = b => b.feeStatus?.customer === 'paid' && b.feeStatus?.transporter === 'paid';
const DEF_CFG = { limitT: 10, custLow: 100, custHigh: 200, transLow: 100, transHigh: 200, maxWeight: 30 };   // flat fee: up to limitT tonnes → Low, above → High
function fees(cfg, freight, weight) {
  const c = Object.assign({}, DEF_CFG, cfg || {}), hi = +weight > +c.limitT;
  return { customer: +(hi ? c.custHigh : c.custLow), transporter: +(hi ? c.transHigh : c.transLow) };
}
const feeText = (w) => { const c = Object.assign({}, DEF_CFG, S.cfg); return w === 'customer' ? `${inr(c.custLow)} up to ${c.limitT} T · ${inr(c.custHigh)} above ${c.limitT} T` : `${inr(c.transLow)} up to ${c.limitT} T · ${inr(c.transHigh)} above ${c.limitT} T`; };
const maxW = () => +(Object.assign({}, DEF_CFG, S.cfg).maxWeight) || 30;
const slabsOut = sl => sl.map(([upto, fee]) => ({ upto, fee }));   // Firestore can't store nested arrays
const slabsIn = sl => (sl || []).map(x => Array.isArray(x) ? x : [x.upto, x.fee]);
function freshness(g) { if (!g || !g.at) return ['No GPS yet', '']; const m = (now() - g.at) / 60000; return m <= 5 ? ['Live', 'g'] : m <= 30 ? ['Delayed', 'a'] : ['GPS offline', 'red']; }

/* ---------------- firebase ---------------- */
const configured = !String(firebaseConfig.apiKey).startsWith('PASTE');
let auth, db;
if (configured) { const app = initializeApp(firebaseConfig); auth = getAuth(app); db = getFirestore(app); }
const S = { user: null, profile: null, admin: false, loads: [], quotes: [], bookings: [], users: [], audit: [], rates: [], cfg: DEF_CFG, view: '', track: null };
let unsubs = [];
const stopAll = () => { unsubs.forEach(u => u()); unsubs = []; };
const listen = (q, key, map) => unsubs.push(onSnapshot(q, s => { S[key] = s.docs.map(d => Object.assign({ id: d.id }, d.data())); if (map) map(); render(); }, e => console.warn(key, e.message)));
const audit = (action, entity) => addDoc(collection(db, 'audit'), { at: now(), uid: S.user.uid, actor: S.profile ? S.profile.name : 'Admin', role: S.profile ? S.profile.role : 'admin', action, entity }).catch(() => {});

/* ---------------- GPS (driver phone) ---------------- */
const GPS = { watch: null, bookingId: null, last: 0, lastPos: null };
function startGps(b) {
  if (!('geolocation' in navigator)) return toast('This phone does not support GPS');
  stopGps();
  GPS.bookingId = b.id; GPS.last = 0;
  GPS.watch = navigator.geolocation.watchPosition(async p => {
    const pos = { lat: +p.coords.latitude.toFixed(5), lng: +p.coords.longitude.toFixed(5), at: now(), speed: p.coords.speed != null ? Math.round(p.coords.speed * 3.6) : null, src: 'phone' };
    const moved = GPS.lastPos ? Math.hypot(pos.lat - GPS.lastPos.lat, pos.lng - GPS.lastPos.lng) > 0.002 : true;
    if (now() - GPS.last < 60000 && !moved) return;               // at most once a minute unless the vehicle moved ~200 m
    if (now() - GPS.last < 20000) return;
    GPS.last = now(); GPS.lastPos = pos;
    const cur = S.bookings.find(x => x.id === GPS.bookingId); if (!cur) return;
    await pushGps(cur, pos);
  }, err => { if (err.code === 1) { toast('Please allow location permission for LoadSetu'); stopGps(); render(); } else toast('GPS signal weak – will keep trying'); },   // keep watching on temporary signal loss
  { enableHighAccuracy: true, maximumAge: 15000, timeout: 30000 });
  toast('Live GPS started. Keep LoadSetu open during the trip.'); render();
}
function stopGps() { if (GPS.watch != null) navigator.geolocation.clearWatch(GPS.watch); GPS.watch = null; GPS.bookingId = null; }
async function pushGps(b, pos) {
  const trail = (b.trail || []).concat([pos]).slice(-120);
  await updateDoc(doc(db, 'bookings', b.id), { gps: pos, trail });
  if (b.token) await updateDoc(doc(db, 'tracking', b.token), { gps: pos, trail, updatedAt: now() }).catch(() => {});
  if (pos.src === 'manual') return;
  // automatic milestones from the driver's GPS
  const dP = gkm(pos, b.pickup), dD = gkm(pos, b.drop);
  if (b.status === 'assigned' && dP <= GEO_KM) await setStatus(b, 'reached_pickup', true);
  else if (b.status === 'loaded' && dP > GEO_KM && dD > GEO_KM) await setStatus(b, 'in_transit', true);
  else if (['loaded', 'in_transit'].includes(b.status) && dD <= GEO_KM) await setStatus(b, 'reached_destination', true);
}
async function setStatus(b, s, auto) {
  if (b.status === s) return;
  await updateDoc(doc(db, 'bookings', b.id), { status: s, events: (b.events || []).concat([{ s, at: now(), auto: !!auto }]) });
  b.status = s;
  if (b.token) await updateDoc(doc(db, 'tracking', b.token), { status: s, updatedAt: now() }).catch(() => {});
  if (s === 'delivered' && GPS.bookingId === b.id) stopGps();
  audit((auto ? 'Auto (GPS) milestone: ' : 'Milestone: ') + msName(s), b.bookingId);
  if (auto) toast('GPS: ' + msName(s));
}

/* ---------------- render ---------------- */
function tabs() {
  const t = [];
  if (S.profile) t.push([S.profile.role === 'customer' ? 'home' : 'home', S.profile.role === 'customer' ? 'My shipments' : 'Loads & trips']);
  if (S.admin) t.push(['admin', 'Admin']);
  if (S.user) t.push(['account', 'Account']);
  $('tabs').innerHTML = t.map(([v, n]) => `<a data-nav="${v}" class="${S.view === v ? 'on' : ''}">${n}</a>`).join('');
}
function render() {
  tabs();
  const keep = document.activeElement && document.activeElement.closest && document.activeElement.closest('[data-keep]');
  if (keep || $('dlg').classList.contains('on')) return;
  const app = $('app');
  if (S.track) { app.innerHTML = trackPage(); drawTrackMap(); return; }
  if (!configured) { app.innerHTML = `<div class="card login"><h3>Setup needed</h3><p>Open <b>config.js</b> and paste your Firebase project settings. See SETUP guide.</p></div>`; return; }
  if (!S.user) { app.innerHTML = loginView(); return; }
  if (S.view === 'account') { app.innerHTML = accountView(); return; }
  if (S.view === 'admin' && S.admin) { app.innerHTML = adminView(); return; }
  if (!S.profile) { app.innerHTML = S.admin ? adminView() : onboardView(); return; }
  if (S.profile.role === 'transporter' && !['submitted', 'approved'].includes(S.profile.kycStatus)) { app.innerHTML = kycForm(true); return; }
  app.innerHTML = S.profile.role === 'customer' ? customerView() : transporterView();
  rateBox();
}

function loginView() {
  return `<div class="login card"><h3 style="font-size:28px">Welcome to LoadSetu</h3><p class="small" style="margin:2px 0 8px;font-weight:700">by ${esc(BRAND.owner)}</p><p class="muted">Book trucks, get quotes, track your goods. Transporters: find loads for your trucks.</p>
    ${LOGIN.phone ? `<form id="phoneF" data-keep><label for="ph">Mobile number</label><div class="row" style="flex-wrap:nowrap"><span class="pill" style="padding:12px">+91</span><input id="ph" inputmode="numeric" maxlength="10" placeholder="10-digit mobile" required></div>
      <div id="otpBox" style="display:none"><label for="otp">OTP</label><input id="otp" inputmode="numeric" maxlength="6" placeholder="6-digit OTP"></div>
      <button class="btn red wide" style="margin-top:12px" id="phBtn">Send OTP</button></form>` : ''}
    ${LOGIN.phone && LOGIN.google ? '<div class="or">or</div>' : ''}
    ${LOGIN.google ? `<button class="btn ghost wide" data-act="google">Continue with Google</button>` : ''}
    <p class="note">By continuing you agree to the <a href="terms.html">Terms</a> and <a href="privacy.html">Privacy policy</a>.</p></div>`;
}
function onboardView() {
  if (!S.onbRole) return `<div class="hero"><div class="title"><h1>Set up your LoadSetu account</h1><p>First tell us how you will use LoadSetu.</p></div>
    <div class="grid2" style="margin-top:16px"><button class="card choice" data-act="role" data-r="customer"><b>📦 I am a Customer</b><span>I need trucks to send my goods</span></button>
    <button class="card choice" data-act="role" data-r="transporter"><b>🚚 I am a Transporter</b><span>I have trucks and want loads</span></button></div></div>`;
  return S.onbRole === 'customer' ? customerForm() : kycForm(false);
}
const back = `<button type="button" class="btn sm ghost" data-act="role" data-r="">← Change</button>`;
function customerForm() {
  return `<div class="hero"><div class="title"><h1>Customer account</h1><p>Post loads, see transporter rates and track your goods.</p></div>
    <form class="card" id="onb" data-role="customer" data-keep><div class="row" style="justify-content:space-between"><h3 style="margin:0">Your details</h3>${back}</div>
      <label for="o_name">Name / company name</label><input id="o_name" required>
      <div class="grid2"><div><label for="o_mob">Mobile</label><input id="o_mob" inputmode="tel" maxlength="10" pattern="[6-9][0-9]{9}" title="10-digit mobile number" required></div><div><label for="o_mail">Email</label><input id="o_mail" type="email" value="${esc(S.user.email || '')}" required></div></div>
      <div class="grid2"><div><label for="o_city">City</label><select id="o_city">${CNAMES.map(c => `<option ${c === 'Gurugram' ? 'selected' : ''}>${c}</option>`).join('')}</select></div><div><label for="o_gst">GSTIN (optional)</label><input id="o_gst" maxlength="15" style="text-transform:uppercase"></div></div>
      <button class="btn red" type="submit" style="margin-top:14px">Create customer account</button></form></div>`;
}
function kycForm(existing) {
  const p = S.profile || {};
  return `<div class="hero"><div class="title"><h1>Transporter KYC</h1><p>Complete KYC to see customer loads. Your documents are seen only by LoadSetu admin.</p></div>
    ${p.kycStatus === 'rejected' ? `<div class="lock" style="margin-bottom:12px">Your KYC was not accepted${p.kycNote ? ': <b>' + esc(p.kycNote) + '</b>' : ''}. Please correct and submit again.</div>` : ''}
    <form class="card" id="${existing ? 'kycF' : 'onb'}" data-role="transporter" data-keep><div class="row" style="justify-content:space-between"><h3 style="margin:0">KYC details</h3>${existing ? '' : back}</div>
      <label for="o_name">Name / transport company name</label><input id="o_name" required value="${esc(p.name || '')}">
      <div class="grid2"><div><label for="o_mob">Contact no.</label><input id="o_mob" inputmode="tel" maxlength="10" pattern="[6-9][0-9]{9}" title="10-digit mobile number" required value="${esc(p.mobile || '')}"></div><div><label for="o_mail">Email ID</label><input id="o_mail" type="email" required value="${esc(p.email || S.user.email || '')}"></div></div>
      <div class="grid2"><div><label for="o_city">City</label><select id="o_city">${CNAMES.map(c => `<option ${c === (p.city || 'Gurugram') ? 'selected' : ''}>${c}</option>`).join('')}</select></div><div><label for="o_vno">Vehicle number (as on RC)</label><input id="o_vno" required placeholder="HR55AB1234" style="text-transform:uppercase"></div></div>
      <div class="grid2"><div><label for="o_idt">ID proof</label><select id="o_idt"><option value="GSTIN">GST number</option><option value="PAN">PAN</option><option value="Aadhaar">Aadhaar</option></select></div><div><label for="o_idn">ID number</label><input id="o_idn" required style="text-transform:uppercase"></div></div>
      <p class="small muted" style="margin:4px 0 0">For Aadhaar, only the last 4 digits are saved.</p>
      <label for="o_rc">Vehicle RC (photo or PDF)</label><input id="o_rc" type="file" accept="image/*,application/pdf" required>
      <label class="row" style="margin-top:12px;color:var(--ink);font-weight:500"><input type="checkbox" id="o_ok" required style="width:auto"> I confirm these details are correct and allow LoadSetu to verify them.</label>
      <button class="btn red" type="submit" style="margin-top:14px">Submit KYC</button></form></div>`;
}
const ID_RX = { GSTIN: /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, PAN: /^[A-Z]{5}\d{4}[A-Z]$/, Aadhaar: /^\d{12}$/ };
async function fileData(file) {
  if (!file) throw new Error('Please attach the vehicle RC');
  if (file.type === 'application/pdf') { if (file.size > 700 * 1024) throw new Error('PDF is too big (max 700 KB). Please upload a photo of the RC instead.'); return await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); }); }
  if (!file.type.startsWith('image/')) throw new Error('RC must be a photo or PDF');
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Could not read this photo')); i.src = URL.createObjectURL(file); });
  for (const [mx, q] of [[1400, 0.7], [1100, 0.55], [800, 0.5]]) {
    const s = Math.min(1, mx / Math.max(img.width, img.height)), cv = document.createElement('canvas'); cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); const d = cv.toDataURL('image/jpeg', q); if (d.length < 850000) return d;
  }
  throw new Error('Photo is too large. Please take a closer photo of the RC.');
}
async function saveKyc(isNew) {
  // read every field first: the screen can redraw while the RC uploads
  const idType = $('o_idt').value, raw = $('o_idn').value.replace(/\s/g, '').toUpperCase(), vno = $('o_vno').value.replace(/[\s-]/g, '').toUpperCase();
  const F = { name: $('o_name').value.trim(), mobile: $('o_mob').value.trim(), email: $('o_mail').value.trim(), city: $('o_city').value, file: $('o_rc').files[0] };
  if (!ID_RX[idType].test(raw)) throw new Error('Please enter a valid ' + (idType === 'GSTIN' ? 'GST number (15 characters)' : idType === 'PAN' ? 'PAN (e.g. ABCDE1234F)' : 'Aadhaar number (12 digits)'));
  if (!/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}$/.test(vno)) throw new Error('Please enter a valid vehicle number, e.g. HR55AB1234');
  const idNumber = idType === 'Aadhaar' ? 'XXXX XXXX ' + raw.slice(-4) : raw, idMasked = idType === 'Aadhaar' ? idNumber : raw.slice(0, 2) + '•••••' + raw.slice(-3);
  toast('Uploading RC…'); const rc = await fileData(F.file);
  await setDoc(doc(db, 'kyc', S.user.uid), { idType, idNumber, vehicleNo: vno, rcFile: rc, rcName: F.file.name, submittedAt: now() });
  const base = { name: F.name, mobile: F.mobile, email: F.email, city: F.city, idType, idMasked, vehicleNo: vno, gstin: idType === 'GSTIN' ? raw : (S.profile?.gstin || ''), kycStatus: 'submitted', kycAt: now() };
  if (isNew) { const p = Object.assign({ role: 'transporter', tier: 1, createdAt: now() }, base); await setDoc(doc(db, 'users', S.user.uid), p); S.profile = p; audit('Registered transporter (KYC submitted)', p.name); }
  else { await updateDoc(doc(db, 'users', S.user.uid), Object.assign({ kycNote: '' }, base)); Object.assign(S.profile, base); audit('KYC submitted', base.name); }
}
function accountView() {
  const p = S.profile || {};
  return `<div class="card" style="max-width:560px"><h3>Account</h3>
    <div class="kv" style="flex-direction:column;gap:4px;font-size:15px"><span>Business: <b>${esc(p.name || '–')}</b></span><span>Role: <b>${esc(p.role || (S.admin ? 'admin' : '–'))}</b></span><span>Mobile: <b>${esc(p.mobile || S.user.phoneNumber || '–')}</b></span><span>Login: <b>${esc(S.user.email || S.user.phoneNumber || '')}</b></span><span>Verification: <b>Tier ${esc(p.tier || 1)}</b></span><span class="small">User ID (for admin setup): <code>${esc(S.user.uid)}</code></span></div>
    <p class="note">Need help? Call or WhatsApp ${esc(SUPPORT.phone)} · <a href="https://wa.me/${esc(SUPPORT.whatsapp)}">Open WhatsApp</a></p>
    <div class="row" style="margin-top:14px"><button class="btn ghost" data-act="logout">Log out</button></div></div>`;
}

function loadCard(l, mode) {
  const qs = S.quotes.filter(q => q.loadId === l.id), d = km(l.pickup, l.drop);
  const st = l.status === 'open' ? `<span class="pill red">Open${mode === 'customer' ? ' · ' + qs.length + ' quote' + (qs.length === 1 ? '' : 's') : ''}</span>` : `<span class="pill">${esc(l.status)}</span>`;
  let body = '';
  if (mode === 'customer' && l.status === 'open') {
    body = qs.length ? qs.slice().sort((a, b) => a.freight - b.freight).map(q => `<div class="quote"><div><b>${inr(q.freight)}</b> · ${esc(q.transporterName)} <span class="pill">Tier ${esc(q.transporterTier || 1)}</span><div class="small muted">${esc(q.vehicleType)} · placement ${esc(q.placement)}${q.terms ? ' · ' + esc(q.terms) : ''}</div></div><button class="btn sm red" data-act="accept" data-id="${esc(q.id)}">Accept</button></div>`).join('')
      : `<p class="small muted">Waiting for quotes from transporters…</p>`;
    body += `<div class="row" style="margin-top:8px"><button class="btn sm ghost" data-act="cancelLoad" data-id="${esc(l.id)}">Cancel load</button></div>`;
  }
  if (mode === 'transporter') { const mine = qs.find(q => q.transporterId === S.user.uid); body = mine ? `<p class="small">Your quote: <b>${inr(mine.freight)}</b> · ${esc(mine.status)}</p>` : `<button class="btn sm red" data-act="quote" data-id="${esc(l.id)}">Send quote</button>`; }
  return `<div class="item"><div class="top"><div class="route">${esc(l.pickup)} → ${esc(l.drop)}</div>${st}</div>
    <div class="kv"><span><b>${esc(l.material)}</b></span><span>${esc(l.weight)} T</span><span>${esc(l.vehicleType)}</span><span>Loading ${esc(l.loadDate)}</span>${d ? `<span>~${d} km</span>` : ''}${l.expectedFreight ? `<span>Expected ${inr(l.expectedFreight)}</span>` : ''}${l.notes ? `<span>${esc(l.notes)}</span>` : ''}</div>${body}</div>`;
}
function bookingCard(b, mode) {
  const i = msIdx(b.status), [fl, fc] = freshness(b.gps);
  const steps = MS.map((m, k) => `<div class="st ${k <= i ? 'done' : ''} ${k === i ? 'now' : ''}">${m[1]}</div>`).join('');
  let actions = '';
  if (b.status === 'requested') {
    actions = mode === 'transporter' ? `<span class="pill a">New booking from your rate chart</span><button class="btn sm red" data-act="reqAccept" data-id="${esc(b.id)}">Accept booking</button><button class="btn sm ghost" data-act="reqDecline" data-id="${esc(b.id)}">Decline</button>` : `<span class="pill a">Waiting for ${esc(b.transporterName)} to confirm</span>`;
  } else if (b.status === 'declined') {
    actions = mode === 'customer' ? `<span class="pill red">Declined by transporter</span><button class="btn sm red" data-act="repost" data-id="${esc(b.id)}">Get other quotes</button>` : `<span class="pill">You declined this booking</span>`;
  } else if (!bothPaid(b) && b.status !== 'delivered') {
    const p = w => b.feeStatus?.[w] === 'paid' ? '<span class="pill g">paid ✓</span>' : (b.feeClaims && b.feeClaims[w] ? '<span class="pill a">sent · checking</span>' : '<span class="pill red">due</span>');
    actions = `<div class="lock">🔒 Trip starts after both LoadSetu fees are confirmed. Customer fee ${p('customer')} · Transporter fee ${p('transporter')}<br><span class="small muted">${mode === 'customer' ? 'After your fee is confirmed you get the transporter\'s mobile number.' : 'After your fee is confirmed you get the customer\'s mobile number.'}</span></div>`;
  } else if (mode === 'transporter' && b.status !== 'delivered') {
    if (!b.vehicleNo) actions = `<button class="btn sm red" data-act="assign" data-id="${esc(b.id)}">Assign vehicle & driver</button>`;
    else { const nx = MS[i + 1]; const on = GPS.bookingId === b.id;
      actions = `${b.status === 'reached_destination' && !b.freightReceived ? `<button class="btn sm red" data-act="freightRecd" data-id="${esc(b.id)}">Freight payment received ✓</button>` : ''}${nx ? `<button class="btn sm ${b.status === 'reached_destination' ? 'ghost' : 'red'}" data-act="ms" data-id="${esc(b.id)}" data-s="${nx[0]}">Mark: ${nx[1]}</button>` : ''}
        ${on ? `<span class="live">Live GPS on</span><button class="btn sm ghost" data-act="gpsStop">Stop GPS</button>` : `<button class="btn sm ghost" data-act="gpsStart" data-id="${esc(b.id)}">Start live GPS (this phone)</button>`}
        <button class="btn sm ghost" data-act="gpsman" data-id="${esc(b.id)}">Enter location</button>`; }
  }
  if (mode === 'customer' && b.status === 'reached_destination') actions = `<span class="small">Truck has reached ${esc(b.drop)}.</span><button class="btn sm red" data-act="goodsRecd" data-id="${esc(b.id)}">Goods received ✓</button>`;
  if (mode === 'transporter' && b.status === 'delivered' && !b.freightReceived) actions = `<button class="btn sm red" data-act="freightRecd" data-id="${esc(b.id)}">Freight payment received ✓</button>`;
  if (mode === 'customer' && b.status === 'delivered' && !b.rating) actions = `<span class="small">Rate transporter:</span> ${[1, 2, 3, 4, 5].map(r => `<button class="btn sm ghost" data-act="rate" data-id="${esc(b.id)}" data-r="${r}">${r}★</button>`).join('')}`;
  const myFee = mode === 'transporter' ? [b.feeTransporter, b.feeStatus?.transporter] : [b.feeCustomer, b.feeStatus?.customer];
  const showPay = !['requested', 'declined'].includes(b.status);
  return `<div class="item"><div class="top"><div><span class="pill">${esc(b.bookingId)}</span> <span class="route">${esc(b.pickup)} → ${esc(b.drop)}</span></div><div>GPS: <span class="pill ${fc}">${fl}</span> <span class="small muted">${b.gps ? 'updated ' + ago(b.gps.at) : ''}</span></div></div>
    <div class="kv"><span>Freight <b>${inr(b.freight)}</b></span><span>${esc(b.material)} · ${esc(b.weight)} T</span><span>${mode === 'customer' ? 'Transporter <b>' + esc(b.transporterName) + '</b>' : 'Customer <b>' + esc(b.customerName) + '</b>'}</span><span>Vehicle <b>${esc(b.vehicleNo || 'not assigned')}</b>${b.driverName ? ' · ' + esc(b.driverName) : ''}</span>${mode === 'transporter' && b.customerMobile ? `<span>Customer mobile <b>${esc(b.customerMobile)}</b></span>` : ''}${mode === 'customer' && b.transporterMobile ? `<span>Transporter mobile <b>${esc(b.transporterMobile)}</b></span>` : ''}</div>
    <div class="steps">${steps}</div>
    <div class="row small" style="margin-top:6px"><span>Your platform fee: <b>${inr(myFee[0])}</b> ${myFee[1] === 'paid' ? '<span class="pill g">paid</span>' : (b.feeClaims && b.feeClaims[mode] ? '<span class="pill a">payment sent · checking</span>' : '<span class="pill a">due</span>')}</span>${showPay && myFee[1] !== 'paid' && (mode === 'customer' || mode === 'transporter') ? `<button class="btn sm red" data-act="pay" data-id="${esc(b.id)}" data-w="${mode}">Pay ${inr(myFee[0])} by UPI</button>` : ''}${b.rating ? `<span>Rated ${'★'.repeat(b.rating)}</span>` : ''}${b.goodsReceivedAt ? '<span class="pill g">Goods received ✓</span>' : ''}${b.freightReceived ? '<span class="pill g">Freight received ✓</span>' : ''}</div>
    <div class="row" style="margin-top:10px"><button class="btn sm ghost" data-act="map" data-id="${esc(b.id)}">View on map</button>${b.token ? `<button class="btn sm ghost" data-act="share" data-id="${esc(b.id)}">Share tracking link</button>` : ''}${actions}</div></div>`;
}

function customerView() {
  const u = S.user.uid, mine = S.loads.filter(l => l.customerId === u && l.status !== 'cancelled').sort((a, b) => b.createdAt - a.createdAt), bk = S.bookings.filter(b => !b.closed).sort((a, b) => b.createdAt - a.createdAt);
  return `<div class="hero"><div class="title"><p class="small muted">${esc(S.profile.name)} · Customer · Tier ${esc(S.profile.tier || 1)}</p><h1>See rates, book a truck, track it to delivery</h1>
    <p>Choose your route to see transporters' rates and book directly, or post your load to get quotes. Your mobile number is shared only with the transporter you book.</p>
    <div class="kpis" style="margin-top:20px"><div class="kpi"><b>${mine.filter(l => l.status === 'open').length}</b><span>Open loads</span></div><div class="kpi"><b>${S.quotes.filter(q => q.status === 'pending').length}</b><span>Quotes waiting</span></div><div class="kpi"><b>${bk.filter(b => b.status !== 'delivered').length}</b><span>Active bookings</span></div><div class="kpi"><b>${bk.filter(b => b.status === 'delivered').length}</b><span>Delivered</span></div></div></div>
    <form class="card" id="postLoad" data-keep><h3>Post a load</h3>
      <div class="grid2"><div><label for="l_pick">Pickup</label><select id="l_pick">${CNAMES.map(c => `<option ${c === (S.profile.city || 'Gurugram') ? 'selected' : ''}>${c}</option>`).join('')}</select></div><div><label for="l_drop">Destination</label><select id="l_drop">${CNAMES.map(c => `<option ${c === 'Jaipur' ? 'selected' : ''}>${c}</option>`).join('')}</select></div></div>
      <div class="grid2"><div><label for="l_mat">Material</label><input id="l_mat" placeholder="e.g. Machine parts" required></div><div><label for="l_wt">Weight (tonnes)</label><input id="l_wt" type="number" min="0.1" max="${maxW()}" step="0.1" required></div></div>
      <div class="grid2"><div><label for="l_veh">Vehicle type</label><select id="l_veh">${VEHICLES.map(v => `<option>${v}</option>`).join('')}</select></div><div><label for="l_date">Loading date</label><input id="l_date" type="date" value="${today()}" min="${today()}" required></div></div>
      <div class="grid2"><div><label for="l_exp">Expected freight ₹ (optional)</label><input id="l_exp" type="number" min="0" step="100"></div><div><label for="l_notes">Instructions (optional)</label><input id="l_notes" placeholder="e.g. covered body"></div></div>
      <div id="rateBox"></div>
      <div class="feebox">LoadSetu platform fee for you: <b>${feeText('customer')}</b> per confirmed booking. Maximum ${maxW()} T per request.</div>
      <div class="row" style="margin-top:12px"><button class="btn red" type="submit">Post load for quotes</button><span class="small muted">or book directly from the rate chart above</span></div></form></div>
    <div class="sec"><h2>My loads</h2>${mine.length ? mine.map(l => loadCard(l, 'customer')).join('') : '<div class="empty">No loads yet. Post your first load above.</div>'}</div>
    <div class="sec"><h2>My bookings & tracking</h2>${bk.length ? bk.map(b => bookingCard(b, 'customer')).join('') : '<div class="empty">Accept a quote to create a booking.</div>'}</div>`;
}
function transporterView() {
  const open = S.loads.filter(l => l.status === 'open' && l.customerId !== S.user.uid).sort((a, b) => b.createdAt - a.createdAt), bk = S.bookings.slice().sort((a, b) => b.createdAt - a.createdAt);
  const due = bk.filter(b => b.feeStatus?.transporter !== 'paid').reduce((s, b) => s + (+b.feeTransporter || 0), 0);
  return `<div class="title"><p class="small muted">${esc(S.profile.name)} · Transporter · Tier ${esc(S.profile.tier || 1)}</p><h1>Loads for your trucks</h1><p>Quote your freight. When a customer accepts, the trip appears below: assign the vehicle, update milestones and start live GPS from the driver's phone.</p></div>
    <div class="kpis" style="margin:20px 0"><div class="kpi"><b>${open.length}</b><span>Open loads</span></div><div class="kpi"><b>${S.quotes.filter(q => q.status === 'pending').length}</b><span>My pending quotes</span></div><div class="kpi"><b>${bk.filter(b => b.status !== 'delivered').length}</b><span>Active trips</span></div><div class="kpi"><b>${inr(due)}</b><span>Platform fee due</span></div></div>
    ${open.length ? open.map(l => loadCard(l, 'transporter')).join('') : '<div class="empty">No open loads right now. New loads appear here automatically.</div>'}
    <div class="sec"><h2>My rate chart</h2><p class="muted" style="margin-top:-4px">Customers see these rates when they enter a matching route and can book you directly. You still confirm each booking.</p>
      <form class="card" id="rateF" data-keep><div class="grid3"><div><label for="r_from">From</label><select id="r_from">${CNAMES.map(c => `<option ${c === (S.profile.city || 'Gurugram') ? 'selected' : ''}>${c}</option>`).join('')}</select></div><div><label for="r_to">To</label><select id="r_to">${CNAMES.map(c => `<option ${c === 'Jaipur' ? 'selected' : ''}>${c}</option>`).join('')}</select></div><div><label for="r_veh">Vehicle</label><select id="r_veh">${VEHICLES.map(v => `<option>${v}</option>`).join('')}</select></div></div>
        <div class="grid3"><div><label for="r_rate">Rate per trip ₹</label><input id="r_rate" type="number" min="500" step="100" required></div><div><label for="r_pl">Vehicle placement</label><select id="r_pl"><option>Same day</option><option>Next day</option><option>Within 2 days</option></select></div><div><label for="r_note">Terms (optional)</label><input id="r_note" placeholder="e.g. toll extra, 80% advance"></div></div>
        <div class="row" style="margin-top:12px"><button class="btn red" type="submit">Add / update rate</button><label class="row" style="margin:0;color:var(--ink)"><input type="checkbox" id="r_both" style="width:auto" checked> Same rate for return route</label></div></form>
      ${S.rates.length ? `<div class="scroll" style="margin-top:12px"><table><tr><th>Route</th><th>Vehicle</th><th class="num">Rate</th><th>Placement</th><th>Status</th><th></th></tr>${S.rates.slice().sort((x, y) => (x.from + x.to).localeCompare(y.from + y.to)).map(r => `<tr><td>${esc(r.from)} → ${esc(r.to)}</td><td>${esc(r.vehicleType)}</td><td class="num">${inr(r.rate)}</td><td>${esc(r.placement)}</td><td>${r.active ? '<span class="pill g">showing</span>' : '<span class="pill">paused</span>'}</td><td><button class="btn sm ghost" data-act="rateToggle" data-id="${esc(r.id)}">${r.active ? 'Pause' : 'Show'}</button></td></tr>`).join('')}</table></div>` : '<div class="empty" style="margin-top:12px">No rates yet. Add your regular routes so customers can book you directly.</div>'}</div>
    <div class="sec"><h2>My trips</h2>${bk.length ? bk.map(b => bookingCard(b, 'transporter')).join('') : '<div class="empty">Win a quote to get a trip.</div>'}</div>
    <div class="sec"><h2>Fee ledger</h2>${bk.length ? `<div class="scroll"><table><tr><th>Booking</th><th>Route</th><th class="num">Freight</th><th class="num">Your fee</th><th>Status</th></tr>${bk.map(b => `<tr><td>${esc(b.bookingId)}</td><td>${esc(b.pickup)} → ${esc(b.drop)}</td><td class="num">${inr(b.freight)}</td><td class="num">${inr(b.feeTransporter)}</td><td>${b.feeStatus?.transporter === 'paid' ? '<span class="pill g">paid</span>' : '<span class="pill a">due</span>'}</td></tr>`).join('')}</table></div>` : '<div class="empty">No fees yet.</div>'}</div>`;
}
function adminView() {
  const B = S.bookings, gmv = B.reduce((s, b) => s + (+b.freight || 0), 0), billed = B.reduce((s, b) => s + (+b.feeCustomer || 0) + (+b.feeTransporter || 0), 0);
  const coll = B.reduce((s, b) => s + (b.feeStatus?.customer === 'paid' ? +b.feeCustomer : 0) + (b.feeStatus?.transporter === 'paid' ? +b.feeTransporter : 0), 0);
  const stale = B.filter(b => b.status !== 'delivered' && b.vehicleNo && freshness(b.gps)[1] !== 'g');
  const c = Object.assign({}, DEF_CFG, S.cfg);
  return `<div class="title"><h1>LoadSetu operations</h1><p>All customers, transporters, loads, bookings, GPS freshness and platform fees.</p></div>
    <div class="kpis" style="margin:20px 0"><div class="kpi"><b>${S.loads.filter(l => l.status === 'open').length}</b><span>Open loads</span></div><div class="kpi"><b>${B.length}</b><span>Bookings</span></div><div class="kpi"><b>${B.filter(b => ['reached_pickup', 'loaded', 'in_transit'].includes(b.status)).length}</b><span>On the road</span></div><div class="kpi"><b>${stale.length}</b><span>GPS delayed / offline</span></div>
      <div class="kpi"><b>${inr(gmv)}</b><span>Freight booked (GMV)</span></div><div class="kpi"><b>${inr(billed)}</b><span>Fees billed</span></div><div class="kpi"><b>${inr(coll)}</b><span>Fees collected</span></div><div class="kpi"><b>${inr(billed - coll)}</b><span>Fees pending</span></div></div>
    <div class="row" style="margin:-6px 0 18px"><button class="btn red" data-act="xlsx">⬇ Download all records (Excel)</button><span class="small muted">Bookings, fees, freight received, loads, quotes, users, rates and audit log in one file.</span></div>
    <div class="sec"><h2>Bookings & fee ledger</h2>${B.length ? `<div class="scroll"><table><tr><th>Booking</th><th>Route</th><th>Customer</th><th>Transporter</th><th>Status</th><th>GPS</th><th class="num">Freight</th><th class="num">Cust. fee</th><th class="num">Trans. fee</th><th>Delivery</th><th></th></tr>
      ${B.slice().sort((a, b) => b.createdAt - a.createdAt).map(b => { const [fl, fc] = freshness(b.gps); const fee = (w, a) => `${inr(a)}${b.feeClaims && b.feeClaims[w] && b.feeStatus?.[w] !== 'paid' ? `<div class="small" style="color:var(--amber)">UTR ${esc(b.feeClaims[w].utr)}</div>` : ''} <button class="btn sm ${b.feeStatus?.[w] === 'paid' ? 'ghost' : 'red'}" data-act="fee" data-id="${esc(b.id)}" data-w="${w}">${b.feeStatus?.[w] === 'paid' ? 'paid ✓' : 'mark paid'}</button>`;
        return `<tr><td>${esc(b.bookingId)}<div class="small muted">${dt(b.createdAt)}</div></td><td>${esc(b.pickup)} → ${esc(b.drop)}</td><td>${esc(b.customerName)}<div class="small muted">${esc((S.users.find(u => u.id === b.customerId) || {}).mobile || '')}</div></td><td>${esc(b.transporterName)}<div class="small muted">${esc(b.vehicleNo || '')}</div></td><td>${esc(msName(b.status))}</td><td><span class="pill ${fc}">${fl}</span><div class="small muted">${b.gps ? ago(b.gps.at) : ''}</div></td><td class="num">${inr(b.freight)}</td><td class="num">${fee('customer', b.feeCustomer)}</td><td class="num">${fee('transporter', b.feeTransporter)}</td><td class="small">${b.goodsReceivedAt ? 'Goods recd ✓' : '–'}<br>${b.freightReceived ? 'Freight recd ✓' : 'Freight –'}</td><td><button class="btn sm ghost" data-act="map" data-id="${esc(b.id)}">Map</button></td></tr>`; }).join('')}</table></div>` : '<div class="empty">No bookings yet.</div>'}
      <p class="note">“Mark paid” records a fee received outside the app (UPI/bank). Add a payment gateway later for automatic confirmation.</p></div>
    <div class="sec"><h2>Loads & quotes</h2>${S.loads.length ? `<div class="scroll"><table><tr><th>Route</th><th>Customer</th><th>Material</th><th class="num">Weight</th><th>Date</th><th>Status</th><th class="num">Quotes</th><th class="num">Lowest</th></tr>${S.loads.slice().sort((a, b) => b.createdAt - a.createdAt).map(l => { const q = S.quotes.filter(x => x.loadId === l.id); return `<tr><td>${esc(l.pickup)} → ${esc(l.drop)}</td><td>${esc(l.customerName)}</td><td>${esc(l.material)}</td><td class="num">${esc(l.weight)} T</td><td>${esc(l.loadDate)}</td><td>${esc(l.status)}</td><td class="num">${q.length}</td><td class="num">${q.length ? inr(Math.min(...q.map(x => x.freight))) : '–'}</td></tr>`; }).join('')}</table></div>` : '<div class="empty">No loads yet.</div>'}</div>
    <div class="sec"><h2>Customers & transporters</h2>${S.users.length ? `<div class="scroll"><table><tr><th>Company</th><th>Role</th><th>Mobile</th><th>City</th><th>GSTIN / ID</th><th>Joined</th><th>KYC</th><th>Verification</th></tr>${S.users.slice().sort((a, b) => b.createdAt - a.createdAt).map(u => `<tr><td>${esc(u.name)}<div class="small muted">${esc(u.email || u.extra || '')}</div></td><td>${esc(u.role)}</td><td>${esc(u.mobile)}</td><td>${esc(u.city)}</td><td>${esc(u.gstin || u.idMasked || '–')}${u.vehicleNo ? '<div class="small muted">' + esc(u.vehicleNo) + '</div>' : ''}</td><td>${dt(u.createdAt)}</td><td>${u.role === 'transporter' ? `<span class="pill ${u.kycStatus === 'approved' ? 'g' : u.kycStatus === 'submitted' ? 'a' : 'red'}">${esc(u.kycStatus || 'not done')}</span>${u.kycStatus ? ` <button class="btn sm ghost" data-act="kycView" data-id="${esc(u.id)}">View</button>` : ''}` : '–'}</td><td><select data-tier="${esc(u.id)}" style="width:auto;padding:6px">${[1, 2, 3].map(t => `<option value="${t}" ${(+u.tier || 1) === t ? 'selected' : ''}>Tier ${t}</option>`).join('')}</select></td></tr>`).join('')}</table></div><p class="note">Tier 1: mobile verified · Tier 2: business & vehicle documents reviewed · Tier 3: field verification done.</p>` : '<div class="empty">No registrations yet.</div>'}</div>
    <div class="sec"><h2>Platform fee rules</h2><form class="card" id="cfgF" data-keep>
      <p class="small muted" style="margin-top:0">Flat fee by load weight. Applies to new bookings.</p>
      <div class="grid3"><div><label for="c_lim">Weight limit (tonnes)</label><input id="c_lim" type="number" step="0.5" value="${c.limitT}"></div><div><label for="c_max">Maximum weight per request (T)</label><input id="c_max" type="number" step="0.5" value="${c.maxWeight}"></div><div></div></div>
      <div class="grid2"><div><label for="c_cl">Customer fee up to limit ₹</label><input id="c_cl" type="number" value="${c.custLow}"></div><div><label for="c_ch">Customer fee above limit ₹</label><input id="c_ch" type="number" value="${c.custHigh}"></div></div>
      <div class="grid2"><div><label for="c_tl">Transporter fee up to limit ₹</label><input id="c_tl" type="number" value="${c.transLow}"></div><div><label for="c_th">Transporter fee above limit ₹</label><input id="c_th" type="number" value="${c.transHigh}"></div></div>
      <div class="row" style="margin-top:14px"><button class="btn red" type="submit">Save fee rules</button></div></form></div>
    <div class="sec"><h2>Transporter rate charts</h2>${S.rates.length ? `<div class="scroll"><table><tr><th>Transporter</th><th>Route</th><th>Vehicle</th><th class="num">Rate</th><th>Status</th><th>Updated</th></tr>${S.rates.slice().sort((x, y) => (x.from + x.to).localeCompare(y.from + y.to)).map(r => `<tr><td>${esc(r.transporterName)}</td><td>${esc(r.from)} → ${esc(r.to)}</td><td>${esc(r.vehicleType)}</td><td class="num">${inr(r.rate)}</td><td>${r.active ? 'showing' : 'paused'}</td><td>${dt(r.updatedAt)}</td></tr>`).join('')}</table></div>` : '<div class="empty">No rates added yet.</div>'}</div>
    <div class="sec"><h2>Audit log</h2>${S.audit.length ? `<div class="scroll"><table><tr><th>Time</th><th>By</th><th>Action</th><th>Entity</th></tr>${S.audit.map(a => `<tr><td>${dt(a.at)}</td><td>${esc(a.actor)} <span class="small muted">${esc(a.role)}</span></td><td>${esc(a.action)}</td><td>${esc(a.entity)}</td></tr>`).join('')}</table></div>` : '<div class="empty">No activity yet.</div>'}</div>`;
}
function trackPage() {
  const t = S.track; if (t === 'loading') return '<p class="muted">Loading shipment…</p>'; if (t === 'missing') return '<div class="empty">This tracking link is not valid or has expired.</div>';
  const i = msIdx(t.status), [fl, fc] = freshness(t.gps);
  return `<div class="title"><p class="small muted">Shipment tracking</p><h1>${esc(t.pickup)} → ${esc(t.drop)}</h1></div>
    <div class="item" style="margin-top:16px"><div class="top"><span class="pill">${esc(t.bookingId)}</span><div>GPS: <span class="pill ${fc}">${fl}</span> <span class="small muted">${t.gps ? 'last update ' + ago(t.gps.at) + ' (' + dt(t.gps.at) + ')' : ''}</span></div></div>
    <div class="kv"><span>Vehicle <b>${esc(t.vehicleNo || 'not assigned yet')}</b></span><span>Status <b>${esc(msName(t.status))}</b></span></div>
    <div class="steps">${MS.map((m, k) => `<div class="st ${k <= i ? 'done' : ''} ${k === i ? 'now' : ''}">${m[1]}</div>`).join('')}</div>
    <div id="tmap" class="map" style="margin-top:10px"></div>
    <p class="note">The marker shows the last GPS point reported by the vehicle. If GPS is not updating, the time of the last update is shown. Support: ${esc(SUPPORT.phone)}</p></div>`;
}

/* ---------------- rate chart box (customer form) ---------------- */
function rateBox() {
  const box = $('rateBox'); if (!box || !$('l_pick')) return;
  const p = $('l_pick').value, d = $('l_drop').value, v = $('l_veh').value;
  const route = S.rates.filter(r => r.active && r.from === p && r.to === d && r.transporterId !== S.user.uid);
  const exact = route.filter(r => r.vehicleType === v).sort((x, y) => x.rate - y.rate), other = route.filter(r => r.vehicleType !== v).sort((x, y) => x.rate - y.rate);
  const row = r => `<div class="quote"><div><b>${inr(r.rate)}</b> · ${esc(r.transporterName)} <span class="pill">Tier ${esc(r.transporterTier || 1)}</span><div class="small muted">${esc(r.vehicleType)} · placement ${esc(r.placement)}${r.note ? ' · ' + esc(r.note) : ''}</div></div><button type="button" class="btn sm red" data-act="bookRate" data-id="${esc(r.id)}">Book at ${inr(r.rate)}</button></div>`;
  box.innerHTML = `<div class="feebox" style="background:#fff;border:1.5px solid var(--line)"><b style="font-size:16px">Rate chart: ${esc(p)} → ${esc(d)}</b>
    ${exact.length ? exact.map(row).join('') : `<p class="small muted" style="margin:6px 0 0">No transporter rate yet for ${esc(v)} on this route.${other.length ? ' Other vehicles below.' : ' Post the load to get quotes.'}</p>`}
    ${other.length ? `<p class="small" style="margin:10px 0 0">Other vehicles on this route</p>` + other.slice(0, 5).map(row).join('') : ''}</div>`;
}
document.addEventListener('change', e => { if (['l_pick', 'l_drop', 'l_veh'].includes(e.target.id)) rateBox(); });

/* ---------------- maps (Leaflet + OpenStreetMap) ---------------- */
function mapInto(el, x) {
  if (!window.L) { el.textContent = 'Map could not load (no internet?)'; return; }
  const m = L.map(el, { zoomControl: true }); L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap contributors' }).addTo(m);
  const pts = []; const A = CITIES[x.pickup], B = CITIES[x.drop];
  if (A) { L.circleMarker(A, { radius: 8, color: '#111', fillOpacity: 1 }).addTo(m).bindTooltip('Pickup: ' + x.pickup); pts.push(A); }
  if (B) { L.circleMarker(B, { radius: 8, color: '#111', fillColor: '#fff', fillOpacity: 1 }).addTo(m).bindTooltip('Destination: ' + x.drop); pts.push(B); }
  if (A && B) L.polyline([A, B], { color: '#111', dashArray: '6 6', weight: 2 }).addTo(m);
  if (x.trail && x.trail.length) L.polyline(x.trail.map(p => [p.lat, p.lng]), { color: '#e4002b', weight: 4 }).addTo(m);
  if (x.gps) { const live = freshness(x.gps)[1] === 'g'; L.circleMarker([x.gps.lat, x.gps.lng], { radius: 10, color: '#fff', weight: 3, fillColor: live ? '#e4002b' : '#888', fillOpacity: 1 }).addTo(m).bindTooltip((x.vehicleNo || 'Vehicle') + ' · ' + ago(x.gps.at), { permanent: true }); pts.push([x.gps.lat, x.gps.lng]); }
  if (pts.length > 1) m.fitBounds(pts, { padding: [30, 30] }); else if (pts.length) m.setView(pts[0], 10); else m.setView([28.6, 77.2], 7);
  setTimeout(() => m.invalidateSize(), 200); return m;
}
let tmap = null; function drawTrackMap() { const el = $('tmap'); if (!el || typeof S.track !== 'object') return; if (tmap) tmap.remove(); tmap = mapInto(el, S.track); }

/* ---------------- dialogs ---------------- */
const dlg = html => { $('dlgBody').innerHTML = html; $('dlg').classList.add('on'); const f = $('dlgBody').querySelector('input,select'); f && f.focus(); };
const close = () => { $('dlg').classList.remove('on'); setTimeout(render, 30); };
$('dlg').addEventListener('click', e => { if (e.target.id === 'dlg' || e.target.dataset.close != null) close(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

/* ---------------- actions ---------------- */
let confirmation = null;
document.addEventListener('submit', async e => {
  const f = e.target; e.preventDefault();
  try {
    if (f.id === 'phoneF') {
      const ph = $('ph').value.replace(/\D/g, '');
      if (!confirmation) {
        if (!/^[6-9]\d{9}$/.test(ph)) return toast('Enter a valid 10-digit mobile number');
        $('phBtn').disabled = true;
        window._rv = window._rv || new RecaptchaVerifier(auth, 'recaptcha', { size: 'invisible' });
        confirmation = await signInWithPhoneNumber(auth, '+91' + ph, window._rv);
        $('otpBox').style.display = ''; $('phBtn').textContent = 'Verify OTP'; $('phBtn').disabled = false; $('otp').focus(); toast('OTP sent to +91 ' + ph);
      } else { await confirmation.confirm($('otp').value.trim()); confirmation = null; }
    }
    if (f.id === 'onb' && f.dataset.role === 'customer') {
      const gst = $('o_gst').value.trim().toUpperCase(); if (gst && !ID_RX.GSTIN.test(gst)) return toast('Please enter a valid GST number or leave it empty');
      const p = { role: 'customer', name: $('o_name').value.trim(), mobile: $('o_mob').value.trim(), email: $('o_mail').value.trim(), city: $('o_city').value, gstin: gst, tier: 1, createdAt: now() };
      await setDoc(doc(db, 'users', S.user.uid), p); S.profile = p; audit('Registered customer', p.name); document.activeElement.blur(); startData(); toast('Welcome to LoadSetu');
    }
    if ((f.id === 'onb' && f.dataset.role === 'transporter') || f.id === 'kycF') {
      const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
      try { await saveKyc(f.id === 'onb'); } catch (x) { btn.disabled = false; return toast(x.message || String(x)); }
      document.activeElement.blur(); startData(); toast('KYC submitted. You can now see customer loads.');
    }
    if (f.id === 'postLoad') {
      if ($('l_pick').value === $('l_drop').value) return toast('Pickup and destination must be different');
      if (+$('l_wt').value > maxW()) return toast('Maximum ' + maxW() + ' T per request. For more, post another request.');
      { const w = capCheck($('l_veh').value, +$('l_wt').value); if (w) return toast(w); }
      await addDoc(collection(db, 'loads'), { customerId: S.user.uid, customerName: S.profile.name, pickup: $('l_pick').value, drop: $('l_drop').value, material: $('l_mat').value.trim(), weight: +$('l_wt').value, vehicleType: $('l_veh').value, loadDate: $('l_date').value, expectedFreight: +$('l_exp').value || 0, notes: $('l_notes').value.trim(), status: 'open', createdAt: now() });
      audit('Posted load', $('l_pick').value + ' → ' + $('l_drop').value); f.reset(); document.activeElement.blur(); toast('Load posted. Transporters can now quote.'); render();
    }
    if (f.id === 'qF') {
      const l = S.loads.find(x => x.id === f.dataset.id);
      { const w = capCheck($('q_veh').value, +l.weight); if (w) return toast(w); }
      await addDoc(collection(db, 'quotes'), { loadId: l.id, customerId: l.customerId, transporterId: S.user.uid, transporterName: S.profile.name, transporterTier: S.profile.tier || 1, freight: +$('q_fr').value, vehicleType: $('q_veh').value, placement: $('q_pl').value, terms: $('q_terms').value.trim(), status: 'pending', createdAt: now() });
      audit('Quoted ' + inr($('q_fr').value), l.pickup + ' → ' + l.drop); close(); toast('Quote sent to the customer');
    }
    if (f.id === 'aF') {
      const b = S.bookings.find(x => x.id === f.dataset.id), veh = $('a_veh').value.trim().toUpperCase().replace(/\s/g, '');
      await updateDoc(doc(db, 'bookings', b.id), { vehicleNo: veh, driverName: $('a_drv').value.trim(), status: 'assigned', events: (b.events || []).concat([{ s: 'assigned', at: now() }]) });
      if (b.token) await updateDoc(doc(db, 'tracking', b.token), { vehicleNo: veh, status: 'assigned', updatedAt: now() });
      audit('Assigned vehicle ' + veh, b.bookingId); close(); toast('Vehicle assigned. The customer can see it now.');
    }
    if (f.id === 'gF') { const b = S.bookings.find(x => x.id === f.dataset.id), c = CITIES[$('g_city').value]; await pushGps(b, { lat: c[0], lng: c[1], at: now(), src: 'manual' }); close(); toast('Location updated'); }
    if (f.id === 'utrF') {
      const utr = $('utr').value.replace(/\s/g, ''); if (!/^[A-Za-z0-9]{8,22}$/.test(utr)) return toast('Please enter a valid UTR / reference number');
      const b = S.bookings.find(x => x.id === f.dataset.id), w = f.dataset.w;
      await updateDoc(doc(db, 'bookings', b.id), { feeClaims: Object.assign({}, b.feeClaims, { [w]: { utr, at: now() } }) });
      audit('Fee payment sent (' + w + ') UTR ' + utr, b.bookingId); close(); toast('Thank you. LoadSetu will confirm your payment shortly.');
    }
    if (f.id === 'rateF') {
      const from = $('r_from').value, to = $('r_to').value, veh = $('r_veh').value, rate = +$('r_rate').value;
      if (from === to) return toast('From and To must be different');
      const save = async (a, b) => { const id = S.user.uid + '_' + (a + '_' + b + '_' + veh).replace(/[^A-Za-z0-9]/g, ''); await setDoc(doc(db, 'rates', id), { transporterId: S.user.uid, transporterName: S.profile.name, transporterTier: S.profile.tier || 1, from: a, to: b, vehicleType: veh, rate, placement: $('r_pl').value, note: $('r_note').value.trim(), active: true, updatedAt: now() }); };
      await save(from, to); if ($('r_both').checked) await save(to, from);
      audit('Rate ' + inr(rate), from + ' → ' + to + ' · ' + veh); $('r_rate').value = ''; document.activeElement.blur(); toast('Rate saved. Customers can now book you on this route.');
    }
    if (f.id === 'cfgF') {
      const v = id => +$(id).value || 0;
      await setDoc(doc(db, 'config', 'fees'), { limitT: v('c_lim'), maxWeight: v('c_max'), custLow: v('c_cl'), custHigh: v('c_ch'), transLow: v('c_tl'), transHigh: v('c_th') });
      audit('Updated fee rules', 'config/fees'); document.activeElement.blur(); toast('Fee rules saved');
    }
  } catch (err) { console.error(err); toast('Error: ' + (err.code || err.message)); if (f.id === 'phoneF') { $('phBtn').disabled = false; confirmation = null; } }
});

document.addEventListener('click', async e => {
  const nav = e.target.closest('[data-nav]'); if (nav) { S.view = nav.dataset.nav; render(); window.scrollTo(0, 0); return; }
  const t = e.target.closest('[data-act]'); if (!t) return;
  const id = t.dataset.id, act = t.dataset.act;
  try {
    if (act === 'google') { const p = new GoogleAuthProvider(); try { await signInWithPopup(auth, p); } catch (err) { if (/popup/.test(err.code)) await signInWithRedirect(auth, p); else throw err; } }
    if (act === 'logout') { stopGps(); stopAll(); await signOut(auth); S.view = ''; S.onbRole = ''; }
    if (act === 'quote') {
      const l = S.loads.find(x => x.id === id), d = km(l.pickup, l.drop);
      dlg(`<form id="qF" data-id="${esc(id)}"><h3>Quote: ${esc(l.pickup)} → ${esc(l.drop)}</h3><p class="small muted">${esc(l.material)} · ${esc(l.weight)} T · ${esc(l.vehicleType)}${d ? ' · ~' + d + ' km' : ''}${l.expectedFreight ? ' · customer expects ' + inr(l.expectedFreight) : ''}</p>
        <label for="q_fr">Your freight ₹</label><input id="q_fr" type="number" min="500" step="100" required value="${l.expectedFreight || ''}">
        <div class="grid2"><div><label for="q_veh">Vehicle</label><select id="q_veh">${VEHICLES.map(v => `<option ${v === l.vehicleType ? 'selected' : ''}>${v}</option>`).join('')}</select></div><div><label for="q_pl">Vehicle placement</label><select id="q_pl"><option>Same day</option><option>Next day</option><option>Within 2 days</option></select></div></div>
        <label for="q_terms">Terms (optional)</label><input id="q_terms" placeholder="e.g. 80% advance, loading by customer">
        <div class="feebox" id="qFee"></div><div class="row" style="margin-top:12px"><button class="btn red">Send quote</button><button type="button" class="btn ghost" data-close>Cancel</button></div></form>`);
      const upd = () => { $('qFee').innerHTML = `If the customer accepts, your LoadSetu fee: <b>${inr(fees(S.cfg, +$('q_fr').value || 0, l.weight).transporter)}</b>`; }; $('q_fr').addEventListener('input', upd); upd();
    }
    if (act === 'accept') {
      const q = S.quotes.find(x => x.id === id), l = S.loads.find(x => x.id === q.loadId);
      if (!l || l.status !== 'open') return toast('This load is already booked');
      const fe = fees(S.cfg, q.freight, l.weight), d = new Date();
      const bid = 'LS-' + String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-' + rnd(4).toUpperCase();
      dlg(`<h3>Confirm booking</h3><p>${esc(l.pickup)} → ${esc(l.drop)} with <b>${esc(q.transporterName)}</b></p><div class="feebox">Agreed freight <b>${inr(q.freight)}</b><br>Your LoadSetu fee: <b>${inr(fe.customer)}</b></div>
        <p class="note">Freight is settled directly between you and the transporter. Mobile numbers are shared after both LoadSetu fees are confirmed.</p><div class="row" style="margin-top:12px"><button class="btn red" id="okBook">Confirm booking</button><button class="btn ghost" data-close>Cancel</button></div>`);
      $('okBook').onclick = async () => {
        $('okBook').disabled = true; const token = rnd(20);
        const base = { bookingId: bid, customerId: S.user.uid, transporterId: q.transporterId, pickup: l.pickup, drop: l.drop, status: 'confirmed' };
        const bref = await addDoc(collection(db, 'bookings'), Object.assign({}, base, { loadId: l.id, quoteId: q.id, customerName: S.profile.name, transporterName: q.transporterName, material: l.material, weight: l.weight, vehicleType: q.vehicleType, freight: q.freight, feeCustomer: fe.customer, feeTransporter: fe.transporter, feeStatus: { customer: 'due', transporter: 'due' }, token, events: [{ s: 'confirmed', at: now() }], createdAt: now() }));
        await setDoc(doc(db, 'tracking', token), Object.assign({}, base, { updatedAt: now() }));
        await updateDoc(doc(db, 'loads', l.id), { status: 'booked', bookingRef: bref.id });
        for (const x of S.quotes.filter(y => y.loadId === l.id)) await updateDoc(doc(db, 'quotes', x.id), { status: x.id === q.id ? 'accepted' : 'rejected' });
        audit('Booking confirmed ' + bid, inr(q.freight)); close(); toast('Booking ' + bid + ' confirmed');
      };
    }
    if (act === 'pay') {
      const b = S.bookings.find(x => x.id === id), w = t.dataset.w, amt = w === 'customer' ? b.feeCustomer : b.feeTransporter;
      if (String(UPI.id).startsWith('PASTE')) return toast('UPI payment is not set up yet. Please contact support: ' + SUPPORT.phone);
      const note = 'LoadSetu fee ' + b.bookingId;
      const link = 'upi://pay?pa=' + encodeURIComponent(UPI.id) + '&pn=' + encodeURIComponent(UPI.name) + '&am=' + amt + '&cu=INR&tn=' + encodeURIComponent(note);
      dlg(`<h3>Pay LoadSetu platform fee</h3>
        <div class="payee"><img src="icons/icon-192.png" alt=""><div><b>LoadSetu by ${esc(BRAND.owner)}</b><div class="small">Paying to: <b>${esc(UPI.name)}</b> · UPI ID <b>${esc(UPI.id)}</b></div></div></div>
        <div class="feebox">Amount <b>${inr(amt)}</b> · Booking ${esc(b.bookingId)}<br><span class="small">Check that your UPI app shows the name <b>${esc(UPI.name)}</b> before you pay.</span></div>
        <div class="row" style="margin-top:12px"><a class="btn red" href="${esc(link)}" style="text-decoration:none">Pay with UPI app</a><button class="btn ghost" data-act="copyupi">Copy UPI ID</button></div>
        <div id="qr" class="small muted" style="text-align:center;margin-top:8px"></div>
        <form id="utrF" data-id="${esc(b.id)}" data-w="${esc(w)}"><label for="utr">After paying, enter the UPI reference / UTR number (12 digits)</label><input id="utr" inputmode="numeric" maxlength="22" required placeholder="e.g. 436512345678">
        <div class="row" style="margin-top:12px"><button class="btn">I have paid</button><button type="button" class="btn ghost" data-close>Close</button></div></form>
        <p class="note">Only the platform fee is paid to LoadSetu. Freight is paid directly to the transporter. LoadSetu confirms the fee after checking the payment.</p>`);
      try { if (window.qrcode) { const q = qrcode(0, 'M'); q.addData(link); q.make(); $('qr').innerHTML = 'Or scan with any UPI app' + q.createSvgTag({ cellSize: 4, margin: 2 }); } } catch (x) { }
    }
    if (act === 'copyupi') { try { await navigator.clipboard.writeText(UPI.id); toast('UPI ID copied'); } catch (x) { toast('UPI ID: ' + UPI.id); } }
    if (act === 'bookRate') {
      const r = S.rates.find(x => x.id === id); const mat = $('l_mat').value.trim(), wt = +$('l_wt').value;
      if (!mat || !wt) { toast('Please enter material and weight first'); ($('l_mat').value ? $('l_wt') : $('l_mat')).focus(); return; }
      if (wt > maxW()) return toast('Maximum ' + maxW() + ' T per request. For more, post another request.');
      { const w = capCheck(r.vehicleType, wt); if (w) return toast(w); }
      const fe = fees(S.cfg, r.rate, wt), d = new Date(), date = $('l_date').value || today();
      const bid = 'LS-' + String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-' + rnd(4).toUpperCase();
      const form = { pickup: $('l_pick').value, drop: $('l_drop').value, material: mat, weight: wt, vehicleType: r.vehicleType, loadDate: date, notes: $('l_notes').value.trim() };
      dlg(`<h3>Book ${esc(r.transporterName)}</h3><p>${esc(form.pickup)} → ${esc(form.drop)} · ${esc(form.material)} · ${esc(form.weight)} T · ${esc(r.vehicleType)} · loading ${esc(date)}</p>
        <div class="feebox">Freight as per rate chart <b>${inr(r.rate)}</b>${r.note ? '<br><span class="small">' + esc(r.note) + '</span>' : ''}<br>Your LoadSetu fee: <b>${inr(fe.customer)}</b></div>
        <p class="note">The transporter will confirm this booking. You will see it in “My bookings”. Freight is paid directly to the transporter.</p>
        <div class="row" style="margin-top:12px"><button class="btn red" id="okRate">Send booking</button><button class="btn ghost" data-close>Cancel</button></div>`);
      $('okRate').onclick = async () => {
        $('okRate').disabled = true; const token = rnd(20);
        const lref = await addDoc(collection(db, 'loads'), Object.assign({ customerId: S.user.uid, customerName: S.profile.name, expectedFreight: r.rate, status: 'open', createdAt: now() }, form));
        const base = { bookingId: bid, customerId: S.user.uid, transporterId: r.transporterId, pickup: form.pickup, drop: form.drop, status: 'requested' };
        const bref = await addDoc(collection(db, 'bookings'), Object.assign({}, base, { loadId: lref.id, rateId: r.id, customerName: S.profile.name, transporterName: r.transporterName, material: form.material, weight: form.weight, vehicleType: r.vehicleType, freight: r.rate, feeCustomer: fe.customer, feeTransporter: fe.transporter, feeStatus: { customer: 'due', transporter: 'due' }, token, events: [{ s: 'requested', at: now() }], createdAt: now() }));
        await setDoc(doc(db, 'tracking', token), Object.assign({}, base, { updatedAt: now() }));
        await updateDoc(doc(db, 'loads', lref.id), { status: 'booked', bookingRef: bref.id });
        audit('Rate booking sent ' + bid, inr(r.rate)); $('postLoad') && $('postLoad').reset(); close(); toast('Booking sent to ' + r.transporterName + '. You will be notified when confirmed.');
      };
    }
    if (act === 'reqAccept') {
      const b = S.bookings.find(x => x.id === id);
      await updateDoc(doc(db, 'bookings', id), { status: 'confirmed', events: (b.events || []).concat([{ s: 'confirmed', at: now() }]) });
      if (b.token) await updateDoc(doc(db, 'tracking', b.token), { status: 'confirmed', updatedAt: now() });
      audit('Accepted rate booking', b.bookingId); toast('Booking accepted. Now assign the vehicle.');
    }
    if (act === 'reqDecline') {
      const b = S.bookings.find(x => x.id === id);
      await updateDoc(doc(db, 'bookings', id), { status: 'declined', events: (b.events || []).concat([{ s: 'declined', at: now() }]) });
      if (b.token) await updateDoc(doc(db, 'tracking', b.token), { status: 'declined', updatedAt: now() });
      audit('Declined rate booking', b.bookingId); toast('Booking declined');
    }
    if (act === 'repost') { const b = S.bookings.find(x => x.id === id); await updateDoc(doc(db, 'loads', b.loadId), { status: 'open' }); await updateDoc(doc(db, 'bookings', id), { status: 'declined', closed: true }); toast('Load is open again. Transporters can send quotes.'); }
    if (act === 'rateToggle') { const r = S.rates.find(x => x.id === id); await updateDoc(doc(db, 'rates', id), { active: !r.active, updatedAt: now() }); }
    if (act === 'cancelLoad') { await updateDoc(doc(db, 'loads', id), { status: 'cancelled' }); audit('Cancelled load', id); toast('Load cancelled'); }
    if (act === 'assign') dlg(`<form id="aF" data-id="${esc(id)}"><h3>Assign vehicle & driver</h3><label for="a_veh">Vehicle registration no.</label><input id="a_veh" placeholder="HR55AB1234" required><label for="a_drv">Driver name</label><input id="a_drv" required><p class="note">The driver's own phone number is not shown to the customer.</p><div class="row" style="margin-top:12px"><button class="btn red">Assign</button><button type="button" class="btn ghost" data-close>Cancel</button></div></form>`);
    if (act === 'ms') {
      const b = S.bookings.find(x => x.id === id), s = t.dataset.s;
      await setStatus(b, s, false); toast(msName(s));
    }
    if (act === 'gpsStart') startGps(S.bookings.find(x => x.id === id));
    if (act === 'gpsStop') { stopGps(); toast('Live GPS stopped'); render(); }
    if (act === 'gpsman') { const b = S.bookings.find(x => x.id === id); dlg(`<form id="gF" data-id="${esc(id)}"><h3>Enter current location</h3><label for="g_city">Vehicle is near</label><select id="g_city">${CNAMES.map(c => `<option ${c === b.pickup ? 'selected' : ''}>${c}</option>`).join('')}</select><p class="note">Use this when phone GPS is not available. The customer sees the time of this update.</p><div class="row" style="margin-top:12px"><button class="btn red">Update</button><button type="button" class="btn ghost" data-close>Cancel</button></div></form>`); }
    if (act === 'map') { const b = S.bookings.find(x => x.id === id); dlg(`<h3>${esc(b.bookingId)} · ${esc(b.pickup)} → ${esc(b.drop)}</h3><p class="small muted">${b.gps ? 'Last GPS ' + ago(b.gps.at) + ' · ' + esc(freshness(b.gps)[0]) : 'No GPS update yet'}</p><div id="dmap" class="map"></div><div class="row" style="margin-top:12px"><button class="btn ghost" data-close>Close</button></div>`); mapInto($('dmap'), b); }
    if (act === 'share') {
      const b = S.bookings.find(x => x.id === id), url = location.origin + location.pathname + '?t=' + b.token;
      const text = `Track LoadSetu shipment ${b.bookingId} (${b.pickup} → ${b.drop}): ${url}`;
      if (navigator.share) { try { await navigator.share({ title: 'LoadSetu tracking', text, url }); } catch (x) { } }
      else { try { await navigator.clipboard.writeText(url); toast('Tracking link copied'); } catch (x) { dlg(`<h3>Tracking link</h3><input value="${esc(url)}" readonly><div class="row" style="margin-top:12px"><a class="btn red" href="https://wa.me/?text=${encodeURIComponent(text)}" style="text-decoration:none">Send on WhatsApp</a><button class="btn ghost" data-close>Close</button></div>`); } }
    }
    if (act === 'rate') { await updateDoc(doc(db, 'bookings', id), { rating: +t.dataset.r }); toast('Thanks for rating'); }
    if (act === 'fee') {
      const b = S.bookings.find(x => x.id === id), w = t.dataset.w, paid = b.feeStatus?.[w] === 'paid';
      // a party gets the other side's mobile number only after its own fee is confirmed
      const other = w === 'customer' ? b.transporterId : b.customerId, mob = (S.users.find(u => u.id === other) || {}).mobile || '';
      const upd = { feeStatus: Object.assign({}, b.feeStatus, { [w]: paid ? 'due' : 'paid' }) };
      upd[w === 'customer' ? 'transporterMobile' : 'customerMobile'] = paid ? '' : mob;
      await updateDoc(doc(db, 'bookings', id), upd); audit((paid ? 'Unmarked ' : 'Marked ') + w + ' fee paid', b.bookingId);
    }
    if (act === 'goodsRecd') { const b = S.bookings.find(x => x.id === id); await updateDoc(doc(db, 'bookings', id), { goodsReceivedAt: now() }); await setStatus(b, 'delivered', false); toast('Delivery confirmed. Please rate the transporter.'); }
    if (act === 'freightRecd') { const b = S.bookings.find(x => x.id === id); await updateDoc(doc(db, 'bookings', id), { freightReceived: true, freightReceivedAt: now() }); audit('Freight payment received', b.bookingId); toast('Freight payment marked as received'); }
    if (act === 'xlsx') exportXlsx();
    if (act === 'role') { S.onbRole = t.dataset.r; render(); window.scrollTo(0, 0); }
    if (act === 'kycView') {
      const u = S.users.find(x => x.id === id), k = (await getDoc(doc(db, 'kyc', id))).data();
      if (!k) return toast('No KYC documents for this user');
      const isPdf = String(k.rcFile).startsWith('data:application/pdf');
      dlg(`<h3>KYC · ${esc(u.name)}</h3><div class="kv" style="flex-direction:column;gap:4px"><span>Contact <b>${esc(u.mobile)}</b> · ${esc(u.email || '')}</span><span>${esc(k.idType)} <b>${esc(k.idNumber)}</b></span><span>Vehicle <b>${esc(k.vehicleNo)}</b></span><span class="small muted">Submitted ${dt(k.submittedAt)}</span></div>
        ${isPdf ? `<p><a class="btn ghost" download="${esc(k.rcName || 'RC.pdf')}" href="${k.rcFile}">Download RC (PDF)</a></p>` : `<img src="${k.rcFile}" alt="Vehicle RC" style="width:100%;max-height:420px;object-fit:contain;border:1px solid var(--line);border-radius:8px;margin-top:8px">`}
        <label for="k_note">Reason (only if rejecting)</label><input id="k_note" placeholder="e.g. RC photo not clear">
        <div class="row" style="margin-top:12px"><button class="btn red" data-act="kycOk" data-id="${esc(id)}">Approve</button><button class="btn ghost" data-act="kycNo" data-id="${esc(id)}">Reject</button><button class="btn ghost" data-close>Close</button></div>`);
    }
    if (act === 'kycOk') { const u = S.users.find(x => x.id === id); await updateDoc(doc(db, 'users', id), { kycStatus: 'approved', kycNote: '', tier: Math.max(2, +u.tier || 1) }); audit('KYC approved', u.name); close(); toast('KYC approved'); }
    if (act === 'kycNo') { const u = S.users.find(x => x.id === id), note = ($('k_note') || {}).value || ''; await updateDoc(doc(db, 'users', id), { kycStatus: 'rejected', kycNote: note.trim() }); audit('KYC rejected', u.name); close(); toast('KYC rejected. The transporter will be asked to submit again.'); }
  } catch (err) { console.error(err); toast('Error: ' + (err.code || err.message)); }
});
document.addEventListener('change', async e => {
  const t = e.target; if (!t.dataset.tier) return;
  try { await updateDoc(doc(db, 'users', t.dataset.tier), { tier: +t.value }); audit('Verification Tier ' + t.value, (S.users.find(u => u.id === t.dataset.tier) || {}).name); toast('Verification updated'); } catch (err) { toast('Error: ' + (err.code || err.message)); }
});
document.addEventListener('focusout', () => setTimeout(() => { if (!document.activeElement.closest('[data-keep]')) render(); }, 60));
setInterval(() => render(), 30000); // keep "x min ago" and GPS freshness current

/* ---------------- data ---------------- */
function startData() {
  stopAll(); const u = S.user.uid;
  unsubs.push(onSnapshot(doc(db, 'config', 'fees'), s => { S.cfg = Object.assign({}, DEF_CFG, s.exists() ? s.data() : {}); render(); }, () => {}));
  if (S.admin && (!S.profile || S.view === 'admin')) {
    listen(collection(db, 'loads'), 'loads'); listen(collection(db, 'quotes'), 'quotes'); listen(collection(db, 'bookings'), 'bookings'); listen(collection(db, 'users'), 'users');
    listen(query(collection(db, 'audit'), orderBy('at', 'desc'), limit(100)), 'audit'); listen(collection(db, 'rates'), 'rates');
  } else if (S.profile && S.profile.role === 'customer') {
    listen(query(collection(db, 'loads'), where('customerId', '==', u)), 'loads'); listen(query(collection(db, 'quotes'), where('customerId', '==', u)), 'quotes'); listen(query(collection(db, 'bookings'), where('customerId', '==', u)), 'bookings'); listen(query(collection(db, 'rates'), where('active', '==', true)), 'rates', rateBox);
  } else if (S.profile) {
    listen(query(collection(db, 'loads'), where('status', '==', 'open')), 'loads'); listen(query(collection(db, 'quotes'), where('transporterId', '==', u)), 'quotes'); listen(query(collection(db, 'bookings'), where('transporterId', '==', u)), 'bookings'); listen(query(collection(db, 'rates'), where('transporterId', '==', u)), 'rates');
  }
  render();
}
// switching between admin and own view needs different listeners
document.addEventListener('click', e => { const n = e.target.closest('[data-nav]'); if (n && S.admin && S.profile) setTimeout(startData, 0); });

/* ---------------- Excel export (admin) ---------------- */
async function exportXlsx() {
  if (!window.XLSX) { toast('Preparing Excel…'); await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); }).catch(() => {}); }
  if (!window.XLSX) return toast('Could not load Excel tool. Check internet and try again.');
  const d = t => t ? new Date(t).toLocaleString('en-IN') : '';
  const st = (b, w) => b.feeStatus?.[w] === 'paid' ? 'Paid' : (b.feeClaims && b.feeClaims[w] ? 'Sent, checking' : 'Due');
  const evt = (b, s) => { const e = (b.events || []).find(x => x.s === s); return e ? d(e.at) : ''; };
  const sheets = {
    Bookings: S.bookings.slice().sort((a, b) => a.createdAt - b.createdAt).map(b => ({ 'Booking ID': b.bookingId, 'Booked on': d(b.createdAt), From: b.pickup, To: b.drop, Material: b.material, 'Weight (T)': b.weight, Vehicle: b.vehicleType, Customer: b.customerName, 'Customer mobile': (S.users.find(u => u.id === b.customerId) || {}).mobile || '', Transporter: b.transporterName, 'Transporter mobile': (S.users.find(u => u.id === b.transporterId) || {}).mobile || '', 'Vehicle no.': b.vehicleNo || '', Driver: b.driverName || '', Status: msName(b.status), 'Freight ₹': b.freight, 'Customer fee ₹': b.feeCustomer, 'Customer fee status': st(b, 'customer'), 'Customer UTR': b.feeClaims?.customer?.utr || '', 'Transporter fee ₹': b.feeTransporter, 'Transporter fee status': st(b, 'transporter'), 'Transporter UTR': b.feeClaims?.transporter?.utr || '', 'Reached pickup': evt(b, 'reached_pickup'), Loaded: evt(b, 'loaded'), 'In transit': evt(b, 'in_transit'), 'Reached destination': evt(b, 'reached_destination'), Delivered: evt(b, 'delivered'), 'Goods received (customer)': d(b.goodsReceivedAt), 'Freight received (transporter)': b.freightReceived ? d(b.freightReceivedAt) || 'Yes' : 'No', Rating: b.rating || '' })),
    Loads: S.loads.map(l => ({ Posted: d(l.createdAt), Customer: l.customerName, From: l.pickup, To: l.drop, Material: l.material, 'Weight (T)': l.weight, Vehicle: l.vehicleType, 'Loading date': l.loadDate, 'Expected ₹': l.expectedFreight || '', Status: l.status })),
    Quotes: S.quotes.map(q => { const l = S.loads.find(x => x.id === q.loadId) || {}; return { Sent: d(q.createdAt), Transporter: q.transporterName, Route: (l.pickup || '') + ' → ' + (l.drop || ''), 'Freight ₹': q.freight, Vehicle: q.vehicleType, Placement: q.placement, Status: q.status }; }),
    Users: S.users.map(u => ({ Name: u.name, Role: u.role, Mobile: u.mobile, Email: u.email || '', City: u.city, GSTIN: u.gstin || '', 'ID proof': u.idType ? u.idType + ' ' + (u.idMasked || '') : '', 'Vehicle no.': u.vehicleNo || '', KYC: u.role === 'transporter' ? (u.kycStatus || 'not done') : '', Tier: u.tier, Joined: d(u.createdAt) })),
    Rates: S.rates.map(r => ({ Transporter: r.transporterName, From: r.from, To: r.to, Vehicle: r.vehicleType, 'Rate ₹': r.rate, Placement: r.placement, Active: r.active ? 'Yes' : 'No' })),
    'Audit log': S.audit.map(a => ({ Time: d(a.at), Who: a.actor, Role: a.role, Action: a.action, About: a.entity }))
  };
  const wb = XLSX.utils.book_new();
  for (const [n, rows] of Object.entries(sheets)) { const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Note: 'No records yet' }]); ws['!cols'] = Object.keys(rows[0] || { Note: 1 }).map(k => ({ wch: Math.max(12, k.length + 2) })); XLSX.utils.book_append_sheet(wb, ws, n); }
  XLSX.writeFile(wb, 'LoadSetu-records-' + today() + '.xlsx'); toast('Excel downloaded');
}

/* ---------------- boot ---------------- */
const tok = new URLSearchParams(location.search).get('t');
if (tok && configured) {
  S.track = 'loading'; render();
  onSnapshot(doc(db, 'tracking', tok), s => { S.track = s.exists() ? s.data() : 'missing'; render(); }, () => { S.track = 'missing'; render(); });
} else if (configured) {
  getRedirectResult(auth).catch(() => {});
  onAuthStateChanged(auth, async user => {
    S.user = user; S.profile = null; S.admin = false; stopAll();
    if (user) {
      try { S.admin = (await getDoc(doc(db, 'admins', user.uid))).exists(); } catch (e) { }
      try { const p = await getDoc(doc(db, 'users', user.uid)); S.profile = p.exists() ? p.data() : null; } catch (e) { }
      S.view = S.profile ? 'home' : (S.admin ? 'admin' : '');
      startData();
    }
    render();
  });
} else render();
