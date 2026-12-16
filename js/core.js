// ======================== STATE & STORAGE ========================
const STORAGE_KEY = 'cinebeat_v1_state';
const POSTER_CACHE_KEY = 'cinebeat_v1_posters';

function safeGet(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}
function safeSet(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
}

const defaultPlaylists = [
  { id: 'pl_drive', name: 'Late Night Drive', songIds: ['s1', 's16', 's23'] },
  { id: 'pl_workout', name: 'Workout Hype', songIds: ['s4', 's28', 's50'] },
  { id: 'pl_chill', name: 'Chill & Focus', songIds: ['s34', 's83', 's86'] }
];

const saved = safeGet(STORAGE_KEY, {});
const state = {
  lang: saved.lang || 'en',
  tab: 'movies',
  watched: new Set(saved.watched || []),
  rankedIds: Array.isArray(saved.rankedIds) ? saved.rankedIds : [],
  elo: saved.elo || {},
  movieSearch: '',
  movieGenre: '',
  movieDecade: '',
  movieStatus: 'all',
  movieSort: 'rank',
  moviePageSize: 30,
  bulkMode: false,
  pickerMode: 'quiz',
  quizStep: 1,
  quiz: saved.quiz || {
    status: 'unwatched',
    company: 'solo',
    genres: [],
    eras: [],
    yearFrom: '',
    yearTo: '',
    mood: 'any',
    runtime: 'any'
  },
  quizResults: Array.isArray(saved.quizResults) ? saved.quizResults : null,
  quizVetoed: new Set(),
  wheelWinnerId: null,
  group: {
    mode: 'live', // 'live' (2-6 phones real-time WebRTC + Quick Share) | 'pass' (single phone 2-6)
    phase: 'setup', // 'setup' | 'lobby' | 'quiz' | 'handoff' | 'swipe' | 'results'
    quizStep: 1,
    totalPlayers: 2,
    playersText: 'Player 1, Player 2',
    myName: 'Player 1',
    roomPin: '',
    isHost: false,
    liveStatus: '',
    connectedPeers: [], // [{ id, name, ready }]
    players: ['Player 1', 'Player 2'],
    currentPlayerIdx: 0,
    genres: [],
    eras: [],
    mood: 'any',
    runtime: 'any',
    status: 'unwatched',
    deckIds: [],
    cardIdx: 0,
    likesByPlayer: [],
    liveLikesMap: {}, // { movieId: Set(peerIds) } on Host
    matchedIds: [],
    joinPinInput: '',
    inviteCode: '',    // room code from an invite link
    // Live-room personal questionnaire
    quizStarted: false,
    myProfile: { rewatch: false, eras: [], moods: [], runtime: 'any', genres: [], avoid: [] },
    profiles: {},      // host only: { peerId: sanitized profile }
    answeredIds: [],   // everyone: ids of players who submitted
    deckMeta: {}       // { movieId: { fans: [names], seenBy: [names] } }
  },
  rankerSubTab: 'arena',
  rankFilterGenre: '',
  rankFilterDecade: '',
  arenaPair: null,
  insertion: null,
  playlists: Array.isArray(saved.playlists) && saved.playlists.length ? saved.playlists : defaultPlaylists,
  activePlaylistId: saved.activePlaylistId || 'pl_drive',
  musicSearch: '',
  musicGenre: '',
  musicEra: '',
  musicVibe: '',
  skippedSongs: new Set(),
  recSeed: 0,
  ytLinkInput: '',
  ytLinkLoading: false,
  ytLinkStatus: '',
  playlistTracksLimit: 50,
  ytLinkProfile: saved.ytLinkProfile ? { ...saved.ytLinkProfile, videoIds: new Set(saved.ytLinkProfile.videoIds || []) } : null,
  previewOpen: false,
  ytClientId: saved.ytClientId || '', // only used by the browser/dev build; Android signs in natively
  ytApiKey: '', // never shipped in JS: on Android the native proxy adds the key (see NATIVE BRIDGE)
  spotifyClientId: '', // injected from BuildConfig on Android
  spotifyToken: safeGet('movsic_sp_token', null),
  bulkTracksText: '',
  ytAccessToken: null,
  ytUser: null,
  ytUserEmail: '',
  ytUserPic: '',
  ytLoadingPl: false,
  ytLiveSongs: Array.isArray(saved.ytLiveSongs) ? saved.ytLiveSongs : []
};

