// ======================== ROOM INVITES: LINK + QR CODE ========================
// The invite link opens the web version of Movsic, so friends can join from any phone's
// browser without installing anything. Android phones with the app get an "Open in app" button.
const WEB_APP_URL = (() => {
  if (NATIVE && NATIVE.webAppUrl) return NATIVE.webAppUrl;
  // Running as the web version: invite links point back to this same site
  if (/^https?:$/.test(location.protocol) && location.host !== 'appassets.androidplatform.net') {
    return location.origin + location.pathname.replace(/index\.html$/, '');
  }
  return '';
})();
const IS_WEB_VERSION = !NATIVE;
const IS_ANDROID_BROWSER = IS_WEB_VERSION && /Android/i.test(navigator.userAgent);

function roomInviteUrl(code) {
  return WEB_APP_URL ? `${WEB_APP_URL}?room=${encodeURIComponent(code)}` : '';
}

// Android intent link: opens the installed app, or falls back to this web page
function openInAppUrl(code) {
  const fallback = roomInviteUrl(code);
  return `intent://join?room=${encodeURIComponent(code)}#Intent;scheme=movsic-auth;package=com.movsic.app;`
    + (fallback ? `S.browser_fallback_url=${encodeURIComponent(fallback)};` : '') + 'end';
}

function roomQrSvg(text) {
  try {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  } catch (e) { return ''; }
}

function renderRoomInviteCard(g) {
  const he = state.lang === 'he';
  const url = roomInviteUrl(g.roomPin);
  if (!url) return '';
  const svg = roomQrSvg(url);
  return `
    <div class="bg-onecard2 rounded-[22px] p-4 space-y-3 border border-white/[0.06]">
      ${svg ? `<div class="room-qr mx-auto bg-white rounded-[16px] p-2" role="img" aria-label="${he ? 'קוד QR להצטרפות לחדר' : 'QR code to join the room'}">${svg}</div>` : ''}
      <div class="text-[13px] font-semibold text-white">${he ? 'סרקו כדי להצטרף' : 'Scan to join'}</div>
      <p class="text-[12px] text-onesub">${he
        ? 'נפתח בדפדפן — לא צריך להתקין כלום. מי שיש לו את האפליקציה יכול לפתוח בה.'
        : 'Opens in the browser — nothing to install. Friends who have the app can open it there.'}</p>
      <div class="text-[11px] text-oneblue break-all" dir="ltr">${escapeHtml(url)}</div>
      <div class="grid grid-cols-2 gap-2">
        <button type="button" id="btnShareInvite" class="one-pill bg-oneblue text-white text-[12px] font-bold flex items-center justify-center gap-1.5"><i data-lucide="share-2" class="w-4 h-4"></i><span>${he ? 'שתף קישור' : 'Share link'}</span></button>
        <button type="button" id="btnCopyInvite" class="one-pill bg-onecard text-white text-[12px] font-semibold flex items-center justify-center gap-1.5"><i data-lucide="copy" class="w-4 h-4"></i><span>${he ? 'העתק' : 'Copy'}</span></button>
      </div>
    </div>`;
}

function inviteMessage(code) {
  const url = roomInviteUrl(code);
  return state.lang === 'he'
    ? `בוא לערב סרט ב-Movsic! 🎬 הצטרף לחדר ${code}: ${url}`
    : `Join my Movsic movie night! 🎬 Room ${code}: ${url}`;
}

async function copyToClipboard(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) { return false; }
}

