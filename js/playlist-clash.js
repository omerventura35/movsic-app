// ======================== LIVE MULTI-PHONE PLAYLIST CLASH (2-6 PHONES + LOCAL COMPARE) ========================
let clashPeer = null;
let clashHostConns = {};
let clashGuestConn = null;
const clashState = {
  mode: 'live', // 'live' (2-6 phones) | 'local' (2 playlists on 1 phone)
  isHost: false,
  roomPin: '',
  status: '',
  myName: 'Player 1',
  participants: [], // [{ id, name, plName, tracks: [{t,a,y,yt}] }]
  joinPin: ''
};

function cleanupClashRoom() {
  try { if (clashGuestConn) clashGuestConn.close(); } catch (e) {}
  Object.values(clashHostConns).forEach(c => { try { c.close(); } catch (e) {} });
  try { if (clashPeer) clashPeer.destroy(); } catch (e) {}
  clashPeer = null; clashHostConns = {}; clashGuestConn = null;
}

async function fetchTracksForClashInput(rawOrPlId) {
  const val = (rawOrPlId || '').trim();
  const localPl = state.playlists.find(p => p.id === val);
  const pool = getAllSongsPool();
  if (localPl) {
    return {
      name: localPl.name,
      tracks: localPl.songIds.map(id => pool.find(x => x.id === id)).filter(Boolean).slice(0, 600).map(x => ({ id: x.id, t: x.t, a: x.a, y: x.y, yt: x.yt || '' }))
    };
  }
  const m = val.match(/[?&]list=([a-zA-Z0-9_-]+)/);
  const listId = m ? m[1] : (/^(PL|RD|OLAK|LL|UU)[a-zA-Z0-9_-]{8,}$/.test(val) ? val : null);
  if (!listId) return null;

  let name = 'YT Playlist';
  const tracks = [];
  if (state.ytApiKey && state.ytApiKey.trim()) {
    const keyParam = '&key=' + encodeURIComponent(state.ytApiKey.trim());
    try {
      const pRes = await fetch('https://www.googleapis.com/youtube/v3/playlists?part=snippet&id=' + encodeURIComponent(listId) + keyParam);
      const pData = await pRes.json();
      if (pData?.items?.[0]?.snippet?.title) name = pData.items[0].snippet.title;
      let pageToken = '';
      for (let page = 0; page < 12; page++) {
        const url = 'https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId=' + encodeURIComponent(listId) + keyParam + (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : '');
        const iRes = await fetch(url);
        const iData = await iRes.json();
        if (!Array.isArray(iData?.items)) break;
        iData.items.forEach(it => {
          const sn = it.snippet || {};
          const vid = sn.resourceId?.videoId;
          if (!vid) return;
          const tTitle = sn.title || 'Track';
          const tArtist = (sn.videoOwnerChannelTitle || sn.channelTitle || 'YouTube').replace(/ - Topic$/i, '');
          const tYear = Number((sn.publishedAt || '2024').slice(0, 4)) || 2024;
          tracks.push({ id: 'yt_' + vid, t: tTitle, a: tArtist, y: tYear, yt: vid });
        });
        if (!iData.nextPageToken) break;
        pageToken = iData.nextPageToken;
      }
    } catch (e) {}
  }
  return { name, tracks };
}

function computeGroupClashHTML(participants) {
  if (!participants || participants.length < 2) {
    return `<div class="text-center text-[12px] text-onesub py-3">${state.lang === 'he' ? 'ממתין לפחות לעוד חבר אחד שיצטרף עם הקוד...' : 'Waiting for at least 1 friend to join with the 4-digit code...'}</div>`;
  }
  const norm = x => (x || '').toLowerCase().replace(/[^a-z0-9\u0590-\u05ff]/g, '');
  const artistUsers = {}; // lowArtist -> { name, users: Set, count }
  const songUsers = {};   // key -> { track, users: Set }

  participants.forEach(p => {
    const seenA = new Set(), seenS = new Set();
    (p.tracks || []).forEach(tr => {
      const aLow = (tr.a || '').trim().toLowerCase();
      if (aLow && aLow !== 'youtube' && aLow !== 'unknown') {
        if (!artistUsers[aLow]) artistUsers[aLow] = { name: tr.a.trim(), users: new Set(), count: 0 };
        artistUsers[aLow].count += 1;
        if (!seenA.has(aLow)) { seenA.add(aLow); artistUsers[aLow].users.add(p.name); }
      }
      const sKey = tr.yt || norm(tr.t);
      if (sKey) {
        if (!songUsers[sKey]) songUsers[sKey] = { track: tr, users: new Set() };
        if (!seenS.has(sKey)) { seenS.add(sKey); songUsers[sKey].users.add(p.name); }
      }
    });
  });

  const commonArtists = Object.values(artistUsers)
    .filter(x => x.users.size >= 2)
    .sort((a, b) => b.users.size - a.users.size || b.count - a.count);
  const sharedSongs = Object.values(songUsers)
    .filter(x => x.users.size >= 2)
    .sort((a, b) => b.users.size - a.users.size);

  const minTracks = Math.max(1, Math.min(...participants.map(p => (p.tracks || []).length || 1)));
  const songPct = Math.round((sharedSongs.length / minTracks) * 100);
  const artPct = Math.min(100, commonArtists.length * 10);
  const compat = Math.min(99, Math.max(18, Math.round(artPct * 0.6 + songPct * 0.4 + (commonArtists.length ? 12 : 0))));

  window._lastClashBlend = { participants, sharedSongs, commonArtists };

  return `
    <div class="space-y-3 pt-2 border-t border-white/[0.08]">
      <div class="bg-onecard2 rounded-[20px] p-4 text-center space-y-1">
        <div class="text-[11px] font-bold uppercase tracking-wider text-oneblue">${participants.map(p => escapeHtml(p.name)).join(' × ')}</div>
        <div class="text-[36px] font-black text-white leading-none tabular-nums">${compat}%</div>
        <div class="text-[12px] text-onesub">${sharedSongs.length} ${state.lang === 'he' ? 'שירים משותפים' : 'shared songs'} · ${commonArtists.length} ${state.lang === 'he' ? 'אמנים משותפים' : 'common artists'}</div>
      </div>

      ${commonArtists.length ? `
        <div class="bg-onecard2 rounded-[18px] p-3.5 space-y-2">
          <div class="text-[12px] font-bold text-white">${state.lang === 'he' ? 'אמנים משותפים' : 'Common Artists'}</div>
          <div class="flex flex-wrap gap-1.5">
            ${commonArtists.slice(0, 14).map(a => `<span class="px-2.5 py-1 rounded-full bg-onecard text-[11px] font-semibold text-zinc-100" dir="ltr">${escapeHtml(a.name)} <span class="text-oneblue">(${a.users.size}/${participants.length})</span></span>`).join('')}
          </div>
        </div>
      ` : ''}

      ${sharedSongs.length ? `
        <div class="bg-onecard2 rounded-[18px] p-3.5 space-y-1">
          <div class="text-[12px] font-bold text-white">${state.lang === 'he' ? 'שירים משותפים' : 'Shared Songs'}</div>
          ${sharedSongs.slice(0, 10).map(x => `<div class="text-[12px] text-zinc-200 truncate" dir="ltr">• ${escapeHtml(x.track.t)} — <span class="text-onesub">${escapeHtml(x.track.a)}</span></div>`).join('')}
        </div>
      ` : ''}

      <button type="button" id="btnCreateGroupBlend" class="one-btn w-full bg-white text-black text-[13px] font-bold">
        ${state.lang === 'he' ? 'צור פלייליסט משותף (Group Blend)' : 'Create Group Blend Playlist'}
      </button>
    </div>
  `;
}

