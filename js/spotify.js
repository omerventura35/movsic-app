// ======================== REAL SPOTIFY WEB API (PKCE OAUTH — NO SECRET NEEDED) ========================
const SPOTIFY_NATIVE_REDIRECT = 'movsic-auth://spotify-callback';
function getSpotifyRedirectUri() {
  if (NATIVE && NATIVE.authTabs) return SPOTIFY_NATIVE_REDIRECT;
  return window.location.origin + window.location.pathname;
}

async function sha256Base64Url(plain) {
  const encoder = new TextEncoder();
  const data = encoder.encode(plain);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function startSpotifyPKCE() {
  try {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
    let verifier = '';
    const arr = new Uint8Array(64);
    crypto.getRandomValues(arr);
    for (let i = 0; i < arr.length; i++) verifier += chars[arr[i] % chars.length];
    const challenge = await sha256Base64Url(verifier);
    if (!state.spotifyClientId) {
      showToast(state.lang === 'he' ? 'Spotify לא הוגדר בגרסה הזו (חסר Client ID)' : 'Spotify isn\'t configured in this build (missing Client ID)');
      return;
    }
    safeSet('movsic_sp_verifier', verifier);
    const oauthState = randomToken(16);
    safeSet('movsic_sp_state', oauthState);
    const params = new URLSearchParams({
      state: oauthState,
      client_id: state.spotifyClientId,
      response_type: 'code',
      redirect_uri: getSpotifyRedirectUri(),
      code_challenge_method: 'S256',
      code_challenge: challenge,
      scope: 'playlist-read-private playlist-read-collaborative playlist-modify-public playlist-modify-private'
    });
    const authUrl = 'https://accounts.spotify.com/authorize?' + params.toString();
    if (NATIVE && NATIVE.authTabs) window.MovsicNative.openAuthTab(authUrl);
    else window.location.href = authUrl;
  } catch (e) {
    showToast('Could not start Spotify auth');
  }
}

async function handleSpotifyCallbackIfPresent(redirectSearch = null) {
  try {
    const params = new URLSearchParams(redirectSearch != null ? redirectSearch : window.location.search);
    const code = params.get('code');
    const verifier = safeGet('movsic_sp_verifier', '');
    if (params.get('error')) { showToast(state.lang === 'he' ? 'ההתחברות ל-Spotify בוטלה' : 'Spotify sign-in was cancelled'); return; }
    if (!code || !verifier) return;
    const expectedState = safeGet('movsic_sp_state', '');
    if (!expectedState || params.get('state') !== expectedState) { showToast('Spotify sign-in failed (state mismatch)'); return; }
    safeSet('movsic_sp_state', '');
    const body = new URLSearchParams({
      client_id: state.spotifyClientId,
      grant_type: 'authorization_code',
      code,
      redirect_uri: getSpotifyRedirectUri(),
      code_verifier: verifier
    });
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    });
    const data = await res.json();
    if (data && data.access_token) {
      state.spotifyToken = {
        token: data.access_token,
        expiresAt: Date.now() + (Number(data.expires_in || 3600) - 60) * 1000
      };
      safeSet('movsic_sp_token', state.spotifyToken);
      safeSet('movsic_sp_verifier', '');
      if (redirectSearch == null) { try { window.history.replaceState({}, document.title, window.location.pathname); } catch (e) {} }
      state.tab = 'music';
      render();
      showToast(state.lang === 'he' ? 'Spotify מחובר! כעת ניתן לייבא ולייצא פלייליסטים ישירות.' : 'Spotify connected! You can now import & export playlists directly.');
    }
  } catch (e) {}
}

function getValidSpotifyToken() {
  if (state.spotifyToken && state.spotifyToken.token && Date.now() < (state.spotifyToken.expiresAt || 0)) {
    return state.spotifyToken.token;
  }
  return null;
}

