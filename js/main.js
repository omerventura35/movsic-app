// ======================== MASTER RENDER & EVENTS ========================
function updateHeader() {
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.lang === 'he' ? 'rtl' : 'ltr';
  document.getElementById('headerWatchedBadge').textContent = `${state.watched.size}/${MOVIES.length}`;
  document.getElementById('langLabel').textContent = t('langSwitch');


  document.querySelectorAll('.nav-btn').forEach(btn => {
    const active = btn.dataset.tab === state.tab;
    btn.classList.toggle('bg-oneblue/15', active);
    btn.classList.toggle('text-oneblue', active);
    btn.classList.toggle('text-onesub', !active);
    const span = btn.querySelector('[data-i18n]');
    if (span) span.textContent = t(span.dataset.i18n);
  });
}

function render() {
  updateHeader();
  const main = document.getElementById('appMain');
  if (state.tab === 'movies') main.innerHTML = renderMoviesTab();
  else if (state.tab === 'picker') main.innerHTML = renderPickerTab();
  else if (state.tab === 'ranker') main.innerHTML = renderRankerTab();
  else if (state.tab === 'music') main.innerHTML = renderMusicTab();

  labelIconOnlyControls(main);
  lucide.createIcons();
  bindTabEvents();
  setupPosterLazyLoad();
}

