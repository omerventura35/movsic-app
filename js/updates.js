// ======================== APP UPDATES + INSTALLABLE WEBSITE ========================
// The website (GitHub Pages) hosts version.json and the latest APK. The Android app checks
// it a few times a day and offers the new version; the website can be installed to the
// home screen (manifest + service worker) and offers the APK to Android visitors.
const UPDATE_INFO_URL = WEB_APP_URL ? WEB_APP_URL + 'version.json' : '';
const APK_DOWNLOAD_URL = WEB_APP_URL ? WEB_APP_URL + 'download/Movsic.apk' : '';
const UPDATE_CHECKED_KEY = 'movsic_update_checked_at';
const UPDATE_SNOOZE_KEY = 'movsic_update_snoozed';
const UPDATE_CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

function currentVersionCode() { return Number(NATIVE && NATIVE.versionCode) || 0; }
function currentVersionName() { return (NATIVE && NATIVE.version) || ''; }

async function fetchLatestVersionInfo() {
  const res = await fetch(UPDATE_INFO_URL + '?t=' + Date.now(), { cache: 'no-store' });
  if (!res.ok) throw new Error('update ' + res.status);
  const info = await res.json();
  if (!info || !Number.isInteger(Number(info.versionCode))) throw new Error('bad version info');
  return info;
}

// Only ever offer an APK hosted on our own site
function safeApkUrl(info) {
  const u = String((info && info.apk) || '');
  return WEB_APP_URL && u.startsWith(WEB_APP_URL) && u.endsWith('.apk') ? u : APK_DOWNLOAD_URL;
}

async function checkForAppUpdate({ manual = false } = {}) {
  const he = state.lang === 'he';
  if (!NATIVE || !UPDATE_INFO_URL) return;
  if (!manual && Date.now() - Number(safeGet(UPDATE_CHECKED_KEY, 0)) < UPDATE_CHECK_EVERY_MS) return;
  let info;
  try {
    info = await fetchLatestVersionInfo();
    safeSet(UPDATE_CHECKED_KEY, Date.now());
  } catch (e) {
    if (manual) showToast(he ? 'לא הצלחנו לבדוק עדכונים — בדוק חיבור' : 'Couldn\'t check for updates — check your connection');
    return;
  }
  const latest = Number(info.versionCode);
  if (latest <= currentVersionCode()) {
    if (manual) showToast(he ? `יש לך את הגרסה העדכנית (${currentVersionName()})` : `You're on the latest version (${currentVersionName()})`);
    return;
  }
  if (!manual && Number(safeGet(UPDATE_SNOOZE_KEY, 0)) === latest) return; // "Later" for this version
  showUpdateModal(info);
}

function showUpdateModal(info) {
  const he = state.lang === 'he';
  const notes = (Array.isArray(he && info.notesHe ? info.notesHe : info.notes) ? (he && info.notesHe ? info.notesHe : info.notes) : []).slice(0, 8);
  openModal(`
    <div class="p-5 space-y-4">
      <div class="flex items-center gap-3">
        <img src="icons/icon-192.png" alt="" class="w-12 h-12 rounded-[14px]" />
        <div>
          <h3 class="text-[18px] font-bold text-white">${he ? 'גרסה חדשה זמינה' : 'New version available'}</h3>
          <div class="text-[12px] text-onesub" dir="ltr">${escapeHtml(currentVersionName())} → ${escapeHtml(String(info.versionName || ''))}</div>
        </div>
      </div>
      ${notes.length ? `
        <ul class="bg-onecard2 rounded-[18px] p-4 space-y-1.5 text-[13px] text-zinc-200 list-disc ps-8">
          ${notes.map(n => `<li>${escapeHtml(String(n))}</li>`).join('')}
        </ul>` : ''}
      <p class="text-[11px] text-onesub">${he
        ? 'הקובץ יורד בדפדפן. פתח אותו בסיום ההורדה כדי להתקין — הנתונים שלך נשמרים.'
        : 'The file downloads in your browser. Open it when it finishes to install — your data is kept.'}</p>
      <div class="grid grid-cols-2 gap-2.5">
        <button type="button" id="btnUpdateLater" class="one-btn bg-onecard2 text-white text-[14px] font-semibold">${he ? 'אחר כך' : 'Later'}</button>
        <button type="button" id="btnUpdateNow" class="one-btn bg-oneblue text-white text-[14px] font-bold flex items-center justify-center gap-2"><i data-lucide="download" class="w-4 h-4"></i><span>${he ? 'הורד' : 'Download'}</span></button>
      </div>
    </div>
  `);
  document.getElementById('btnUpdateLater').addEventListener('click', () => { safeSet(UPDATE_SNOOZE_KEY, Number(info.versionCode)); closeModal(); });
  document.getElementById('btnUpdateNow').addEventListener('click', () => { openExternalUrl(safeApkUrl(info)); closeModal(); });
}

// ---- Installable website (PWA)
let deferredInstallPrompt = null;
function isInstalledWebApp() {
  try { return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true; } catch (e) { return false; }
}
const IS_IOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
if (IS_WEB_VERSION) {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstallPrompt = e; });
  window.addEventListener('appinstalled', () => { deferredInstallPrompt = null; safeSet('movsic_web_banner_dismissed', true); render(); });
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
  }
}