async function exportPlaylistDirectlyToSpotify(pl, tracks) {
  const token = getValidSpotifyToken();
  if (!token) {
    showToast(state.lang === 'he' ? 'מעביר לאישור Spotify...' : 'Opening Spotify authorization...');
    await startSpotifyPKCE();
    return;
  }
  showToast(state.lang === 'he' ? `יוצר פלייליסט "${pl.name}" ב-Spotify...` : `Creating "${pl.name}" in Spotify...`);
  try {
    const meRes = await fetch('https://api.spotify.com/v1/me', {
      headers: { 'Authorization': 'Bearer ' + token }
    });
    const me = await meRes.json().catch(() => ({}));
    if (meRes.status === 401) { await startSpotifyPKCE(); return; } // expired sign-in
    if (!meRes.ok || !me || !me.id) {
      // 403 usually means the Spotify developer app's owner has no Premium (Spotify rule since 2026)
      const why = (me && me.error && me.error.message) || '';
      showToast(meRes.status === 403
        ? (state.lang === 'he' ? 'Spotify חוסם את האפליקציה: לבעלים של אפליקציית המפתחים צריך Spotify Premium' : 'Spotify blocked the app: the Spotify developer app owner needs Spotify Premium')
        : (state.lang === 'he' ? 'שגיאת Spotify' : 'Spotify error') + (why ? ': ' + why.slice(0, 60) : ''));
      return;
    }

    const crRes = await fetch('https://api.spotify.com/v1/me/playlists', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: pl.name, description: 'Created with Movsic', public: false })
    });
    const created = await crRes.json();
    if (!created || !created.id) {
      const why = (created && created.error && created.error.message) || '';
      showToast((state.lang === 'he' ? 'יצירת הפלייליסט ב-Spotify נכשלה' : 'Spotify playlist creation failed') + (why ? ': ' + why.slice(0, 60) : ''));
      return;
    }

    // Resolve Spotify URIs for up to 50 tracks
    const uris = [];
    for (const tr of tracks.slice(0, 50)) {
      if (tr.spUri) { uris.push(tr.spUri); continue; }
      try {
        const q = encodeURIComponent(`${tr.t} ${tr.a}`);
        const sRes = await fetch(`https://api.spotify.com/v1/search?type=track&limit=1&q=${q}`, {
          headers: { 'Authorization': 'Bearer ' + token }
        });
        const sData = await sRes.json();
        const uri = sData?.tracks?.items?.[0]?.uri;
        if (uri) uris.push(uri);
      } catch (e) {}
    }

    if (uris.length) {
      await fetch(`https://api.spotify.com/v1/playlists/${encodeURIComponent(created.id)}/items`, {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ uris })
      });
    }
    showToast(state.lang === 'he' ? `נוצר ב-Spotify עם ${uris.length} שירים!` : `Saved to Spotify (${uris.length} songs)!`);
    const stBox = document.getElementById('exportStatusBox');
    if (stBox) {
      stBox.innerHTML = `<div class="px-3.5 py-2.5 rounded-2xl bg-[#1DB954]/15 border border-[#1DB954]/40 text-[#1DB954] text-[12px] font-semibold flex items-center justify-between gap-2">
        <span>✓ ${state.lang === 'he' ? `נוצר ב-Spotify (${uris.length} שירים)` : `Created in Spotify (${uris.length} songs)`}</span>
        ${created.external_urls?.spotify ? `<a href="${escapeHtml(created.external_urls.spotify)}" target="_blank" rel="noopener noreferrer" class="underline text-white shrink-0">${state.lang === 'he' ? 'פתח' : 'Open'}</a>` : ''}
      </div>`;
    }
    if (created.external_urls?.spotify) openExternalUrl(created.external_urls.spotify);
  } catch (e) {
    showToast('Spotify export error');
  }
}