function bindTabEvents() {
  if (state.tab === 'movies') {
    bindMyMoviesEvents();
    bindWebInstallBanner();
    document.getElementById('btnToggleBulk')?.addEventListener('click', () => { state.bulkMode = !state.bulkMode; render(); });
    document.getElementById('movieSearchInput')?.addEventListener('input', (e) => {
      state.movieSearch = e.target.value; state.moviePageSize = 30;
      debouncedRenderKeepingFocus('movieSearchInput');
    });
    document.querySelectorAll('[data-m-status]').forEach(b => b.addEventListener('click', () => {
      state.movieStatus = b.dataset.mStatus; state.moviePageSize = 30; render();
    }));
    document.querySelectorAll('[data-m-decade]').forEach(b => b.addEventListener('click', () => {
      state.movieDecade = b.dataset.mDecade; state.moviePageSize = 30; render();
    }));
    document.querySelectorAll('[data-m-genre]').forEach(b => b.addEventListener('click', () => {
      state.movieGenre = b.dataset.mGenre; state.moviePageSize = 30; render();
    }));
    document.getElementById('movieSortSelect')?.addEventListener('change', (e) => { state.movieSort = e.target.value; render(); });
    document.getElementById('btnLoadMore')?.addEventListener('click', () => { state.moviePageSize += 36; render(); });

    if (state.bulkMode) {
      document.querySelectorAll('[data-movie-card]').forEach(c => c.addEventListener('click', () => toggleWatched(Number(c.dataset.movieCard), false)));
    } else {
      document.querySelectorAll('[data-toggle-watched]').forEach(b => b.addEventListener('click', () => toggleWatched(Number(b.dataset.toggleWatched), true)));
      document.querySelectorAll('[data-rank-now]').forEach(b => b.addEventListener('click', () => startSmartInsertion(Number(b.dataset.rankNow))));
      document.querySelectorAll('[data-open-detail]').forEach(el => el.addEventListener('click', () => openMovieDetailModal(Number(el.dataset.openDetail))));
    }
  }

  if (state.tab === 'picker') {
    document.querySelectorAll('[data-picker-mode]').forEach(b => b.addEventListener('click', () => {
      state.pickerMode = b.dataset.pickerMode;
      if (state.pickerMode === 'quiz') { state.quizStep = 1; state.quizResults = null; }
      render();
    }));
    document.getElementById('btnQzBack')?.addEventListener('click', () => {
      state.quizStep = Math.max(1, state.quizStep - 1); render();
    });
    document.querySelectorAll('[data-qz-step1]').forEach(b => b.addEventListener('click', () => {
      state.quiz.status = b.dataset.qzStep1; state.quizStep = 2; render();
    }));
    document.querySelectorAll('[data-qz-step2]').forEach(b => b.addEventListener('click', () => {
      state.quiz.company = b.dataset.qzStep2; state.quizStep = 3; render();
    }));
    document.querySelectorAll('[data-qz-step3]').forEach(b => b.addEventListener('click', () => {
      state.quiz.mood = b.dataset.qzStep3; state.quizStep = 4; render();
    }));
    document.getElementById('btnQzNext4')?.addEventListener('click', () => {
      state.quizStep = 5; render();
    });
    document.querySelectorAll('[data-qz-step5]').forEach(b => b.addEventListener('click', () => {
      const v = b.dataset.qzStep5;
      if (!Array.isArray(state.quiz.eras)) state.quiz.eras = [];
      if (v === 'any') state.quiz.eras = [];
      else state.quiz.eras = state.quiz.eras.includes(v) ? state.quiz.eras.filter(x => x !== v) : [...state.quiz.eras, v];
      state.quiz.yearFrom = ''; state.quiz.yearTo = '';
      render();
    }));
    document.getElementById('btnQzNext5')?.addEventListener('click', () => { state.quizStep = 6; render(); });
    document.querySelectorAll('[data-qz-step6]').forEach(b => b.addEventListener('click', () => {
      state.quiz.runtime = b.dataset.qzStep6; state.quizVetoed.clear(); runPickerQuery();
    }));
    document.getElementById('btnRetakeQuiz')?.addEventListener('click', () => {
      state.quizStep = 1; state.quizResults = null; state.quizVetoed.clear(); render();
    });
    // Group Match bindings (Live WebRTC Room + Quick Share + Pass Phone)
    document.querySelectorAll('[data-grp-mode]').forEach(b => b.addEventListener('click', () => {
      cleanupLiveRoom();
      state.group.mode = b.dataset.grpMode;
      state.group.phase = 'setup';
      render();
    }));
    document.querySelectorAll('[data-grp-count]').forEach(b => b.addEventListener('click', () => {
      const n = Number(b.dataset.grpCount);
      state.group.totalPlayers = n;
      state.group.playersText = Array.from({ length: n }, (_, i) => `Player ${i + 1}`).join(', ');
      render();
    }));
    document.getElementById('grpPlayersInput')?.addEventListener('input', (e) => { state.group.playersText = e.target.value; });
    document.getElementById('grpMyNameInput')?.addEventListener('input', (e) => { state.group.myName = e.target.value; });
    document.getElementById('btnHostLiveRoom')?.addEventListener('click', hostLiveMovieNight);
    document.getElementById('grpJoinPinInput')?.addEventListener('input', (e) => { state.group.joinPinInput = e.target.value; });
    document.getElementById('btnJoinLiveRoom')?.addEventListener('click', () => joinLiveMovieNight(state.group.joinPinInput));
    document.getElementById('btnQuickSharePin')?.addEventListener('click', () => {
      const msg = roomInviteUrl(state.group.roomPin) ? inviteMessage(state.group.roomPin) : (state.lang === 'he'
        ? `בוא לערב סרט ב-Movsic! פתח Picker ← התאמה יחד והזן את קוד החדר: ${state.group.roomPin}`
        : `Join my Movsic Movie Night! Open Picker → Group Match and enter room code: ${state.group.roomPin}`);
      nativeQuickShare('Movsic Movie Night', msg, t('groupRoomCopied'));
    });
    document.getElementById('btnGrpToQuiz')?.addEventListener('click', () => { state.group.phase = 'quiz'; state.group.quizStep = 1; render(); });
    document.getElementById('btnLobbyStartQuiz')?.addEventListener('click', startLiveQuestionnaire);
    bindLiveGroupQuizEvents();
    bindRoomInviteEvents();
    bindAiPickerEvents();
    bindAiGroupPick();
    document.getElementById('btnGrpQuizBack')?.addEventListener('click', () => {
      if (state.group.quizStep > 1) state.group.quizStep -= 1;
      else state.group.phase = state.group.mode === 'live' ? 'lobby' : 'setup';
      render();
    });
    document.querySelectorAll('[data-gq-status]').forEach(b => b.addEventListener('click', () => { state.group.status = b.dataset.gqStatus; render(); }));
    document.querySelectorAll('[data-gq-era]').forEach(b => b.addEventListener('click', () => {
      const v = b.dataset.gqEra;
      if (!Array.isArray(state.group.eras)) state.group.eras = [];
      if (v === 'any') state.group.eras = [];
      else state.group.eras = state.group.eras.includes(v) ? state.group.eras.filter(x => x !== v) : [...state.group.eras, v];
      render();
    }));
    document.getElementById('btnGqNext1')?.addEventListener('click', () => { state.group.quizStep = 2; render(); });
    document.querySelectorAll('[data-gq-mood]').forEach(b => b.addEventListener('click', () => { state.group.mood = b.dataset.gqMood; render(); }));
    document.querySelectorAll('[data-gq-runtime]').forEach(b => b.addEventListener('click', () => { state.group.runtime = b.dataset.gqRuntime; render(); }));
    document.getElementById('btnGqNext2')?.addEventListener('click', () => { state.group.quizStep = 3; render(); });
    document.querySelectorAll('[data-gq-genre]').forEach(b => b.addEventListener('click', () => {
      const gn = b.dataset.gqGenre;
      state.group.genres = state.group.genres.includes(gn) ? state.group.genres.filter(x => x !== gn) : [...state.group.genres, gn];
      render();
    }));
    document.getElementById('btnStartGroup')?.addEventListener('click', startGroupSwipingFromQuiz);
    document.getElementById('btnGrpReady')?.addEventListener('click', () => { state.group.phase = 'swipe'; render(); });
    document.getElementById('btnGrpYes')?.addEventListener('click', () => flingGroupCard(true));
    document.getElementById('btnGrpNo')?.addEventListener('click', () => flingGroupCard(false));
    bindGroupSwipeGestures();
    document.getElementById('btnDealMore')?.addEventListener('click', () => dealMoreLiveCards());
    document.getElementById('btnGrpFinishTurn')?.addEventListener('click', finishCurrentGroupTurn);
    document.getElementById('btnGrpReset')?.addEventListener('click', () => {
      cleanupLiveRoom();
      resetLiveQuizState();
      state.group.phase = 'setup'; state.group.quizStep = 1; state.group.matchedIds = []; render();
    });
    document.querySelectorAll('[data-q-status]').forEach(b => b.addEventListener('click', () => { state.quiz.status = b.dataset.qStatus; render(); }));
    document.querySelectorAll('[data-q-genre]').forEach(b => b.addEventListener('click', () => {
      const g = b.dataset.qGenre;
      state.quiz.genres = state.quiz.genres.includes(g) ? state.quiz.genres.filter(x => x !== g) : [...state.quiz.genres, g];
      render();
    }));
    document.querySelectorAll('[data-q-era]').forEach(b => b.addEventListener('click', () => {
      const v = b.dataset.qEra;
      if (!Array.isArray(state.quiz.eras)) state.quiz.eras = [];
      if (v === 'any') state.quiz.eras = [];
      else state.quiz.eras = state.quiz.eras.includes(v) ? state.quiz.eras.filter(x => x !== v) : [...state.quiz.eras, v];
      state.quiz.yearFrom = ''; state.quiz.yearTo = ''; render();
    }));
    document.getElementById('qYearFrom')?.addEventListener('input', (e) => { state.quiz.yearFrom = e.target.value; state.quiz.eras = []; });
    document.getElementById('qYearTo')?.addEventListener('input', (e) => { state.quiz.yearTo = e.target.value; state.quiz.eras = []; });
    document.querySelectorAll('[data-q-mood]').forEach(b => b.addEventListener('click', () => { state.quiz.mood = b.dataset.qMood; render(); }));
    document.querySelectorAll('[data-q-runtime]').forEach(b => b.addEventListener('click', () => { state.quiz.runtime = b.dataset.qRuntime; render(); }));
    document.getElementById('btnRunPicker')?.addEventListener('click', () => { state.quizVetoed.clear(); runPickerQuery(); });
    document.getElementById('btnResetPicker')?.addEventListener('click', () => {
      state.quiz = { status: 'unwatched', genres: [], eras: [], yearFrom: '', yearTo: '', mood: 'any', runtime: 'any' };
      state.quizResults = null; state.quizVetoed.clear(); render();
    });
    document.getElementById('btnSpinWheel')?.addEventListener('click', () => {
      if (!state.quizResults || state.quizResults.length < 2) return;
      document.querySelectorAll('[data-pick-card]').forEach(c => c.classList.add('wheel-spinning'));
      setTimeout(() => {
        const pick = state.quizResults[Math.floor(Math.random() * state.quizResults.length)];
        state.wheelWinnerId = pick.id; render();
        showToast(state.lang === 'he' ? `נבחר: ${pick.he || pick.t}` : `Picked: ${pick.t}`);
      }, 600);
    });
    document.querySelectorAll('[data-pick-veto]').forEach(b => b.addEventListener('click', () => {
      state.quizVetoed.add(Number(b.dataset.pickVeto)); runPickerQuery();
    }));
    document.querySelectorAll('[data-movie-info]').forEach(b => b.addEventListener('click', () => openMovieDetailModal(Number(b.dataset.movieInfo))));
    document.getElementById('btnGrpInfo')?.addEventListener('click', () => {
      const id = state.group.deckIds[state.group.cardIdx];
      if (id) openMovieDetailModal(id, { swipe: { onLike: () => flingGroupCard(true), onPass: () => flingGroupCard(false) } });
    });
    document.querySelectorAll('[data-pick-watch]').forEach(b => b.addEventListener('click', () => {
      const id = Number(b.dataset.pickWatch);
      if (!state.watched.has(id)) { state.watched.add(id); persistState(); updateHeader(); }
      startSmartInsertion(id);
    }));
  }

  if (state.tab === 'ranker') {
    document.querySelectorAll('[data-ranker-sub]').forEach(b => b.addEventListener('click', () => { state.rankerSubTab = b.dataset.rankerSub; render(); }));
    document.getElementById('btnSmartInsertNext')?.addEventListener('click', () => {
      const next = Array.from(state.watched).find(id => !state.rankedIds.includes(id));
      if (next) startSmartInsertion(next);
    });
    document.getElementById('btnQuickPickStarter')?.addEventListener('click', () => { state.tab = 'movies'; state.bulkMode = true; render(); });
    document.querySelectorAll('[data-arena-win]').forEach(b => b.addEventListener('click', () => resolveArenaVote(Number(b.dataset.arenaWin), Number(b.dataset.arenaLose))));
    document.getElementById('btnSkipArena')?.addEventListener('click', () => { pickArenaPair(); render(); });
    document.getElementById('rankGenreSelect')?.addEventListener('change', (e) => { state.rankFilterGenre = e.target.value; render(); });
    document.getElementById('rankDecadeSelect')?.addEventListener('change', (e) => { state.rankFilterDecade = e.target.value; render(); });
    document.querySelectorAll('[data-move-up]').forEach(b => b.addEventListener('click', () => {
      const idx = state.rankedIds.indexOf(Number(b.dataset.moveUp));
      if (idx > 0) { [state.rankedIds[idx - 1], state.rankedIds[idx]] = [state.rankedIds[idx], state.rankedIds[idx - 1]]; recalcEloFromOrder(); persistState(); render(); }
    }));
    document.querySelectorAll('[data-move-down]').forEach(b => b.addEventListener('click', () => {
      const idx = state.rankedIds.indexOf(Number(b.dataset.moveDown));
      if (idx >= 0 && idx < state.rankedIds.length - 1) { [state.rankedIds[idx + 1], state.rankedIds[idx]] = [state.rankedIds[idx], state.rankedIds[idx + 1]]; recalcEloFromOrder(); persistState(); render(); }
    }));
    document.getElementById('btnMovieRecap')?.addEventListener('click', openMovieTasteRecap);
    document.querySelectorAll('[data-foryou-watch]').forEach(b => b.addEventListener('click', () => {
      const id = Number(b.dataset.foryouWatch);
      if (!state.watched.has(id)) { state.watched.add(id); persistState(); updateHeader(); }
      startSmartInsertion(id);
    }));
    document.getElementById('btnShareTop10')?.addEventListener('click', () => {
      const lines = state.rankedIds.slice(0, 10).map((id, i) => {
        const m = movieById(id);
        const label = state.lang === 'he' && m.he ? `${m.he} (${m.t})` : m.t;
        return `${i + 1}. ${label} (${m.y})`;
      });
      copyText((state.lang === 'he' ? 'הטופ 10 שלי (Movsic):' : 'My Top 10 Movies (Movsic):') + '\n' + lines.join('\n'), t('copiedTop10'));
    });
  }

  if (state.tab === 'music') {
    document.getElementById('playlistSelect')?.addEventListener('change', async (e) => {
      state.activePlaylistId = e.target.value;
      persistState();
      const chosen = getActivePlaylist();
      if (chosen && chosen.isLive && state.ytAccessToken) {
        await fetchLivePlaylistTracks(chosen);
      }
      render();
    });
    document.getElementById('btnNewPlaylist')?.addEventListener('click', openNewPlaylistModal);
    document.getElementById('btnPlaylistRecap')?.addEventListener('click', openPlaylistRecap);
    document.getElementById('btnPlaylistClash')?.addEventListener('click', openPlaylistClashModal);
    document.getElementById('btnAddCustomSong')?.addEventListener('click', openAddCustomSongModal);
    document.getElementById('btnSharePlaylist')?.addEventListener('click', openSharePlaylistModal);
    document.getElementById('ytLinkInput')?.addEventListener('input', (e) => { state.ytLinkInput = e.target.value; });
    document.getElementById('btnAnalyzeYTLink')?.addEventListener('click', () => analyzeYTPlaylistLink(state.ytLinkInput));
    document.getElementById('btnClearYTLink')?.addEventListener('click', () => { state.ytLinkProfile = null; state.ytLinkInput = ''; render(); });
    document.getElementById('bulkTracksArea')?.addEventListener('input', (e) => { state.bulkTracksText = e.target.value; });
    document.getElementById('btnImportBulkTracks')?.addEventListener('click', () => {
      const lines = state.bulkTracksText.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
      if (!lines.length) { showToast(state.lang === 'he' ? 'הדבק לפחות שיר אחד' : 'Paste at least 1 song'); return; }
      const pl = getActivePlaylist();
      const gW = {}, vW = {};
      lines.forEach((line, i) => {
        const parts = line.split(/\s[-–—]\s/);
        const tTitle = parts[0]?.trim() || line;
        const tArtist = parts[1]?.trim() || 'Imported Track';
        inferTasteFromText(line, gW, vW);
        const matchedExisting = SONGS.find(x => x.t.toLowerCase() === tTitle.toLowerCase());
        if (matchedExisting) {
          if (!pl.songIds.includes(matchedExisting.id)) pl.songIds.unshift(matchedExisting.id);
        } else {
          const sid = 'imp_' + Date.now() + '_' + i;
          const topG = Object.entries(gW).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Pop';
          state.ytLiveSongs.unshift({ id: sid, t: tTitle, a: tArtist, y: 2024, g: topG, v: ['chill'], yt: '', dur: '3:30' });
          pl.songIds.unshift(sid);
        }
      });
      state.bulkTracksText = '';
      persistState();
      render();
      showToast(state.lang === 'he' ? `נוספו ${lines.length} שירים לפלייליסט!` : `Added ${lines.length} songs to ${pl.name}!`);
    });
    document.getElementById('btnRefreshRecs')?.addEventListener('click', () => { state.recSeed += 1; render(); });
    document.querySelectorAll('[data-rec-add]').forEach(b => b.addEventListener('click', () => {
      const song = getAllSongsPool().find(x => x.id === b.dataset.recAdd);
      if (song) addSongToPlaylist(song);
    }));
    document.getElementById('btnMatchVibe')?.addEventListener('click', matchPlaylistVibe);
    document.getElementById('musicSearchInput')?.addEventListener('input', (e) => {
      state.musicSearch = e.target.value;
      debouncedRenderKeepingFocus('musicSearchInput');
    });
    document.getElementById('btnLiveYTSearch')?.addEventListener('click', async () => {
      if (!state.ytAccessToken || !state.musicSearch.trim()) return;
      try {
        const res = await fetch('https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoCategoryId=10&maxResults=10&q=' + encodeURIComponent(state.musicSearch.trim()), {
          headers: { 'Authorization': 'Bearer ' + state.ytAccessToken }
        });
        const data = await res.json();
        if (data && Array.isArray(data.items)) {
          state.ytLiveSongs = data.items.map(it => ({
            id: 'yt_' + it.id.videoId, t: it.snippet.title, a: it.snippet.channelTitle,
            y: Number((it.snippet.publishedAt || '2024').slice(0, 4)), g: 'Pop', v: ['hype'], yt: it.id.videoId, dur: 'Live'
          }));
          render();
        }
      } catch (e) {}
    });
    document.querySelectorAll('[data-s-era]').forEach(b => b.addEventListener('click', () => { state.musicEra = b.dataset.sEra; state.previewOpen = false; render(); }));
    document.querySelectorAll('[data-s-genre]').forEach(b => b.addEventListener('click', () => { state.musicGenre = b.dataset.sGenre; state.previewOpen = false; render(); }));
    document.querySelectorAll('[data-music-vibe]').forEach(b => b.addEventListener('click', () => {
      const v = b.dataset.musicVibe; state.musicVibe = state.musicVibe === v ? '' : v; state.previewOpen = false; render();
    }));
    document.getElementById('btnClearMusicFilters')?.addEventListener('click', () => {
      state.musicSearch = ''; state.musicGenre = ''; state.musicEra = ''; state.musicVibe = '';
      state.skippedSongs.clear(); state.previewOpen = false; render();
    });
    document.getElementById('btnTogglePreview')?.addEventListener('click', () => { state.previewOpen = !state.previewOpen; render(); });
    document.getElementById('btnSkipSong')?.addEventListener('click', () => {
      const cur = getFilteredSongs()[0];
      if (cur) { state.skippedSongs.add(cur.id); state.previewOpen = false; render(); }
    });
    document.getElementById('btnAddSong')?.addEventListener('click', () => {
      const cur = getFilteredSongs()[0]; if (cur) addSongToPlaylist(cur);
    });
    document.getElementById('btnResetSkipped')?.addEventListener('click', () => { state.skippedSongs.clear(); render(); });
    document.getElementById('btnLoadMorePlTracks')?.addEventListener('click', () => { state.playlistTracksLimit += 100; render(); });
    document.querySelectorAll('[data-remove-song]').forEach(b => b.addEventListener('click', () => {
      const pl = getActivePlaylist(); pl.songIds = pl.songIds.filter(id => id !== b.dataset.removeSong);
      persistState(); render();
    }));
  }
}

document.querySelectorAll('.nav-btn').forEach(btn => {
  btn.addEventListener('click', () => { switchTab(btn.dataset.tab); });
});
document.getElementById('btnLangToggle').addEventListener('click', () => { state.lang = state.lang === 'en' ? 'he' : 'en'; persistState(); render(); });
document.getElementById('btnOpenStats').addEventListener('click', openStatsModal);
document.getElementById('btnOpenSettings').addEventListener('click', openSettingsModal);
document.getElementById('modalRoot').addEventListener('click', (e) => { if (e.target.id === 'modalRoot') { state.insertion = null; closeModal(); } });
document.addEventListener('keydown', (e) => {
  if (state.tab === 'ranker' && state.rankerSubTab === 'arena' && state.arenaPair && !state.insertion) {
    if (e.key === 'ArrowLeft') resolveArenaVote(state.arenaPair[0], state.arenaPair[1]);
    if (e.key === 'ArrowRight') resolveArenaVote(state.arenaPair[1], state.arenaPair[0]);
  }
});

handleSpotifyCallbackIfPresent();
render();
checkInviteInUrl();
setTimeout(() => checkForAppUpdate(), 2500);