const posterCache = safeGet(POSTER_CACHE_KEY, {});
const posterPending = new Set();

const MOVIE_INFO_CACHE_KEY = 'movsic_v2_movieinfo';
const movieInfoCache = safeGet(MOVIE_INFO_CACHE_KEY, {});

// ======================== NATIVE BRIDGE (Android) ========================
// MainActivity exposes `MovsicNative`. In a desktop browser (dev) it is absent and
// every feature falls back to the web behaviour.
const NATIVE = (() => {
  try {
    if (window.MovsicNative && typeof window.MovsicNative.configJson === 'function') {
      return JSON.parse(window.MovsicNative.configJson());
    }
  } catch (e) {}
  return null;
})();
const APP_ORIGIN = 'https://appassets.androidplatform.net';
const NATIVE_KEY_MARK = '__native_proxy__';
const YT_SCOPE = 'https://www.googleapis.com/auth/youtube';
const DRIVE_APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';

if (NATIVE) {
  // The real API key lives in native code only. This marker makes the existing
  // "has key?" checks pass; the fetch patch below routes those calls to the proxy.
  if (NATIVE.youtube) state.ytApiKey = NATIVE_KEY_MARK;
  if (NATIVE.spotifyClientId) state.spotifyClientId = NATIVE.spotifyClientId;
}
// Web version: Spotify Client IDs are public (PKCE has no secret)
const WEB_SPOTIFY_CLIENT_ID = 'a48e2cfca09e4f3d80512b7a22f74280';
if (!NATIVE && !state.spotifyClientId) state.spotifyClientId = WEB_SPOTIFY_CLIENT_ID;

(function routeKeyedYouTubeCallsThroughNativeProxy() {
  const origFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    if (typeof input === 'string' && input.startsWith('https://www.googleapis.com/youtube/v3/') && input.includes(NATIVE_KEY_MARK)) {
      const u = new URL(input);
      u.searchParams.delete('key');
      input = APP_ORIGIN + '/api/yt/' + u.pathname.replace('/youtube/v3/', '') + u.search;
    }
    return origFetch(input, init);
  };
})();

// Promise-based calls into native code; native answers via __movsicNativeCallback.
const nativePending = {};
let nativeReqSeq = 0;
window.__movsicNativeCallback = (id, ok, payload) => {
  const p = nativePending[id];
  if (!p) return;
  delete nativePending[id];
  if (ok) p.resolve(payload); else p.reject(new Error(payload || 'failed'));
};

function randomToken(len = 16) {
  const a = new Uint8Array(len);
  crypto.getRandomValues(a);
  return Array.from(a, b => b.toString(16).padStart(2, '0')).join('');
}

function loadScriptOnce(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) { resolve(); return; }
    const sc = document.createElement('script');
    sc.src = src; sc.onload = () => resolve(); sc.onerror = () => reject(new Error('script'));
    document.head.appendChild(sc);
  });
}

function openExternalUrl(url) {
  if (NATIVE && window.MovsicNative.openExternal) window.MovsicNative.openExternal(url);
  else window.open(url, '_blank', 'noopener,noreferrer');
}

// Play a list of YouTube video ids in the YouTube Music app (as a queue the user can save there)
function openYouTubeMusicQueue(videoIds) {
  const ids = videoIds.filter(v => /^[\w-]{11}$/.test(v)).slice(0, 50);
  if (!ids.length) return;
  if (NATIVE && window.MovsicNative.openYouTubeMusicQueue) { window.MovsicNative.openYouTubeMusicQueue(ids.join(',')); return; }
  openExternalUrl('https://www.youtube.com/watch_videos?video_ids=' + ids.join(','));
}

// Google OAuth access token. Android: Google Play services AuthorizationClient
// (Google blocks OAuth inside WebViews). Browser: Google Identity Services popup.
function requestGoogleToken(scopes, webClientId) {
  if (NATIVE && NATIVE.googleAuth) {
    return new Promise((resolve, reject) => {
      const id = 'g' + (++nativeReqSeq);
      nativePending[id] = { resolve, reject };
      window.MovsicNative.googleAuthorize(scopes.join(' '), id);
    });
  }
  if (!webClientId) return Promise.reject(new Error('no-client-id'));
  return loadScriptOnce('https://accounts.google.com/gsi/client').then(() => new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: webClientId,
      scope: scopes.join(' '),
      callback: (resp) => (resp && resp.access_token) ? resolve(resp.access_token) : reject(new Error((resp && resp.error) || 'denied')),
      error_callback: (err) => reject(new Error((err && err.type) || 'popup'))
    });
    client.requestAccessToken();
  }));
}