async function exportPlaylistDirectlyToYTMusic(pl, tracks) {
  const doCreate = async (accessToken) => {
    showToast(state.lang === 'he' ? `יוצר פלייליסט "${pl.name}" ב-YouTube Music...` : `Creating "${pl.name}" in YouTube Music...`);
    try {
      const crRes = await fetch('https://www.googleapis.com/youtube/v3/playlists?part=snippet,status', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          snippet: { title: pl.name, description: 'Created with Movsic' },
          status: { privacyStatus: 'private' }
        })
      });
      const created = await crRes.json();
      if (!created || !created.id) {
        showToast('YouTube Music playlist creation failed');
        return;
      }
      const newPlId = created.id;
      let added = 0;
      for (const tr of tracks.slice(0, 50)) {
        let vid = tr.yt;
        if (!vid && state.ytApiKey) {
          try {
            const sRes = await fetch('https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoCategoryId=10&maxResults=1&q=' + encodeURIComponent(`${tr.t} ${tr.a}`) + '&key=' + encodeURIComponent(state.ytApiKey));
            const sData = await sRes.json();
            vid = sData?.items?.[0]?.id?.videoId || '';
          } catch (e) {}
        }
        if (!vid) continue;
        try {
          const iRes = await fetch('https://www.googleapis.com/youtube/v3/playlistItems?part=snippet', {
            method: 'POST',
            headers: { 'Authorization': 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
            body: JSON.stringify({ snippet: { playlistId: newPlId, resourceId: { kind: 'youtube#video', videoId: vid } } })
          });
          if (iRes.ok) added += 1;
        } catch (e) {}
      }
      const ytPlUrl = 'https://music.youtube.com/playlist?list=' + encodeURIComponent(newPlId);
      showToast(state.lang === 'he' ? `נוצר ב-YouTube Music עם ${added} שירים!` : `Saved to YouTube Music (${added} songs)!`);
      const stBox = document.getElementById('exportStatusBox');
      if (stBox) {
        stBox.innerHTML = `<div class="px-3.5 py-2.5 rounded-2xl bg-oneblue/15 border border-oneblue/40 text-oneblue text-[12px] font-semibold flex items-center justify-between gap-2">
          <span>✓ ${state.lang === 'he' ? `נוצר ב-YouTube Music (${added} שירים)` : `Created in YouTube Music (${added} songs)`}</span>
          <a href="${ytPlUrl}" target="_blank" rel="noopener noreferrer" class="underline text-white shrink-0">${state.lang === 'he' ? 'פתח' : 'Open'}</a>
        </div>`;
      }
      openExternalUrl(ytPlUrl);
    } catch (e) {
      showToast('YouTube Music export error');
    }
  };

  if (state.ytAccessToken) {
    await doCreate(state.ytAccessToken);
    return;
  }

  const queueFallback = () => {
    const vids = tracks.map(tr => tr.yt).filter(Boolean).slice(0, 50);
    if (!vids.length) { showToast(state.lang === 'he' ? 'אין שירים עם קישור YouTube בפלייליסט' : 'No songs with a YouTube link in this playlist'); return; }
    showToast(state.lang === 'he' ? 'פותח כתור ב-YouTube Music…' : 'Opening as a queue in YouTube Music…');
    openYouTubeMusicQueue(vids);
  };
  try {
    const token = await requestGoogleToken([YT_SCOPE], state.ytClientId);
    state.ytAccessToken = token;
    await doCreate(token);
  } catch (e) {
    // Not signed in (or Google sign-in not set up yet): still open the songs in YouTube Music
    queueFallback();
  }
}

