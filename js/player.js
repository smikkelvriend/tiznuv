/**
 * player.js — Hybride Smart TV Videospeler voor Tizen 6/7/8
 * Ondersteunt:
 *   1. Samsung Tizen AVPlay API (webapis.avplay) voor hardware 4K/HEVC/EAC3 & Widevine
 *   2. HTML5 <video> met lokaal gebundelde HLS.js (.m3u8) en dash.js (.mpd)
 *
 * OPMERKING WIDEVINE DRM OP TIZENBREW:
 *   In TizenBrew draait de webapp in de Tizen WebEngine (Chromium). Browser-EME
 *   (Widevine L1) is daarin vaak beperkt of uitgeschakeld voor niet-ondertekende apps.
 *   Gebruik op de TV daarom bij voorkeur de modus 'Automatisch' zodat webapis.avplay
 *   wordt gebruikt wanneer beschikbaar.
 */
(function (global) {
  'use strict';

  var videoEl = null;
  var avObjEl = null;
  var hlsInstance = null;
  var dashInstance = null;
  var activeEngine = 'html5'; // 'avplay' | 'hls' | 'dash' | 'html5'
  var osdTimer = null;
  var progressSaveTimer = null;
  var nextEpCountdownTimer = null;
  var nextEpDismissed = false;

  var state = {
    isOpen: false,
    isPlaying: false,
    item: null,
    episode: null,
    streams: [],
    currentStreamIndex: 0,
    subtitles: [],
    activeSubIndex: -1, // -1 = uit
    parsedSubCues: [],
    audioTracks: [],
    activeAudioIndex: 0,
    qualityLevels: [],
    activeQualityIndex: -1, // -1 = auto
    duration: 0,
    currentTime: 0,
    onCloseCallback: null,
    onPlayNextCallback: null
  };

  function el(id) {
    return document.getElementById(id);
  }

  function formatTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    return h > 0 ? (h + ':' + pad(m) + ':' + pad(s)) : (pad(m) + ':' + pad(s));
  }

  // SRT of WebVTT tekst omzetten naar tijdcodes voor TV-ondertiteloverlay
  function parseSubtitleText(rawText) {
    var cues = [];
    var blocks = String(rawText || '').replace(/\r/g, '').split(/\n\n+/);
    blocks.forEach(function (block) {
      var lines = block.trim().split('\n');
      for (var i = 0; i < lines.length; i++) {
        if (lines[i].indexOf('-->') !== -1) {
          var parts = lines[i].split('-->');
          var start = parseTimestamp(parts[0]);
          var end = parseTimestamp(parts[1].trim().split(' ')[0]);
          var text = lines.slice(i + 1).join('\n').replace(/<[^>]+>/g, '');
          if (!isNaN(start) && !isNaN(end) && text) {
            cues.push({ start: start, end: end, text: text });
          }
          break;
        }
      }
    });
    return cues;
  }

  function parseTimestamp(str) {
    var clean = String(str || '').trim().replace(',', '.');
    var parts = clean.split(':');
    if (parts.length === 3) {
      return parseFloat(parts[0]) * 3600 + parseFloat(parts[1]) * 60 + parseFloat(parts[2]);
    }
    if (parts.length === 2) {
      return parseFloat(parts[0]) * 60 + parseFloat(parts[1]);
    }
    return NaN;
  }

  function canUseAvPlay() {
    var settings = global.NuvioStorage.getSettings();
    if (settings.playerEngine === 'html5') return false;
    return !!(global.webapis && global.webapis.avplay);
  }

  function cleanupEngines() {
    if (hlsInstance) {
      try { hlsInstance.destroy(); } catch (e) {}
      hlsInstance = null;
    }
    if (dashInstance) {
      try { dashInstance.reset(); } catch (e) {}
      dashInstance = null;
    }
    if (videoEl) {
      try {
        videoEl.pause();
        videoEl.removeAttribute('src');
        videoEl.load();
      } catch (e) {}
    }
    if (global.webapis && global.webapis.avplay) {
      try {
        global.webapis.avplay.stop();
        global.webapis.avplay.close();
      } catch (e) {}
    }
  }

  function open(options) {
    videoEl = el('html5-player');
    avObjEl = el('av-player');

    state.isOpen = true;
    state.item = options.item;
    state.episode = options.episode || null;
    state.streams = options.streams || [];
    state.currentStreamIndex = options.streamIndex || 0;
    state.onCloseCallback = options.onClose || null;
    state.onPlayNextCallback = options.onPlayNext || null;
    state.activeSubIndex = -1;
    state.parsedSubCues = [];
    state.audioTracks = [];
    state.qualityLevels = [];
    nextEpDismissed = false;

    el('screen-player').classList.remove('is-hidden');
    el('player-error').classList.add('is-hidden');
    el('player-next-ep-card').classList.add('is-hidden');
    el('player-track-drawer').classList.add('is-hidden');
    el('custom-subtitle-overlay').textContent = '';

    var titleText = state.item.name + (state.episode ? (' — S' + state.episode.season + 'E' + state.episode.episode + ': ' + state.episode.title) : '');
    el('osd-title').textContent = titleText;

    // Toon/verberg "Volgende aflevering" knop
    if (options.hasNextEpisode) {
      el('btn-osd-next').classList.remove('is-hidden');
    } else {
      el('btn-osd-next').classList.add('is-hidden');
    }

    // Haal ondertitels op voor deze titel
    var mediaId = state.episode ? state.episode.id : state.item.id;
    global.NuvioAPI.fetchSubtitles(state.item.type, mediaId).then(function (subs) {
      state.subtitles = subs || [];
      autoSelectPreferredSubtitle();
    });

    // Controleer opgeslagen voortgang ("Hervatten vanaf HH:MM:SS")
    var profileId = global.NuvioStorage.getActiveProfileId();
    global.NuvioStorage.getProgress(profileId, state.item.id, state.episode ? state.episode.id : '').then(function (saved) {
      if (saved && saved.position > 15 && (!saved.duration || saved.position < saved.duration * 0.94)) {
        showResumePrompt(saved.position);
      } else {
        startCurrentStream(0);
      }
    });

    startProgressSaver();
  }

  function showResumePrompt(savedPos) {
    var modal = el('player-resume-prompt');
    el('player-resume-desc').textContent = 'Je bent gebleven bij ' + formatTime(savedPos) + '. Wil je hier verder kijken?';
    modal.classList.remove('is-hidden');
    global.NuvioDpad.setFocus(el('btn-resume-yes'));

    el('btn-resume-yes').onclick = function () {
      modal.classList.add('is-hidden');
      startCurrentStream(savedPos);
    };
    el('btn-resume-start').onclick = function () {
      modal.classList.add('is-hidden');
      startCurrentStream(0);
    };
  }

  function startCurrentStream(startAtSec) {
    cleanupEngines();
    el('player-error').classList.add('is-hidden');
    el('player-loading').classList.remove('is-hidden');

    var stream = state.streams[state.currentStreamIndex];
    if (!stream || !stream.url) {
      showError('Geen afspeelbare HTTP/HLS/DASH stream gevonden.', 'Selecteer een geldige HTTP-, HLS- of geconfigureerde Debrid-stream.');
      return;
    }

    var url = stream.url;
    var isHls = /\.m3u8(\?|$)/i.test(url) || (stream.title || '').toLowerCase().indexOf('hls') !== -1;
    var isDash = /\.mpd(\?|$)/i.test(url) || (stream.title || '').toLowerCase().indexOf('dash') !== -1;

    // 1. Probeer Tizen AVPlay op echte Samsung TV indien gewenst
    if (canUseAvPlay() && !isDash) {
      try {
        startAvPlay(url, startAtSec);
        return;
      } catch (e) {
        // Val terug op HTML5 + HLS.js / dash.js
      }
    }

    avObjEl.classList.add('is-hidden');
    videoEl.classList.remove('is-hidden');

    // 2. DASH via dash.js
    if (isDash && typeof global.dashjs !== 'undefined') {
      activeEngine = 'dash';
      el('osd-subtitle').textContent = 'MPEG-DASH (dash.js) · ' + (stream.quality || 'Auto');
      dashInstance = global.dashjs.MediaPlayer().create();
      dashInstance.initialize(videoEl, url, true);

      dashInstance.on(global.dashjs.MediaPlayer.events.STREAM_INITIALIZED, function () {
        el('player-loading').classList.add('is-hidden');
        if (startAtSec > 0) seekTo(startAtSec);
        collectDashTracks();
      });
      dashInstance.on(global.dashjs.MediaPlayer.events.ERROR, function (ev) {
        showError('DASH streamfout', (ev && ev.error && ev.error.message) || 'De DASH-stream reageert niet.');
      });
      bindHtml5VideoEvents(startAtSec);
      showOsd();
      return;
    }

    // 3. HLS via HLS.js
    if (isHls && typeof global.Hls !== 'undefined' && global.Hls.isSupported()) {
      activeEngine = 'hls';
      el('osd-subtitle').textContent = 'HLS (HLS.js) · ' + (stream.quality || 'Auto');
      hlsInstance = new global.Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 60
      });
      hlsInstance.loadSource(url);
      hlsInstance.attachMedia(videoEl);

      hlsInstance.on(global.Hls.Events.MANIFEST_PARSED, function (_evt, data) {
        el('player-loading').classList.add('is-hidden');
        state.qualityLevels = (data && data.levels) ? data.levels.map(function (lvl, idx) {
          return { index: idx, label: (lvl.height ? lvl.height + 'p' : ('Niveau ' + (idx + 1))) + ' (' + Math.round((lvl.bitrate || 0) / 1000) + ' kbps)' };
        }) : [];
        if (startAtSec > 0) seekTo(startAtSec);
        videoEl.play().catch(function () {});
      });

      hlsInstance.on(global.Hls.Events.AUDIO_TRACKS_UPDATED, function (_evt, data) {
        state.audioTracks = (data && data.audioTracks) || [];
      });

      hlsInstance.on(global.Hls.Events.ERROR, function (_evt, data) {
        if (data && data.fatal) {
          if (data.type === global.Hls.ErrorTypes.NETWORK_ERROR) {
            showError('Netwerkfout bij HLS-stream', 'Controleer internet of CORS-instellingen voor deze bron.');
          } else if (data.type === global.Hls.ErrorTypes.MEDIA_ERROR) {
            hlsInstance.recoverMediaError();
          } else {
            showError('HLS afspeelfout', 'Deze stream gebruikt mogelijk een niet-ondersteunde codec.');
          }
        }
      });

      bindHtml5VideoEvents(startAtSec);
      showOsd();
      return;
    }

    // 4. Directe HTML5 / Native HLS (Safari/Tizen)
    activeEngine = 'html5';
    el('osd-subtitle').textContent = 'HTML5 Video · ' + (stream.quality || 'Direct');
    videoEl.src = url;
    bindHtml5VideoEvents(startAtSec);
    videoEl.play().catch(function () {});
    showOsd();
  }

  function startAvPlay(url, startAtSec) {
    activeEngine = 'avplay';
    videoEl.classList.add('is-hidden');
    avObjEl.classList.remove('is-hidden');
    el('osd-subtitle').textContent = 'Samsung Tizen AVPlay Hardware';

    var avplay = global.webapis.avplay;
    avplay.open(url);
    avplay.setDisplayRect(0, 0, 1920, 1080);
    avplay.setListener({
      onbufferingcomplete: function () {
        el('player-loading').classList.add('is-hidden');
      },
      oncurrentplaytime: function (ms) {
        state.currentTime = ms / 1000;
        state.duration = (avplay.getDuration() || 0) / 1000;
        updateTimelineUi();
      },
      onerror: function (err) {
        showError('AVPlay Fout (' + err + ')', 'Schakel in Instellingen eventueel over op HTML5/HLS.js.');
      },
      onstreamcompleted: function () {
        handleStreamEnded();
      }
    });

    avplay.prepareAsync(function () {
      el('player-loading').classList.add('is-hidden');
      if (startAtSec > 0) {
        avplay.seekTo(startAtSec * 1000);
      }
      avplay.play();
      state.isPlaying = true;
      updatePlayPauseButton();
    }, function () {
      throw new Error('AVPlay prepare mislukt');
    });
    showOsd();
  }

  function bindHtml5VideoEvents(startAtSec) {
    videoEl.onloadedmetadata = function () {
      el('player-loading').classList.add('is-hidden');
      if (startAtSec > 0 && activeEngine === 'html5') {
        videoEl.currentTime = startAtSec;
      }
      state.duration = videoEl.duration || 0;
      updateTimelineUi();
    };
    videoEl.ontimeupdate = function () {
      state.currentTime = videoEl.currentTime || 0;
      state.duration = videoEl.duration || 0;
      updateTimelineUi();
      renderCustomSubtitleCue(state.currentTime);
      checkNextEpisodeTrigger();
    };
    videoEl.onplay = function () {
      state.isPlaying = true;
      el('player-loading').classList.add('is-hidden');
      updatePlayPauseButton();
    };
    videoEl.onpause = function () {
      state.isPlaying = false;
      updatePlayPauseButton();
    };
    videoEl.onwaiting = function () {
      el('player-loading').classList.remove('is-hidden');
    };
    videoEl.onplaying = function () {
      el('player-loading').classList.add('is-hidden');
    };
    videoEl.onerror = function () {
      showError('Videobestand kan niet worden geladen', 'Controleer de stream-URL of kies een andere bron.');
    };
    videoEl.onended = handleStreamEnded;
  }

  function collectDashTracks() {
    if (!dashInstance) return;
    try {
      var audio = dashInstance.getTracksFor('audio') || [];
      state.audioTracks = audio.map(function (t, i) {
        return { id: i, name: t.lang || ('Audio ' + (i + 1)), raw: t };
      });
    } catch (e) {}
  }

  function handleStreamEnded() {
    saveCurrentProgress();
    global.NuvioAPI.scrobbleProgress('stop', state.item, 100);
    if (state.onPlayNextCallback && !nextEpDismissed) {
      state.onPlayNextCallback();
    }
  }

  function checkNextEpisodeTrigger() {
    var settings = global.NuvioStorage.getSettings();
    if (!settings.autoNextEpisode || !state.onPlayNextCallback || nextEpDismissed) return;
    if (!state.duration || state.duration < 45) return;
    var remaining = state.duration - state.currentTime;
    if (remaining <= 20 && remaining > 0) {
      showNextEpisodeCard();
    }
  }

  function showNextEpisodeCard() {
    var card = el('player-next-ep-card');
    if (!card.classList.contains('is-hidden')) return;
    card.classList.remove('is-hidden');
    var sec = 12;
    el('next-ep-countdown').textContent = 'Start automatisch over ' + sec + 's';
    global.NuvioDpad.setFocus(el('btn-next-ep-now'));

    if (nextEpCountdownTimer) clearInterval(nextEpCountdownTimer);
    nextEpCountdownTimer = setInterval(function () {
      sec -= 1;
      el('next-ep-countdown').textContent = 'Start automatisch over ' + sec + 's';
      if (sec <= 0) {
        clearInterval(nextEpCountdownTimer);
        card.classList.add('is-hidden');
        if (state.onPlayNextCallback) state.onPlayNextCallback();
      }
    }, 1000);
  }

  function updateTimelineUi() {
    el('osd-time-current').textContent = formatTime(state.currentTime);
    el('osd-time-duration').textContent = formatTime(state.duration);
    var pct = state.duration > 0 ? Math.min(100, (state.currentTime / state.duration) * 100) : 0;
    el('osd-progress-fill').style.width = pct.toFixed(2) + '%';
  }

  function updatePlayPauseButton() {
    el('btn-osd-playpause').textContent = state.isPlaying ? 'Pauzeren' : 'Afspelen';
  }

  function togglePlayPause() {
    if (activeEngine === 'avplay' && global.webapis && global.webapis.avplay) {
      if (state.isPlaying) {
        global.webapis.avplay.pause();
        state.isPlaying = false;
      } else {
        global.webapis.avplay.play();
        state.isPlaying = true;
      }
      updatePlayPauseButton();
    } else if (videoEl) {
      if (videoEl.paused) {
        videoEl.play().catch(function () {});
      } else {
        videoEl.pause();
      }
    }
    showOsd();
  }

  function seekTo(sec) {
    var target = Math.max(0, Math.min(state.duration || 99999, sec));
    if (activeEngine === 'avplay' && global.webapis && global.webapis.avplay) {
      global.webapis.avplay.seekTo(target * 1000);
    } else if (videoEl) {
      videoEl.currentTime = target;
    }
    state.currentTime = target;
    updateTimelineUi();
    showOsd();
  }

  function seekBy(deltaSec) {
    seekTo((state.currentTime || 0) + deltaSec);
  }

  function showOsd() {
    var osd = el('player-osd');
    osd.classList.remove('is-idle');
    if (osdTimer) clearTimeout(osdTimer);
    osdTimer = setTimeout(function () {
      if (state.isPlaying && el('player-track-drawer').classList.contains('is-hidden')) {
        osd.classList.add('is-idle');
      }
    }, 4500);
  }

  function showError(title, msg) {
    el('player-loading').classList.add('is-hidden');
    el('player-error-title').textContent = title;
    el('player-error-msg').textContent = msg;
    el('player-error').classList.remove('is-hidden');
    global.NuvioDpad.setFocus(el('btn-player-switch-stream'));
  }

  function autoSelectPreferredSubtitle() {
    var settings = global.NuvioStorage.getSettings();
    if (settings.subtitleLang === 'off' || !state.subtitles.length) return;
    var matchIdx = state.subtitles.findIndex(function (s) {
      return (s.lang || '').toLowerCase().indexOf(settings.subtitleLang) === 0;
    });
    if (matchIdx !== -1) {
      applySubtitle(matchIdx);
    }
  }

  function applySubtitle(index) {
    state.activeSubIndex = index;
    el('custom-subtitle-overlay').textContent = '';
    if (index < 0 || !state.subtitles[index]) {
      state.parsedSubCues = [];
      return;
    }
    var sub = state.subtitles[index];
    if (sub.cues) {
      state.parsedSubCues = sub.cues;
    } else if (sub.url) {
      fetch(sub.url)
        .then(function (r) { return r.text(); })
        .then(function (txt) {
          state.parsedSubCues = parseSubtitleText(txt);
        })
        .catch(function () {
          state.parsedSubCues = [];
        });
    }
  }

  function renderCustomSubtitleCue(timeSec) {
    var overlay = el('custom-subtitle-overlay');
    if (state.activeSubIndex < 0 || !state.parsedSubCues.length) {
      overlay.textContent = '';
      return;
    }
    var settings = global.NuvioStorage.getSettings();
    overlay.style.fontSize = settings.subtitleSize === 'groot' ? '40px' : (settings.subtitleSize === 'klein' ? '24px' : '32px');
    var cue = state.parsedSubCues.find(function (c) {
      return timeSec >= c.start && timeSec <= c.end;
    });
    overlay.textContent = cue ? cue.text : '';
  }

  function openDrawer(mode) {
    var drawer = el('player-track-drawer');
    var titleEl = el('player-drawer-title');
    var listEl = el('player-drawer-list');
    listEl.innerHTML = '';

    if (mode === 'subtitles') {
      titleEl.textContent = 'Ondertitels kiezen';
      addDrawerOption(listEl, 'Uitgeschakeld', state.activeSubIndex === -1, function () {
        applySubtitle(-1);
        closeDrawer();
      });
      state.subtitles.forEach(function (sub, idx) {
        addDrawerOption(listEl, sub.label || sub.lang || ('Ondertitel ' + (idx + 1)), state.activeSubIndex === idx, function () {
          applySubtitle(idx);
          closeDrawer();
        });
      });
    } else if (mode === 'audio') {
      titleEl.textContent = 'Audiotrack kiezen';
      if (!state.audioTracks.length) {
        addDrawerOption(listEl, 'Standaard audiotrack', true, closeDrawer);
      } else {
        state.audioTracks.forEach(function (trk, idx) {
          addDrawerOption(listEl, trk.name || trk.lang || ('Audio ' + (idx + 1)), state.activeAudioIndex === idx, function () {
            state.activeAudioIndex = idx;
            if (hlsInstance) hlsInstance.audioTrack = idx;
            if (dashInstance && trk.raw) dashInstance.setCurrentTrack(trk.raw);
            closeDrawer();
          });
        });
      }
    } else if (mode === 'quality') {
      titleEl.textContent = 'Kwaliteit & Streambron';
      if (state.qualityLevels.length) {
        addDrawerOption(listEl, 'Automatisch (Adaptief)', state.activeQualityIndex === -1, function () {
          state.activeQualityIndex = -1;
          if (hlsInstance) hlsInstance.currentLevel = -1;
          closeDrawer();
        });
        state.qualityLevels.forEach(function (lvl) {
          addDrawerOption(listEl, lvl.label, state.activeQualityIndex === lvl.index, function () {
            state.activeQualityIndex = lvl.index;
            if (hlsInstance) hlsInstance.currentLevel = lvl.index;
            closeDrawer();
          });
        });
      }
      state.streams.forEach(function (st, idx) {
        if (!st.playable && st.playable !== undefined) return;
        addDrawerOption(listEl, 'Bron: ' + st.name + ' (' + (st.quality || 'Stream') + ')', state.currentStreamIndex === idx, function () {
          var resumePos = state.currentTime;
          state.currentStreamIndex = idx;
          closeDrawer();
          startCurrentStream(resumePos);
        });
      });
    }

    drawer.classList.remove('is-hidden');
    global.NuvioDpad.focusFirstIn('#player-track-drawer');
  }

  function addDrawerOption(parent, label, isActive, onSelect) {
    var btn = document.createElement('button');
    btn.className = 'drawer-option focusable' + (isActive ? ' is-active' : '');
    btn.textContent = label + (isActive ? ' (Actief)' : '');
    btn.onclick = onSelect;
    parent.appendChild(btn);
  }

  function closeDrawer() {
    el('player-track-drawer').classList.add('is-hidden');
    showOsd();
    global.NuvioDpad.setFocus(el('btn-osd-playpause'));
  }

  function saveCurrentProgress() {
    if (!state.item || state.currentTime < 5) return;
    var profileId = global.NuvioStorage.getActiveProfileId();
    global.NuvioStorage.saveProgress(
      profileId,
      state.item,
      state.currentTime,
      state.duration,
      state.episode ? state.episode.id : ''
    );
  }

  function startProgressSaver() {
    if (progressSaveTimer) clearInterval(progressSaveTimer);
    progressSaveTimer = setInterval(function () {
      if (state.isOpen && state.isPlaying) {
        saveCurrentProgress();
      }
    }, 5000);
  }

  function close() {
    saveCurrentProgress();
    if (progressSaveTimer) clearInterval(progressSaveTimer);
    if (osdTimer) clearTimeout(osdTimer);
    if (nextEpCountdownTimer) clearInterval(nextEpCountdownTimer);

    cleanupEngines();
    state.isOpen = false;
    state.isPlaying = false;
    el('screen-player').classList.add('is-hidden');
    if (state.onCloseCallback) state.onCloseCallback();
  }

  // OSD knoppen eenmalig koppelen
  function bindStaticControls() {
    el('btn-osd-back').onclick = close;
    el('btn-osd-playpause').onclick = togglePlayPause;
    el('btn-osd-rw').onclick = function () { seekBy(-10); };
    el('btn-osd-ff').onclick = function () { seekBy(10); };
    el('btn-osd-subtitles').onclick = function () { openDrawer('subtitles'); };
    el('btn-osd-audio').onclick = function () { openDrawer('audio'); };
    el('btn-osd-quality').onclick = function () { openDrawer('quality'); };
    el('btn-osd-next').onclick = function () {
      if (state.onPlayNextCallback) state.onPlayNextCallback();
    };
    el('btn-drawer-close').onclick = closeDrawer;
    el('btn-player-retry').onclick = function () { startCurrentStream(state.currentTime); };
    el('btn-player-switch-stream').onclick = function () {
      el('player-error').classList.add('is-hidden');
      openDrawer('quality');
    };
    el('btn-player-exit-err').onclick = close;
    el('btn-next-ep-now').onclick = function () {
      el('player-next-ep-card').classList.add('is-hidden');
      if (state.onPlayNextCallback) state.onPlayNextCallback();
    };
    el('btn-next-ep-cancel').onclick = function () {
      nextEpDismissed = true;
      if (nextEpCountdownTimer) clearInterval(nextEpCountdownTimer);
      el('player-next-ep-card').classList.add('is-hidden');
    };
    el('btn-osd-timeline').onclick = function (e) {
      if (!state.duration) return;
      var rect = e.currentTarget.getBoundingClientRect();
      if (e.clientX) {
        var ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        seekTo(ratio * state.duration);
      } else {
        seekBy(30);
      }
    };
  }

  global.NuvioPlayer = {
    init: bindStaticControls,
    open: open,
    close: close,
    isOpen: function () { return state.isOpen; },
    handleKey: function (cmd) {
      if (!state.isOpen) return false;
      showOsd();

      if (!el('player-track-drawer').classList.contains('is-hidden')) {
        if (cmd === 'BACK') { closeDrawer(); return true; }
        if (cmd === 'ENTER') { global.NuvioDpad.activateFocused(); return true; }
        global.NuvioDpad.move(cmd);
        return true;
      }

      if (cmd === 'BACK') { close(); return true; }
      if (cmd === 'PLAY_PAUSE' || cmd === 'PLAY' || cmd === 'PAUSE') { togglePlayPause(); return true; }
      if (cmd === 'REWIND') { seekBy(-15); return true; }
      if (cmd === 'FAST_FORWARD') { seekBy(15); return true; }

      // Als focus op tijdlijn staat, scrub direct met Links/Rechts
      var focused = global.NuvioDpad.getFocused();
      if (focused && focused.id === 'btn-osd-timeline') {
        if (cmd === 'LEFT') { seekBy(-15); return true; }
        if (cmd === 'RIGHT') { seekBy(15); return true; }
      }

      if (cmd === 'UP' || cmd === 'DOWN' || cmd === 'LEFT' || cmd === 'RIGHT') {
        if (!focused || !focused.closest('#screen-player')) {
          global.NuvioDpad.setFocus(el('btn-osd-playpause'));
        } else {
          global.NuvioDpad.move(cmd);
        }
        return true;
      }
      if (cmd === 'ENTER') {
        global.NuvioDpad.activateFocused();
        return true;
      }
      return false;
    }
  };
})(window);