function bindRoomInviteEvents() {
  const g = state.group;
  const he = state.lang === 'he';
  document.getElementById('btnCopyInvite')?.addEventListener('click', async () => {
    const ok = await copyToClipboard(roomInviteUrl(g.roomPin));
    showToast(ok ? (he ? 'הקישור הועתק' : 'Link copied') : (he ? 'לא הצלחנו להעתיק' : 'Couldn\'t copy'));
  });
  document.getElementById('btnShareInvite')?.addEventListener('click', async () => {
    const msg = inviteMessage(g.roomPin);
    if (window.AndroidShare && window.AndroidShare.shareText) { window.AndroidShare.shareText('Movsic Movie Night', msg); return; }
    if (navigator.share) { try { await navigator.share({ title: 'Movsic Movie Night', text: msg }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    const ok = await copyToClipboard(msg);
    showToast(ok ? (he ? 'ההזמנה הועתקה — הדבק בוואטסאפ' : 'Invite copied — paste it in WhatsApp') : (he ? 'לא הצלחנו להעתיק' : 'Couldn\'t copy'));
  });
  // Invited guest
  document.getElementById('grpInviteNameInput')?.addEventListener('input', (e) => { g.myName = e.target.value; });
  document.getElementById('btnInviteJoin')?.addEventListener('click', () => {
    if (!String(g.myName || '').trim() || g.myName === 'Player 1') {
      showToast(he ? 'הזן את השם שלך' : 'Enter your name first');
      document.getElementById('grpInviteNameInput')?.focus();
      return;
    }
    persistInviteName(g.myName);
    joinLiveMovieNight(g.inviteCode);
  });
  document.getElementById('btnInviteDismiss')?.addEventListener('click', () => { g.inviteCode = ''; render(); });
}

function persistInviteName(name) { safeSet('movsic_my_name', String(name).trim().slice(0, 20)); }

// Shown at the top of Group Match when someone opened an invite link
function renderInviteJoinCard(g) {
  if (!g.inviteCode || g.phase !== 'setup') return '';
  const he = state.lang === 'he';
  const nameVal = g.myName === 'Player 1' ? '' : g.myName;
  return `
    <div class="one-card p-5 space-y-3.5 border border-oneblue/40">
      <div class="flex items-start justify-between gap-2">
        <div>
          <div class="text-[12px] font-bold text-oneblue">${he ? 'הוזמנת לערב סרט' : 'You\'re invited to movie night'}</div>
          <div class="text-[26px] font-black tracking-[0.2em] text-white font-mono" dir="ltr">${escapeHtml(g.inviteCode)}</div>
        </div>
        <button type="button" id="btnInviteDismiss" class="w-8 h-8 rounded-full bg-onecard2 text-zinc-300 flex items-center justify-center shrink-0"><i data-lucide="x" class="w-4 h-4"></i></button>
      </div>
      <div>
        <label for="grpInviteNameInput" class="block text-[12px] font-semibold text-onesub mb-1.5">${t('groupYourName')}</label>
        <input id="grpInviteNameInput" type="text" maxlength="20" value="${escapeHtml(nameVal)}" placeholder="${he ? 'השם שלך' : 'Your name'}"
          class="w-full h-12 bg-onecard2 rounded-full px-4 text-[16px] text-white placeholder-onesub outline-none focus:ring-2 focus:ring-oneblue" />
      </div>
      <button type="button" id="btnInviteJoin" class="one-btn w-full bg-oneblue hover:bg-oneblueHover text-white text-[15px] font-bold">${he ? 'הצטרף לחדר' : 'Join the room'}</button>
      ${IS_ANDROID_BROWSER ? `
        <a href="${escapeHtml(openInAppUrl(g.inviteCode))}" class="block text-center text-[12px] font-semibold text-onesub hover:text-white py-1">${he ? 'יש לך את האפליקציה? פתח בה' : 'Have the app? Open in Movsic'}</a>
      ` : ''}
      ${g.liveStatus ? `<div class="text-[12px] text-oneblue text-center">${escapeHtml(g.liveStatus)}</div>` : ''}
    </div>`;
}

// Go to Group Match with the code filled in
function applyRoomInvite(rawCode) {
  const code = normalizeRoomCode(rawCode);
  if (code.length !== ROOM_CODE_LEN) return;
  const g = state.group;
  if (g.phase !== 'setup' && g.mode === 'live' && (g.roomPin === code)) return; // already in it
  const savedName = safeGet('movsic_my_name', '');
  if (savedName && (!g.myName || g.myName === 'Player 1')) g.myName = savedName;
  g.mode = 'live';
  g.inviteCode = code;
  g.joinPinInput = code;
  if (g.phase !== 'setup') { cleanupLiveRoom(); resetLiveQuizState(); g.phase = 'setup'; }
  state.pickerMode = 'group';
  state.tab = 'picker';
  render();
  setTimeout(() => {
    const inp = document.getElementById('grpInviteNameInput');
    if (inp && !inp.value) inp.focus();
  }, 100);
}

// App opened from an invite: movsic-auth://join?room=CODE (delivered by MainActivity)
window.__movsicJoinRoom = (code) => applyRoomInvite(code);

function checkInviteInUrl() {
  try {
    const params = new URLSearchParams(location.search);
    const code = params.get('room');
    if (!code) return;
    params.delete('room');
    const rest = params.toString();
    history.replaceState({}, document.title, location.pathname + (rest ? '?' + rest : '') + location.hash);
    applyRoomInvite(code);
  } catch (e) {}
}