async function analyzeYTPlaylistLink(rawUrl) {
  const input = (rawUrl || '').trim();
  if (!input) {
    showToast(state.lang === 'he' ? 'הדבק קישור לפלייליסט תחילה' : 'Paste a playlist link first');
    return;
  }

  // Check if it's a Spotify playlist link!
  const spMatch = input.match(/open\.spotify\.com\/playlist\/([a-zA-Z0-9]+)/);
  if (spMatch) {
    const spId = spMatch[1];
    state.ytLinkLoading = true;
    state.ytLinkStatus = state.lang === 'he' ? 'קורא פלייליסט מ-Spotify...' : 'Reading Spotify playlist...';
    render();
    const gWeights = {}, vWeights = {};
    let title = 'Spotify Playlist';
    try {
      const oe = await fetch('https://open.spotify.com/oembed?url=' + encodeURIComponent('https://open.spotify.com/playlist/' + spId));
      if (oe.ok) {
        const oData = await oe.json();
        if (oData && oData.title) {
          title = oData.title;
          inferTasteFromText(oData.title, gWeights, vWeights);
        }
      }
    } catch (e) {}

    const spImportedIds = [];
    const spToken = getValidSpotifyToken();
    if (spToken) {
      try {
        const pRes = await fetch(`https://api.spotify.com/v1/playlists/${encodeURIComponent(spId)}`, {
          headers: { 'Authorization': 'Bearer ' + spToken }
        });
        const pData = await pRes.json();
        if (pData && pData.name) { title = pData.name; inferTasteFromText(title, gWeights, vWeights); }
        // Spotify only returns the songs of playlists you own (or collaborate on) since Feb 2026
        let nextUrl = `https://api.spotify.com/v1/playlists/${encodeURIComponent(spId)}/items?limit=50`;
        const seenSp = new Set(state.ytLiveSongs.map(x => x.id));
        for (let page = 0; page < 15 && nextUrl; page++) {
          const tRes = await fetch(nextUrl, { headers: { 'Authorization': 'Bearer ' + spToken } });
          const tData = await tRes.json();
          if (!Array.isArray(tData?.items)) break;
          tData.items.forEach(it => {
            const tr = it.item || it.track;
            if (!tr || !tr.id) return;
            const tTitle = tr.name || 'Track';
            const tArtist = (tr.artists || []).map(a => a.name).join(', ') || 'Spotify';
            const tYear = Number((tr.album?.release_date || '2024').slice(0, 4)) || 2024;
            inferTasteFromText(tTitle + ' ' + tArtist, gWeights, vWeights);
            const sid = 'sp_' + tr.id;
            spImportedIds.push(sid);
            if (!seenSp.has(sid)) {
              seenSp.add(sid);
              state.ytLiveSongs.push({ id: sid, t: tTitle, a: tArtist, y: tYear, g: 'Pop', v: ['chill'], yt: '', spUri: tr.uri, dur: 'SP' });
            }
          });
          state.ytLinkStatus = state.lang === 'he' ? `נטענו ${spImportedIds.length} שירים מ-Spotify...` : `Loaded ${spImportedIds.length} Spotify tracks...`;
          render();
          nextUrl = tData.next || null;
        }
      } catch (e) {}
    }
    // Fallback: if not yet authorized with Spotify, match via YouTube search
    if (spImportedIds.length === 0 && state.ytApiKey && state.ytApiKey.trim()) {
      try {
        const sRes = await fetch('https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoCategoryId=10&maxResults=15&q=' + encodeURIComponent(title + ' music') + '&key=' + encodeURIComponent(state.ytApiKey.trim()));
        const sData = await sRes.json();
        if (Array.isArray(sData?.items)) {
          sData.items.forEach(it => {
            const vid = it.id?.videoId;
            if (!vid) return;
            const sn = it.snippet || {};
            const sid = 'yt_' + vid;
            const tTitle = sn.title || 'Track';
            const tArtist = (sn.channelTitle || 'Spotify Match').replace(/ - Topic$/i, '');
            inferTasteFromText(tTitle + ' ' + tArtist, gWeights, vWeights);
            spImportedIds.push(sid);
            if (!state.ytLiveSongs.some(x => x.id === sid)) {
              state.ytLiveSongs.push({ id: sid, t: tTitle, a: tArtist, y: Number((sn.publishedAt || '2024').slice(0, 4)) || 2024, g: 'Pop', v: ['chill'], yt: vid, dur: 'YT' });
            }
          });
        }
      } catch (e) {}
    }

    if (Object.keys(gWeights).length === 0) gWeights['Pop'] = 2;
    if (Object.keys(vWeights).length === 0) vWeights['chill'] = 2;

    const plId = 'pl_sp_' + spId;
    const starter = spImportedIds.length ? spImportedIds : SONGS.slice(0, 8).map(x => x.id);
    let existing = state.playlists.find(p => p.id === plId);
    if (!existing) {
      existing = { id: plId, name: title + ' (Spotify)', songIds: starter, sourceUrl: input };
      state.playlists.unshift(existing);
    }
    state.activePlaylistId = plId;
    state.ytLinkProfile = { id: spId, title, scannedTracks: existing.songIds.length, videoIds: new Set(), gWeights, vWeights, avgYear: 2020 };
    state.ytLinkLoading = false;
    state.ytLinkStatus = state.lang === 'he'
      ? `יובא מ-Spotify: "${title}" (${existing.songIds.length} שירים + המלצות למטה). לטעינת רשימה מלאה מ-Spotify אפשר גם להדביק את השירים בתיבת ההדבקה למטה.`
      : `Imported Spotify playlist "${title}" (${existing.songIds.length} matched tracks + recommendations below). You can also bulk-paste your exact Spotify tracklist below.`;
    persistState();
    render();
    return;
  }

  const m = input.match(/[?&]list=([a-zA-Z0-9_-]+)/);
  const listId = m ? m[1] : (/^(PL|RD|OLAK|LL|UU)[a-zA-Z0-9_-]{8,}$/.test(input) ? input : null);
  if (!listId) {
    showToast(state.lang === 'he' ? 'הדבק קישור פלייליסט תקין מ-YouTube Music או Spotify' : 'Paste a valid YouTube Music or Spotify playlist URL');
    return;
  }

  state.ytLinkLoading = true;
  render();

  const gWeights = {};
  const vWeights = {};
  const videoIds = new Set();
  let title = 'YT Music Playlist';
  let yearSum = 0;
  let yearCount = 0;
  let scannedTracks = 0;

  const importedRealIds = [];
  // 1) If user provided a free read-only YouTube Data API v3 key, load ALL tracks (paginated up to 200) directly!
  if (state.ytApiKey && state.ytApiKey.trim()) {
    const keyParam = '&key=' + encodeURIComponent(state.ytApiKey.trim());
    try {
      const pRes = await fetch('https://www.googleapis.com/youtube/v3/playlists?part=snippet&id=' + encodeURIComponent(listId) + keyParam);
      const pData = await pRes.json();
      if (pData?.items?.[0]?.snippet?.title) {
        title = pData.items[0].snippet.title;
        inferTasteFromText(title + ' ' + (pData.items[0].snippet.description || ''), gWeights, vWeights);
      }
      let pageToken = '';
      const seenLive = new Set(state.ytLiveSongs.map(x => x.id));
      for (let page = 0; page < 60; page++) {
        const url = 'https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId=' + encodeURIComponent(listId) + keyParam + (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : '');
        const iRes = await fetch(url);
        const iData = await iRes.json();
        if (iData?.error) {
          state.ytLinkStatus = 'YouTube API error: ' + (iData.error.message || iData.error.code);
          break;
        }
        if (!Array.isArray(iData?.items)) break;
        iData.items.forEach(it => {
          const sn = it.snippet || {};
          const vid = sn.resourceId?.videoId;
          if (!vid) return;
          videoIds.add(vid);
          const tTitle = sn.title || 'Track';
          const tArtist = (sn.videoOwnerChannelTitle || sn.channelTitle || 'YouTube Music').replace(/ - Topic$/i, '');
          const tYear = Number((sn.publishedAt || '2024').slice(0, 4)) || 2024;
          inferTasteFromText(tTitle + ' ' + tArtist, gWeights, vWeights);
          if (tYear >= 1950 && tYear <= 2026) { yearSum += tYear; yearCount += 1; }
          const sid = 'yt_' + vid;
          importedRealIds.push(sid);
          if (!seenLive.has(sid)) {
            seenLive.add(sid);
            state.ytLiveSongs.push({ id: sid, t: tTitle, a: tArtist, y: tYear, g: 'Pop', v: ['chill'], yt: vid, dur: 'YT' });
          }
        });
        scannedTracks = importedRealIds.length;
        state.ytLinkStatus = state.lang === 'he' ? `נטענו ${scannedTracks} שירים...` : `Loaded ${scannedTracks} tracks...`;
        render();
        if (!iData.nextPageToken) break;
        pageToken = iData.nextPageToken;
      }
    } catch (e) {}
  }

  // 2) Public fallback via YouTube oEmbed (CORS-enabled, no login needed) to read the real playlist title
  if (scannedTracks === 0) {
    try {
      const oeUrl = 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/playlist?list=' + listId);
      const oRes = await fetch(oeUrl);
      if (oRes.ok) {
        const oData = await oRes.json();
        if (oData && oData.title) {
          title = oData.title;
          inferTasteFromText(oData.title + ' ' + (oData.author_name || ''), gWeights, vWeights);
        }
      }
    } catch (e) {}
  }

  // Also infer any era keyword from title (e.g. 90s, 2000s, 80s)
  const decMatch = title.match(/(19[6-9]0|20[0-2]0|80s|90s|70s)/i);
  let avgYear = yearCount ? Math.round(yearSum / yearCount) : 2016;
  if (!yearCount && decMatch) {
    const dStr = decMatch[1].toLowerCase();
    if (dStr.startsWith('70')) avgYear = 1975;
    else if (dStr.startsWith('80')) avgYear = 1985;
    else if (dStr.startsWith('90')) avgYear = 1995;
    else avgYear = Number(dStr.slice(0, 4)) + 5;
  }

  // If no specific keywords matched, seed balanced popular taste based on listId hash
  if (Object.keys(gWeights).length === 0) {
    let h = 0;
    for (let i = 0; i < listId.length; i++) h = (h * 31 + listId.charCodeAt(i)) % 997;
    gWeights[SONG_GENRES[h % SONG_GENRES.length]] = 2;
    gWeights[SONG_GENRES[(h + 3) % SONG_GENRES.length]] = 1;
    vWeights[SONG_VIBES[h % SONG_VIBES.length]] = 2;
  }

  // Build a real in-app playlist from the link and populate it with matched songs!
  const topGenreList = Object.entries(gWeights).sort((a, b) => b[1] - a[1]).map(x => x[0]);
  const topVibeList = Object.entries(vWeights).sort((a, b) => b[1] - a[1]).map(x => x[0]);
  const matchedStarter = SONGS.map(song => {
    let sc = 0;
    if (topGenreList.includes(song.g)) sc += 30;
    if (song.v.some(v => topVibeList.includes(v))) sc += 20;
    if (Math.abs(song.y - avgYear) <= 10) sc += 10;
    return { song, sc };
  }).sort((a, b) => b.sc - a.sc).slice(0, 6).map(x => x.song.id);

  // Create or update the imported playlist inside the app
  const plId = 'pl_link_' + listId;
  let existing = state.playlists.find(p => p.id === plId);
  if (!existing) {
    const finalSongs = importedRealIds.length ? importedRealIds : matchedStarter;
    existing = { id: plId, name: title, songIds: finalSongs, sourceUrl: input };
    state.playlists.unshift(existing);
  } else {
    existing.name = title;
    (importedRealIds.length ? importedRealIds : matchedStarter).forEach(sid => { if (!existing.songIds.includes(sid)) existing.songIds.push(sid); });
  }
  state.activePlaylistId = plId;
  persistState();

  state.ytLinkProfile = {
    id: listId,
    title,
    scannedTracks: existing.songIds.length,
    videoIds,
    gWeights,
    vWeights,
    avgYear
  };
  state.ytLinkLoading = false;
  state.playlistTracksLimit = 50;
  if (importedRealIds.length > 0) {
    state.ytLinkStatus = state.lang === 'he'
      ? `נטענו ${importedRealIds.length} שירים אמיתיים מהפלייליסט!`
      : `Loaded all ${importedRealIds.length} real tracks from your playlist!`;
  } else if (!state.ytApiKey.trim()) {
    state.ytLinkStatus = state.lang === 'he'
      ? 'ללא YouTube API Key יוטיוב חוסם קריאת שירים — נטענו 6 שירי פתיחה לפי שם הפלייליסט. הזן API Key חינמי למטה כדי לטעון את כל 1,000+ השירים.'
      : 'Without a YouTube API Key, YouTube blocks reading tracks — loaded 6 genre-matched starter songs. Paste a free API Key below to load all 1,000+ real tracks.';
  }
  state.recSeed += 1;
  showToast(state.lang === 'he'
    ? `"${title}": ${existing.songIds.length} שירים`
    : `"${title}": ${existing.songIds.length} tracks loaded`);
  render();
}

