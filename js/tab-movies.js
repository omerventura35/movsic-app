// ======================== TAB 1: TOP 500 MOVIES ========================
function getFilteredMovies() {
  const q = state.movieSearch.trim().toLowerCase();
  let list = MOVIES.filter(m => {
    if (state.movieStatus === 'watched' && !state.watched.has(m.id)) return false;
    if (state.movieStatus === 'unwatched' && state.watched.has(m.id)) return false;
    if (state.movieStatus === 'added' && m.id <= BASE_MOVIE_COUNT) return false;
    if (state.movieGenre && !m.g.includes(state.movieGenre)) return false;
    if (state.movieDecade) {
      if (state.movieDecade === 'classic' && m.y >= 1970) return false;
      else if (state.movieDecade !== 'classic') {
        const d = Number(state.movieDecade);
        if (m.y < d || m.y >= d + 10) return false;
      }
    }
    if (q) {
      const hay = `${m.t} ${m.he} ${m.d} ${m.y}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (state.movieSort === 'newest') list = [...list].sort((a, b) => b.y - a.y || a.id - b.id);
  else if (state.movieSort === 'oldest') list = [...list].sort((a, b) => a.y - b.y || a.id - b.id);
  else if (state.movieSort === 'title') list = [...list].sort((a, b) => a.t.localeCompare(b.t));
  else if (state.movieSort === 'runtime') list = [...list].sort((a, b) => a.r - b.r);
  return list;
}

function renderMoviesTab() {
  const filtered = getFilteredMovies();
  const visible = filtered.slice(0, state.moviePageSize);
  const pct = Math.round((state.watched.size / MOVIES.length) * 100);
  const customCount = MOVIES.length - BASE_MOVIE_COUNT;
  if (state.movieStatus === 'added' && !customCount) state.movieStatus = 'all';

  const decades = [
    { val: '', label: t('allYears') },
    { val: '2020', label: '2020s' },
    { val: '2010', label: '2010s' },
    { val: '2000', label: '2000s' },
    { val: '1990', label: '1990s' },
    { val: '1980', label: '1980s' },
    { val: '1970', label: '1970s' },
    { val: 'classic', label: '< 1970' }
  ];

  return `
    <section class="space-y-4">
      ${renderWebInstallBanner()}
      <!-- One UI Large Title Header -->
      <div class="pt-2 pb-1 px-1 flex items-end justify-between gap-3">
        <div>
          <h1 class="text-[28px] font-bold tracking-tight text-white leading-tight">${t('moviesHeader')}</h1>
          <p class="text-[13px] text-onesub mt-0.5">${state.watched.size} / ${MOVIES.length} (${pct}%)${customCount ? ` · <span class="text-emerald-300">+${customCount} ${state.lang === 'he' ? 'שהוספת' : 'added by you'}</span>` : ''}</p>
        </div>
        <div class="flex items-center gap-2 shrink-0">
        <button type="button" id="btnAddMovie" aria-label="${state.lang === 'he' ? 'הוסף סרט' : 'Add a movie'}" title="${state.lang === 'he' ? 'הוסף סרט' : 'Add a movie'}" class="w-[38px] h-[38px] rounded-full flex items-center justify-center bg-onecard text-zinc-100 border border-white/10 shrink-0">
          <i data-lucide="plus" class="w-4 h-4"></i>
        </button>
        <button type="button" id="btnToggleBulk" class="one-pill px-4 text-[13px] font-semibold flex items-center gap-1.5 shrink-0 ${state.bulkMode ? 'bg-oneblue text-white' : 'bg-onecard text-zinc-100 border border-white/10'}">
          <i data-lucide="${state.bulkMode ? 'check' : 'check-square'}" class="w-4 h-4"></i>
          <span>${state.bulkMode ? t('exitBulk') : t('bulkMode')}</span>
        </button>
        </div>
      </div>

      ${state.bulkMode ? `
        <div class="px-4 py-3 rounded-[20px] bg-oneblue/15 text-[#8BC0FF] text-[13px] font-medium flex items-center gap-2">
          <i data-lucide="info" class="w-4 h-4 shrink-0"></i>
          <span>${t('bulkHint')}</span>
        </div>
      ` : ''}

      <!-- Search Pill -->
      <div class="relative">
        <i data-lucide="search" class="w-4 h-4 text-onesub absolute top-1/2 -translate-y-1/2 ${state.lang === 'he' ? 'right-4' : 'left-4'}"></i>
        <input id="movieSearchInput" type="text" value="${escapeHtml(state.movieSearch)}" placeholder="${t('searchMovies')}"
          class="w-full h-12 bg-onecard rounded-full ${state.lang === 'he' ? 'pr-11 pl-4' : 'pl-11 pr-4'} text-[14px] text-white placeholder-onesub outline-none focus:ring-2 focus:ring-oneblue/70 transition" />
      </div>

      <!-- Thumb-Friendly Swipeable Filter Strips -->
      <div class="space-y-2.5">
        <!-- Status + Sort Row -->
        <div class="flex items-center justify-between gap-2">
          <div class="inline-flex bg-onecard rounded-full p-1">
            ${['all','unwatched','watched', ...(customCount ? ['added'] : [])].map(st => `
              <button type="button" data-m-status="${st}" class="px-3.5 h-8 rounded-full text-[12px] font-semibold transition ${state.movieStatus === st ? 'bg-oneblue text-white' : 'text-onesub hover:text-white'}">
                ${st === 'all' ? t('allStatus') : st === 'watched' ? t('watched') : st === 'added' ? (state.lang === 'he' ? 'שלי' : 'Mine') : t('unwatched')}
              </button>
            `).join('')}
          </div>
          <select id="movieSortSelect" class="h-10 bg-onecard rounded-full px-3.5 text-[12px] font-semibold text-zinc-200 outline-none border border-white/5">
            <option value="rank" ${state.movieSort === 'rank' ? 'selected' : ''}>${t('sortRank')}</option>
            <option value="newest" ${state.movieSort === 'newest' ? 'selected' : ''}>${t('sortNewest')}</option>
            <option value="oldest" ${state.movieSort === 'oldest' ? 'selected' : ''}>${t('sortOldest')}</option>
            <option value="title" ${state.movieSort === 'title' ? 'selected' : ''}>${t('sortTitle')}</option>
            <option value="runtime" ${state.movieSort === 'runtime' ? 'selected' : ''}>${t('sortRuntime')}</option>
          </select>
        </div>

        <!-- Year/Decade Chips -->
        <div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          ${decades.map(d => `
            <button type="button" data-m-decade="${d.val}" class="one-pill px-3.5 text-[12px] font-semibold whitespace-nowrap ${state.movieDecade === d.val ? 'bg-white text-black' : 'bg-onecard text-zinc-300'}">
              ${d.label}
            </button>
          `).join('')}
        </div>

        <!-- Genre Chips -->
        <div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <button type="button" data-m-genre="" class="one-pill px-3.5 text-[12px] font-semibold whitespace-nowrap ${state.movieGenre === '' ? 'bg-oneblue text-white' : 'bg-onecard text-zinc-300'}">${t('allGenres')}</button>
          ${MOVIE_GENRES.map(g => `
            <button type="button" data-m-genre="${g}" class="one-pill px-3.5 text-[12px] font-semibold whitespace-nowrap ${state.movieGenre === g ? 'bg-oneblue text-white' : 'bg-onecard text-zinc-300'}">
              ${tGenre(g)}
            </button>
          `).join('')}
        </div>
      </div>

      <div class="px-1 text-[12px] text-onesub font-medium">
        ${t('showing')} <span class="text-white font-semibold">${visible.length}</span> ${t('of')} <span class="text-white font-semibold">${filtered.length}</span> ${t('moviesUnit')}
      </div>

      <!-- 2-Column Phone / 3-Column Tablet Grid -->
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
        ${visible.map(m => {
          const isW = state.watched.has(m.id);
          const rIdx = state.rankedIds.indexOf(m.id);
          return `
            <div class="one-card p-2.5 h-full flex flex-col ${isW ? 'ring-1 ring-oneblue/50' : ''} ${state.bulkMode ? 'cursor-pointer active:scale-[0.97] transition' : ''}" data-movie-card="${m.id}">
              <div ${!state.bulkMode ? `data-open-detail="${m.id}" class="cursor-pointer active:scale-[0.98] transition"` : ''}>
                ${renderPosterHTML(m, { rankLabel: rIdx >= 0 ? rIdx + 1 : null })}
              </div>
              <div class="mt-2.5 px-0.5 flex-1 flex flex-col">
                <div ${!state.bulkMode ? `data-open-detail="${m.id}" class="cursor-pointer"` : ''}>
                  ${renderMovieTitleBlock(m, 'text-[13px]')}
                  <div class="text-[11px] text-onesub mt-1 truncate tabular-nums">${m.y} · ${m.r}${t('min')} · ${tGenre(m.g[0])}</div>
                </div>
                ${!state.bulkMode ? `
                  <div class="mt-auto pt-3 flex items-center gap-1.5">
                    <button type="button" data-toggle-watched="${m.id}" class="flex-1 h-9 rounded-full text-[12px] font-semibold transition active:scale-95 ${isW ? 'bg-oneblue/20 text-oneblue' : 'bg-onecard2 hover:bg-[#2c2c33] text-white'}">
                      ${isW ? t('markUnwatched') : t('markWatched')}
                    </button>
                    ${isW && rIdx < 0 ? `
                      <button type="button" data-rank-now="${m.id}" class="h-9 px-3 rounded-full text-[12px] font-semibold bg-oneblue text-white transition active:scale-95">
                        ${t('rankNow')}
                      </button>
                    ` : ''}
                  </div>
                ` : ''}
              </div>
            </div>
          `;
        }).join('')}
      </div>

      ${state.movieSearch.trim().length >= 2 ? `
        <div class="one-card p-4 space-y-3">
          <div class="flex items-center gap-2">
            <i data-lucide="globe" class="w-4 h-4 text-oneblue"></i>
            <span class="text-[14px] font-bold text-white">${state.lang === 'he' ? 'מהאינטרנט' : 'From the internet'}</span>
          </div>
          <div id="webMovieResults" class="space-y-2">
            <div class="text-[12px] text-onesub py-2 text-center">${state.lang === 'he' ? 'מחפש ברשת…' : 'Searching online…'}</div>
          </div>
          <button type="button" id="btnAddMovieManual" class="w-full text-[12px] font-semibold text-onesub hover:text-white py-1">${state.lang === 'he' ? 'לא מוצא? הוסף ידנית' : 'Can\'t find it? Add it manually'}</button>
        </div>
      ` : ''}

      ${filtered.length > visible.length ? `
        <div class="pt-1 flex justify-center">
          <button type="button" id="btnLoadMore" class="one-btn px-7 bg-onecard hover:bg-onecard2 text-[14px] font-semibold text-white">
            ${t('loadMore')} (${filtered.length - visible.length})
          </button>
        </div>
      ` : ''}
    </section>
  `;
}
