// ======================== TAB 3: RANKER ========================
function syncRankedOrderByElo() {
  state.rankedIds = state.rankedIds
    .filter(id => state.watched.has(id) && Boolean(movieById(id)))
    .sort((a, b) => (state.elo[b] || 1500) - (state.elo[a] || 1500));
}

function pickArenaPair() {
  const pool = Array.from(state.watched).filter(id => Boolean(movieById(id)));
  if (pool.length < 2) { state.arenaPair = null; return; }

  const prev = state.arenaPair ? `${state.arenaPair[0]}-${state.arenaPair[1]}` : '';
  const prevRev = state.arenaPair ? `${state.arenaPair[1]}-${state.arenaPair[0]}` : '';
  const unranked = pool.filter(id => !state.rankedIds.includes(id));

  for (let attempt = 0; attempt < 20; attempt++) {
    let a, b;
    if (unranked.length > 0 && attempt < 10) {
      a = unranked[Math.floor(Math.random() * unranked.length)];
      const others = pool.filter(x => x !== a);
      b = others[Math.floor(Math.random() * others.length)];
    } else {
      // Swiss-style close-Elo matchmaking for accurate ranking
      a = pool[Math.floor(Math.random() * pool.length)];
      const rA = state.elo[a] || 1500;
      const sortedByClose = pool
        .filter(x => x !== a)
        .sort((x, y) => Math.abs((state.elo[x] || 1500) - rA) - Math.abs((state.elo[y] || 1500) - rA));
      const topWindow = sortedByClose.slice(0, Math.min(4, sortedByClose.length));
      b = topWindow[Math.floor(Math.random() * topWindow.length)];
    }
    if (!a || !b || a === b) continue;
    const key = `${a}-${b}`;
    if (pool.length >= 3 && (key === prev || key === prevRev)) continue;
    state.arenaPair = [a, b];
    return;
  }
  state.arenaPair = [pool[0], pool[1]];
}

function resolveArenaVote(winnerId, loserId) {
  if (!movieById(winnerId) || !movieById(loserId) || winnerId === loserId) {
    pickArenaPair(); render(); return;
  }
  if (!state.rankedIds.includes(winnerId)) { state.rankedIds.push(winnerId); if (!state.elo[winnerId]) state.elo[winnerId] = 1500; }
  if (!state.rankedIds.includes(loserId)) { state.rankedIds.push(loserId); if (!state.elo[loserId]) state.elo[loserId] = 1500; }

  const rW = state.elo[winnerId] || 1500;
  const rL = state.elo[loserId] || 1500;
  const eW = 1 / (1 + Math.pow(10, (rL - rW) / 400));
  const delta = Math.max(4, Math.round(32 * (1 - eW)));
  state.elo[winnerId] = rW + delta;
  state.elo[loserId] = Math.max(800, rL - delta);

  syncRankedOrderByElo();
  const newRank = state.rankedIds.indexOf(winnerId) + 1;
  const wMovie = movieById(winnerId);
  persistState();
  pickArenaPair();
  render();
  showToast(`${state.lang === 'he' && wMovie.he ? wMovie.he : wMovie.t} → #${newRank} (+${delta} Elo)`);
}

function getTierForIndex(idx, total) {
  if (total === 0) return { label: 'S', cls: 'bg-oneblue text-white' };
  const ratio = idx / Math.max(1, total - 1);
  if (idx < 3 || ratio <= 0.15) return { label: 'S', cls: 'bg-oneblue text-white' };
  if (ratio <= 0.45) return { label: 'A', cls: 'bg-white text-black' };
  if (ratio <= 0.78) return { label: 'B', cls: 'bg-zinc-700 text-white' };
  return { label: 'C', cls: 'bg-zinc-800 text-zinc-400' };
}