function getPlaylistTasteRecommendations(pl) {
  const pool = getAllSongsPool();
  let gWeights = {}, vWeights = {}, aWeights = {};
  let avgYear = 2016;
  let excludeYtIds = new Set();

  if (state.ytLinkProfile) {
    gWeights = { ...state.ytLinkProfile.gWeights };
    vWeights = { ...state.ytLinkProfile.vWeights };
    avgYear = state.ytLinkProfile.avgYear || 2016;
    excludeYtIds = state.ytLinkProfile.videoIds || new Set();
  } else {
    const tracks = pl.songIds.map(id => pool.find(s => s.id === id)).filter(Boolean);
    if (!tracks.length) return { dna: [], recs: [] };
    let yearSum = 0;
    tracks.forEach(tr => {
      gWeights[tr.g] = (gWeights[tr.g] || 0) + 1;
      aWeights[tr.a] = (aWeights[tr.a] || 0) + 1;
      yearSum += tr.y;
      tr.v.forEach(v => { vWeights[v] = (vWeights[v] || 0) + 1; });
    });
    avgYear = Math.round(yearSum / tracks.length);
  }

  const topGenres = Object.entries(gWeights).sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => x[0]);
  const topVibes = Object.entries(vWeights).sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => x[0]);
  const decadeLabel = Math.floor(avgYear / 10) * 10 + 's';
  const dna = [...topGenres.map(tSongGenre), ...topVibes.map(tVibe), decadeLabel];

  const candidates = pool.filter(s => !isSongInPlaylist(pl, s) && (!s.yt || !excludeYtIds.has(s.yt)));
  const scored = candidates.map((s, idx) => {
    let score = 48;
    if (gWeights[s.g]) score += 26;
    if (aWeights[s.a]) score += 14;
    const vibeHits = s.v.filter(v => vWeights[v]).length;
    score += Math.min(20, vibeHits * 11);
    const yDiff = Math.abs(s.y - avgYear);
    if (yDiff <= 6) score += 10;
    else if (yDiff <= 14) score += 5;
    // Deterministic rotation when user clicks Refresh
    const jitter = ((idx * 17 + state.recSeed * 31) % 11);
    const pct = Math.min(99, Math.max(70, Math.round(score)));
    return { song: s, sortScore: score + jitter * 0.8, pct };
  }).sort((a, b) => b.sortScore - a.sortScore);

  return { dna, recs: scored.slice(0, 5) };
}
