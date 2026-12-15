// ======================== BOTTOM SHEET MODALS ========================
function openModal(html) {
  const root = document.getElementById('modalRoot');
  document.getElementById('modalCard').innerHTML = html;
  root.classList.remove('hidden');
  root.classList.add('flex');
  labelIconOnlyControls(root);
  lucide.createIcons();
}
function closeModal() {
  const root = document.getElementById('modalRoot');
  root.classList.add('hidden');
  root.classList.remove('flex');
}

function openStatsModal() {
  const watchedMovies = Array.from(state.watched).map(movieById).filter(Boolean);
  const topPool = state.rankedIds.length ? state.rankedIds.slice(0, 25).map(movieById).filter(Boolean) : watchedMovies;
  const pct = ((watchedMovies.length / MOVIES.length) * 100).toFixed(1);

  const decCounts = {}, dirCounts = {}, genCounts = {};
  topPool.forEach(m => {
    const dec = Math.floor(m.y / 10) * 10 + 's';
    decCounts[dec] = (decCounts[dec] || 0) + 1;
    dirCounts[m.d] = (dirCounts[m.d] || 0) + 1;
    m.g.forEach(g => { genCounts[g] = (genCounts[g] || 0) + 1; });
  });

  const favDec = Object.entries(decCounts).sort((a, b) => b[1] - a[1])[0];
  const topDirs = Object.entries(dirCounts).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const topGens = Object.entries(genCounts).sort((a, b) => b[1] - a[1]).slice(0, 5);

  openModal(`
    <div class="p-5 space-y-4">
      <div class="w-10 h-1 rounded-full bg-zinc-700 mx-auto sm:hidden"></div>
      <div class="flex items-center justify-between">
        <h3 class="text-[19px] font-bold text-white">${t('statsTitle')}</h3>
        <button type="button" id="mClose" class="w-9 h-9 rounded-full bg-onecard2 text-zinc-300 flex items-center justify-center"><i data-lucide="x" class="w-4 h-4"></i></button>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <div class="bg-onecard2 rounded-[20px] p-4">
          <div class="text-[12px] text-onesub">${t('completion')}</div>
          <div class="text-[26px] font-bold text-oneblue mt-1">${pct}%</div>
          <div class="text-[12px] text-onesub">${watchedMovies.length} / ${MOVIES.length}</div>
        </div>
        <div class="bg-onecard2 rounded-[20px] p-4">
          <div class="text-[12px] text-onesub">${t('favDecade')}</div>
          <div class="text-[26px] font-bold text-white mt-1">${favDec ? favDec[0] : '—'}</div>
          <div class="text-[12px] text-onesub">${favDec ? `${favDec[1]} ${t('moviesUnit')}` : ''}</div>
        </div>
      </div>
      <div class="bg-onecard2 rounded-[20px] p-4">
        <div class="text-[13px] font-semibold text-onesub mb-2">${t('topDirectors')}</div>
        ${topDirs.length ? topDirs.map(([d, c]) => `
          <div class="flex items-center justify-between text-[13px] py-1.5 border-b border-white/[0.06] last:border-0">
            <span class="text-white">${escapeHtml(d)}</span>
            <span class="font-semibold text-oneblue">${c}</span>
          </div>
        `).join('') : `<div class="text-[13px] text-onesub">—</div>`}
      </div>
      <div class="bg-onecard2 rounded-[20px] p-4">
        <div class="text-[13px] font-semibold text-onesub mb-2">${t('topGenres')}</div>
        <div class="flex flex-wrap gap-1.5">
          ${topGens.length ? topGens.map(([g, c]) => `<span class="px-3 py-1 rounded-full bg-onecard text-[12px] font-medium text-white">${tGenre(g)} (${c})</span>`).join('') : `<span class="text-[13px] text-onesub">—</span>`}
        </div>
      </div>
    </div>
  `);
  document.getElementById('mClose').addEventListener('click', closeModal);
}

