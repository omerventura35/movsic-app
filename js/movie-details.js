// ======================== WATCHED & SMART INSERTION ========================
// ======================== PLATFORM AVAILABILITY & MOVIE DETAILS POP-UP ========================

// Netflix, Prime Video, Disney+ and Apple TV buttons, shown only when the movie is on that service:
// Wikidata has the film's own ID there (matched through its IMDb/Wikidata entry) — the button opens
// that exact title page — or a live check for your country finds it (Apple's search; TMDB with a key).
const STREAMING_SERVICES = [
  { id: 'netflix', name: 'Netflix', prop: 'P1874', label: /netflix/i, cls: 'bg-[#E50914]/15 border-[#E50914]/45 text-[#FF4D57]', search: q => `https://www.netflix.com/search?q=${q}` },
  { id: 'prime', name: 'Prime Video', prop: 'P8055', label: /prime video|amazon/i, cls: 'bg-[#00A8E1]/15 border-[#00A8E1]/45 text-[#38BDF8]', search: q => `https://www.primevideo.com/search?phrase=${q}` },
  { id: 'disney', name: 'Disney+', prop: 'P7595', label: /disney/i, cls: 'bg-[#113CCF]/25 border-[#3B82F6]/45 text-[#93C5FD]', search: q => `https://www.disneyplus.com/search?q=${q}` },
  { id: 'apple', name: 'Apple TV', prop: 'P9586', label: /apple tv/i, cls: 'bg-white/10 border-white/25 text-white', search: q => `https://tv.apple.com/search?term=${q}` }
];

// Direct title links from Wikidata: { netflix: 'https://…', … }
async function wikidataServiceLinks(m) {
  const out = {};
  try {
    const qid = await wikidataQidForMovie(m);
    if (!qid) return out;
    const ents = await wdGetEntities([qid, ...STREAMING_SERVICES.map(s => s.prop)], 'claims|labels');
    const film = ents[qid] || {};
    STREAMING_SERVICES.forEach(svc => {
      const prop = ents[svc.prop] || {};
      const label = (prop.labels && prop.labels.en && prop.labels.en.value) || '';
      if (!svc.label.test(label)) return; // not the property we expect: don't guess
      const formatter = wdValues(prop.claims, 'P1630').find(f => typeof f === 'string' && f.startsWith('https://') && f.includes('$1'));
      const id = wdValues(film.claims, svc.prop).find(v => typeof v === 'string' && /^[\w.\-\/]{1,120}$/.test(v));
      if (formatter && id) out[svc.id] = formatter.replace('$1', id);
    });
    const imdb = wdValues(film.claims, 'P345').find(v => /^tt\d{5,10}$/.test(v));
    if (imdb) { const info = movieInfoCache[m.id] || (movieInfoCache[m.id] = {}); info.imdb = imdb; }
  } catch (e) {}
  return out;
}

async function resolveStreamingPlatforms(m) {
  const qEnc = encodeURIComponent(m.t);
  const [links, live, apple] = await Promise.all([
    wikidataServiceLinks(m),
    tmdbStreamingPlatforms(m),        // null without a TMDB key
    appleTvInRegion(m)                // live check with Apple's free search for this country
  ]);
  const liveIds = new Set((live || []).map(p => p.id));
  const platforms = STREAMING_SERVICES.map(svc => {
    let url = links[svc.id] || '';
    let availableHere = liveIds.has(svc.id);
    if (svc.id === 'apple' && apple) { url = url || apple; availableHere = true; }
    return { id: svc.id, name: svc.name, cls: svc.cls, url: url || svc.search(qEnc), exact: Boolean(url), availableHere };
  });
  // Other services TMDB finds in this country (yes, HOT, …)
  (live || []).filter(p => !STREAMING_SERVICES.some(s => s.id === p.id)).forEach(p => platforms.push({ ...p, exact: false, availableHere: true }));
  // Only services the movie is really on: its own ID on that service (via IMDb/Wikidata) or a live check
  return platforms.filter(p => p.exact || p.availableHere);
}

