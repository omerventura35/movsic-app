// ======================== MY MOVIES: ADD ANY FILM BEYOND THE TOP 500 ========================
// User-added movies are appended to MOVIES, so every tab (list, picker, ranker, rooms) sees them.
// IDs: Top 500 = 1..500, TMDB-based = 100000 + TMDB id (same on every phone),
// manual entries = random id >= 50,000,000.
const BASE_MOVIE_COUNT = 500;
const CUSTOM_MOVIES_KEY = 'movsic_custom_movies';
const TMDB_ID_OFFSET = 100000;
const MANUAL_ID_MIN = 50000000;
const MAX_CUSTOM_MOVIES = 2000;

function isCustomMovieId(id) { return Number(id) > BASE_MOVIE_COUNT; }
function myCustomMovies() { return MOVIES.filter(m => m.id > BASE_MOVIE_COUNT); }

const TMDB_GENRE_MAP = {
  'Action': 'Action', 'Adventure': 'Adventure', 'Animation': 'Animation', 'Comedy': 'Comedy', 'Crime': 'Crime',
  'Documentary': 'Biopic', 'Drama': 'Drama', 'Family': 'Adventure', 'Fantasy': 'Fantasy', 'History': 'Biopic',
  'Horror': 'Horror', 'Music': 'Musical', 'Mystery': 'Mystery', 'Romance': 'Romance', 'Science Fiction': 'Sci-Fi',
  'Thriller': 'Thriller', 'War': 'War', 'Western': 'Western'
};

// TMDB has no "moods", so derive a sensible set from genres, era and length
function deriveMoods(genres, year, runtime) {
  const moods = new Set();
  const has = g => genres.includes(g);
  if (has('Action') || has('Adventure') || has('Western')) moods.add('adrenaline');
  if (has('Horror') || has('Crime') || has('War')) moods.add('dark');
  if (has('Thriller') || has('Mystery') || has('Horror')) moods.add('suspense');
  if (has('Sci-Fi') || has('Mystery')) moods.add('mind-bending');
  if (has('Comedy') || has('Animation') || has('Musical')) moods.add('feel-good');
  if (has('Drama') || has('Romance') || has('Biopic')) moods.add('emotional');
  if (runtime >= 150 || has('War') || has('Fantasy')) moods.add('epic');
  if (year && year < 1980) moods.add('classic');
  return [...moods].filter(x => MOVIE_MOODS.includes(x)).slice(0, 3);
}

// Validates a movie object from storage, a backup or another phone. Returns null if unusable.
function sanitizeMovie(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = Number(raw.id);
  if (!Number.isInteger(id) || id <= BASE_MOVIE_COUNT || id > 2000000000) return null;
  const title = String(raw.t || '').trim().slice(0, 120);
  if (!title) return null;
  const year = Number(raw.y);
  const y = Number.isInteger(year) && year >= 1880 && year <= 2100 ? year : new Date().getFullYear();
  const r0 = Number(raw.r);
  const r = Number.isFinite(r0) && r0 >= 20 && r0 <= 600 ? Math.round(r0) : 110;
  let g = Array.isArray(raw.g) ? [...new Set(raw.g.filter(x => MOVIE_GENRES.includes(x)))].slice(0, 3) : [];
  if (!g.length) g = ['Drama'];
  let m = Array.isArray(raw.m) ? [...new Set(raw.m.filter(x => MOVIE_MOODS.includes(x)))].slice(0, 3) : [];
  if (!m.length) m = deriveMoods(g, y, r);
  const poster = typeof raw.poster === 'string' && /^https:\/\/(image\.tmdb\.org|upload\.wikimedia\.org)\//.test(raw.poster) ? raw.poster.slice(0, 400) : '';
  const qid = /^Q\d{1,12}$/.test(String(raw.qid || '')) ? String(raw.qid) : '';
  const yt = /^[\w-]{11}$/.test(String(raw.yt || '')) ? String(raw.yt) : '';
  const tmdb = Number.isInteger(Number(raw.tmdb)) && Number(raw.tmdb) > 0 ? Number(raw.tmdb) : 0;
  return {
    id, t: title, he: String(raw.he || '').trim().slice(0, 120), y, d: String(raw.d || '').trim().slice(0, 80),
    g, r, m, poster, tmdb, qid, yt
  };
}

function exportMovie(m) {
  return { id: m.id, t: m.t, he: m.he || '', y: m.y, d: m.d || '', g: m.g, r: m.r, m: m.m, poster: m.poster || '', tmdb: m.tmdb || 0, qid: m.qid || '', yt: m.yt || '' };
}