function openSettingsModal() {
  openModal(`
    <div class="p-5 space-y-4">
      <div class="w-10 h-1 rounded-full bg-zinc-700 mx-auto sm:hidden"></div>
      <div class="flex items-center justify-between">
        <h3 class="text-[19px] font-bold text-white">${t('settingsTitle')}</h3>
        <button type="button" id="mClose" class="w-9 h-9 rounded-full bg-onecard2 text-zinc-300 flex items-center justify-center"><i data-lucide="x" class="w-4 h-4"></i></button>
      </div>
      <div class="grid grid-cols-2 gap-2.5">
        <button type="button" id="btnExportJSON" class="one-btn bg-oneblue text-white text-[13px] font-semibold flex items-center justify-center gap-1.5">
          <i data-lucide="download" class="w-4 h-4"></i>
          <span>${t('exportBackup')}</span>
        </button>
        <label class="one-btn bg-onecard2 text-white text-[13px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer">
          <i data-lucide="upload" class="w-4 h-4"></i>
          <span>${t('importBackup')}</span>
          <input id="importJSONInput" type="file" accept="application/json" class="hidden" />
        </label>
      </div>
      <div class="bg-onecard2 rounded-[20px] p-3.5 space-y-2.5">
        <div class="flex items-center gap-2">
          <i data-lucide="cloud" class="w-4 h-4 text-oneblue"></i>
          <div class="text-[13px] font-semibold text-white">${state.lang === 'he' ? 'גיבוי ענן ל-Google Drive' : 'Cloud Backup (Google Drive)'}</div>
        </div>
        <p class="text-[11px] text-onesub leading-relaxed">${state.lang === 'he'
          ? 'נשמר בתיקייה פרטית ונסתרת של האפליקציה ב-Drive שלך. אפשר לשחזר בכל טלפון.'
          : 'Saved to a private, hidden Movsic folder in your Drive. Restore on any phone.'}${safeGet('movsic_last_drive_backup', '') ? ` <span class="text-zinc-400">${state.lang === 'he' ? 'גיבוי אחרון' : 'Last backup'}: ${escapeHtml(new Date(safeGet('movsic_last_drive_backup', '')).toLocaleString())}</span>` : ''}</p>
        <div class="grid grid-cols-2 gap-2">
          <button type="button" id="btnDriveBackup" class="one-pill bg-oneblue text-white text-[12px] font-bold">${state.lang === 'he' ? 'גבה עכשיו' : 'Back up now'}</button>
          <button type="button" id="btnDriveRestore" class="one-pill bg-onecard text-white text-[12px] font-semibold">${state.lang === 'he' ? 'שחזר מ-Drive' : 'Restore from Drive'}</button>
        </div>
      </div>
      <div class="bg-onecard2 rounded-[20px] p-3.5 space-y-2">
        <div class="text-[12px] font-semibold text-white">${state.lang === 'he' ? 'שחזור מהיר מהדבקה (אחרי התקנה מחדש)' : 'Quick Restore from Pasted Backup'}</div>
        <textarea id="pasteBackupInput" rows="2" placeholder="{&quot;watched&quot;:[...]}" class="w-full bg-onecard rounded-[14px] p-2.5 text-[11px] text-white placeholder-onesub outline-none" dir="ltr"></textarea>
        <button type="button" id="btnRestorePastedBackup" class="one-pill w-full bg-white text-black text-[12px] font-bold">${state.lang === 'he' ? 'שחזר נתונים' : 'Restore Backup'}</button>
      </div>
      <div class="bg-onecard2 rounded-[20px] p-4 space-y-1.5">
        <div class="text-[13px] font-semibold text-white">${t('apkGuideTitle')}</div>
        <p class="text-[12px] text-onesub leading-relaxed">${t('apkGuideText')}</p>
      </div>
      ${renderAiSettingsSection()}
      ${renderAppVersionSection()}
      ${NATIVE && NATIVE.tmdb ? `<p class="text-[10px] text-onesub text-center">Movie posters &amp; streaming data: TMDB and JustWatch. This product uses the TMDB API but is not endorsed or certified by TMDB.</p>` : ''}
      <div class="flex items-center justify-between pt-1">
        <button type="button" id="btnResetAllData" class="one-pill px-4 bg-red-500/15 text-red-400 text-[12px] font-semibold">
          ${t('resetAll')}
        </button>
        <button type="button" id="mClose2" class="one-pill px-5 bg-onecard2 text-white text-[13px] font-semibold">
          ${t('closeBtn')}
        </button>
      </div>
    </div>
  `);

  document.getElementById('mClose').addEventListener('click', closeModal);
  document.getElementById('mClose2').addEventListener('click', closeModal);
  document.getElementById('btnExportJSON').addEventListener('click', () => {
    const payload = buildBackupPayload();
    // On Android APK WebView, share via native Android share sheet (Save to Drive / Samsung Notes / My Files) + copy fallback
    if (window.AndroidShare && typeof window.AndroidShare.shareText === 'function') {
      window.AndroidShare.shareText('Movsic Backup', payload);
      return;
    }
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'movsic-backup.json'; a.click();
    URL.revokeObjectURL(url);
    copyText(payload, state.lang === 'he' ? 'הגיבוי הורד והועתק ללוח' : 'Backup downloaded & copied');
  });
  document.getElementById('importJSONInput').addEventListener('change', (ev) => {
    const file = ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        applyBackupData(JSON.parse(reader.result));
        closeModal();
        showToast(state.lang === 'he' ? 'הגיבוי שוחזר' : 'Backup restored');
      } catch (e) { showToast('Invalid JSON'); }
    };
    reader.readAsText(file);
  });
  document.getElementById('btnRestorePastedBackup')?.addEventListener('click', () => {
    try {
      applyBackupData(JSON.parse((document.getElementById('pasteBackupInput').value || '').trim()));
      closeModal();
      showToast(state.lang === 'he' ? 'כל הנתונים שוחזרו!' : 'All data restored!');
    } catch (e) { showToast('Invalid backup JSON'); }
  });
  const runDrive = async (btnId, work) => {
    const btn = document.getElementById(btnId);
    if (btn) { btn.disabled = true; btn.style.opacity = '0.6'; }
    try { await work(); } catch (e) { showGoogleAuthError(e); }
    if (btn) { btn.disabled = false; btn.style.opacity = ''; }
  };
  bindAppVersionSection();
  bindAiSettingsSection();
  document.getElementById('btnDriveBackup')?.addEventListener('click', () => runDrive('btnDriveBackup', async () => {
    await driveBackupNow();
    closeModal();
    showToast(state.lang === 'he' ? 'הגיבוי נשמר ב-Google Drive' : 'Backed up to Google Drive');
  }));
  document.getElementById('btnDriveRestore')?.addEventListener('click', () => runDrive('btnDriveRestore', async () => {
    const found = await driveRestoreNow();
    if (!found) { showToast(state.lang === 'he' ? 'לא נמצא גיבוי ב-Drive' : 'No Drive backup found yet'); return; }
    closeModal();
    showToast(state.lang === 'he' ? 'הנתונים שוחזרו מ-Drive' : 'Restored from Google Drive');
  }));
  document.getElementById('btnResetAllData').addEventListener('click', () => {
    state.watched = new Set(); state.rankedIds = []; state.elo = {};
    state.playlists = JSON.parse(JSON.stringify(defaultPlaylists));
    state.activePlaylistId = 'pl_drive';
    persistState(); updateHeader(); closeModal(); render();
    showToast(state.lang === 'he' ? 'הנתונים אופסו' : 'Local data reset');
  });
}

