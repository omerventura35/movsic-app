// ======================== WATCHED & SMART INSERTION ========================
// ======================== PLATFORM AVAILABILITY & MOVIE DETAILS POP-UP ========================
const PLATFORM_CATALOGS = {
  disney: new Set([
    "The Lion King","Toy Story","Toy Story 2","Toy Story 3","Toy Story 5","WALL-E","Up","Inside Out","Soul","Coco",
    "Finding Nemo","Monsters, Inc.","Ratatouille","The Incredibles","Beauty and the Beast","Aladdin","The Little Mermaid",
    "Zootopia","Hoppers","The Nightmare Before Christmas","Who Framed Roger Rabbit",
    "Star Wars: Episode IV - A New Hope","Star Wars: Episode V - The Empire Strikes Back","Star Wars: Episode VI - Return of the Jedi",
    "Iron Man","The Avengers","Guardians of the Galaxy","Captain America: The Winter Soldier","Avengers: Infinity War","Avengers: Endgame","Black Panther","Logan","Deadpool",
    "Avatar","Avatar: Fire and Ash","Titanic","Alien","Aliens","Predator","Die Hard","The Sound of Music","The Princess Bride","Home Alone",
    "Edward Scissorhands","Fight Club","The Sixth Sense","The Martian","Ford v Ferrari","Jojo Rabbit","Poor Things","The Grand Budapest Hotel",
    "The Royal Tenenbaums","Fantastic Mr. Fox","Moonrise Kingdom","The Banshees of Inisherin","Three Billboards Outside Ebbing, Missouri",
    "Nomadland","The Devil Wears Prada","The Devil Wears Prada 2","12 Years a Slave","Black Swan","Birdman","The Revenant","Hidden Figures","Life of Pi","Little Miss Sunshine","Gone Girl","Bohemian Rhapsody"
  ]),
  netflix: new Set([
    "The Irishman","Marriage Story","Frankenstein","Wake Up Dead Man: A Knives Out Mystery","Knives Out","All Quiet on the Western Front",
    "The Social Network","Superbad","Shutter Island","Inception","Interstellar","The Dark Knight","Pulp Fiction","Goodfellas","Scarface",
    "The Wolf of Wall Street","Django Unchained","Inglourious Basterds","Se7en","The Shawshank Redemption","Forrest Gump","Catch Me If You Can",
    "Spider-Man: Into the Spider-Verse","Spider-Man: Across the Spider-Verse","Whiplash","Baby Driver","Uncut Gems","La La Land","Get Out"
  ]),
  prime: new Set([
    "Project Hail Mary","Skyfall","Casino Royale","Rocky","Creed","The Silence of the Lambs","12 Angry Men","Raging Bull","Fargo",
    "Manchester by the Sea","Sound of Metal","No Country for Old Men","The Big Lebowski","The Terminator","Terminator 2: Judgment Day",
    "RoboCop","Rain Man","Platoon","The Apartment","Some Like It Hot","West Side Story","The Great Escape","The Magnificent Seven",
    "Heat","Gladiator","Braveheart","The Godfather","The Godfather Part II","Saving Private Ryan","Top Gun","Top Gun: Maverick",
    "Mission: Impossible","Mission: Impossible - Ghost Protocol","Mission: Impossible - Fallout","Mission: Impossible - The Final Reckoning",
    "Dune","Dune: Part Two","Blade Runner 2049","Oppenheimer","The Brutalist","Conclave","Anora","Past Lives","Everything Everywhere All at Once","Sinners"
  ]),
  apple: new Set([
    "CODA","Killers of the Flower Moon"
  ])
};