function showGoogleAuthError(err) {
  const msg = String((err && err.message) || err || '');
  if (/cancel/i.test(msg)) { showToast(state.lang === 'he' ? 'ההתחברות בוטלה' : 'Sign-in cancelled'); return; }
  if (msg === 'no-client-id') { showToast(state.lang === 'he' ? 'יש להתחבר לחשבון Google תחילה' : 'Sign in with Google first'); return; }
  showToast((state.lang === 'he' ? 'התחברות Google נכשלה: ' : 'Google sign-in failed: ') + msg.slice(0, 80));
}

// Spotify redirect (movsic-auth://spotify-callback?code=…) delivered by MainActivity.
window.__movsicSpotifyRedirect = (url) => {
  try {
    const q = url.indexOf('?');
    handleSpotifyCallbackIfPresent(q >= 0 ? url.slice(q) : '');
  } catch (e) {}
};

// ---- Room codes: 6 characters from an unambiguous alphabet (~887M combinations)
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ROOM_CODE_LEN = 6;
const ROOM_PEER_PREFIX = 'movsic-v2-room-';
const CLASH_PEER_PREFIX = 'movsic-v2-clash-';
function generateRoomCode() {
  const a = new Uint32Array(ROOM_CODE_LEN);
  crypto.getRandomValues(a);
  return Array.from(a, n => ROOM_CODE_ALPHABET[n % ROOM_CODE_ALPHABET.length]).join('');
}
function normalizeRoomCode(raw) {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, ROOM_CODE_LEN);
}

// ---- Typing in search boxes: wait for a pause instead of re-rendering per key
let searchRenderTimer = null;
function debouncedRenderKeepingFocus(inputId, delay = 180) {
  clearTimeout(searchRenderTimer);
  searchRenderTimer = setTimeout(() => {
    const before = document.getElementById(inputId);
    const caret = before ? before.selectionStart : null;
    render();
    const inp = document.getElementById(inputId);
    if (inp) {
      inp.focus();
      const pos = caret == null ? inp.value.length : Math.min(caret, inp.value.length);
      try { inp.setSelectionRange(pos, pos); } catch (e) {}
    }
  }, delay);
}

// ---- Accessibility: give icon-only buttons a spoken name (TalkBack)
const ICON_LABELS = {
  x: 'Close', 'arrow-left': 'Back', 'arrow-right': 'Next', 'chevron-left': 'Back', 'chevron-right': 'Next',
  'chevron-down': 'Expand', 'chevron-up': 'Collapse', plus: 'Add', minus: 'Remove', 'trash-2': 'Delete', trash: 'Delete',
  'share-2': 'Share', share: 'Share', settings: 'Settings', 'bar-chart-3': 'Stats', search: 'Search', heart: 'Like',
  play: 'Play', pause: 'Pause', check: 'Done', copy: 'Copy', 'refresh-cw': 'Refresh', shuffle: 'Shuffle',
  languages: 'Change language', globe: 'Change language', info: 'Details', 'external-link': 'Open', download: 'Download', upload: 'Upload'
};
function labelIconOnlyControls(root) {
  if (!root) return;
  root.querySelectorAll('button, a, label').forEach(el => {
    if (el.hasAttribute('aria-label') || el.textContent.trim()) return;
    const icon = el.querySelector('[data-lucide]');
    const name = el.getAttribute('title') || (icon && (ICON_LABELS[icon.getAttribute('data-lucide')] ||
      icon.getAttribute('data-lucide').replace(/-/g, ' ')));
    if (name) el.setAttribute('aria-label', name);
  });
}