function openYTOAuthModal() {
  if (state.ytAccessToken) {
    openModal(`
      <div class="p-5 space-y-4">
        <div class="w-10 h-1 rounded-full bg-zinc-700 mx-auto sm:hidden"></div>
        <div class="flex items-center justify-between">
          <h3 class="text-[19px] font-bold text-white">${t('googleAccountTitle')}</h3>
          <button type="button" id="mClose" class="w-9 h-9 rounded-full bg-onecard2 text-zinc-300 flex items-center justify-center"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <div class="bg-onecard2 rounded-[20px] p-4 flex items-center gap-3">
          ${state.ytUserPic ? `<img src="${escapeHtml(state.ytUserPic)}" class="w-11 h-11 rounded-full" alt="Google" />` : `<div class="w-11 h-11 rounded-full bg-oneblue text-white font-bold flex items-center justify-center">G</div>`}
          <div class="min-w-0">
            <div class="text-[15px] font-bold text-white truncate">${escapeHtml(state.ytUser || t('googleSignedInAs'))}</div>
            <div class="text-[12px] text-onesub truncate" dir="ltr">${escapeHtml(state.ytUserEmail || 'YouTube Music OAuth Active')}</div>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2.5">
          <button type="button" id="btnSyncYTNow" class="one-btn bg-oneblue text-white text-[13px] font-semibold">${t('googleSyncPl')}</button>
          <button type="button" id="btnGoogleSignOut" class="one-btn bg-red-500/15 text-red-400 text-[13px] font-semibold">${t('googleSignOut')}</button>
        </div>
      </div>
    `);
    document.getElementById('mClose').addEventListener('click', closeModal);
    document.getElementById('btnSyncYTNow').addEventListener('click', async () => {
      closeModal();
      await fetchLiveYTPlaylists();
      render();
      showToast(state.lang === 'he' ? 'הפלייליסטים סונכרנו' : 'Playlists synced');
    });
    document.getElementById('btnGoogleSignOut').addEventListener('click', () => {
      state.ytAccessToken = null; state.ytUser = null; state.ytUserEmail = ''; state.ytUserPic = '';
      state.playlists = state.playlists.filter(p => !p.isLive);
      if (!state.playlists.length) state.playlists = JSON.parse(JSON.stringify(defaultPlaylists));
      state.activePlaylistId = state.playlists[0].id;
      closeModal(); render();
      showToast(state.lang === 'he' ? 'התנתקת מחשבון Google' : 'Signed out');
    });
    return;
  }

  openModal(`
    <div class="p-5 space-y-4">
      <div class="w-10 h-1 rounded-full bg-zinc-700 mx-auto sm:hidden"></div>
      <div class="flex items-center justify-between">
        <h3 class="text-[19px] font-bold text-white">${t('googleAccountTitle')}</h3>
        <button type="button" id="mClose" class="w-9 h-9 rounded-full bg-onecard2 text-zinc-300 flex items-center justify-center"><i data-lucide="x" class="w-4 h-4"></i></button>
      </div>
      <p class="text-[13px] text-onesub leading-relaxed">${t('ytModalDesc')}</p>
      <div class="${NATIVE && NATIVE.googleAuth ? 'hidden' : ''}">
        <label class="block text-[12px] font-semibold text-zinc-300 mb-1.5">${t('ytClientIdLabel')}</label>
        <input id="ytClientIdInput" type="text" value="${escapeHtml(state.ytClientId)}" placeholder="1234567890-abc.apps.googleusercontent.com"
          class="w-full h-11 bg-onecard2 rounded-full px-4 text-[13px] text-white outline-none focus:ring-2 focus:ring-oneblue" dir="ltr" />
      </div>
      ${NATIVE && NATIVE.googleAuth ? '' : `<div class="text-[12px] text-onesub bg-onecard2 rounded-[18px] p-3.5">${t('ytDemoNote')}</div>`}
      <div class="grid grid-cols-2 gap-2.5">
        <button type="button" id="mCancel" class="one-btn bg-onecard2 text-white text-[14px] font-semibold">${t('cancelBtn')}</button>
        <button type="button" id="btnStartYTOAuth" class="one-btn bg-white text-black text-[14px] font-bold flex items-center justify-center gap-2">
          <span class="font-black text-[#4285F4]">G</span>
          <span>${t('ytSignInBtn')}</span>
        </button>
      </div>
    </div>
  `);
  document.getElementById('mClose').addEventListener('click', closeModal);
  document.getElementById('mCancel').addEventListener('click', closeModal);
  document.getElementById('btnStartYTOAuth').addEventListener('click', () => {
    if (NATIVE && NATIVE.googleAuth) { triggerGoogleToken(''); return; }
    const cid = document.getElementById('ytClientIdInput').value.trim();
    if (!cid) { showToast(state.lang === 'he' ? 'הזן OAuth Client ID תחילה' : 'Enter a Client ID first'); return; }
    state.ytClientId = cid; persistState();
    triggerGoogleToken(cid);
  });
}