function renderRankerTab() {
  const unrankedWatched = Array.from(state.watched).filter(id => !state.rankedIds.includes(id));
  const hasEnough = state.watched.size >= 2;
  if (hasEnough && (!state.arenaPair || !state.watched.has(state.arenaPair[0]) || !state.watched.has(state.arenaPair[1]))) {
    pickArenaPair();
  }

  let rankedMovies = state.rankedIds.map((id, idx) => ({ m: movieById(id), rank: idx + 1 })).filter(x => x.m);
  if (state.rankFilterGenre) rankedMovies = rankedMovies.filter(x => x.m.g.includes(state.rankFilterGenre));
  if (state.rankFilterDecade) {
    rankedMovies = rankedMovies.filter(x => {
      if (state.rankFilterDecade === 'classic') return x.m.y < 1970;
      const d = Number(state.rankFilterDecade);
      return x.m.y >= d && x.m.y < d + 10;
    });
  }

  return `
    <section class="space-y-4">
      <div class="pt-2 pb-1 px-1 flex items-end justify-between gap-2">
        <div>
          <h1 class="text-[28px] font-bold tracking-tight text-white leading-tight">${t('rankerTitle')}</h1>
          <p class="text-[13px] text-onesub mt-0.5">${t('rankerSub')}</p>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          ${(state.rankedIds.length >= 2 || state.watched.size >= 2) ? `
            <button type="button" id="btnMovieRecap" class="one-pill px-3 bg-oneblue text-white text-[12px] font-semibold flex items-center gap-1">
              <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
              <span>${t('movieRecapBtn')}</span>
            </button>
          ` : ''}
          ${state.rankedIds.length > 0 ? `
            <button type="button" id="btnShareTop10" class="w-9 h-9 rounded-full bg-onecard text-oneblue flex items-center justify-center" title="${t('shareTop10')}">
              <i data-lucide="share" class="w-4 h-4"></i>
            </button>
          ` : ''}
        </div>
      </div>

      <!-- One UI Segmented Control: Head-to-Head | All-Time List | For You -->
      <div class="bg-onecard rounded-full p-1 grid grid-cols-3">
        <button type="button" data-ranker-sub="arena" class="h-10 rounded-full text-[12px] font-semibold transition whitespace-nowrap ${state.rankerSubTab === 'arena' ? 'bg-oneblue text-white' : 'text-onesub'}">
          ${t('modeArena')}
        </button>
        <button type="button" data-ranker-sub="list" class="h-10 rounded-full text-[12px] font-semibold transition whitespace-nowrap ${state.rankerSubTab === 'list' ? 'bg-oneblue text-white' : 'text-onesub'}">
          ${t('modeList')} (${state.rankedIds.length})
        </button>
        <button type="button" data-ranker-sub="foryou" class="h-10 rounded-full text-[12px] font-semibold transition whitespace-nowrap ${state.rankerSubTab === 'foryou' ? 'bg-oneblue text-white' : 'text-onesub'}">
          ${t('modeForYou')}
        </button>
      </div>

      ${unrankedWatched.length > 0 ? `
        <div class="one-card px-4 py-3.5 flex items-center justify-between gap-3">
          <div class="text-[13px] text-zinc-200">
            <span class="font-bold text-oneblue">${unrankedWatched.length}</span> ${t('unrankedBanner')}
          </div>
          <button type="button" id="btnSmartInsertNext" class="one-pill px-4 bg-oneblue text-white text-[12px] font-semibold shrink-0">
            ${t('smartInsertNext')}
          </button>
        </div>
      ` : ''}

      ${state.rankerSubTab === 'foryou' ? (() => {
        const recs = getRankedMovieRecommendations();
        return `
          <div class="one-card p-4 sm:p-5 space-y-4">
            <div>
              <h2 class="text-[18px] font-bold text-white">${t('forYouTitle')}</h2>
              <p class="text-[12px] text-onesub mt-0.5">${t('forYouSub')}</p>
            </div>
            ${recs.length === 0 ? `
              <div class="text-[13px] text-onesub py-6 text-center">${t('forYouEmpty')}</div>
            ` : `
              <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
                ${recs.map(({ movie: m, pct, anchor }) => `
                  <div class="bg-onecard2 rounded-[22px] p-2.5 h-full flex flex-col">
                    ${renderPosterHTML(m)}
                    <div class="mt-2.5 px-0.5 flex-1 flex flex-col">
                      <div class="text-[11px] font-bold text-oneblue mb-0.5">${pct}% ${t('quizMatchPct')}</div>
                      ${renderMovieTitleBlock(m, 'text-[13px]')}
                      <div class="text-[11px] text-onesub mt-1 truncate">${m.y} · ${tGenre(m.g[0])}</div>
                      ${anchor ? `<div class="text-[10px] text-zinc-400 mt-1 truncate">${t('becauseYouRanked')} ${escapeHtml(state.lang === 'he' && anchor.he ? anchor.he : anchor.t)}</div>` : ''}
                      <button type="button" data-foryou-watch="${m.id}" class="mt-auto pt-0 mt-3 h-9 w-full rounded-full bg-oneblue text-white text-[12px] font-semibold">${t('watchAndRank')}</button>
                    </div>
                  </div>
                `).join('')}
              </div>
            `}
          </div>
        `;
      })() : state.rankerSubTab === 'arena' ? (
        !hasEnough ? `
          <div class="one-card p-6 text-center space-y-3">
            <div class="w-12 h-12 rounded-full bg-onecard2 text-oneblue mx-auto flex items-center justify-center">
              <i data-lucide="trophy" class="w-5 h-5"></i>
            </div>
            <h3 class="text-[17px] font-bold text-white">${t('quickStartTitle')}</h3>
            <p class="text-[13px] text-onesub max-w-sm mx-auto">${t('quickStartSub')}</p>
            <button type="button" id="btnQuickPickStarter" class="one-btn px-6 bg-oneblue text-white font-semibold text-[14px]">
              ${t('quickPickBtn')}
            </button>
          </div>
        ` : `
          <div class="one-card p-4 sm:p-5">
            <h2 class="text-center text-[17px] font-bold text-white mb-4">${t('whichBetter')}</h2>
            <div class="grid grid-cols-2 gap-3">
              ${state.arenaPair.map((id, idx) => {
                const m = movieById(id);
                const otherId = state.arenaPair[1 - idx];
                const rPos = state.rankedIds.indexOf(id);
                return `
                  <button type="button" data-arena-win="${id}" data-arena-lose="${otherId}" class="h-full text-start bg-onecard2 hover:bg-[#2a2a30] border-2 border-transparent hover:border-oneblue rounded-[22px] p-2.5 transition active:scale-[0.97] flex flex-col">
                    ${renderPosterHTML(m, { rankLabel: rPos >= 0 ? rPos + 1 : null })}
                    <div class="mt-2.5 flex-1 flex flex-col w-full">
                      ${renderMovieTitleBlock(m, 'text-[13px]')}
                      <div class="text-[11px] text-onesub mt-auto pt-1 truncate">${m.y} · ${escapeHtml(m.d)}</div>
                    </div>
                  </button>
                `;
              }).join('')}
            </div>
            <div class="mt-4 flex justify-center">
              <button type="button" id="btnSkipArena" class="one-pill px-5 bg-onecard2 text-[13px] font-semibold text-zinc-300 flex items-center gap-1.5">
                <i data-lucide="shuffle" class="w-3.5 h-3.5"></i>
                <span>${t('skipMatch')}</span>
              </button>
            </div>
          </div>
        `
      ) : `
        <div class="space-y-3">
          <div class="grid grid-cols-2 gap-2">
            <select id="rankGenreSelect" class="h-10 bg-onecard rounded-full px-3.5 text-[12px] font-semibold text-zinc-200 outline-none">
              <option value="">${t('allGenres')}</option>
              ${MOVIE_GENRES.map(g => `<option value="${g}" ${state.rankFilterGenre === g ? 'selected' : ''}>${tGenre(g)}</option>`).join('')}
            </select>
            <select id="rankDecadeSelect" class="h-10 bg-onecard rounded-full px-3.5 text-[12px] font-semibold text-zinc-200 outline-none">
              <option value="">${t('allYears')}</option>
              <option value="2020" ${state.rankFilterDecade === '2020' ? 'selected' : ''}>2020s</option>
              <option value="2010" ${state.rankFilterDecade === '2010' ? 'selected' : ''}>2010s</option>
              <option value="2000" ${state.rankFilterDecade === '2000' ? 'selected' : ''}>2000s</option>
              <option value="1990" ${state.rankFilterDecade === '1990' ? 'selected' : ''}>1990s</option>
              <option value="1980" ${state.rankFilterDecade === '1980' ? 'selected' : ''}>1980s</option>
              <option value="1970" ${state.rankFilterDecade === '1970' ? 'selected' : ''}>1970s</option>
              <option value="classic" ${state.rankFilterDecade === 'classic' ? 'selected' : ''}>&lt; 1970</option>
            </select>
          </div>

          ${rankedMovies.length === 0 ? `
            <div class="one-card p-6 text-center text-[13px] text-onesub">${t('noRankedYet')}</div>
          ` : `
            <div class="one-card divide-y divide-white/[0.06] overflow-hidden">
              ${rankedMovies.map(({ m, rank }) => {
                const tier = getTierForIndex(rank - 1, state.rankedIds.length);
                return `
                  <div class="p-3 flex items-center gap-3">
                    <div class="w-8 text-center shrink-0">
                      <div class="text-[14px] font-bold text-white">${rank}</div>
                      <span class="inline-block mt-0.5 px-1.5 rounded-full text-[10px] font-bold ${tier.cls}">${tier.label}</span>
                    </div>
                    <div class="w-12 shrink-0">${renderPosterHTML(m)}</div>
                    <div class="min-w-0 flex-1">
                      ${renderMovieTitleBlock(m, 'text-[13px]')}
                      <div class="text-[11px] text-onesub mt-0.5 tabular-nums">${m.y} · ${tGenre(m.g[0])} · <span class="text-oneblue font-semibold">${state.elo[m.id] || 1500} Elo</span></div>
                    </div>
                    <div class="flex flex-col gap-1 shrink-0">
                      <button type="button" data-move-up="${m.id}" class="w-8 h-7 rounded-full bg-onecard2 text-zinc-300 flex items-center justify-center" aria-label="Move up">
                        <i data-lucide="chevron-up" class="w-4 h-4"></i>
                      </button>
                      <button type="button" data-move-down="${m.id}" class="w-8 h-7 rounded-full bg-onecard2 text-zinc-300 flex items-center justify-center" aria-label="Move down">
                        <i data-lucide="chevron-down" class="w-4 h-4"></i>
                      </button>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </div>
      `}
    </section>
  `;
}