async function installWebApp() {
  const he = state.lang === 'he';
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    try { await deferredInstallPrompt.userChoice; } catch (e) {}
    deferredInstallPrompt = null;
    return;
  }
  // No install prompt available (iPhone, or the browser already offered it): explain how
  openModal(`
    <div class="p-5 space-y-4">
      <div class="flex items-center justify-between">
        <h3 class="text-[18px] font-bold text-white">${he ? 'הוסף את Movsic למסך הבית' : 'Add Movsic to your home screen'}</h3>
        <button type="button" id="mClose" class="w-8 h-8 rounded-full bg-onecard2 text-zinc-300 flex items-center justify-center"><i data-lucide="x" class="w-4 h-4"></i></button>
      </div>
      <ol class="bg-onecard2 rounded-[18px] p-4 space-y-2 text-[14px] text-zinc-200 list-decimal ps-8">
        ${IS_IOS
          ? `<li>${he ? 'הקש על כפתור השיתוף בספארי' : 'Tap the Share button in Safari'}</li><li>${he ? 'בחר "הוסף למסך הבית"' : 'Choose "Add to Home Screen"'}</li>`
          : `<li>${he ? 'פתח את תפריט הדפדפן (⋮)' : 'Open the browser menu (⋮)'}</li><li>${he ? 'בחר "התקן אפליקציה" או "הוסף למסך הבית"' : 'Choose "Install app" or "Add to Home screen"'}</li>`}
      </ol>
    </div>`);
  document.getElementById('mClose').addEventListener('click', closeModal);
}

// Small card on the web version: install to home screen / get the Android app
function renderWebInstallBanner() {
  if (!IS_WEB_VERSION || !WEB_APP_URL || isInstalledWebApp() || safeGet('movsic_web_banner_dismissed', false)) return '';
  const he = state.lang === 'he';
  return `
    <div class="one-card p-4 flex items-center gap-3">
      <img src="icons/icon-192.png" alt="" class="w-11 h-11 rounded-[12px] shrink-0" />
      <div class="min-w-0 flex-1">
        <div class="text-[14px] font-bold text-white">${he ? 'Movsic במסך הבית' : 'Get Movsic on your home screen'}</div>
        <div class="text-[12px] text-onesub">${he ? 'נפתח כמו אפליקציה, גם בלי קליטה טובה' : 'Opens like an app, even on a weak connection'}</div>
        <div class="flex flex-wrap gap-2 mt-2">
          <button type="button" id="btnWebInstall" class="one-pill px-4 bg-oneblue text-white text-[12px] font-bold">${he ? 'התקן' : 'Install'}</button>
          ${IS_ANDROID_BROWSER ? `<a href="${escapeHtml(APK_DOWNLOAD_URL)}" class="one-pill px-4 bg-onecard2 text-white text-[12px] font-semibold inline-flex items-center">${he ? 'אפליקציית Android' : 'Android app'}</a>` : ''}
        </div>
      </div>
      <button type="button" id="btnWebBannerClose" class="w-8 h-8 rounded-full bg-onecard2 text-zinc-300 flex items-center justify-center shrink-0 self-start" aria-label="${he ? 'סגור' : 'Dismiss'}"><i data-lucide="x" class="w-4 h-4"></i></button>
    </div>`;
}

function bindWebInstallBanner() {
  document.getElementById('btnWebInstall')?.addEventListener('click', installWebApp);
  document.getElementById('btnWebBannerClose')?.addEventListener('click', () => { safeSet('movsic_web_banner_dismissed', true); render(); });
}

// Settings row: version + updates (app) or install options (web)
function renderAppVersionSection() {
  const he = state.lang === 'he';
  if (NATIVE) {
    return `
      <div class="bg-onecard2 rounded-[20px] p-3.5 flex items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="text-[13px] font-semibold text-white">Movsic ${escapeHtml(currentVersionName())}</div>
          <div class="text-[11px] text-onesub">${he ? 'עדכונים נבדקים אוטומטית' : 'Updates are checked automatically'}</div>
        </div>
        <button type="button" id="btnCheckUpdates" class="one-pill px-4 bg-onecard text-white text-[12px] font-semibold shrink-0">${he ? 'בדוק עדכונים' : 'Check for updates'}</button>
      </div>`;
  }
  if (!WEB_APP_URL) return '';
  return `
    <div class="bg-onecard2 rounded-[20px] p-3.5 space-y-2">
      <div class="text-[13px] font-semibold text-white">${he ? 'התקנה' : 'Install'}</div>
      <div class="grid grid-cols-2 gap-2">
        <button type="button" id="btnSettingsWebInstall" class="one-pill bg-onecard text-white text-[12px] font-semibold" ${isInstalledWebApp() ? 'disabled' : ''}>${isInstalledWebApp() ? (he ? 'מותקן ✓' : 'Installed ✓') : (he ? 'הוסף למסך הבית' : 'Add to home screen')}</button>
        <a href="${escapeHtml(APK_DOWNLOAD_URL)}" class="one-pill bg-onecard text-white text-[12px] font-semibold inline-flex items-center justify-center">${he ? 'הורד ל-Android' : 'Android app (APK)'}</a>
      </div>
    </div>`;
}

function bindAppVersionSection() {
  document.getElementById('btnCheckUpdates')?.addEventListener('click', () => { closeModal(); checkForAppUpdate({ manual: true }); });
  document.getElementById('btnSettingsWebInstall')?.addEventListener('click', () => { closeModal(); installWebApp(); });
}