function triggerGoogleToken(clientId) {
  requestGoogleToken([YT_SCOPE, 'https://www.googleapis.com/auth/userinfo.profile', 'https://www.googleapis.com/auth/userinfo.email'], clientId)
    .then(async (token) => {
      state.ytAccessToken = token;
      closeModal();
      showToast(state.lang === 'he' ? 'מחובר לחשבון Google / YT Music' : 'Signed in to Google / YT Music');
      try {
        const uRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { 'Authorization': 'Bearer ' + state.ytAccessToken }
        });
        const uData = await uRes.json();
        if (uData) {
          state.ytUser = uData.name || '';
          state.ytUserEmail = uData.email || '';
          state.ytUserPic = uData.picture || '';
        }
      } catch (e) {}
      await fetchLiveYTPlaylists();
      render();
    })
    .catch((err) => showGoogleAuthError(err));
}

async function fetchLiveYTPlaylists() {
  if (!state.ytAccessToken) return;
  state.ytLoadingPl = true;
  render();
  try {
    const res = await fetch('https://www.googleapis.com/youtube/v3/playlists?part=snippet,contentDetails&mine=true&maxResults=50', {
      headers: { 'Authorization': 'Bearer ' + state.ytAccessToken }
    });
    const data = await res.json();
    if (data && Array.isArray(data.items) && data.items.length) {
      const livePls = data.items.map(it => ({
        id: it.id,
        name: '▶ ' + it.snippet.title,
        songIds: [],
        ytVideoIds: [],
        itemCount: it.contentDetails?.itemCount || 0,
        isLive: true
      }));
      state.playlists = [...livePls, ...state.playlists.filter(p => !p.isLive)];
      state.activePlaylistId = livePls[0].id;
      await fetchLivePlaylistTracks(livePls[0]);
    }
  } catch (e) {}
  state.ytLoadingPl = false;
}