async function appleTvInRegion(m) {
  try {
    const res = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(m.t)}&media=movie&entity=movie&country=${STREAM_REGION}&limit=5`);
    if (!res.ok) return '';
    const data = await res.json();
    const match = (data.results || []).find(r => {
      const title = (r.trackName || '').toLowerCase();
      const year = Number((r.releaseDate || '').slice(0, 4));
      return title.includes(m.t.toLowerCase()) && (!year || Math.abs(year - m.y) <= 2);
    });
    return match && match.trackViewUrl && /^https:\/\//.test(match.trackViewUrl) ? match.trackViewUrl : '';
  } catch (e) { return ''; }
}

// opts.swipe = { onLike, onPass }: opened from a swipe card, so show Like / Pass
// Trailer from Wikidata ("YouTube video ID", P1651) — free, no API key
async function wikidataQidForMovie(m) {
  if (m.qid) return m.qid;
  const info = movieInfoCache[m.id] || {};
  if (info.qid) return info.qid;
  for (const title of [`${m.t} (${m.y} film)`, `${m.t} (film)`, m.t]) {
    try {
      const res = await fetch('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(title.replace(/ /g, '_')));
      if (!res.ok) continue;
      const d = await res.json();
      if (d.wikibase_item && /film|movie/i.test(d.description || '')) {
        (movieInfoCache[m.id] = movieInfoCache[m.id] || {}).qid = d.wikibase_item;
        return d.wikibase_item;
      }
    } catch (e) { return ''; }
  }
  return '';
}
// ---- Stremio: open the movie's page in the Stremio app (or Stremio Web) by its IMDb id
async function imdbIdForMovie(m) {
  const info = movieInfoCache[m.id] || (movieInfoCache[m.id] = {});
  if (info.imdb) return info.imdb;
  try {
    const qid = await wikidataQidForMovie(m);
    if (!qid) return '';
    const ent = (await wdGetEntities([qid], 'claims'))[qid] || {};
    const imdb = wdValues(ent.claims, 'P345').find(v => /^tt\d{5,10}$/.test(v)) || '';
    if (imdb) { info.imdb = imdb; safeSet(MOVIE_INFO_CACHE_KEY, movieInfoCache); }
    return imdb;
  } catch (e) { return ''; }
}

async function openInStremio(m, btn) {
  const he = state.lang === 'he';
  if (btn) { btn.disabled = true; btn.style.opacity = '0.6'; }
  const imdb = await imdbIdForMovie(m);
  if (btn) { btn.disabled = false; btn.style.opacity = ''; }
  const q = encodeURIComponent(m.t);
  const appUrl = imdb ? `stremio:///detail/movie/${imdb}` : `stremio:///search?search=${q}`;
  const webUrl = imdb ? `https://web.stremio.com/#/detail/movie/${imdb}` : `https://web.stremio.com/#/search?search=${q}`;
  if (!imdb) showToast(he ? 'פותח חיפוש ב-Stremio' : 'Opening a search in Stremio');
  // App: opens Stremio if installed, otherwise Stremio Web. Website: Stremio Web.
  if (NATIVE && window.MovsicNative.openStremio) window.MovsicNative.openStremio(appUrl, webUrl);
  else openExternalUrl(webUrl);
}

async function wikidataTrailerId(m) {
  try {
    const qid = await wikidataQidForMovie(m);
    if (!qid) return '';
    const ent = (await wdGetEntities([qid], 'claims'))[qid] || {};
    return wdValues(ent.claims, 'P1651').find(v => /^[\w-]{11}$/.test(v)) || '';
  } catch (e) { return ''; }
}