function saveCustomMovies() {
  safeSet(CUSTOM_MOVIES_KEY, myCustomMovies().map(exportMovie));
}

// persist=true: goes into "my movies". persist=false: only for this session (a friend's movie in a room).
function registerMovie(m, { persist = false } = {}) {
  if (!m) return null;
  const existing = MOVIE_INDEX.get(m.id);
  if (existing) return existing;
  if (persist) {
    if (myCustomMovies().length >= MAX_CUSTOM_MOVIES) return null;
    SESSION_MOVIES.delete(m.id);
    MOVIES.push(m);
    MOVIE_INDEX.set(m.id, m);
    saveCustomMovies();
  } else if (!SESSION_MOVIES.has(m.id)) {
    SESSION_MOVIES.set(m.id, m);
  }
  if (m.poster && !posterCache[m.id]) { posterCache[m.id] = m.poster; safeSet(POSTER_CACHE_KEY, posterCache); }
  return MOVIE_INDEX.get(m.id) || SESSION_MOVIES.get(m.id);
}

function removeCustomMovie(id) {
  id = Number(id);
  if (!isCustomMovieId(id)) return;
  const idx = MOVIES.findIndex(m => m.id === id);
  if (idx >= 0) MOVIES.splice(idx, 1);
  MOVIE_INDEX.delete(id);
  state.watched.delete(id);
  state.rankedIds = state.rankedIds.filter(x => x !== id);
  delete state.elo[id];
  saveCustomMovies();
  persistState();
}

// Load saved custom movies at startup
(function loadCustomMovies() {
  const saved = safeGet(CUSTOM_MOVIES_KEY, []);
  if (!Array.isArray(saved)) return;
  saved.forEach(raw => {
    const m = sanitizeMovie(raw);
    if (m && !MOVIE_INDEX.has(m.id)) { MOVIES.push(m); MOVIE_INDEX.set(m.id, m); }
  });
})();

// Is this TMDB result already one of the Top 500?
function findBaseMatch(title, year) {
  const t0 = String(title || '').toLowerCase();
  return MOVIES.find(m => m.id <= BASE_MOVIE_COUNT && m.t.toLowerCase() === t0 && Math.abs(m.y - year) <= 1) || null;
}

async function addMovieFromTmdb(tmdbId) {
  const id = TMDB_ID_OFFSET + tmdbId;
  if (MOVIE_INDEX.has(id)) return MOVIE_INDEX.get(id);
  const [en, he] = await Promise.all([
    tmdbGet(`movie/${tmdbId}?language=en-US&append_to_response=credits`),
    tmdbGet(`movie/${tmdbId}?language=he-IL`).catch(() => null)
  ]);
  const year = Number((en.release_date || '').slice(0, 4)) || new Date().getFullYear();
  const genres = [...new Set((en.genres || []).map(x => TMDB_GENRE_MAP[x.name]).filter(Boolean))].slice(0, 3);
  const runtime = Number(en.runtime) || 110;
  const director = ((en.credits && en.credits.crew) || []).find(c => c.job === 'Director');
  const heTitle = he && he.title && he.title !== en.title ? he.title : '';
  const m = sanitizeMovie({
    id, t: en.title || en.original_title, he: heTitle, y: year, d: director ? director.name : '',
    g: genres, r: runtime, m: deriveMoods(genres.length ? genres : ['Drama'], year, runtime),
    poster: en.poster_path ? TMDB_IMG + en.poster_path : '', tmdb: tmdbId
  });
  const added = registerMovie(m, { persist: true });
  if (!added) throw new Error('limit');
  const info = movieInfoCache[id] || (movieInfoCache[id] = {});
  info.tmdbId = tmdbId;
  info.tmdbPoster = en.poster_path || '';
  const desc = state.lang === 'he' && he && he.overview ? he.overview : en.overview;
  if (desc) info.desc = desc;
  safeSet(MOVIE_INFO_CACHE_KEY, movieInfoCache);
  return added;
}

function addManualMovie({ title, year, runtime, genres, director }) {
  let id;
  do { id = MANUAL_ID_MIN + Math.floor(Math.random() * 900000000); } while (MOVIE_INDEX.has(id));
  return registerMovie(sanitizeMovie({ id, t: title, y: year, r: runtime, g: genres, d: director }), { persist: true });
}

// ---------------- Search any movie on the internet (Wikipedia + Wikidata, no API key) ----------------
const WIKI_ID_OFFSET = 1000000000; // + Wikidata Q-number, so the same film has the same id on every phone
const webSearchCache = new Map();