async function fetchLivePlaylistTracks(pl) {
  if (!state.ytAccessToken || !pl || !pl.isLive) return;
  try {
    const res = await fetch('https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId=' + encodeURIComponent(pl.id), {
      headers: { 'Authorization': 'Bearer ' + state.ytAccessToken }
    });
    const data = await res.json();
    if (data && Array.isArray(data.items)) {
      pl.songIds = [];
      pl.ytVideoIds = [];
      data.items.forEach(it => {
        const vid = it.snippet?.resourceId?.videoId;
        if (!vid) return;
        const sid = 'yt_' + vid;
        pl.songIds.push(sid);
        pl.ytVideoIds.push(vid);
        if (!state.ytLiveSongs.some(s => s.id === sid)) {
          state.ytLiveSongs.push({
            id: sid,
            t: it.snippet.title || 'Track',
            a: it.snippet.videoOwnerChannelTitle || it.snippet.channelTitle || 'YouTube Music',
            y: Number((it.snippet.publishedAt || '2024').slice(0, 4)),
            g: 'Pop',
            v: ['chill'],
            yt: vid,
            dur: 'YT'
          });
        }
      });
    }
  } catch (e) {}
}

function openNewPlaylistModal() {
  openModal(`
    <div class="p-5 space-y-4">
      <div class="w-10 h-1 rounded-full bg-zinc-700 mx-auto sm:hidden"></div>
      <h3 class="text-[19px] font-bold text-white">${t('createPlTitle')}</h3>
      <input id="newPlNameInput" type="text" placeholder="${t('createPlPlaceholder')}"
        class="w-full h-11 bg-onecard2 rounded-full px-4 text-[14px] text-white outline-none focus:ring-2 focus:ring-oneblue" />
      <div class="grid grid-cols-2 gap-2.5">
        <button type="button" id="mCancel" class="one-btn bg-onecard2 text-white text-[14px] font-semibold">${t('cancelBtn')}</button>
        <button type="button" id="btnConfirmNewPl" class="one-btn bg-oneblue text-white text-[14px] font-semibold">${t('createBtn')}</button>
      </div>
    </div>
  `);
  document.getElementById('mCancel').addEventListener('click', closeModal);
  document.getElementById('btnConfirmNewPl').addEventListener('click', () => {
    const name = document.getElementById('newPlNameInput').value.trim();
    if (!name) return;
    const id = 'pl_' + Date.now();
    state.playlists.unshift({ id, name, songIds: [] });
    state.activePlaylistId = id;
    persistState(); closeModal(); render();
  });
}