function bindBlendButton() {
  document.getElementById('btnCreateGroupBlend')?.addEventListener('click', () => {
    const data = window._lastClashBlend;
    if (!data) return;
    const blendTracks = data.sharedSongs.map(x => x.track);
    const commonSet = new Set(data.commonArtists.map(a => a.name.toLowerCase()));
    data.participants.forEach(p => {
      (p.tracks || []).forEach(tr => {
        if (blendTracks.length >= 45) return;
        if (commonSet.has((tr.a || '').toLowerCase()) && !blendTracks.some(x => x.id === tr.id)) blendTracks.push(tr);
      });
    });
    if (blendTracks.length < 12) {
      data.participants.forEach(p => {
        (p.tracks || []).slice(0, 6).forEach(tr => {
          if (!blendTracks.some(x => x.id === tr.id)) blendTracks.push(tr);
        });
      });
    }
    blendTracks.forEach(tr => {
      if (!getAllSongsPool().some(x => x.id === tr.id)) {
        state.ytLiveSongs.push({ id: tr.id || ('bl_' + Date.now() + Math.random()), t: tr.t, a: tr.a, y: tr.y || 2024, g: 'Pop', v: ['chill'], yt: tr.yt || '', dur: 'YT' });
      }
    });
    const bid = 'pl_blend_' + Date.now();
    const title = data.participants.map(p => p.name).slice(0, 3).join(' × ') + ' Blend';
    state.playlists.unshift({ id: bid, name: title, songIds: blendTracks.map(x => x.id) });
    state.activePlaylistId = bid;
    persistState();
    cleanupClashRoom();
    closeModal();
    render();
    showToast(state.lang === 'he' ? `נוצר הפלייליסט "${title}"!` : `Created "${title}"!`);
  });
}