// ---- Tabs + Android back button
const tabHistory = [];
function switchTab(tab, { remember = true } = {}) {
  if (tab === state.tab) return;
  if (remember) { tabHistory.push(state.tab); if (tabHistory.length > 20) tabHistory.shift(); }
  state.tab = tab;
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
// Returns true when the app handled Back itself; false lets Android leave the app.
window.movsicHandleBack = function () {
  const modalRoot = document.getElementById('modalRoot');
  if (modalRoot && !modalRoot.classList.contains('hidden')) {
    state.insertion = null; closeModal(); return true;
  }
  const g = state.group;
  if (state.tab === 'picker' && state.pickerMode === 'group' && g.phase === 'quiz' && g.quizStep > 1) {
    g.quizStep -= 1; render(); return true;
  }
  if (state.tab === 'picker' && state.pickerMode === 'quiz' && state.quizStep > 1 && !state.quizResults) {
    state.quizStep -= 1; render(); return true;
  }
  if (tabHistory.length) { switchTab(tabHistory.pop(), { remember: false }); return true; }
  if (state.tab !== 'movies') { switchTab('movies', { remember: false }); return true; }
  return false;
};

// ---- TMDB (optional, key stays native): real posters + where-to-stream in your region
const TMDB_IMG = 'https://image.tmdb.org/t/p/w342';
// Country for "where to watch": the phone's network/SIM country in the app, the time zone on the web
function detectStreamRegion() {
  if (NATIVE && /^[A-Z]{2}$/.test(NATIVE.region || '')) return NATIVE.region;
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const byTz = { 'Asia/Jerusalem': 'IL', 'Asia/Tel_Aviv': 'IL', 'Europe/London': 'GB', 'Europe/Paris': 'FR', 'Europe/Berlin': 'DE',
      'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US', 'America/Los_Angeles': 'US', 'America/Toronto': 'CA' };
    if (byTz[tz]) return byTz[tz];
    const lang = (navigator.language || '').split('-')[1];
    if (/^[A-Z]{2}$/i.test(lang || '')) return lang.toUpperCase();
  } catch (e) {}
  return 'IL';
}
const STREAM_REGION = detectStreamRegion();
function regionName(code) {
  try { return new Intl.DisplayNames([state.lang === 'he' ? 'he' : 'en'], { type: 'region' }).of(code) || code; } catch (e) { return code; }
}
// JustWatch uses "uk" for the United Kingdom
function justWatchSearchUrl(title) {
  const c = STREAM_REGION === 'GB' ? 'uk' : STREAM_REGION.toLowerCase();
  return `https://www.justwatch.com/${c}/search?q=${encodeURIComponent(title)}`;
}
// Bump when the way platforms are worked out changes, so old saved results are redone
const PLATFORMS_VERSION = 3;
async function tmdbGet(path) {
  const res = await fetch(APP_ORIGIN + '/api/tmdb/' + path);
  if (!res.ok) throw new Error('tmdb ' + res.status);
  return res.json();
}
async function tmdbFindMovie(m) {
  const info = movieInfoCache[m.id] || (movieInfoCache[m.id] = {});
  if (!info.tmdbId && m.tmdb) info.tmdbId = m.tmdb; // added from TMDB
  if (info.tmdbId) return info;
  const data = await tmdbGet('search/movie?query=' + encodeURIComponent(m.t) + '&year=' + m.y + '&include_adult=false');
  const hit = (data.results || [])[0];
  if (!hit) return null;
  info.tmdbId = hit.id;
  info.tmdbPoster = hit.poster_path || '';
  safeSet(MOVIE_INFO_CACHE_KEY, movieInfoCache);
  return info;
}
async function tmdbPosterUrl(m) {
  if (!(NATIVE && NATIVE.tmdb)) return '';
  try {
    const info = await tmdbFindMovie(m);
    return info && info.tmdbPoster ? TMDB_IMG + info.tmdbPoster : '';
  } catch (e) { return ''; }
}
const PROVIDER_STYLES = {
  netflix: { name: 'Netflix', cls: 'bg-[#E50914]/15 border-[#E50914]/45 text-[#FF4D57]', url: q => `https://www.netflix.com/search?q=${q}` },
  prime: { name: 'Prime Video', cls: 'bg-[#00A8E1]/15 border-[#00A8E1]/45 text-[#38BDF8]', url: q => `https://www.primevideo.com/search?phrase=${q}` },
  disney: { name: 'Disney+', cls: 'bg-[#113CCF]/25 border-[#3B82F6]/45 text-[#93C5FD]', url: q => `https://www.disneyplus.com/search?q=${q}` },
  apple: { name: 'Apple TV', cls: 'bg-white/10 border-white/25 text-white', url: q => `https://tv.apple.com/search?term=${q}` }
};
function providerKey(name) {
  const n = name.toLowerCase();
  if (n.includes('netflix')) return 'netflix';
  if (n.includes('amazon') || n.includes('prime')) return 'prime';
  if (n.includes('disney')) return 'disney';
  if (n.includes('apple')) return 'apple';
  return '';
}
// Returns null when TMDB isn't available so the caller can use its offline lists.
async function tmdbStreamingPlatforms(m) {
  if (!(NATIVE && NATIVE.tmdb)) return null;
  try {
    const info = await tmdbFindMovie(m);
    if (!info) return null;
    const data = await tmdbGet(`movie/${info.tmdbId}/watch/providers`);
    const region = (data.results || {})[STREAM_REGION];
    if (!region) return [];
    const qEnc = encodeURIComponent(m.t);
    const seen = new Set();
    const out = [];
    [...(region.flatrate || []), ...(region.free || []), ...(region.ads || []), ...(region.rent || [])].forEach(p => {
      const key = providerKey(p.provider_name || '') || ('p' + p.provider_id);
      if (seen.has(key) || out.length >= 6) return;
      seen.add(key);
      const st = PROVIDER_STYLES[key];
      out.push(st
        ? { id: key, name: st.name, url: st.url(qEnc), cls: st.cls }
        : { id: key, name: p.provider_name, url: region.link || `https://www.justwatch.com/il/search?q=${qEnc}`, cls: 'bg-white/10 border-white/25 text-white' });
    });
    return out;
  } catch (e) { return null; }
}