function isHebrewText(s) { return /[֐-׿]/.test(s || ''); }
function stripFilmSuffix(title) {
  return String(title || '').replace(/\s*\((?:\d{4}\s+)?(?:film|movie|סרט)(?:\s+\d{4})?\)\s*$/i, '').trim();
}
function httpsUrl(u) { return !u ? '' : (u.startsWith('//') ? 'https:' + u : u); }

async function wdGetEntities(ids, props) {
  const out = {};
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const url = 'https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&origin=*&languages=en|he'
      + '&props=' + encodeURIComponent(props) + '&ids=' + encodeURIComponent(chunk.join('|'))
      + (props.includes('sitelinks') ? '&sitefilter=enwiki|hewiki' : '');
    const res = await fetch(url);
    if (!res.ok) throw new Error('wikidata ' + res.status);
    Object.assign(out, (await res.json()).entities || {});
  }
  return out;
}
function wdValues(claims, prop) {
  return ((claims || {})[prop] || [])
    .map(c => c && c.mainsnak && c.mainsnak.datavalue && c.mainsnak.datavalue.value)
    .filter(v => v != null);
}

const WIKI_GENRE_RULES = [
  [/science fiction|sci-fi|cyberpunk|space opera/i, 'Sci-Fi'], [/animat|anime|cartoon/i, 'Animation'],
  [/action|martial arts|superhero|disaster|spy/i, 'Action'], [/adventure|family|swashbuckler/i, 'Adventure'],
  [/biograph|documentary|historical/i, 'Biopic'], [/comedy|parody|satire/i, 'Comedy'],
  [/crime|gangster|heist|mafia|caper/i, 'Crime'], [/drama/i, 'Drama'], [/fantasy|fairy/i, 'Fantasy'],
  [/horror|slasher|zombie|monster/i, 'Horror'], [/musical|music|dance/i, 'Musical'],
  [/mystery|detective|noir|whodunit/i, 'Mystery'], [/romance|romantic/i, 'Romance'],
  [/thriller|suspense|psychological/i, 'Thriller'], [/\bwar\b|military/i, 'War'], [/western/i, 'Western']
];
function mapWikiGenres(labels) {
  const out = [];
  labels.forEach(l => WIKI_GENRE_RULES.forEach(([re, g]) => { if (re.test(l) && !out.includes(g)) out.push(g); }));
  return out.slice(0, 3);
}

// Returns [{ source:'wiki', lang, key, title, year, desc, thumb }]
async function wikiSearchFilms(query) {
  const lang = isHebrewText(query) ? 'he' : 'en';
  const q = query + (lang === 'he' ? ' סרט' : ' film');
  const res = await fetch(`https://${lang}.wikipedia.org/w/rest.php/v1/search/page?q=${encodeURIComponent(q)}&limit=20`);
  if (!res.ok) throw new Error('wiki ' + res.status);
  const data = await res.json();
  const isFilm = (d) => /\bfilm\b|\bmovie\b|סרט/i.test(d) && !/series|director|filmography|studio|festival|award|actor|actress|franchise|character|producer|screenwriter|composer|soundtrack|novel|book/i.test(d);
  return (data.pages || [])
    .filter(p => isFilm(p.description || ''))
    .slice(0, 12)
    .map(p => ({
      source: 'wiki', lang, key: p.key,
      title: stripFilmSuffix(p.title),
      year: Number(((p.description || '').match(/\b(18|19|20)\d{2}\b/) || [])[0]) || '',
      desc: p.description || '',
      thumb: httpsUrl(p.thumbnail && p.thumbnail.url)
    }));
}