function openPlaylistClashModal() {
  const plOpts = state.playlists.map(p => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} (${p.songIds.length})</option>`).join('');

  function drawClashModal() {
    const cs = clashState;
    const inRoom = Boolean(cs.roomPin && cs.mode === 'live');
    openModal(`
      <div class="p-5 space-y-4">
        <div class="w-10 h-1 rounded-full bg-zinc-700 mx-auto sm:hidden"></div>
        <div class="flex items-center justify-between">
          <h3 class="text-[19px] font-bold text-white flex items-center gap-2">
            <i data-lucide="swords" class="w-5 h-5 text-oneblue"></i>
            <span>${state.lang === 'he' ? 'Playlist Clash' : 'Playlist Clash'}</span>
          </h3>
          <button type="button" id="mClose" class="w-9 h-9 rounded-full bg-onecard2 text-zinc-300 flex items-center justify-center"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>

        <div class="bg-onecard2 rounded-full p-1 grid grid-cols-2 gap-1">
          <button type="button" data-clash-mode="live" class="h-9 rounded-full text-[12px] font-semibold transition ${cs.mode === 'live' ? 'bg-oneblue text-white' : 'text-onesub'}">${state.lang === 'he' ? 'חדר חי (2–6 טלפונים)' : 'Live Room (2–6)'}</button>
          <button type="button" data-clash-mode="local" class="h-9 rounded-full text-[12px] font-semibold transition ${cs.mode === 'local' ? 'bg-oneblue text-white' : 'text-onesub'}">${state.lang === 'he' ? 'השוואה בטלפון אחד' : 'Compare Locally'}</button>
        </div>

        ${cs.mode === 'live' ? (
          !inRoom ? `
            <div class="space-y-3">
              <input id="clashMyName" type="text" value="${escapeHtml(cs.myName)}" placeholder="${t('groupYourName')}" class="w-full h-11 bg-onecard2 rounded-full px-4 text-[13px] text-white outline-none" />
              <div>
                <label class="block text-[11px] font-semibold text-onesub mb-1">${state.lang === 'he' ? 'הפלייליסט שלך (מהאפליקציה או קישור YT Music)' : 'Your Playlist (in-app or YT Music link)'}</label>
                <select id="clashMyPlSelect" class="w-full h-10 bg-onecard2 rounded-full px-3.5 text-[12px] text-white outline-none mb-1.5">${plOpts}</select>
                <input id="clashMyPlUrl" type="url" placeholder="Optional YT Music playlist link..." class="w-full h-10 bg-onecard2 rounded-full px-4 text-[12px] text-white placeholder-onesub outline-none" dir="ltr" />
              </div>
              <button type="button" id="btnHostClash" class="one-btn w-full bg-oneblue text-white text-[14px] font-bold">${state.lang === 'he' ? 'פתח חדר Clash' : 'Host Clash Room'}</button>

              <div class="pt-3 border-t border-white/[0.08] space-y-2.5">
                <div class="text-[13px] font-bold text-white">${state.lang === 'he' ? 'הצטרף לחדר Clash של חבר' : 'Join a Friend’s Clash Room'}</div>
                <input id="clashJoinPin" type="text" maxlength="6" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${escapeHtml(cs.joinPin)}" placeholder="e.g. K7M2QX" class="w-full h-11 bg-onecard2 rounded-full px-4 text-[16px] font-mono tracking-widest text-center text-white placeholder-onesub outline-none" dir="ltr" />
                <button type="button" id="btnJoinClash" class="one-btn w-full bg-white text-black text-[13px] font-bold">${state.lang === 'he' ? 'הצטרף והשווה' : 'Join & Clash'}</button>
              </div>
            </div>
          ` : `
            <div class="space-y-3.5">
              <div class="bg-onecard2 rounded-[20px] p-4 text-center space-y-1">
                <div class="text-[11px] text-onesub">${state.lang === 'he' ? 'קוד חדר Playlist Clash' : 'Playlist Clash Room Code'}</div>
                <div class="text-[34px] font-black tracking-[0.25em] text-white font-mono select-all" dir="ltr">${escapeHtml(cs.roomPin)}</div>
                <div class="text-[12px] text-oneblue font-medium">${escapeHtml(cs.status)}</div>
              </div>
              <div class="flex flex-wrap gap-1.5">
                ${cs.participants.map((p, i) => `<span class="px-3 py-1 rounded-full ${i === 0 ? 'bg-oneblue text-white' : 'bg-onecard2 text-zinc-100'} text-[11px] font-semibold">✓ ${escapeHtml(p.name)} (${p.tracks.length})</span>`).join('')}
              </div>
              ${cs.isHost ? `
                <button type="button" id="btnClashQuickShare" class="one-pill w-full bg-onecard2 text-white text-[12px] font-semibold flex items-center justify-center gap-1.5">
                  <i data-lucide="share-2" class="w-3.5 h-3.5 text-oneblue"></i>
                  <span>${state.lang === 'he' ? 'שלח קוד ב-Quick Share / וואטסאפ' : 'Send Code via Quick Share'}</span>
                </button>
              ` : ''}
              <div id="clashLiveResults">${computeGroupClashHTML(cs.participants)}</div>
              <button type="button" id="btnLeaveClash" class="one-pill w-full bg-onecard2 text-onesub text-[12px] font-semibold">${state.lang === 'he' ? 'סגור חדר' : 'Leave Room'}</button>
            </div>
          `
        ) : `
          <div class="space-y-3">
            <div>
              <label class="block text-[11px] font-semibold text-onesub mb-1">${state.lang === 'he' ? 'פלייליסט 1' : 'Playlist 1'}</label>
              <select id="clashPl1Select" class="w-full h-10 bg-onecard2 rounded-full px-3.5 text-[12px] text-white outline-none mb-1.5">${plOpts}</select>
              <input id="clashPl1Url" type="url" placeholder="Or paste YT Music link..." class="w-full h-10 bg-onecard2 rounded-full px-4 text-[12px] text-white placeholder-onesub outline-none" dir="ltr" />
            </div>
            <div>
              <label class="block text-[11px] font-semibold text-onesub mb-1">${state.lang === 'he' ? 'פלייליסט 2' : 'Playlist 2'}</label>
              <select id="clashPl2Select" class="w-full h-10 bg-onecard2 rounded-full px-3.5 text-[12px] text-white outline-none mb-1.5">${plOpts}</select>
              <input id="clashPl2Url" type="url" placeholder="Or paste friend's YT Music link..." class="w-full h-10 bg-onecard2 rounded-full px-4 text-[12px] text-white placeholder-onesub outline-none" dir="ltr" />
            </div>
            <button type="button" id="btnRunLocalClash" class="one-btn w-full bg-oneblue text-white text-[14px] font-bold">${state.lang === 'he' ? 'השווה פלייליסטים' : 'Clash Playlists'}</button>
            <div id="clashResultBox"></div>
          </div>
        `}
      </div>
    `);

    document.getElementById('mClose')?.addEventListener('click', () => { cleanupClashRoom(); clashState.roomPin = ''; closeModal(); });
    document.querySelectorAll('[data-clash-mode]').forEach(b => b.addEventListener('click', () => {
      cleanupClashRoom(); clashState.roomPin = ''; clashState.mode = b.dataset.clashMode; drawClashModal();
    }));
    document.getElementById('clashMyName')?.addEventListener('input', e => { clashState.myName = e.target.value; });
    document.getElementById('clashJoinPin')?.addEventListener('input', e => { clashState.joinPin = e.target.value; });

    document.getElementById('btnHostClash')?.addEventListener('click', async () => {
      const src = document.getElementById('clashMyPlUrl').value.trim() || document.getElementById('clashMyPlSelect').value;
      const plData = await fetchTracksForClashInput(src);
      if (!plData || !plData.tracks.length) { showToast('Select a playlist with songs first'); return; }
      cleanupClashRoom();
      const pin = generateRoomCode();
      clashState.roomPin = pin;
      clashState.isHost = true;
      clashState.participants = [{ id: 'HOST', name: (clashState.myName || 'Host').trim(), plName: plData.name, tracks: plData.tracks }];
      clashState.status = state.lang === 'he' ? 'החדר פתוח! שלח את הקוד לחברים (עד 6).' : 'Room live! Share the code (up to 6 phones).';
      drawClashModal();

      if (typeof Peer === 'undefined') { clashState.status = 'Offline'; drawClashModal(); return; }
      try {
        clashPeer = new Peer(CLASH_PEER_PREFIX + pin);
        clashPeer.on('connection', (conn) => {
          if (clashState.participants.length >= 6) { try { conn.close(); } catch (e) {} return; }
          clashHostConns[conn.peer] = conn;
          conn.on('data', (d) => {
            if (d && d.type === 'CLASH_JOIN') {
              clashState.participants = clashState.participants.filter(x => x.id !== conn.peer);
              clashState.participants.push({ id: conn.peer, name: d.name || 'Friend', plName: d.plName || 'Playlist', tracks: d.tracks || [] });
              Object.values(clashHostConns).forEach(c => { try { if (c.open) c.send({ type: 'CLASH_SYNC', participants: clashState.participants }); } catch (e) {} });
              drawClashModal();
            }
          });
        });
      } catch (e) {}
    });

    document.getElementById('btnJoinClash')?.addEventListener('click', async () => {
      const pin = normalizeRoomCode(clashState.joinPin);
      if (pin.length !== ROOM_CODE_LEN) { showToast(`Enter the ${ROOM_CODE_LEN}-character room code`); return; }
      const src = document.getElementById('clashMyPlUrl').value.trim() || document.getElementById('clashMyPlSelect').value;
      const plData = await fetchTracksForClashInput(src);
      if (!plData || !plData.tracks.length) { showToast('Select a playlist with songs first'); return; }
      cleanupClashRoom();
      clashState.roomPin = pin;
      clashState.isHost = false;
      clashState.participants = [{ id: 'ME', name: (clashState.myName || 'Friend').trim(), plName: plData.name, tracks: plData.tracks }];
      clashState.status = state.lang === 'he' ? `מתחבר לחדר ${pin}...` : `Connecting to ${pin}...`;
      drawClashModal();

      if (typeof Peer === 'undefined') { clashState.status = 'Offline'; drawClashModal(); return; }
      try {
        clashPeer = new Peer();
        clashPeer.on('open', () => {
          clashGuestConn = clashPeer.connect(CLASH_PEER_PREFIX + pin, { reliable: true });
          clashGuestConn.on('open', () => {
            clashState.status = state.lang === 'he' ? 'מחובר! משווה פלייליסטים...' : 'Connected! Clashing playlists...';
            clashGuestConn.send({ type: 'CLASH_JOIN', name: (clashState.myName || 'Friend').trim(), plName: plData.name, tracks: plData.tracks });
            drawClashModal();
          });
          clashGuestConn.on('data', (d) => {
            if (d && d.type === 'CLASH_SYNC' && Array.isArray(d.participants)) {
              clashState.participants = d.participants;
              clashState.status = state.lang === 'he' ? `מחובר (${d.participants.length} טלפונים)` : `Synced (${d.participants.length} phones)`;
              drawClashModal();
            }
          });
        });
      } catch (e) {}
    });

    document.getElementById('btnClashQuickShare')?.addEventListener('click', () => {
      const msg = state.lang === 'he'
        ? `בוא ל-Playlist Clash ב-Movsic! פתח YT Music ← Playlist Clash והזן קוד: ${clashState.roomPin}`
        : `Join my Movsic Playlist Clash! Open YT Music → Playlist Clash and enter code: ${clashState.roomPin}`;
      nativeQuickShare('Movsic Playlist Clash', msg, t('groupRoomCopied'));
    });

    document.getElementById('btnLeaveClash')?.addEventListener('click', () => {
      cleanupClashRoom(); clashState.roomPin = ''; clashState.participants = []; drawClashModal();
    });

    const sel2 = document.getElementById('clashPl2Select');
    if (sel2 && state.playlists.length > 1) sel2.selectedIndex = 1;
    document.getElementById('btnRunLocalClash')?.addEventListener('click', async () => {
      const box = document.getElementById('clashResultBox');
      box.innerHTML = `<div class="text-center text-[12px] text-oneblue py-3">${state.lang === 'he' ? 'משווה...' : 'Comparing...'}</div>`;
      const s1 = document.getElementById('clashPl1Url').value.trim() || document.getElementById('clashPl1Select').value;
      const s2 = document.getElementById('clashPl2Url').value.trim() || document.getElementById('clashPl2Select').value;
      const [p1, p2] = await Promise.all([fetchTracksForClashInput(s1), fetchTracksForClashInput(s2)]);
      if (!p1 || !p2 || !p1.tracks.length || !p2.tracks.length) {
        box.innerHTML = `<div class="text-center text-[12px] text-red-400 py-3">Could not load tracks for both playlists.</div>`;
        return;
      }
      box.innerHTML = computeGroupClashHTML([
        { id: '1', name: p1.name, tracks: p1.tracks },
        { id: '2', name: p2.name, tracks: p2.tracks }
      ]);
      bindBlendButton();
    });

    bindBlendButton();
  }
  drawClashModal();
}

function openSharePlaylistModal() {
  const pl = getActivePlaylist();
  const pool = getAllSongsPool();
  const tracks = pl.songIds.map(id => pool.find(s => s.id === id)).filter(Boolean);

  const textLines = tracks.map((s, i) => `${i + 1}. ${s.t} — ${s.a} (${s.y}) https://music.youtube.com/watch?v=${s.yt}`);
  const shareText = `🎵 ${pl.name} (Movsic)\n` + (textLines.length ? textLines.join('\n') : '(Empty)');
  const plCode = 'MVPL-' + btoa(unescape(encodeURIComponent(JSON.stringify({ n: pl.name, ids: pl.songIds }))));

  openModal(`
    <div class="p-5 space-y-4">
      <div class="w-10 h-1 rounded-full bg-zinc-700 mx-auto sm:hidden"></div>
      <div class="flex items-center justify-between">
        <h3 class="text-[19px] font-bold text-white">${t('sharePlTitle')}: ${escapeHtml(pl.name)}</h3>
        <button type="button" id="mClose" class="w-9 h-9 rounded-full bg-onecard2 text-zinc-300 flex items-center justify-center"><i data-lucide="x" class="w-4 h-4"></i></button>
      </div>

      <div id="exportStatusBox"></div>
      <div class="space-y-2.5">
        <button type="button" id="btnExportYTPlaylist" class="one-btn w-full bg-[#FF0000] hover:bg-[#DC0000] text-white text-[14px] font-bold flex items-center justify-center gap-2">
          <i data-lucide="play-circle" class="w-4 h-4"></i>
          <span>${state.lang === 'he' ? 'צור פלייליסט חדש ב-YouTube Music' : 'Create New Playlist in YouTube Music'}</span>
        </button>
        <button type="button" id="btnShareCopyText" class="one-btn w-full bg-oneblue text-white text-[14px] font-semibold flex items-center justify-center gap-2">
          <i data-lucide="share-2" class="w-4 h-4"></i>
          <span>${t('shareCopyText')}</span>
        </button>
        <button type="button" id="btnShareCopyCode" class="one-btn w-full bg-onecard2 text-white text-[14px] font-semibold flex items-center justify-center gap-2">
          <i data-lucide="copy" class="w-4 h-4 text-oneblue"></i>
          <span>${t('shareCopyCode')}</span>
        </button>
        <button type="button" id="btnExportSpotify" class="one-btn w-full bg-[#1DB954] hover:bg-[#1aa34a] text-black text-[14px] font-bold flex items-center justify-center gap-2">
          <i data-lucide="music" class="w-4 h-4"></i>
          <span>${state.lang === 'he' ? 'צור פלייליסט חדש ב-Spotify' : 'Create New Playlist in Spotify'}</span>
        </button>
        <button type="button" id="btnDownloadCSV" class="one-btn w-full bg-onecard2 text-zinc-200 text-[13px] font-semibold flex items-center justify-center gap-2">
          <i data-lucide="download" class="w-4 h-4 text-oneblue"></i>
          <span>${state.lang === 'he' ? 'הורד קובץ CSV (לייבוא ב-TuneMyMusic / Soundiiz)' : 'Download CSV (for TuneMyMusic / Soundiiz)'}</span>
        </button>
      </div>

      <div class="pt-3 border-t border-white/[0.08] space-y-2.5">
        <div class="text-[13px] font-bold text-white">${t('importPlTitle')}</div>
        <input id="importPlCodeInput" type="text" placeholder="${t('importPlPlaceholder')}" class="w-full h-11 bg-onecard2 rounded-full px-4 text-[12px] text-white placeholder-onesub outline-none focus:ring-2 focus:ring-oneblue" dir="ltr" />
        <button type="button" id="btnImportPlCode" class="one-btn w-full bg-white text-black text-[13px] font-bold">${t('importPlBtn')}</button>
      </div>
    </div>
  `);

  document.getElementById('mClose').addEventListener('click', closeModal);
  document.getElementById('btnExportYTPlaylist').addEventListener('click', () => {
    if (!tracks.length) { showToast('Playlist is empty'); return; }
    exportPlaylistDirectlyToYTMusic(pl, tracks);
  });
  document.getElementById('btnExportSpotify').addEventListener('click', () => {
    if (!tracks.length) { showToast('Playlist is empty'); return; }
    exportPlaylistDirectlyToSpotify(pl, tracks);
  });
  document.getElementById('btnDownloadCSV').addEventListener('click', () => {
    const rows = [['Title','Artist','Year','Genre','YouTube_URL'], ...tracks.map(tr => [tr.t, tr.a, tr.y, tr.g, tr.yt ? `https://music.youtube.com/watch?v=${tr.yt}` : ''])];
    const csv = rows.map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = (pl.name.replace(/[^a-z0-9]/gi, '_') || 'movsic_playlist') + '.csv'; a.click();
    URL.revokeObjectURL(url);
    showToast(state.lang === 'he' ? 'קובץ CSV הורד!' : 'CSV downloaded!');
  });
  document.getElementById('btnShareCopyText').addEventListener('click', () => {
    if (navigator.share) {
      navigator.share({ title: pl.name, text: shareText }).catch(() => copyText(shareText, t('shareCopiedText')));
    } else {
      copyText(shareText, t('shareCopiedText'));
    }
  });
  document.getElementById('btnShareCopyCode').addEventListener('click', () => {
    copyText(plCode, t('shareCopiedCode'));
  });
  document.getElementById('btnImportPlCode').addEventListener('click', () => {
    const raw = (document.getElementById('importPlCodeInput').value || '').trim();
    if (!raw.startsWith('MVPL-')) {
      showToast(state.lang === 'he' ? 'קוד פלייליסט לא תקין (MVPL-...)' : 'Invalid playlist code (MVPL-...)');
      return;
    }
    try {
      const data = JSON.parse(decodeURIComponent(escape(atob(raw.slice(5)))));
      if (!data || !Array.isArray(data.ids)) throw new Error('bad');
      const id = 'pl_' + Date.now();
      state.playlists.unshift({ id, name: data.n || 'Shared Playlist', songIds: data.ids });
      state.activePlaylistId = id;
      persistState();
      closeModal();
      render();
      showToast(state.lang === 'he' ? `הפלייליסט "${data.n}" יובא בהצלחה!` : `Imported "${data.n}"!`);
    } catch (e) {
      showToast(state.lang === 'he' ? 'לא הצלחנו לקרוא את הקוד' : 'Could not decode playlist code');
    }
  });
}