// ---- Backup payload shared by file export, paste restore and Google Drive
function buildBackupPayload() {
  return JSON.stringify({
    exportedAt: new Date().toISOString(),
    watched: Array.from(state.watched),
    rankedIds: state.rankedIds,
    elo: state.elo,
    playlists: state.playlists,
    ytLiveSongs: state.ytLiveSongs.slice(0, 2000),
    customMovies: myCustomMovies().map(exportMovie),
  });
}
function applyBackupData(data) {
  if (!data || typeof data !== 'object') throw new Error('invalid');
  if (Array.isArray(data.customMovies)) data.customMovies.forEach(raw => registerMovie(sanitizeMovie(raw), { persist: true }));
  if (Array.isArray(data.watched)) state.watched = new Set(data.watched.filter(n => Number.isInteger(n)));
  if (Array.isArray(data.rankedIds)) state.rankedIds = data.rankedIds.filter(n => Number.isInteger(n));
  if (data.elo && typeof data.elo === 'object') state.elo = data.elo;
  if (Array.isArray(data.playlists)) state.playlists = data.playlists;
  if (Array.isArray(data.ytLiveSongs)) state.ytLiveSongs = data.ytLiveSongs;
  persistState(); updateHeader(); render();
}

// Google Drive "app data" folder: hidden, private to Movsic, doesn't clutter the user's Drive.
const DRIVE_BACKUP_NAME = 'movsic-backup.json';
async function driveFindBackup(token) {
  const q = encodeURIComponent(`name='${DRIVE_BACKUP_NAME}'`);
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc`, {
    headers: { Authorization: 'Bearer ' + token }
  });
  if (!res.ok) throw new Error('Drive ' + res.status);
  const data = await res.json();
  return (data.files || [])[0] || null;
}
async function driveBackupNow() {
  const token = await requestGoogleToken([DRIVE_APPDATA_SCOPE], state.ytClientId);
  const existing = await driveFindBackup(token);
  const boundary = 'movsic' + randomToken(8);
  const meta = existing ? {} : { name: DRIVE_BACKUP_NAME, parents: ['appDataFolder'] };
  const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n`
    + `--${boundary}\r\nContent-Type: application/json\r\n\r\n${buildBackupPayload()}\r\n--${boundary}--`;
  const url = existing
    ? `https://www.googleapis.com/upload/drive/v3/files/${existing.id}?uploadType=multipart`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';
  const res = await fetch(url, {
    method: existing ? 'PATCH' : 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': `multipart/related; boundary=${boundary}` },
    body
  });
  if (!res.ok) throw new Error('Drive ' + res.status);
  safeSet('movsic_last_drive_backup', new Date().toISOString());
}
async function driveRestoreNow() {
  const token = await requestGoogleToken([DRIVE_APPDATA_SCOPE], state.ytClientId);
  const existing = await driveFindBackup(token);
  if (!existing) return false;
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${existing.id}?alt=media`, {
    headers: { Authorization: 'Bearer ' + token }
  });
  if (!res.ok) throw new Error('Drive ' + res.status);
  applyBackupData(await res.json());
  return true;
}


function persistState() {
  // Save up to 2,500 imported songs + all user picks, rankings & playlists on device
  const compactSongs = state.ytLiveSongs.slice(0, 2500).map(x => ({
    id: x.id, t: x.t, a: x.a, y: x.y, g: x.g, v: x.v, yt: x.yt, dur: x.dur
  }));
  const savedLinkProf = state.ytLinkProfile ? {
    ...state.ytLinkProfile,
    videoIds: Array.from(state.ytLinkProfile.videoIds || []).slice(0, 2500)
  } : null;
  const payload = {
    lang: state.lang,
    watched: Array.from(state.watched),
    rankedIds: state.rankedIds,
    elo: state.elo,
    playlists: state.playlists,
    activePlaylistId: state.activePlaylistId,
    ytClientId: state.ytClientId,
    quiz: state.quiz,
    quizResults: state.quizResults,
    ytLinkProfile: savedLinkProf,
    ytLiveSongs: compactSongs
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch (e) {
    // Quota fallback: keep core state + first 600 imported songs
    payload.ytLiveSongs = compactSongs.slice(0, 600);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(payload)); } catch (e2) {}
  }
}

function t(key) { return I18N[state.lang][key] || I18N.en[key] || key; }
function tGenre(g) { return I18N[state.lang].genres[g] || g; }
function tMood(m) { return I18N[state.lang].moods[m] || m; }
function tSongGenre(g) { return I18N[state.lang].sGenres[g] || g; }
function tVibe(v) { return I18N[state.lang].vibes[v] || v; }
// Lookup by id: Top 500 + your added movies (MOVIES), then movies shared by friends in a room
const MOVIE_INDEX = new Map(MOVIES.map(m => [m.id, m]));
const SESSION_MOVIES = new Map();
function movieById(id) { id = Number(id); return MOVIE_INDEX.get(id) || SESSION_MOVIES.get(id); }

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function showToast(msg) {
  const el = document.getElementById('toastEl');
  document.getElementById('toastText').textContent = msg;
  el.classList.remove('opacity-0');
  el.classList.add('opacity-100');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => {
    el.classList.remove('opacity-100');
    el.classList.add('opacity-0');
  }, 2200);
}

function copyText(text, successMsg) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => showToast(successMsg)).catch(() => fallbackCopy(text, successMsg));
  } else {
    fallbackCopy(text, successMsg);
  }
}
function nativeQuickShare(title, text, fallbackToast) {
  try {
    if (window.AndroidShare && typeof window.AndroidShare.shareText === 'function') {
      window.AndroidShare.shareText(title, text);
      return;
    }
  } catch (e) {}
  if (navigator.share) {
    navigator.share({ title, text }).catch(() => copyText(text, fallbackToast));
  } else {
    copyText(text, fallbackToast);
  }
}

function fallbackCopy(text, successMsg) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); showToast(successMsg); } catch (e) {}
  document.body.removeChild(ta);
}

// ======================== POSTER RENDERER ========================
function renderMovieTitleBlock(m, sizeClass = 'text-[14px]') {
  if (state.lang === 'he' && m.he) {
    return `
      <div class="font-semibold leading-snug text-white clamp-2 ${sizeClass}">${escapeHtml(m.he)}</div>
      <div class="text-[11px] text-onesub leading-tight truncate mt-0.5" dir="ltr">${escapeHtml(m.t)}</div>
    `;
  }
  return `<div class="font-semibold leading-snug text-white clamp-2 ${sizeClass}" dir="ltr">${escapeHtml(m.t)}</div>`;
}

function renderPosterHTML(m, opts = {}) {
  const bgTone = GENRE_TONES[m.g[0]] || '#1E1E24';
  const cachedUrl = posterCache[m.id];
  const rankBadge = opts.rankLabel
    ? `<span class="h-5 px-2 rounded-full bg-oneblue text-white font-bold text-[10px] inline-flex items-center leading-none tabular-nums">#${opts.rankLabel}</span>`
    : m.id > 500
      ? `<span class="h-5 px-2 rounded-full bg-emerald-500/80 text-white font-semibold text-[10px] inline-flex items-center leading-none">${state.lang === 'he' ? 'נוסף' : 'Added'}</span>`
      : `<span class="h-5 px-2 rounded-full bg-black/75 text-zinc-200 font-semibold text-[10px] inline-flex items-center leading-none tabular-nums">#${m.id}</span>`;
  const isWatched = state.watched.has(m.id);
  const watchedDot = isWatched
    ? `<span class="w-6 h-6 rounded-full bg-oneblue text-white flex items-center justify-center shadow"><i data-lucide="check" class="w-3.5 h-3.5 stroke-[2.75]"></i></span>`
    : '';

  return `
    <div class="poster-frame border border-white/[0.06] ${opts.extraClass || ''}" style="background-color:${bgTone};" data-poster-id="${m.id}">
      <div class="poster-art">
        <div class="h-6"></div>
        <div class="my-auto text-center px-1.5 z-0">
          <div class="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold mb-1">${escapeHtml(tGenre(m.g[0]))}</div>
          <div class="font-bold text-white text-[13px] leading-snug">${escapeHtml(state.lang === 'he' && m.he ? m.he : m.t)}</div>
          ${state.lang === 'he' && m.he ? `<div class="text-[10px] text-zinc-400 mt-0.5 leading-tight" dir="ltr">${escapeHtml(m.t)}</div>` : ''}
        </div>
        <div class="text-[10px] text-zinc-400 font-medium truncate z-0">${escapeHtml(m.d)}</div>
      </div>
      ${cachedUrl ? `<img class="poster-img loaded" src="${escapeHtml(cachedUrl)}" alt="${escapeHtml(m.t)}" loading="lazy" />` : `<img class="poster-img" data-lazy-poster="${m.id}" alt="${escapeHtml(m.t)}" />`}
      <div class="pointer-events-none absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-black/65 to-transparent z-10"></div>
      <div class="pointer-events-none absolute top-2 inset-x-2 flex items-center justify-between z-20">
        ${rankBadge}
        <span class="h-5 px-2 rounded-full bg-black/75 text-white font-semibold text-[11px] inline-flex items-center leading-none tabular-nums">${m.y}</span>
      </div>
      ${isWatched ? `<div class="pointer-events-none absolute bottom-2 right-2 z-20">${watchedDot}</div>` : ''}
    </div>
  `;
}