function openAddCustomSongModal() {
  openModal(`
    <div class="p-5 space-y-4">
      <div class="w-10 h-1 rounded-full bg-zinc-700 mx-auto sm:hidden"></div>
      <h3 class="text-[19px] font-bold text-white">${state.lang === 'he' ? 'הוסף שיר לפלייליסט' : 'Add a Song to Playlist'}</h3>
      <input id="customSongTitle" type="text" placeholder="${state.lang === 'he' ? 'שם השיר' : 'Song title'}" class="w-full h-11 bg-onecard2 rounded-full px-4 text-[14px] text-white outline-none focus:ring-2 focus:ring-oneblue" />
      <input id="customSongArtist" type="text" placeholder="${state.lang === 'he' ? 'אמן / להקה' : 'Artist'}" class="w-full h-11 bg-onecard2 rounded-full px-4 text-[14px] text-white outline-none focus:ring-2 focus:ring-oneblue" />
      <select id="customSongGenre" class="w-full h-11 bg-onecard2 rounded-full px-4 text-[13px] text-white outline-none">
        ${SONG_GENRES.map(g => `<option value="${g}">${tSongGenre(g)}</option>`).join('')}
      </select>
      <div class="grid grid-cols-2 gap-2.5">
        <button type="button" id="mCancel" class="one-btn bg-onecard2 text-white text-[14px] font-semibold">${t('cancelBtn')}</button>
        <button type="button" id="btnConfirmCustomSong" class="one-btn bg-oneblue text-white text-[14px] font-semibold">${t('addToPlaylist')}</button>
      </div>
    </div>
  `);
  document.getElementById('mCancel').addEventListener('click', closeModal);
  document.getElementById('btnConfirmCustomSong').addEventListener('click', () => {
    const title = document.getElementById('customSongTitle').value.trim();
    const artist = document.getElementById('customSongArtist').value.trim() || 'Unknown';
    const genre = document.getElementById('customSongGenre').value || 'Pop';
    if (!title) return;
    const customSong = {
      id: 'cs_' + Date.now(),
      t: title,
      a: artist,
      y: 2026,
      g: genre,
      v: ['chill'],
      yt: '',
      dur: '3:30'
    };
    state.ytLiveSongs.unshift(customSong);
    const pl = getActivePlaylist();
    pl.songIds.unshift(customSong.id);
    persistState();
    closeModal();
    render();
    showToast(state.lang === 'he' ? `נוסף: ${title}` : `Added: ${title}`);
  });
}