function renderMusicTab() {
  const pl = getActivePlaylist();
  const deck = getFilteredSongs();
  const currentSong = deck[0] || null;
  const isDup = currentSong ? isSongInPlaylist(pl, currentSong) : false;
  const allPool = getAllSongsPool();
  const plTracks = pl.songIds.map(id => allPool.find(s => s.id === id)).filter(Boolean);

  const eras = [
    { val: '', label: t('allYears') },
    { val: '2020', label: '2020s' },
    { val: '2010', label: '2010s' },
    { val: '2000', label: '2000s' },
    { val: '1990', label: '1990s' },
    { val: '1980', label: '1980s' },
    { val: 'classic', label: '< 1980' }
  ];

  return `
    <section class="space-y-4">
      <div class="pt-2 pb-1 px-1 flex items-end justify-between gap-2">
        <div>
          <h1 class="text-[28px] font-bold tracking-tight text-white leading-tight">${t('musicTitle')}</h1>
          <p class="text-[13px] text-onesub mt-0.5">${t('musicSub')}</p>
        </div>

      </div>

      <!-- Paste Your YT Music Playlist Link for Recommendations -->
      <div class="one-card p-4 space-y-3">
        <div>
          <div class="text-[14px] font-bold text-white flex items-center gap-1.5">
            <i data-lucide="link" class="w-4 h-4 text-oneblue shrink-0"></i>
            <span>${t('pasteLinkTitle')}</span>
          </div>
          <p class="text-[12px] text-onesub mt-0.5">${t('pasteLinkSub')}</p>
        </div>
        <input id="ytLinkInput" type="url" value="${escapeHtml(state.ytLinkInput)}" placeholder="${t('pasteLinkPlaceholder')}" class="w-full h-11 bg-onecard2 rounded-full px-4 text-[13px] text-white placeholder-onesub outline-none focus:ring-2 focus:ring-oneblue" dir="ltr" />
        <div class="flex items-center gap-2">
          <button type="button" id="btnAnalyzeYTLink" class="one-btn flex-1 bg-oneblue hover:bg-oneblueHover text-white text-[13px] font-semibold">
            ${state.ytLinkLoading ? t('pasteLinkAnalyzing') : t('pasteLinkBtn')}
          </button>
          ${state.ytLinkProfile ? `
            <button type="button" id="btnClearYTLink" class="one-btn px-4 bg-onecard2 text-zinc-200 text-[12px] font-semibold">
              ${t('pasteLinkClear')}
            </button>
          ` : ''}
        </div>
        ${state.ytLinkStatus ? `<div class="px-3.5 py-2.5 rounded-2xl bg-onecard2 text-[12px] text-zinc-200 leading-relaxed">${escapeHtml(state.ytLinkStatus)}</div>` : ''}
        <details class="pt-0.5">
          <summary class="text-[12px] font-semibold text-onesub cursor-pointer select-none">${state.lang === 'he' ? 'או הדבק רשימת שירים ידנית (בלי API Key)' : 'Or bulk-paste songs manually (no API key needed)'}</summary>
          <div class="mt-2.5 space-y-2">
            <textarea id="bulkTracksArea" rows="3" placeholder="${state.lang === 'he' ? 'הדבק כאן שירים (שיר - אמן, אחד בכל שורה)...' : 'Paste songs here (Song - Artist, one per line)...'}" class="w-full bg-onecard2 rounded-[18px] p-3 text-[12px] text-white placeholder-onesub outline-none focus:ring-2 focus:ring-oneblue">${escapeHtml(state.bulkTracksText)}</textarea>
            <button type="button" id="btnImportBulkTracks" class="one-pill w-full bg-white text-black text-[12px] font-bold">${state.lang === 'he' ? 'הוסף שירים לפלייליסט' : 'Add Pasted Songs to Playlist'}</button>
          </div>
        </details>
      </div>

      <!-- Playlist Bar -->
      <div class="one-card p-3.5 space-y-2.5">
        <select id="playlistSelect" class="w-full h-11 bg-onecard2 rounded-full px-4 text-[13px] font-semibold text-white outline-none">
          ${state.playlists.map(p => `<option value="${p.id}" ${p.id === pl.id ? 'selected' : ''}>${escapeHtml(p.name)} (${p.songIds.length})</option>`).join('')}
        </select>
        <div class="grid grid-cols-2 gap-2">
          <button type="button" id="btnPlaylistRecap" class="h-10 rounded-full bg-oneblue text-[12px] font-semibold text-white flex items-center justify-center gap-1.5 whitespace-nowrap">
            <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
            <span>${t('plRecapBtn')}</span>
          </button>
          <button type="button" id="btnMatchVibe" class="h-10 rounded-full bg-onecard2 text-[12px] font-semibold text-white whitespace-nowrap">
            ${t('matchVibe')}
          </button>
          <button type="button" id="btnNewPlaylist" class="h-10 rounded-full bg-onecard2 text-[12px] font-semibold text-zinc-200 whitespace-nowrap">
            + ${t('newPlaylist')}
          </button>
          <button type="button" id="btnSharePlaylist" class="h-10 rounded-full bg-onecard2 text-[12px] font-semibold text-zinc-200 flex items-center justify-center gap-1.5 whitespace-nowrap">
            <i data-lucide="share-2" class="w-3.5 h-3.5 text-oneblue"></i>
            <span>${t('sharePlaylist')}</span>
          </button>
        </div>
        <button type="button" id="btnPlaylistClash" class="w-full h-10 rounded-full bg-white text-black text-[12px] font-bold flex items-center justify-center gap-1.5">
          <i data-lucide="swords" class="w-3.5 h-3.5"></i>
          <span>${state.lang === 'he' ? 'Playlist Clash — השווה עם חבר' : 'Playlist Clash (2–6 Phones)'}</span>
        </button>
      </div>

      <!-- Search + Swipeable Era/Genre/Vibe Chips -->
      <div class="space-y-2.5">
        <div class="flex gap-2">
          <div class="relative flex-1">
            <i data-lucide="search" class="w-4 h-4 text-onesub absolute top-1/2 -translate-y-1/2 ${state.lang === 'he' ? 'right-4' : 'left-4'}"></i>
            <input id="musicSearchInput" type="text" value="${escapeHtml(state.musicSearch)}" placeholder="${t('searchSongs')}"
              class="w-full h-12 bg-onecard rounded-full ${state.lang === 'he' ? 'pr-11 pl-4' : 'pl-11 pr-4'} text-[14px] text-white placeholder-onesub outline-none focus:ring-2 focus:ring-oneblue/70" />
          </div>
          ${state.ytAccessToken ? `
            <button type="button" id="btnLiveYTSearch" class="h-12 px-4 rounded-full bg-oneblue text-[13px] font-semibold text-white shrink-0">
              ${t('liveSearchBtn')}
            </button>
          ` : ''}
        </div>

        <div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          ${eras.map(e => `
            <button type="button" data-s-era="${e.val}" class="one-pill px-3.5 text-[12px] font-semibold whitespace-nowrap ${state.musicEra === e.val ? 'bg-white text-black' : 'bg-onecard text-zinc-300'}">${e.label}</button>
          `).join('')}
        </div>

        <div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <button type="button" data-s-genre="" class="one-pill px-3.5 text-[12px] font-semibold whitespace-nowrap ${state.musicGenre === '' ? 'bg-oneblue text-white' : 'bg-onecard text-zinc-300'}">${t('allGenres')}</button>
          ${SONG_GENRES.map(g => `
            <button type="button" data-s-genre="${g}" class="one-pill px-3.5 text-[12px] font-semibold whitespace-nowrap ${state.musicGenre === g ? 'bg-oneblue text-white' : 'bg-onecard text-zinc-300'}">${tSongGenre(g)}</button>
          `).join('')}
        </div>

        <div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          ${SONG_VIBES.map(v => `
            <button type="button" data-music-vibe="${v}" class="one-pill px-3.5 text-[12px] font-semibold whitespace-nowrap ${state.musicVibe === v ? 'bg-white text-black' : 'bg-onecard text-onesub'}">${tVibe(v)}</button>
          `).join('')}
          <button type="button" id="btnClearMusicFilters" class="one-pill px-3.5 text-[12px] font-semibold whitespace-nowrap bg-onecard2 text-zinc-300">${t('clearFilters')}</button>
        </div>
      </div>

      <!-- Song Triage Card -->
      ${currentSong ? `
        <div class="one-card p-5 space-y-4">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="text-[12px] font-semibold text-oneblue">${tSongGenre(currentSong.g)} · ${currentSong.y} · ${currentSong.dur}</div>
              <div class="text-[22px] font-bold text-white leading-tight mt-1" dir="ltr">${escapeHtml(currentSong.t)}</div>
              <div class="text-[15px] text-onesub mt-0.5" dir="ltr">${escapeHtml(currentSong.a)}</div>
            </div>
            <div class="w-12 h-12 rounded-2xl bg-onecard2 flex items-center justify-center shrink-0">
              <i data-lucide="disc-3" class="w-6 h-6 text-zinc-300"></i>
            </div>
          </div>

          <div class="flex flex-wrap gap-1.5">
            ${currentSong.v.map(v => `<span class="px-2.5 py-1 rounded-full bg-onecard2 text-[11px] font-medium text-zinc-300">${tVibe(v)}</span>`).join('')}
          </div>

          ${isDup ? `
            <div class="px-3.5 py-2.5 rounded-2xl bg-amber-500/15 text-amber-300 text-[12px] font-semibold flex items-center gap-2">
              <i data-lucide="alert-circle" class="w-4 h-4 shrink-0"></i>
              <span>${t('alreadyInPlaylist')}</span>
            </div>
          ` : ''}

          <div class="flex items-center gap-2">
            <button type="button" id="btnTogglePreview" class="flex-1 h-10 rounded-full bg-onecard2 text-[13px] font-semibold text-white flex items-center justify-center gap-1.5">
              <i data-lucide="${state.previewOpen ? 'eye-off' : 'headphones'}" class="w-4 h-4 text-oneblue"></i>
              <span>${state.previewOpen ? t('hidePreview') : t('previewTrack')}</span>
            </button>
            <a href="https://music.youtube.com/watch?v=${encodeURIComponent(currentSong.yt)}" target="_blank" rel="noopener noreferrer" class="h-10 px-4 rounded-full bg-onecard2 text-[13px] font-semibold text-zinc-200 flex items-center gap-1.5">
              <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
              <span>${t('openYTMusic')}</span>
            </a>
          </div>

          ${state.previewOpen ? `
            <div class="rounded-[18px] overflow-hidden bg-black aspect-video">
              <iframe class="w-full h-full" src="https://www.youtube.com/embed/${encodeURIComponent(currentSong.yt)}?autoplay=1" title="${escapeHtml(currentSong.t)}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>
            </div>
          ` : ''}

          <div class="grid grid-cols-2 gap-2.5 pt-1">
            <button type="button" id="btnSkipSong" class="one-btn bg-onecard2 text-zinc-200 font-semibold text-[15px]">
              ${t('skipSong')}
            </button>
            <button type="button" id="btnAddSong" class="one-btn ${isDup ? 'bg-amber-600 text-white' : 'bg-oneblue hover:bg-oneblueHover text-white'} font-semibold text-[15px]">
              ${t('addToPlaylist')}
            </button>
          </div>
        </div>
      ` : `
        <div class="one-card p-6 text-center space-y-3">
          <p class="text-[13px] text-onesub">${t('deckEmpty')}</p>
          <button type="button" id="btnResetSkipped" class="one-pill px-5 bg-oneblue text-white text-[13px] font-semibold">
            ${t('resetSkipped')}
          </button>
        </div>
      `}

      <!-- Taste-Based Song Recommendations -->
      ${(() => {
        const { dna, recs } = getPlaylistTasteRecommendations(pl);
        return `
          <div class="one-card overflow-hidden">
            <div class="px-4 py-3.5 border-b border-white/[0.06] flex items-center justify-between gap-2">
              <div class="min-w-0">
                <h3 class="text-[14px] font-bold text-white truncate">${state.ytLinkProfile ? `${t('pasteLinkActive')}: ${escapeHtml(state.ytLinkProfile.title)}` : t('recTitle')}</h3>
                ${dna.length ? `<div class="text-[11px] text-oneblue font-medium truncate mt-0.5">${dna.join(' · ')}</div>` : ''}
              </div>
              ${recs.length ? `
                <button type="button" id="btnRefreshRecs" class="h-8 px-3 rounded-full bg-onecard2 text-[11px] font-semibold text-zinc-200 flex items-center gap-1 shrink-0">
                  <i data-lucide="refresh-cw" class="w-3 h-3"></i>
                  <span>${t('recRefresh')}</span>
                </button>
              ` : ''}
            </div>
            ${recs.length === 0 ? `
              <div class="px-4 py-4 text-[13px] text-onesub">${t('recEmpty')}</div>
            ` : `
              <div class="divide-y divide-white/[0.06]">
                ${recs.map(({ song: rs, pct }) => `
                  <div class="px-4 py-3 flex items-center justify-between gap-2">
                    <div class="min-w-0">
                      <div class="text-[13px] font-semibold text-white truncate" dir="ltr">${escapeHtml(rs.t)}</div>
                      <div class="text-[11px] text-onesub truncate" dir="ltr">${escapeHtml(rs.a)} · ${rs.y} · <span class="text-oneblue font-semibold">${pct}% ${t('recMatch')}</span></div>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                      <a href="https://music.youtube.com/watch?v=${encodeURIComponent(rs.yt)}" target="_blank" rel="noopener noreferrer" class="w-9 h-9 rounded-full bg-onecard2 text-zinc-300 flex items-center justify-center" aria-label="Preview">
                        <i data-lucide="play" class="w-3.5 h-3.5"></i>
                      </a>
                      <button type="button" data-rec-add="${rs.id}" class="h-9 px-3.5 rounded-full bg-oneblue text-white text-[12px] font-semibold">
                        + ${t('addToPlaylist')}
                      </button>
                    </div>
                  </div>
                `).join('')}
              </div>
            `}
          </div>
        `;
      })()}

      <!-- Playlist Track List -->
      <div class="one-card overflow-hidden">
        <div class="px-4 py-3.5 border-b border-white/[0.06] flex items-center justify-between gap-2">
          <h3 class="text-[14px] font-semibold text-white truncate">${t('playlistTracks')}: ${escapeHtml(pl.name)} (${plTracks.length})</h3>
          <button type="button" id="btnAddCustomSong" class="h-8 px-3 rounded-full bg-onecard2 text-[11px] font-semibold text-oneblue shrink-0">+ ${state.lang === 'he' ? 'הוסף שיר' : 'Add song'}</button>
        </div>
        ${plTracks.length === 0 ? `
          <div class="px-4 py-5 text-[13px] text-onesub">${t('emptyPlaylist')}</div>
        ` : `
          <div class="divide-y divide-white/[0.06]">
            ${plTracks.slice(0, state.playlistTracksLimit).map(s => `
              <div class="px-4 py-3 flex items-center justify-between gap-2">
                <div class="min-w-0">
                  <div class="text-[14px] font-medium text-white truncate" dir="ltr">${escapeHtml(s.t)}</div>
                  <div class="text-[12px] text-onesub truncate" dir="ltr">${escapeHtml(s.a)} · ${s.y}</div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <a href="https://music.youtube.com/watch?v=${encodeURIComponent(s.yt)}" target="_blank" rel="noopener noreferrer" class="w-9 h-9 rounded-full bg-onecard2 text-oneblue flex items-center justify-center" aria-label="Play">
                    <i data-lucide="play" class="w-4 h-4"></i>
                  </a>
                  <button type="button" data-remove-song="${s.id}" class="w-9 h-9 rounded-full bg-onecard2 text-onesub hover:text-red-400 flex items-center justify-center" aria-label="Remove">
                    <i data-lucide="trash-2" class="w-4 h-4"></i>
                  </button>
                </div>
              </div>
            `).join('')}
          </div>
          ${plTracks.length > state.playlistTracksLimit ? `
            <div class="p-3 border-t border-white/[0.06]">
              <button type="button" id="btnLoadMorePlTracks" class="one-pill w-full bg-onecard2 text-white text-[12px] font-semibold">
                ${state.lang === 'he' ? `טען עוד שירים (${plTracks.length - state.playlistTracksLimit} נותרו)` : `Show more tracks (${plTracks.length - state.playlistTracksLimit} remaining)`}
              </button>
            </div>
          ` : ''}
        `}
      </div>
    </section>
  `;
}