// Full details for one Wikipedia film page
async function wikiFilmDetails(lang, key) {
  const sRes = await fetch(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(key)}`);
  if (!sRes.ok) throw new Error('wiki ' + sRes.status);
  const sum = await sRes.json();
  const qid = sum.wikibase_item || '';
  let ent = {};
  if (qid) {
    try { ent = (await wdGetEntities([qid], 'claims|labels|sitelinks'))[qid] || {}; } catch (e) { ent = {}; }
  }
  const claims = ent.claims || {};
  const years = wdValues(claims, 'P577').map(v => Number(String(v.time || '').slice(1, 5))).filter(Boolean);
  const year = years.length ? Math.min(...years) : (Number(((sum.description || '').match(/\b(18|19|20)\d{2}\b/) || [])[0]) || null);
  const dur = wdValues(claims, 'P2047')[0];
  let runtime = dur ? Math.round(Math.abs(Number(dur.amount))) : 0;
  if (dur && /Q11574$/.test(dur.unit || '')) runtime = Math.round(runtime / 60); // seconds
  const directorIds = wdValues(claims, 'P57').map(v => v.id).filter(Boolean).slice(0, 2);
  const genreIds = wdValues(claims, 'P136').map(v => v.id).filter(Boolean).slice(0, 10);
  let names = {};
  if (directorIds.length || genreIds.length) {
    try { names = await wdGetEntities([...directorIds, ...genreIds], 'labels'); } catch (e) { names = {}; }
  }
  const label = (id, l = 'en') => (names[id] && names[id].labels && names[id].labels[l] && names[id].labels[l].value) || '';
  let genres = mapWikiGenres(genreIds.map(id => label(id)));
  if (!genres.length) genres = mapWikiGenres([sum.description || '', (sum.extract || '').slice(0, 300)]);
  const sl = ent.sitelinks || {};
  const lb = ent.labels || {};
  const enTitle = stripFilmSuffix((sl.enwiki && sl.enwiki.title) || (lb.en && lb.en.value) || (lang === 'en' ? sum.title : '') || sum.title);
  const heTitle = stripFilmSuffix((sl.hewiki && sl.hewiki.title) || (lb.he && lb.he.value) || (lang === 'he' ? sum.title : ''));
  const yt = wdValues(claims, 'P1651').find(v => /^[\w-]{11}$/.test(v)) || '';
  return {
    qid, t: enTitle, he: heTitle && heTitle !== enTitle ? heTitle : '', y: year,
    r: runtime || 0, d: directorIds.map(id => label(id) || label(id, 'he')).filter(Boolean).join(' & '),
    g: genres, yt, poster: httpsUrl((sum.thumbnail && sum.thumbnail.source) || ''),
    extract: sum.extract || '', lang
  };
}

function wikiMovieId(qid) {
  const n = Number(String(qid || '').replace(/^Q/, ''));
  return Number.isInteger(n) && n > 0 && n < 900000000 ? WIKI_ID_OFFSET + n : 0;
}

function addMovieFromWikiDetails(det) {
  let id = wikiMovieId(det.qid);
  if (id && MOVIE_INDEX.has(id)) return MOVIE_INDEX.get(id);
  if (!id) { do { id = MANUAL_ID_MIN + Math.floor(Math.random() * 900000000); } while (MOVIE_INDEX.has(id)); }
  const m = sanitizeMovie({
    id, t: det.t, he: det.he, y: det.y, d: det.d, g: det.g, r: det.r || 110,
    poster: det.poster, qid: det.qid, yt: det.yt
  });
  const added = registerMovie(m, { persist: true });
  if (!added) throw new Error('limit');
  const info = movieInfoCache[id] || (movieInfoCache[id] = {});
  if (det.extract && (det.lang === state.lang || !info.desc)) info.desc = det.extract;
  if (det.yt) info.trailerId = det.yt;
  info.qid = det.qid;
  safeSet(MOVIE_INFO_CACHE_KEY, movieInfoCache);
  return added;
}

// TMDB when this build has a key; otherwise Wikipedia. Results are cached per query.
async function searchWebMovies(query) {
  const q = query.trim();
  const ck = (NATIVE && NATIVE.tmdb ? 'tmdb:' : 'wiki:') + q.toLowerCase();
  if (webSearchCache.has(ck)) return webSearchCache.get(ck);
  let list;
  if (NATIVE && NATIVE.tmdb) {
    const data = await tmdbGet('search/movie?query=' + encodeURIComponent(q) + '&include_adult=false&language=' + (isHebrewText(q) ? 'he-IL' : 'en-US'));
    list = (data.results || []).slice(0, 12).map(r => ({
      source: 'tmdb', tmdbId: r.id, title: r.title || r.original_title || '', origTitle: r.original_title || '',
      year: Number((r.release_date || '').slice(0, 4)) || '',
      desc: (r.overview || '').slice(0, 90), thumb: r.poster_path ? 'https://image.tmdb.org/t/p/w92' + r.poster_path : ''
    }));
  } else {
    list = await wikiSearchFilms(q);
  }
  webSearchCache.set(ck, list);
  return list;
}

// Where does a web result already live? Returns { id, label } or null.
function existingForResult(r) {
  if (r.source === 'tmdb' && MOVIE_INDEX.has(TMDB_ID_OFFSET + r.tmdbId)) return { id: TMDB_ID_OFFSET + r.tmdbId, mine: true };
  const base = findBaseMatch(r.origTitle || r.title, r.year || 0) || findBaseMatch(r.title, r.year || 0)
    || MOVIES.find(m => m.id <= BASE_MOVIE_COUNT && m.he && m.he === r.title && (!r.year || Math.abs(m.y - r.year) <= 1));
  if (base) return { id: base.id, mine: false };
  const mine = MOVIES.find(m => m.id > BASE_MOVIE_COUNT && (m.t.toLowerCase() === String(r.title).toLowerCase() || m.he === r.title) && (!r.year || m.y === r.year));
  return mine ? { id: mine.id, mine: true } : null;
}

function renderWebResultRows(list) {
  const he = state.lang === 'he';
  return list.map((r, i) => {
    const ex = existingForResult(r);
    return `
      <div class="flex items-center gap-3 bg-onecard2 rounded-[18px] p-2">
        <button type="button" data-web-preview="${i}" class="flex items-center gap-3 min-w-0 flex-1 text-start">
          <div class="w-11 h-16 rounded-lg bg-onecard overflow-hidden shrink-0 flex items-center justify-center">
            ${r.thumb ? `<img src="${escapeHtml(r.thumb)}" alt="" class="w-full h-full object-cover" loading="lazy" />` : '<i data-lucide="film" class="w-4 h-4 text-onesub"></i>'}
          </div>
          <div class="min-w-0">
            <div class="text-[13px] font-semibold text-white truncate">${escapeHtml(r.title)}</div>
            <div class="text-[11px] text-onesub truncate">${escapeHtml(r.desc || String(r.year || ''))}</div>
            <div class="text-[11px] text-oneblue font-semibold mt-0.5">${he ? 'תקציר וטריילר' : 'Summary & trailer'}</div>
          </div>
        </button>
        ${ex
          ? `<button type="button" data-open-existing="${ex.id}" class="one-pill px-3 bg-onecard text-onesub text-[12px] font-semibold shrink-0">${ex.mine ? (he ? 'ברשימה' : 'Added') : (he ? 'ב-500' : 'In Top 500')}</button>`
          : `<button type="button" data-web-add="${i}" class="one-pill px-4 bg-oneblue text-white text-[12px] font-bold shrink-0">${he ? 'הוסף' : 'Add'}</button>`}
      </div>`;
  }).join('');
}

async function addWebResult(r) {
  if (r.source === 'tmdb') return addMovieFromTmdb(r.tmdbId);
  return addMovieFromWikiDetails(await wikiFilmDetails(r.lang, r.key));
}

function addFailedToast(e) {
  const he = state.lang === 'he';
  showToast(String(e && e.message) === 'limit' ? (he ? 'הגעת למקסימום סרטים' : 'You\'ve reached the movie limit') : (he ? 'ההוספה נכשלה — בדוק חיבור' : 'Couldn\'t add — check your connection'));
}

function bindWebResultRows(container, list) {
  const he = state.lang === 'he';
  container.querySelectorAll('[data-web-add]').forEach(b => b.addEventListener('click', async () => {
    const r = list[Number(b.dataset.webAdd)];
    b.disabled = true; b.textContent = '…';
    try {
      const m = await addWebResult(r);
      b.textContent = he ? 'נוסף ✓' : 'Added ✓';
      b.className = 'one-pill px-3 bg-onecard text-emerald-300 text-[12px] font-semibold shrink-0';
      showToast(he ? `"${m.he || m.t}" נוסף לרשימה שלך` : `Added "${m.t}" to your movies`);
      updateHeader();
      if (state.tab === 'movies' && document.getElementById('modalRoot').classList.contains('hidden')) render();
    } catch (e) {
      b.disabled = false; b.textContent = he ? 'הוסף' : 'Add';
      addFailedToast(e);
    }
  }));
  container.querySelectorAll('[data-open-existing]').forEach(b => b.addEventListener('click', () => openMovieDetailModal(Number(b.dataset.openExisting))));
  container.querySelectorAll('[data-web-preview]').forEach(b => b.addEventListener('click', () => {
    const r = list[Number(b.dataset.webPreview)];
    const ex = existingForResult(r);
    if (ex) openMovieDetailModal(ex.id); else openWebMoviePreview(r);
  }));
  labelIconOnlyControls(container);
  lucide.createIcons();
}

// Preview a film from the internet before adding it: summary + trailer
async function openWebMoviePreview(r) {
  const he = state.lang === 'he';
  const ytSearch = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(`${r.title} ${r.year || ''} official trailer`);
  const shell = (body) => `
    <div class="p-5 space-y-4">
      <div class="flex items-start justify-between gap-2">
        <h3 class="text-[18px] font-bold text-white leading-snug">${escapeHtml(r.title)}${r.year ? ` <span class="text-onesub font-semibold">(${r.year})</span>` : ''}</h3>
        <button type="button" id="mClose" class="w-8 h-8 rounded-full bg-onecard2 text-zinc-300 flex items-center justify-center shrink-0"><i data-lucide="x" class="w-4 h-4"></i></button>
      </div>
      ${body}
    </div>`;
  openModal(shell(`<div class="text-[13px] text-onesub py-6 text-center">${he ? 'טוען פרטים…' : 'Loading details…'}</div>`));
  document.getElementById('mClose').addEventListener('click', closeModal);

  let det;
  try {
    if (r.source === 'tmdb') {
      const m = await addMovieFromTmdb(r.tmdbId); // TMDB details need the add flow; open its full page
      openMovieDetailModal(m.id);
      showToast(he ? `"${m.he || m.t}" נוסף לרשימה שלך` : `Added "${m.t}" to your movies`);
      return;
    }
    det = await wikiFilmDetails(r.lang, r.key);
  } catch (e) {
    if (document.getElementById('modalRoot').classList.contains('hidden')) return;
    openModal(shell(`<div class="text-[13px] text-onesub py-6 text-center">${he ? 'לא הצלחנו לטעון — בדוק חיבור' : 'Couldn\'t load — check your connection'}</div>`));
    document.getElementById('mClose').addEventListener('click', closeModal);
    return;
  }
  if (document.getElementById('modalRoot').classList.contains('hidden')) return; // closed meanwhile
  const already = wikiMovieId(det.qid) && MOVIE_INDEX.get(wikiMovieId(det.qid));
  const meta = [det.y, det.r ? `${det.r}${t('min')}` : '', det.d].filter(Boolean).map(x => escapeHtml(String(x))).join(' · ');
  openModal(shell(`
    <div class="flex items-start gap-3.5">
      ${det.poster ? `<img src="${escapeHtml(det.poster)}" alt="" class="w-24 rounded-[14px] object-cover bg-onecard2 shrink-0" />` : ''}
      <div class="min-w-0 space-y-1.5">
        ${det.he && he ? `<div class="text-[15px] font-bold text-white">${escapeHtml(det.he)}</div>` : ''}
        <div class="text-[12px] text-onesub">${meta}</div>
        <div class="flex flex-wrap gap-1">${det.g.map(g => `<span class="px-2 py-0.5 rounded-full bg-onecard2 text-[11px] text-zinc-200">${tGenre(g)}</span>`).join('')}</div>
      </div>
    </div>
    <div class="bg-onecard2 rounded-[20px] p-3.5 space-y-1">
      <div class="text-[11px] font-bold uppercase tracking-wider text-oneblue">${he ? 'תקציר הסרט' : 'Synopsis'}</div>
      <p class="text-[13px] text-zinc-200 leading-relaxed max-h-48 overflow-y-auto">${escapeHtml(det.extract || (he ? 'אין תקציר זמין.' : 'No summary available.'))}</p>
    </div>
    <div class="space-y-2">
      <div class="text-[12px] font-bold text-white">${he ? 'טריילר' : 'Trailer'}</div>
      ${det.yt ? `
        <div class="rounded-[18px] overflow-hidden bg-black aspect-video border border-white/10">
          <iframe class="w-full h-full" src="https://www.youtube.com/embed/${encodeURIComponent(det.yt)}" title="${escapeHtml(det.t)} trailer" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>
        </div>` : `
        <button type="button" id="btnPreviewYT" class="one-pill w-full bg-onecard2 text-white text-[13px] font-semibold flex items-center justify-center gap-2">
          <i data-lucide="play-circle" class="w-4 h-4 text-[#FF3B30]"></i><span>${he ? 'צפה בטריילר ב-YouTube' : 'Watch trailer on YouTube'}</span>
        </button>`}
    </div>
    ${already
      ? `<button type="button" id="btnPreviewOpen" class="one-btn w-full bg-onecard2 text-white text-[14px] font-semibold">${he ? 'כבר ברשימה — פתח' : 'Already in your movies — open'}</button>`
      : `<button type="button" id="btnPreviewAdd" class="one-btn w-full bg-oneblue text-white text-[14px] font-semibold flex items-center justify-center gap-2"><i data-lucide="plus" class="w-4 h-4"></i><span>${he ? 'הוסף לסרטים שלי' : 'Add to my movies'}</span></button>`}
    <p class="text-[10px] text-onesub text-center">${he ? 'מקור: ויקיפדיה ו-Wikidata' : 'Source: Wikipedia & Wikidata'}</p>
  `));
  document.getElementById('mClose').addEventListener('click', closeModal);
  document.getElementById('btnPreviewYT')?.addEventListener('click', () => openExternalUrl(ytSearch));
  document.getElementById('btnPreviewOpen')?.addEventListener('click', () => openMovieDetailModal(already.id));
  document.getElementById('btnPreviewAdd')?.addEventListener('click', () => {
    try {
      const m = addMovieFromWikiDetails(det);
      closeModal();
      showToast(he ? `"${m.he || m.t}" נוסף לרשימה שלך` : `Added "${m.t}" to your movies`);
      render();
    } catch (e) { addFailedToast(e); }
  });
}

// Movies tab: show internet results under your own results while you search
async function fillWebMovieResults() {
  const box = document.getElementById('webMovieResults');
  if (!box) return;
  const q = state.movieSearch.trim();
  const he = state.lang === 'he';
  try {
    const list = await searchWebMovies(q);
    const box2 = document.getElementById('webMovieResults');
    if (!box2 || state.movieSearch.trim() !== q) return; // user kept typing
    box2.innerHTML = list.length
      ? renderWebResultRows(list)
      : `<div class="text-[12px] text-onesub py-2 text-center">${he ? 'לא נמצאו סרטים ברשת' : 'No movies found online'}</div>`;
    bindWebResultRows(box2, list);
  } catch (e) {
    const box2 = document.getElementById('webMovieResults');
    if (box2) box2.innerHTML = `<div class="text-[12px] text-onesub py-2 text-center">${he ? 'אין חיבור לאינטרנט' : 'Can\'t search online — no connection'}</div>`;
  }
}

// ---------------- "Add a movie" sheet ----------------
let addMovieSearchTimer = null;

function openAddMovieModal(prefill = '') {
  const he = state.lang === 'he';
  const manual = { genres: [] };
  openModal(`
    <div class="p-5 space-y-4">
      <div class="w-10 h-1 rounded-full bg-zinc-700 mx-auto sm:hidden"></div>
      <div class="flex items-center justify-between">
        <h3 class="text-[19px] font-bold text-white">${he ? 'הוסף סרט' : 'Add a movie'}</h3>
        <button type="button" id="mClose" class="w-9 h-9 rounded-full bg-onecard2 text-zinc-300 flex items-center justify-center"><i data-lucide="x" class="w-4 h-4"></i></button>
      </div>
      <p class="text-[12px] text-onesub">${he
        ? 'חפש כל סרט ברשת (גם בעברית). הקש על תוצאה כדי לקרוא תקציר ולראות טריילר.'
        : 'Search any movie online. Tap a result to read the summary and watch the trailer.'}</p>
      <div class="space-y-3" id="webSearchBlock">
        <div class="relative">
          <i data-lucide="search" class="w-4 h-4 text-onesub absolute top-1/2 -translate-y-1/2 ${he ? 'right-4' : 'left-4'}"></i>
          <input id="webSearchInput" type="text" value="${escapeHtml(prefill)}" placeholder="${he ? 'חפש כל סרט…' : 'Search any movie…'}"
            class="w-full h-12 bg-onecard2 rounded-full ${he ? 'pr-11 pl-4' : 'pl-11 pr-4'} text-[14px] text-white placeholder-onesub outline-none focus:ring-2 focus:ring-oneblue" />
        </div>
        <div id="webSearchResults" class="space-y-2 max-h-[46vh] overflow-y-auto no-scrollbar"></div>
        <button type="button" id="btnShowManualMovie" class="w-full text-[12px] font-semibold text-onesub hover:text-white py-1">${he ? 'לא מוצא? הוסף ידנית' : 'Can\'t find it? Add it manually'}</button>
      </div>
      <div id="manualMovieForm" class="space-y-3 hidden">
        <input id="mmTitle" type="text" maxlength="120" placeholder="${he ? 'שם הסרט' : 'Movie title'}" value="${escapeHtml(prefill)}"
          class="w-full h-11 bg-onecard2 rounded-full px-4 text-[14px] text-white placeholder-onesub outline-none focus:ring-2 focus:ring-oneblue" />
        <div class="grid grid-cols-2 gap-2">
          <input id="mmYear" type="number" inputmode="numeric" min="1880" max="2100" placeholder="${he ? 'שנה' : 'Year'}"
            class="w-full h-11 bg-onecard2 rounded-full px-4 text-[14px] text-white placeholder-onesub outline-none focus:ring-2 focus:ring-oneblue" />
          <input id="mmRuntime" type="number" inputmode="numeric" min="20" max="600" placeholder="${he ? 'אורך (דק׳)' : 'Minutes'}"
            class="w-full h-11 bg-onecard2 rounded-full px-4 text-[14px] text-white placeholder-onesub outline-none focus:ring-2 focus:ring-oneblue" />
        </div>
        <input id="mmDirector" type="text" maxlength="80" placeholder="${he ? 'במאי (לא חובה)' : 'Director (optional)'}"
          class="w-full h-11 bg-onecard2 rounded-full px-4 text-[14px] text-white placeholder-onesub outline-none focus:ring-2 focus:ring-oneblue" />
        <div>
          <div class="text-[12px] font-semibold text-onesub mb-2">${he ? 'ז׳אנרים (עד 3)' : 'Genres (up to 3)'}</div>
          <div class="flex flex-wrap gap-1.5">
            ${MOVIE_GENRES.map(gn => `<button type="button" data-mm-genre="${gn}" aria-pressed="false" class="one-pill px-3 text-[12px] font-semibold bg-onecard2 text-zinc-200">${tGenre(gn)}</button>`).join('')}
          </div>
        </div>
        <button type="button" id="btnSaveManualMovie" class="one-btn w-full bg-oneblue text-white text-[14px] font-semibold">${he ? 'הוסף לרשימה שלי' : 'Add to my movies'}</button>
      </div>
    </div>
  `);
  document.getElementById('mClose').addEventListener('click', closeModal);

  const input = document.getElementById('webSearchInput');
  const results = document.getElementById('webSearchResults');
  const runSearch = async () => {
    const q = (input.value || '').trim();
    if (q.length < 2) { results.innerHTML = ''; return; }
    results.innerHTML = `<div class="text-[12px] text-onesub py-3 text-center">${he ? 'מחפש…' : 'Searching…'}</div>`;
    try {
      const list = await searchWebMovies(q);
      if ((input.value || '').trim() !== q) return; // a newer search is running
      results.innerHTML = list.length ? renderWebResultRows(list)
        : `<div class="text-[12px] text-onesub py-3 text-center">${he ? 'לא נמצאו סרטים' : 'No movies found'}</div>`;
      bindWebResultRows(results, list);
    } catch (e) {
      results.innerHTML = `<div class="text-[12px] text-onesub py-3 text-center">${he ? 'החיפוש נכשל — בדוק חיבור' : 'Search failed — check your connection'}</div>`;
    }
  };
  input.addEventListener('input', () => { clearTimeout(addMovieSearchTimer); addMovieSearchTimer = setTimeout(runSearch, 350); });
  if (prefill) runSearch();
  setTimeout(() => input.focus(), 50);

  document.getElementById('btnShowManualMovie').addEventListener('click', () => {
    document.getElementById('webSearchBlock').classList.add('hidden');
    document.getElementById('manualMovieForm').classList.remove('hidden');
    const tt = document.getElementById('mmTitle');
    if (input.value && !tt.value) tt.value = input.value;
    tt.focus();
  });
  document.querySelectorAll('[data-mm-genre]').forEach(b => b.addEventListener('click', () => {
    const gn = b.dataset.mmGenre;
    if (manual.genres.includes(gn)) manual.genres = manual.genres.filter(x => x !== gn);
    else if (manual.genres.length < 3) manual.genres.push(gn);
    else { showToast(he ? 'עד 3 ז׳אנרים' : 'Up to 3 genres'); return; }
    const on = manual.genres.includes(gn);
    b.setAttribute('aria-pressed', String(on));
    b.className = `one-pill px-3 text-[12px] font-semibold ${on ? 'bg-oneblue text-white' : 'bg-onecard2 text-zinc-200'}`;
  }));
  document.getElementById('btnSaveManualMovie').addEventListener('click', () => {
    const title = document.getElementById('mmTitle').value.trim();
    const year = Number(document.getElementById('mmYear').value);
    const runtime = Number(document.getElementById('mmRuntime').value) || 110;
    if (!title) { showToast(he ? 'הזן שם סרט' : 'Enter a title'); return; }
    if (!Number.isInteger(year) || year < 1880 || year > 2100) { showToast(he ? 'הזן שנה תקינה' : 'Enter a valid year'); return; }
    const m = addManualMovie({ title, year, runtime, genres: manual.genres, director: document.getElementById('mmDirector').value });
    if (!m) { showToast(he ? 'הגעת למקסימום סרטים' : 'You\'ve reached the movie limit'); return; }
    closeModal();
    showToast(he ? `"${m.t}" נוסף לרשימה שלך` : `Added "${m.t}" to your movies`);
    render();
  });
}

function bindMyMoviesEvents() {
  document.getElementById('btnAddMovie')?.addEventListener('click', () => openAddMovieModal(''));
  document.getElementById('btnAddMovieManual')?.addEventListener('click', () => {
    openAddMovieModal(state.movieSearch.trim());
    document.getElementById('btnShowManualMovie')?.click();
  });
  if (state.movieSearch.trim().length >= 2) fillWebMovieResults();
}