async function openMovieDetailModal(movieId, opts = {}) {
  const m = movieById(movieId);
  if (!m) return;
  const isW = state.watched.has(m.id);
  const rIdx = state.rankedIds.indexOf(m.id);
  const cached = movieInfoCache[m.id] || {};
  const qEnc = encodeURIComponent(m.t);
  const ytSearchUrl = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(`${m.t} ${m.y} official trailer`);
  const justWatchUrl = justWatchSearchUrl(m.t);

  const renderDetailContent = (desc, trailerId, platforms, loadingDesc, loadingTrailer, loadingPlat) => `
    <div class="p-5 space-y-4">
      <div class="flex items-start gap-3.5">
        <div class="w-24 shrink-0">${renderPosterHTML(m, { rankLabel: rIdx >= 0 ? rIdx + 1 : null })}</div>
        <div class="min-w-0 flex-1">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">${renderMovieTitleBlock(m, 'text-[17px]')}</div>
            <button type="button" id="mClose" class="w-8 h-8 rounded-full bg-onecard2 text-zinc-300 flex items-center justify-center shrink-0"><i data-lucide="x" class="w-4 h-4"></i></button>
          </div>
          <div class="text-[12px] text-onesub mt-1 tabular-nums">${m.y} · ${m.r}${t('min')} · ${escapeHtml(m.d)}</div>
          <div class="flex flex-wrap gap-1 mt-2">
            ${m.g.map(g => `<span class="px-2 py-0.5 rounded-full bg-onecard2 text-[11px] font-medium text-zinc-200">${tGenre(g)}</span>`).join('')}
            ${rIdx >= 0 ? `<span class="px-2 py-0.5 rounded-full bg-oneblue/20 text-oneblue text-[11px] font-bold">#${rIdx + 1} · ${state.elo[m.id] || 1500} Elo</span>` : ''}
          </div>
        </div>
      </div>

      <!-- Plot Description -->
      <div class="bg-onecard2 rounded-[20px] p-3.5 space-y-1">
        <div class="text-[11px] font-bold uppercase tracking-wider text-oneblue">${state.lang === 'he' ? 'תקציר הסרט' : 'Synopsis'}</div>
        <p class="text-[13px] text-zinc-200 leading-relaxed">${loadingDesc ? (state.lang === 'he' ? 'טוען תקציר...' : 'Loading description...') : escapeHtml(desc)}</p>
      </div>

      <!-- Official Trailer -->
      <div class="space-y-2">
        <div class="flex items-center justify-between">
          <span class="text-[12px] font-bold text-white">${state.lang === 'he' ? 'טריילר רשמי' : 'Official Trailer'}</span>
          <a href="${ytSearchUrl}" target="_blank" rel="noopener noreferrer" class="text-[12px] font-semibold text-oneblue flex items-center gap-1">
            <span>YouTube</span><i data-lucide="external-link" class="w-3 h-3"></i>
          </a>
        </div>
        ${trailerId ? `
          <div class="rounded-[18px] overflow-hidden bg-black aspect-video border border-white/10">
            <iframe class="w-full h-full" src="https://www.youtube.com/embed/${encodeURIComponent(trailerId)}" title="${escapeHtml(m.t)} Trailer" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>
          </div>
        ` : `
          <a href="${ytSearchUrl}" target="_blank" rel="noopener noreferrer" class="one-pill w-full bg-onecard2 hover:bg-[#2a2a30] text-white text-[13px] font-semibold flex items-center justify-center gap-2">
            <i data-lucide="play-circle" class="w-4 h-4 text-[#FF3B30]"></i>
            <span>${loadingTrailer ? (state.lang === 'he' ? 'מחפש טריילר...' : 'Finding trailer...') : (state.lang === 'he' ? 'צפה בטריילר ב-YouTube' : 'Watch Trailer on YouTube')}</span>
          </a>
        `}
      </div>

      <!-- Available Streaming Platforms Only -->
      <div class="space-y-2">
        <div class="text-[12px] font-bold text-white">${state.lang === 'he' ? 'צפה ב:' : 'Watch on:'}</div>
        ${loadingPlat ? `
          <div class="text-[12px] text-onesub">${state.lang === 'he' ? 'מחפש את הסרט בשירותים...' : 'Finding the movie on each service...'}</div>
        ` : platforms.length ? `
          <div class="grid ${platforms.length === 1 ? 'grid-cols-1' : 'grid-cols-2'} gap-2">
            ${platforms.map(p => `
              <a href="${escapeHtml(p.url)}" target="_blank" rel="noopener noreferrer" class="h-11 px-3 rounded-full border ${p.cls} text-[12px] font-bold flex items-center justify-center gap-1.5" title="${p.exact ? (state.lang === 'he' ? 'עמוד הסרט' : 'Movie page') : (state.lang === 'he' ? 'חיפוש' : 'Search')}">
                <i data-lucide="play" class="w-3.5 h-3.5"></i><span>${escapeHtml(p.name)}</span>${p.availableHere ? `<span class="text-emerald-300" aria-label="${state.lang === 'he' ? 'זמין במדינה שלך' : 'available in your country'}">✓</span>` : ''}
              </a>
            `).join('')}
          </div>
          ${platforms.some(p => p.availableHere) ? `<p class="text-[11px] text-onesub leading-snug">${state.lang === 'he' ? `✓ = נבדק וזמין ב${regionName(STREAM_REGION)}` : `✓ = checked and available in ${regionName(STREAM_REGION)}`}</p>` : ''}
          <a href="${justWatchUrl}" target="_blank" rel="noopener noreferrer" class="block text-center text-[12px] font-semibold text-onesub hover:text-white py-1">
            ${state.lang === 'he' ? `מה זמין ב${regionName(STREAM_REGION)}? בדוק ב-JustWatch ←` : `What's available in ${regionName(STREAM_REGION)}? Check JustWatch →`}
          </a>
        ` : `
          <a href="${justWatchUrl}" target="_blank" rel="noopener noreferrer" class="one-pill w-full bg-onecard2 text-zinc-200 text-[12px] font-semibold flex items-center justify-center gap-1.5">
            <span>${state.lang === 'he' ? `לא נמצא ב-Netflix / Prime / Disney+ / Apple TV — בדוק ב-JustWatch` : `Not found on Netflix / Prime / Disney+ / Apple TV — check JustWatch`}</span>
            <i data-lucide="external-link" class="w-3 h-3"></i>
          </a>
        `}
      </div>

      <button type="button" id="btnDetailStremio" class="one-btn w-full bg-[#7B5BF5]/15 border border-[#7B5BF5]/45 text-[#C4B5FD] text-[14px] font-semibold flex items-center justify-center gap-2">
        <i data-lucide="play-circle" class="w-4 h-4"></i><span>${state.lang === 'he' ? 'צפה ב-Stremio' : 'Watch on Stremio'}</span>
      </button>
      ${renderAiDetailButton(m)}
      ${opts.swipe ? `
        <div class="grid grid-cols-2 gap-2.5 pt-1">
          <button type="button" id="btnDetailPass" class="one-btn bg-onecard2 text-zinc-200 text-[14px] font-bold flex items-center justify-center gap-2"><i data-lucide="x" class="w-5 h-5 text-red-400"></i><span>${t('groupNo')}</span></button>
          <button type="button" id="btnDetailLike" class="one-btn bg-oneblue text-white text-[14px] font-bold flex items-center justify-center gap-2"><i data-lucide="heart" class="w-5 h-5"></i><span>${t('groupYes')}</span></button>
        </div>
      ` : ''}
      <div class="grid grid-cols-2 gap-2.5 pt-1 ${opts.swipe ? 'hidden' : ''}">
        <button type="button" id="btnDetailToggleWatched" class="one-btn ${isW ? 'bg-onecard2 text-white' : 'bg-oneblue text-white'} text-[13px] font-semibold">
          ${isW ? t('markUnwatched') : t('markWatched')}
        </button>
        <button type="button" id="btnDetailRankNow" class="one-btn bg-onecard2 text-oneblue text-[13px] font-semibold">
          ${t('rankNow')}
        </button>
      </div>
      ${m.id > BASE_MOVIE_COUNT && MOVIE_INDEX.has(m.id) ? `
        <button type="button" id="btnDetailRemoveCustom" class="w-full text-[12px] font-semibold text-red-400 py-1">${state.lang === 'he' ? 'הסר מהסרטים שהוספתי' : 'Remove from my added movies'}</button>
      ` : ''}
    </div>
  `;

  const fallbackDesc = state.lang === 'he'
    ? `סרט ${m.g.map(tGenre).join(' / ')} משנת ${m.y} בבימויו של ${m.d} (${m.r} דקות).`
    : `A ${m.y} ${m.g.join(' / ')} film directed by ${m.d} (${m.r} min).`;

  const bindDetailButtons = () => {
    setupPosterLazyLoad();
    document.getElementById('mClose')?.addEventListener('click', closeModal);
    document.getElementById('btnDetailToggleWatched')?.addEventListener('click', () => {
      closeModal();
      toggleWatched(m.id, true);
    });
    bindAiDetailButton();
    document.getElementById('btnDetailStremio')?.addEventListener('click', (e) => openInStremio(m, e.currentTarget));
    document.getElementById('btnDetailLike')?.addEventListener('click', () => { closeModal(); opts.swipe.onLike(); });
    document.getElementById('btnDetailPass')?.addEventListener('click', () => { closeModal(); opts.swipe.onPass(); });
    document.getElementById('btnDetailRemoveCustom')?.addEventListener('click', () => {
      removeCustomMovie(m.id);
      closeModal(); updateHeader(); render();
      showToast(state.lang === 'he' ? 'הסרט הוסר' : 'Movie removed');
    });
    document.getElementById('btnDetailRankNow')?.addEventListener('click', () => {
      closeModal();
      if (!state.watched.has(m.id)) { state.watched.add(m.id); persistState(); updateHeader(); }
      startSmartInsertion(m.id);
    });
  };

  openModal(renderDetailContent(cached.desc || fallbackDesc, cached.trailerId || m.yt || '', (cached.platformsV === PLATFORMS_VERSION && cached.platformsRegion === STREAM_REGION ? cached.platforms : null) || [], !cached.desc, !(cached.trailerId || m.yt) && !cached.trailerChecked, !(cached.platformsV === PLATFORMS_VERSION && cached.platformsRegion === STREAM_REGION && cached.platforms)));
  bindDetailButtons();

  let desc = cached.desc || '';
  let trailerId = cached.trailerId || m.yt || '';
  const platformsFresh = cached.platformsV === PLATFORMS_VERSION && cached.platformsRegion === STREAM_REGION;
  let platforms = platformsFresh ? cached.platforms : null;

  await Promise.all([
    (async () => {
      if (desc) return;
      const wikiLang = state.lang === 'he' && m.he ? 'he' : 'en';
      const titlesToTry = wikiLang === 'he' ? [m.he, `${m.he} (סרט)`] : [`${m.t} (${m.y} film)`, `${m.t} (film)`, m.t];
      for (const q of titlesToTry) {
        try {
          const res = await fetch(`https://${wikiLang}.wikipedia.org/api/rest_v1/page/summary/` + encodeURIComponent(q.replace(/ /g, '_')));
          if (!res.ok) continue;
          const d = await res.json();
          if (d && d.extract && d.extract.length > 40) { desc = d.extract; break; }
        } catch (e) { break; }
      }
      if (!desc) {
        try {
          const sRes = await fetch(`https://${wikiLang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(m.t + ' ' + m.y + ' film')}&srlimit=1&format=json&origin=*`);
          const sData = await sRes.json();
          const bestTitle = sData?.query?.search?.[0]?.title;
          if (bestTitle) {
            const sumRes = await fetch(`https://${wikiLang}.wikipedia.org/api/rest_v1/page/summary/` + encodeURIComponent(bestTitle.replace(/ /g, '_')));
            const sumData = await sumRes.json();
            if (sumData?.extract && sumData.extract.length > 40) desc = sumData.extract;
          }
        } catch (e) {}
      }
      if (!desc) desc = fallbackDesc;
    })(),
    (async () => {
      if (trailerId || !state.ytApiKey || !state.ytApiKey.trim()) return;
      try {
        const url = 'https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=1&q='
          + encodeURIComponent(`${m.t} ${m.y} official trailer`)
          + '&key=' + encodeURIComponent(state.ytApiKey.trim());
        const res = await fetch(url);
        const data = await res.json();
        if (data?.items?.[0]?.id?.videoId) trailerId = data.items[0].id.videoId;
      } catch (e) {}
    })().then(async () => {
      // No YouTube key (or no hit): many films list their trailer on Wikidata
      if (!trailerId && !cached.trailerChecked) trailerId = await wikidataTrailerId(m);
    }),
    (async () => {
      if (platforms) return;
      platforms = await resolveStreamingPlatforms(m);
    })()
  ]);

  movieInfoCache[m.id] = { ...(movieInfoCache[m.id] || {}), desc, trailerId, platforms, platformsV: PLATFORMS_VERSION, platformsRegion: STREAM_REGION, trailerChecked: true };
  safeSet(MOVIE_INFO_CACHE_KEY, movieInfoCache);

  if (!document.getElementById('modalRoot').classList.contains('hidden')) {
    openModal(renderDetailContent(desc, trailerId, platforms || [], false, false, false));
    bindDetailButtons();
  }
}

function toggleWatched(id, allowInsert = true) {
  if (state.watched.has(id)) {
    state.watched.delete(id);
    state.rankedIds = state.rankedIds.filter(x => x !== id);
    persistState();
    updateHeader();
    render();
    return;
  }
  state.watched.add(id);
  persistState();
  updateHeader();
  if (allowInsert && !state.bulkMode) {
    startSmartInsertion(id);
  } else {
    render();
  }
}

function startSmartInsertion(movieId) {
  state.rankedIds = state.rankedIds.filter(x => x !== movieId);
  if (state.rankedIds.length === 0) {
    state.rankedIds.push(movieId);
    state.elo[movieId] = 1500;
    persistState();
    showToast(state.lang === 'he' ? 'נוסף למקום #1 ברשימה שלך' : 'Placed at #1 on your All-Time List');
    render();
    return;
  }
  const maxRounds = Math.max(1, Math.ceil(Math.log2(state.rankedIds.length + 1)));
  state.insertion = { movieId, low: 0, high: state.rankedIds.length - 1, round: 1, maxRounds };
  openSmartInsertionModal();
}

function openSmartInsertionModal() {
  const ins = state.insertion;
  if (!ins) return;
  // Guard bounds cleanly
  if (state.rankedIds.length === 0 || ins.low > ins.high) {
    const insertIdx = Math.max(0, Math.min(state.rankedIds.length, ins.low));
    state.rankedIds.splice(insertIdx, 0, ins.movieId);
    recalcEloFromOrder();
    persistState();
    state.insertion = null;
    closeModal();
    render();
    return;
  }
  const mid = Math.max(0, Math.min(state.rankedIds.length - 1, Math.floor((ins.low + ins.high) / 2)));
  const mNew = movieById(ins.movieId);
  const mComp = movieById(state.rankedIds[mid]);
  if (!mNew || !mComp) {
    state.insertion = null;
    closeModal();
    render();
    return;
  }

  openModal(`
    <div class="p-5">
      <div class="w-10 h-1 rounded-full bg-zinc-700 mx-auto mb-4 sm:hidden"></div>
      <div class="flex items-start justify-between gap-2 mb-4">
        <div>
          <div class="text-[12px] font-semibold text-oneblue">${t('smartInsertTitle')} · ${t('round')} ${ins.round} ${t('ofEst')}${ins.maxRounds}</div>
          <h3 class="text-[19px] font-bold text-white mt-0.5">${t('whichBetter')}</h3>
        </div>
        <button type="button" id="closeInsertModal" class="w-9 h-9 rounded-full bg-onecard2 text-zinc-300 flex items-center justify-center">
          <i data-lucide="x" class="w-4 h-4"></i>
        </button>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <button type="button" data-ins-pick="new" class="text-start bg-onecard2 hover:bg-[#2a2a30] border-2 border-transparent hover:border-oneblue rounded-[22px] p-2.5 transition active:scale-[0.98] flex flex-col">
          ${renderPosterHTML(mNew)}
          <div class="mt-2.5">${renderMovieTitleBlock(mNew, 'text-[13px]')}</div>
          <div class="text-[11px] text-onesub mt-0.5">${mNew.y}</div>
          <div class="mt-auto pt-2 text-[11px] font-semibold text-oneblue">${state.lang === 'he' ? 'הסרט החדש' : 'New entry'}</div>
        </button>
        <button type="button" data-ins-pick="comp" class="text-start bg-onecard2 hover:bg-[#2a2a30] border-2 border-transparent hover:border-oneblue rounded-[22px] p-2.5 transition active:scale-[0.98] flex flex-col">
          ${renderPosterHTML(mComp, { rankLabel: mid + 1 })}
          <div class="mt-2.5">${renderMovieTitleBlock(mComp, 'text-[13px]')}</div>
          <div class="text-[11px] text-onesub mt-0.5">${mComp.y}</div>
          <div class="mt-auto pt-2 text-[11px] font-semibold text-zinc-300">${state.lang === 'he' ? `כרגע #${mid + 1}` : `Currently #${mid + 1}`}</div>
        </button>
      </div>
    </div>
  `);

  document.getElementById('closeInsertModal').addEventListener('click', () => {
    state.insertion = null; closeModal(); render();
  });
  document.querySelectorAll('[data-ins-pick]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.dataset.insPick === 'new') ins.high = mid - 1;
      else ins.low = mid + 1;
      ins.round += 1;
      if (ins.low > ins.high) {
        const insertIdx = ins.low;
        state.rankedIds.splice(insertIdx, 0, ins.movieId);
        recalcEloFromOrder();
        persistState();
        state.insertion = null;
        closeModal();
        showToast(state.lang === 'he' ? `שובץ במקום #${insertIdx + 1}` : `Placed at #${insertIdx + 1}`);
        render();
      } else {
        openSmartInsertionModal();
      }
    });
  });
  setupPosterLazyLoad();
}

function recalcEloFromOrder() {
  const n = state.rankedIds.length;
  state.rankedIds.forEach((id, idx) => {
    state.elo[id] = Math.round(1800 - (idx / Math.max(1, n - 1)) * 600);
  });
}