async function resolveStreamingPlatforms(m) {
  // Live data from TMDB/JustWatch when configured; otherwise the built-in lists below.
  const live = await tmdbStreamingPlatforms(m);
  if (live) return live;
  const qEnc = encodeURIComponent(m.t);
  const platforms = [];
  if (PLATFORM_CATALOGS.netflix.has(m.t)) {
    platforms.push({ id: 'netflix', name: 'Netflix', url: `https://www.netflix.com/search?q=${qEnc}`, cls: 'bg-[#E50914]/15 border-[#E50914]/45 text-[#FF4D57]' });
  }
  if (PLATFORM_CATALOGS.prime.has(m.t)) {
    platforms.push({ id: 'prime', name: 'Prime Video', url: `https://www.primevideo.com/search?phrase=${qEnc}`, cls: 'bg-[#00A8E1]/15 border-[#00A8E1]/45 text-[#38BDF8]' });
  }
  if (PLATFORM_CATALOGS.disney.has(m.t)) {
    platforms.push({ id: 'disney', name: 'Disney+', url: `https://www.disneyplus.com/search?q=${qEnc}`, cls: 'bg-[#113CCF]/25 border-[#3B82F6]/45 text-[#93C5FD]' });
  }

  // Live check Apple TV / iTunes availability in Israel via free public iTunes Search API
  let appleUrl = PLATFORM_CATALOGS.apple.has(m.t) ? `https://tv.apple.com/search?term=${qEnc}` : '';
  if (!appleUrl) {
    try {
      const itRes = await fetch(`https://itunes.apple.com/search?term=${qEnc}&media=movie&entity=movie&country=IL&limit=5`);
      if (itRes.ok) {
        const itData = await itRes.json();
        const match = (itData.results || []).find(r => {
          const rTitle = (r.trackName || '').toLowerCase();
          const rYear = Number((r.releaseDate || '').slice(0, 4));
          return rTitle.includes(m.t.toLowerCase()) && (!rYear || Math.abs(rYear - m.y) <= 2);
        });
        if (match && match.trackViewUrl) appleUrl = match.trackViewUrl;
      }
    } catch (e) {}
  }
  if (appleUrl) {
    platforms.push({ id: 'apple', name: 'Apple TV', url: appleUrl, cls: 'bg-white/10 border-white/25 text-white' });
  }
  return platforms;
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
  const justWatchUrl = 'https://www.justwatch.com/il/search?q=' + qEnc;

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
        <div class="text-[12px] font-bold text-white">${state.lang === 'he' ? 'זמין לצפייה ב:' : 'Available On:'}</div>
        ${loadingPlat ? `
          <div class="text-[12px] text-onesub">${state.lang === 'he' ? 'בודק זמינות בפלטפורמות...' : 'Checking platform availability...'}</div>
        ` : platforms.length > 0 ? `
          <div class="grid ${platforms.length === 1 ? 'grid-cols-1' : 'grid-cols-2'} gap-2">
            ${platforms.map(p => `
              <a href="${escapeHtml(p.url)}" target="_blank" rel="noopener noreferrer" class="h-10 px-3 rounded-full border ${p.cls} text-[12px] font-bold flex items-center justify-center gap-1.5">
                <span>${escapeHtml(p.name)}</span><i data-lucide="external-link" class="w-3 h-3"></i>
              </a>
            `).join('')}
          </div>
        ` : `
          <a href="${justWatchUrl}" target="_blank" rel="noopener noreferrer" class="one-pill w-full bg-onecard2 text-zinc-200 text-[12px] font-semibold flex items-center justify-center gap-1.5">
            <span>${state.lang === 'he' ? 'לא נמצא ב-Netflix / Prime / Apple / Disney+ — בדוק ב-JustWatch' : 'Not listed on Netflix / Prime / Apple / Disney+ — Check JustWatch'}</span>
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

  openModal(renderDetailContent(cached.desc || fallbackDesc, cached.trailerId || m.yt || '', cached.platforms || [], !cached.desc, !(cached.trailerId || m.yt) && !cached.trailerChecked, !cached.platforms));
  bindDetailButtons();

  let desc = cached.desc || '';
  let trailerId = cached.trailerId || m.yt || '';
  let platforms = cached.platforms || null;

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

  movieInfoCache[m.id] = { ...(movieInfoCache[m.id] || {}), desc, trailerId, platforms, trailerChecked: true };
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