let posterObserver = null;
function setupPosterLazyLoad() {
  if (posterObserver) posterObserver.disconnect();
  const imgs = document.querySelectorAll('img[data-lazy-poster]');
  if (!imgs.length || !('IntersectionObserver' in window)) return;
  posterObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      const img = entry.target;
      const id = Number(img.dataset.lazyPoster);
      posterObserver.unobserve(img);
      fetchWikiPoster(id, img);
    });
  }, { rootMargin: '160px' });
  imgs.forEach(img => posterObserver.observe(img));
}

async function fetchWikiPoster(id, imgEl) {
  if (posterCache[id]) {
    imgEl.src = posterCache[id];
    imgEl.classList.add('loaded');
    return;
  }
  if (posterPending.has(id)) return;
  posterPending.add(id);
  const m = movieById(id);
  if (!m) return;
  const applyPoster = (src) => {
    posterCache[id] = src;
    safeSet(POSTER_CACHE_KEY, posterCache);
    document.querySelectorAll(`img[data-lazy-poster="${id}"]`).forEach(el => {
      el.src = src;
      el.onload = () => el.classList.add('loaded');
    });
  };
  const tmdbSrc = await tmdbPosterUrl(m);
  if (tmdbSrc) { applyPoster(tmdbSrc); return; }
  const queries = [`${m.t} (${m.y} film)`, `${m.t} (film)`, m.t];
  for (const q of queries) {
    try {
      const url = 'https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(q.replace(/ /g, '_'));
      const res = await fetch(url);
      if (!res.ok) continue;
      const data = await res.json();
      if (data && data.thumbnail && data.thumbnail.source) {
        applyPoster(data.thumbnail.source);
        break;
      }
    } catch (e) { break; }
  }
}
