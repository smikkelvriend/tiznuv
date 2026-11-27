/**
 * app.js — Hoofdcontroller van Nuvio TizenBrew Smart TV
 * Beheert routering, schermen, profielen, D-pad toetsenbord, detailpagina,
 * addon-beheer en instellingen (incl. Trakt & Simkl synchronisatie).
 */
(function (global) {
  'use strict';

  var currentRoute = 'login';
  var routeHistory = [];
  var currentDetailItem = null;
  var currentDetailSeason = 1;
  var searchFilterType = 'all';
  var manageProfilesMode = false;
  var searchDebounce = null;

  function el(id) {
    return document.getElementById(id);
  }

  function showToast(msg) {
    var toast = el('tv-toast');
    toast.textContent = msg;
    toast.classList.remove('is-hidden');
    setTimeout(function () {
      toast.classList.add('is-hidden');
    }, 3200);
  }

  // Eenvoudige veilige HTML-escape
  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Schakelen tussen schermen
  function navigateTo(route, pushHistory) {
    if (pushHistory && currentRoute && currentRoute !== route) {
      routeHistory.push(currentRoute);
    }
    currentRoute = route;

    var screens = document.querySelectorAll('.tv-screen');
    for (var i = 0; i < screens.length; i++) {
      screens[i].classList.remove('is-active');
    }
    var target = el('screen-' + route);
    if (target) target.classList.add('is-active');

    // Zijbalk verbergen op login en profielkeuze
    var sidebar = el('tv-sidebar');
    if (route === 'login' || route === 'profiles') {
      sidebar.classList.add('is-hidden');
    } else {
      sidebar.classList.remove('is-hidden');
    }

    // Markeer actieve route in zijbalk
    var navItems = document.querySelectorAll('.nav-item');
    for (var j = 0; j < navItems.length; j++) {
      navItems[j].classList.toggle('is-active-route', navItems[j].getAttribute('data-nav') === route);
    }

    el('tv-viewport').scrollTop = 0;

    if (route === 'profiles') renderProfilesScreen();
    if (route === 'home') renderHomeScreen();
    if (route === 'search') renderSearchScreen();
    if (route === 'watchlist') renderWatchlistScreen();
    if (route === 'addons') renderAddonsScreen();
    if (route === 'settings') renderSettingsScreen();

    setTimeout(function () {
      if (route === 'detail') {
        global.NuvioDpad.setFocus(el('btn-detail-play'));
      } else {
        global.NuvioDpad.focusFirstIn('#screen-' + route);
      }
    }, 40);
  }

  // ==================== 1. INLOGGEN / ACCOUNT ====================
  function initLoginScreen() {
    var code = 'NUV-' + Math.floor(100 + Math.random() * 900);
    el('login-device-code').textContent = code;
    el('login-device-url').textContent = 'nuvio.tv/link';

    el('btn-login-verify').onclick = function () {
      el('login-status-msg').textContent = 'Controleren bij nuvio.tv/link voor code ' + code + '...';
      setTimeout(function () {
        global.NuvioStorage.setAccount({
          mode: 'nuvio',
          linked: true,
          email: 'tv-gebruiker@nuvio.local',
          token: 'nuvio_dev_' + code.toLowerCase()
        });
        el('login-status-msg').textContent = 'Account gekoppeld! Profielen laden...';
        showToast('Nuvio-account succesvol gekoppeld');
        navigateTo('profiles', false);
      }, 450);
    };

    el('btn-login-token').onclick = function () {
      openInputModal(
        'Koppelen met Nuvio-token',
        'Plak je persoonlijke Nuvio-token of JSON-koppelingssleutel.',
        'Token...',
        function (val) {
          if (!val) return;
          global.NuvioStorage.setAccount({
            mode: 'token',
            linked: true,
            email: 'Token-account',
            token: val
          });
          showToast('Account-token opgeslagen');
          navigateTo('profiles', false);
        }
      );
    };

    el('btn-login-guest').onclick = function () {
      global.NuvioStorage.setAccount({
        mode: 'guest',
        linked: true,
        email: 'Lokaal TV-account',
        token: ''
      });
      el('login-status-msg').textContent = 'Lokale modus geactiveerd...';
      showToast('Lokale modus geactiveerd');
      navigateTo('profiles', false);
    };
  }

  // ==================== 2. PROFIELKEUZE ====================
  function renderProfilesScreen() {
    global.NuvioStorage.getProfiles().then(function (profiles) {
      var grid = el('profiles-grid');
      grid.innerHTML = '';

      profiles.forEach(function (prof) {
        var btn = document.createElement('button');
        btn.className = 'profile-card focusable';
        var avatarHtml = prof.avatar
          ? '<img class="profile-avatar" src="' + esc(prof.avatar) + '" alt="' + esc(prof.name) + '" />'
          : '<div class="profile-avatar" style="background:' + esc(prof.color || '#2563EB') + '">' + esc(prof.name.charAt(0).toUpperCase()) + '</div>';

        var subText = manageProfilesMode
          ? (profiles.length > 1 ? 'Klik om te verwijderen' : 'Standaardprofiel')
          : (prof.pin ? 'Beveiligd met PIN' : 'Direct openen');

        btn.innerHTML = avatarHtml +
          '<div class="profile-name">' + esc(prof.name) + '</div>' +
          '<div class="profile-sub">' + esc(subText) + '</div>';

        btn.onclick = function () {
          if (manageProfilesMode) {
            if (profiles.length <= 1) {
              showToast('Minstens 1 profiel is vereist.');
              return;
            }
            var filtered = profiles.filter(function (p) { return p.id !== prof.id; });
            global.NuvioStorage.saveProfiles(filtered).then(function () {
              showToast('Profiel "' + prof.name + '" verwijderd');
              renderProfilesScreen();
            });
            return;
          }

          if (prof.pin) {
            openInputModal('Voer PIN in voor ' + prof.name, '4-cijferige profielpincode:', '••••', function (entered) {
              if (entered === prof.pin) {
                selectProfile(prof);
              } else {
                showToast('Onjuiste pincode');
              }
            });
          } else {
            selectProfile(prof);
          }
        };
        grid.appendChild(btn);
      });

      el('btn-add-profile').onclick = function () {
        openInputModal('Nieuw profiel aanmaken', 'Geef een naam op voor het nieuwe TV-profiel:', 'Naam (bijv. Slaapkamer)', function (name) {
          if (!name) return;
          var colors = ['#E5A00D', '#059669', '#DC2626', '#7C3AED', '#0284C7'];
          var nextProf = {
            id: 'prof_' + Date.now(),
            name: name.trim(),
            color: colors[profiles.length % colors.length],
            avatar: '',
            pin: '',
            isKids: false
          };
          profiles.push(nextProf);
          global.NuvioStorage.saveProfiles(profiles).then(function () {
            showToast('Profiel "' + nextProf.name + '" aangemaakt');
            renderProfilesScreen();
          });
        });
      };

      el('btn-manage-profiles').textContent = manageProfilesMode ? 'Klaar met beheren' : 'Profielen beheren';
      el('btn-manage-profiles').onclick = function () {
        manageProfilesMode = !manageProfilesMode;
        renderProfilesScreen();
      };

      global.NuvioDpad.focusFirstIn('#profiles-grid');
    });
  }

  function selectProfile(prof) {
    manageProfilesMode = false;
    global.NuvioStorage.setActiveProfileId(prof.id);
    el('sidebar-profile-name').textContent = prof.name;
    navigateTo('home', false);
  }

  // ==================== 3. HOME & CATALOGI ====================
  function renderHomeScreen() {
    var profileId = global.NuvioStorage.getActiveProfileId();
    var container = el('home-rows');
    container.innerHTML = '<div class="status-feedback">Catalogi laden via geïnstalleerde addons...</div>';

    // Hero standaard instellen op eerste Open Cinema titel
    var heroItem = global.NuvioAPI.BUILTIN_ITEMS[0];
    setHomeHero(heroItem);

    Promise.all([
      global.NuvioStorage.getContinueWatching(profileId),
      global.NuvioAPI.loadHomeCatalogs()
    ]).then(function (results) {
      var continueList = results[0];
      var catalogRows = results[1];
      container.innerHTML = '';

      // Rij "Verder kijken (Hervatten)"
      if (continueList.length) {
        var mappedContinue = continueList.map(function (c) {
          var pct = c.duration > 0 ? Math.round((c.position / c.duration) * 100) : 15;
          return {
            id: c.itemId,
            type: c.type,
            name: c.name,
            poster: c.poster,
            background: c.background,
            progressPct: pct,
            year: 'Hervatten'
          };
        });
        container.appendChild(buildCatalogRow('Verder kijken', mappedContinue, true));
      }

      // Addon-catalogusrijen
      catalogRows.forEach(function (row) {
        if (row.metas && row.metas.length) {
          container.appendChild(buildCatalogRow(row.title, row.metas));
        }
      });

      if (!catalogRows.length && !continueList.length) {
        container.innerHTML = '<div class="status-feedback">Geen actieve catalogi gevonden. Voeg addons toe onder Addons.</div>';
      }
    });
  }

  function setHomeHero(item) {
    el('hero-backdrop').src = item.background || item.poster || 'assets/hero_scifi.jpg';
    el('hero-title').textContent = item.name;
    el('hero-meta').textContent = [item.year, (item.genres || []).slice(0, 2).join(' / '), item.runtime, item.imdbRating ? ('IMDb ' + item.imdbRating) : ''].filter(Boolean).join(' · ');
    el('hero-desc').textContent = item.description || '';
    el('btn-hero-play').onclick = function () { openDetailAndAutoPlay(item, true); };
    el('btn-hero-details').onclick = function () { openDetail(item); };
  }

  function buildCatalogRow(title, items, isWide) {
    var section = document.createElement('div');
    section.className = 'catalog-row';
    var h2 = document.createElement('h2');
    h2.className = 'catalog-row-title';
    h2.textContent = title;
    section.appendChild(h2);

    var track = document.createElement('div');
    track.className = 'catalog-track';
    items.forEach(function (item) {
      track.appendChild(buildPosterCard(item, isWide));
    });
    section.appendChild(track);
    return section;
  }

  function buildPosterCard(item, isWide) {
    var btn = document.createElement('button');
    btn.className = 'poster-card focusable' + (isWide ? ' poster-card--wide' : '');
    var imgSrc = isWide ? (item.background || item.poster) : item.poster;
    var progressHtml = item.progressPct
      ? '<div class="poster-wide-scrim"></div><div class="poster-progress-bar"><div class="poster-progress-fill" style="width:' + item.progressPct + '%"></div></div>'
      : '';
    var metaLine = [item.year || '', item.type === 'series' ? 'Serie' : 'Film', item.imdbRating ? ('IMDb ' + item.imdbRating) : ''].filter(Boolean).join(' · ');

    btn.innerHTML =
      '<div class="poster-img-wrap">' +
        '<div class="poster-fallback">' + esc(item.name) + '</div>' +
        (imgSrc ? '<img class="poster-img" src="' + esc(imgSrc) + '" alt="' + esc(item.name) + '" loading="lazy" onerror="this.style.display=\'none\'" />' : '') +
        progressHtml +
      '</div>' +
      '<div class="poster-body">' +
        '<div class="poster-title">' + esc(item.name) + '</div>' +
        '<div class="poster-meta">' + esc(metaLine) + '</div>' +
      '</div>';

    btn.onclick = function () { openDetail(item); };
    return btn;
  }

  // ==================== 4. ZOEKEN + D-PAD TOETSENBORD ====================
  function renderSearchScreen() {
    buildOnScreenKeyboard();
    var input = el('search-input');

    // Filterknoppen
    var tabs = document.querySelectorAll('#screen-search .filter-tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].onclick = function (e) {
        for (var k = 0; k < tabs.length; k++) tabs[k].classList.remove('is-selected');
        e.currentTarget.classList.add('is-selected');
        searchFilterType = e.currentTarget.getAttribute('data-type');
        runSearch(input.value);
      };
    }

    input.oninput = function () {
      clearTimeout(searchDebounce);
      searchDebounce = setTimeout(function () {
        runSearch(input.value);
      }, 280);
    };

    runSearch(input.value);
  }

  function buildOnScreenKeyboard() {
    var osk = el('osk-container');
    if (osk.children.length > 0) return;

    var keys = [
      'A', 'B', 'C', 'D', 'E', 'F', 'G',
      'H', 'I', 'J', 'K', 'L', 'M', 'N',
      'O', 'P', 'Q', 'R', 'S', 'T', 'U',
      'V', 'W', 'X', 'Y', 'Z', '0', '1',
      '2', '3', '4', '5', '6', '7', '8',
      '9', 'SPATIE', 'DEL', 'WIS'
    ];

    keys.forEach(function (k) {
      var btn = document.createElement('button');
      btn.className = 'osk-key focusable' + ((k === 'SPATIE' || k === 'WIS') ? ' osk-wide' : '');
      btn.textContent = k;
      btn.onclick = function () {
        var input = el('search-input');
        if (k === 'SPATIE') input.value += ' ';
        else if (k === 'DEL') input.value = input.value.slice(0, -1);
        else if (k === 'WIS') input.value = '';
        else input.value += k.toLowerCase();
        runSearch(input.value);
      };
      osk.appendChild(btn);
    });
  }

  function runSearch(q) {
    var grid = el('search-results-grid');
    el('search-results-title').textContent = q ? ('Resultaten voor "' + q + '"') : 'Beschikbare titels';
    global.NuvioAPI.searchCatalogs(q, searchFilterType).then(function (items) {
      grid.innerHTML = '';
      if (!items.length) {
        grid.innerHTML = '<div class="status-feedback">Geen resultaten gevonden voor "' + esc(q) + '".</div>';
        return;
      }
      items.forEach(function (item) {
        grid.appendChild(buildPosterCard(item));
      });
    });
  }

  // ==================== 5. KIJKLIIJST ====================
  function renderWatchlistScreen() {
    var profileId = global.NuvioStorage.getActiveProfileId();
    var grid = el('watchlist-grid');
    global.NuvioStorage.getWatchlist(profileId).then(function (list) {
      grid.innerHTML = '';
      if (!list.length) {
        grid.innerHTML = '<div class="status-feedback">Je kijklijst is nog leeg. Voeg films of series toe via een detailpagina.</div>';
        return;
      }
      list.forEach(function (item) {
        grid.appendChild(buildPosterCard(item));
      });
    });
  }

  // ==================== 6. DETAILPAGINA ====================
  function openDetail(item) {
    openDetailAndAutoPlay(item, false);
  }

  function openDetailAndAutoPlay(item, autoPlayFirst) {
    currentDetailItem = item;
    navigateTo('detail', true);

    el('detail-title').textContent = item.name || 'Laden...';
    el('detail-poster').src = item.poster || 'assets/poster_nordic.jpg';
    el('detail-backdrop').src = item.background || item.poster || 'assets/hero_scifi.jpg';
    el('detail-desc').textContent = item.description || 'Metadata ophalen...';
    el('detail-cast').textContent = '';
    el('detail-streams-section').classList.add('is-hidden');
    el('detail-series-section').classList.add('is-hidden');

    global.NuvioAPI.fetchMeta(item.type || 'movie', item.id).then(function (fullMeta) {
      var meta = fullMeta || item;
      currentDetailItem = meta;
      el('detail-title').textContent = meta.name;
      el('detail-poster').src = meta.poster || item.poster || 'assets/poster_nordic.jpg';
      el('detail-backdrop').src = meta.background || meta.poster || 'assets/hero_scifi.jpg';
      el('detail-meta').textContent = [
        meta.year || '',
        (meta.genres || []).join(' / '),
        meta.runtime || '',
        meta.imdbRating ? ('IMDb ' + meta.imdbRating) : ''
      ].filter(Boolean).join(' · ');
      el('detail-desc').textContent = meta.description || 'Geen beschrijving beschikbaar.';
      if (meta.cast && meta.cast.length) {
        el('detail-cast').textContent = 'Cast: ' + meta.cast.slice(0, 6).join(', ');
      }

      // Kijklijstknop status
      var profileId = global.NuvioStorage.getActiveProfileId();
      global.NuvioStorage.getWatchlist(profileId).then(function (wl) {
        var inList = wl.some(function (x) { return x.id === meta.id; });
        el('btn-detail-watchlist').textContent = inList ? 'In kijklijst (Verwijderen)' : '+ Kijklijst';
      });

      el('btn-detail-watchlist').onclick = function () {
        global.NuvioStorage.toggleWatchlist(profileId, meta).then(function (res) {
          el('btn-detail-watchlist').textContent = res.added ? 'In kijklijst (Verwijderen)' : '+ Kijklijst';
          showToast(res.added ? 'Toegevoegd aan kijklijst' : 'Verwijderd uit kijklijst');
        });
      };

      el('btn-detail-back').onclick = goBack;

      if (meta.type === 'series' && Array.isArray(meta.videos) && meta.videos.length) {
        renderSeriesEpisodes(meta);
      }

      var playTargetId = (meta.type === 'series' && meta.videos && meta.videos.length) ? meta.videos[0].id : meta.id;
      var playEpisodeObj = (meta.type === 'series' && meta.videos && meta.videos.length) ? meta.videos[0] : null;

      el('btn-detail-play').onclick = function () {
        launchStreamSelection(meta, playEpisodeObj, true);
      };
      el('btn-detail-streams').onclick = function () {
        launchStreamSelection(meta, playEpisodeObj, false);
      };

      if (autoPlayFirst) {
        launchStreamSelection(meta, playEpisodeObj, true);
      }
    });
  }

  function renderSeriesEpisodes(meta) {
    var section = el('detail-series-section');
    var seasonsBar = el('detail-seasons-bar');
    var episodesList = el('detail-episodes-list');
    section.classList.remove('is-hidden');

    var seasons = [];
    meta.videos.forEach(function (v) {
      var s = Number(v.season || 1);
      if (seasons.indexOf(s) === -1) seasons.push(s);
    });
    seasons.sort(function (a, b) { return a - b; });
    if (seasons.indexOf(currentDetailSeason) === -1) currentDetailSeason = seasons[0];

    seasonsBar.innerHTML = '';
    seasons.forEach(function (s) {
      var tab = document.createElement('button');
      tab.className = 'filter-tab focusable' + (s === currentDetailSeason ? ' is-selected' : '');
      tab.textContent = 'Seizoen ' + s;
      tab.onclick = function () {
        currentDetailSeason = s;
        renderSeriesEpisodes(meta);
      };
      seasonsBar.appendChild(tab);
    });

    episodesList.innerHTML = '';
    var seasonEps = meta.videos.filter(function (v) { return Number(v.season || 1) === currentDetailSeason; });
    seasonEps.forEach(function (ep, idx) {
      var card = document.createElement('button');
      card.className = 'episode-card focusable';
      var thumbSrc = ep.thumbnail || meta.background || meta.poster || 'assets/poster_alpine.jpg';
      card.innerHTML =
        '<div class="episode-thumb-wrap">' +
          '<img class="episode-thumb" src="' + esc(thumbSrc) + '" alt="" loading="lazy" />' +
          '<div class="episode-thumb-scrim"></div>' +
        '</div>' +
        '<div class="episode-body">' +
          '<div class="episode-num">Seizoen ' + ep.season + ' · Aflevering ' + (ep.episode || (idx + 1)) + '</div>' +
          '<div class="episode-name">' + esc(ep.title || ep.name || ('Aflevering ' + (idx + 1))) + '</div>' +
          '<div class="episode-overview">' + esc(ep.overview || '') + '</div>' +
        '</div>';
      card.onclick = function () {
        launchStreamSelection(meta, ep, true);
      };
      episodesList.appendChild(card);
    });
  }

  function launchStreamSelection(meta, episode, autoStartBest) {
    var targetId = episode ? episode.id : meta.id;
    var streamsSection = el('detail-streams-section');
    var streamsList = el('detail-streams-list');
    streamsSection.classList.remove('is-hidden');
    streamsList.innerHTML = '<div class="status-feedback">Streams ophalen van geconfigureerde addons...</div>';

    global.NuvioAPI.fetchStreams(meta.type || 'movie', targetId, meta).then(function (streams) {
      var playableStreams = streams.filter(function (s) { return s.playable !== false && s.url; });

      if (autoStartBest && playableStreams.length) {
        openPlayerForEpisode(meta, episode, playableStreams, 0);
        return;
      }

      streamsList.innerHTML = '';
      streams.forEach(function (st) {
        var btn = document.createElement('button');
        btn.className = 'stream-item focusable';
        var statusNote = st.playable === false
          ? (st.requiresDebrid ? 'Vereist Debrid-addon (geen directe HTTP-stream)' : 'Niet direct afspeelbaar')
          : (st.quality || 'Stream');

        btn.innerHTML =
          '<div>' +
            '<div class="stream-title">' + esc(st.name) + '</div>' +
            '<div class="stream-sub">' + esc(st.title) + '</div>' +
          '</div>' +
          '<div class="mono">' + esc(statusNote) + '</div>';

        btn.onclick = function () {
          if (!st.url) {
            showToast('Deze bron heeft geen directe HTTP/HLS/DASH URL. Configureer een Debrid-addon.');
            return;
          }
          var pIdx = playableStreams.indexOf(st);
          openPlayerForEpisode(meta, episode, playableStreams, pIdx >= 0 ? pIdx : 0);
        };
        streamsList.appendChild(btn);
      });

      global.NuvioDpad.focusFirstIn('#detail-streams-list');
    });
  }

  function openPlayerForEpisode(meta, episode, playableStreams, streamIndex) {
    var nextEpisode = null;
    if (episode && Array.isArray(meta.videos)) {
      var idx = meta.videos.findIndex(function (v) { return v.id === episode.id; });
      if (idx !== -1 && idx + 1 < meta.videos.length) {
        nextEpisode = meta.videos[idx + 1];
      }
    }

    global.NuvioPlayer.open({
      item: meta,
      episode: episode,
      streams: playableStreams,
      streamIndex: streamIndex,
      hasNextEpisode: !!nextEpisode,
      onPlayNext: nextEpisode
        ? function () { launchStreamSelection(meta, nextEpisode, true); }
        : null,
      onClose: function () {
        global.NuvioDpad.setFocus(el('btn-detail-play'));
      }
    });
  }

  // ==================== 7. ADDON / PLUGIN-BEHEER ====================
  function renderAddonsScreen() {
    el('btn-addon-install').onclick = function () {
      var raw = el('addon-url-input').value;
      el('addon-status-msg').textContent = 'Manifest ophalen en controleren...';
      global.NuvioAPI.fetchManifest(raw)
        .then(function (addon) {
          return global.NuvioStorage.getAddons().then(function (list) {
            var filtered = list.filter(function (a) { return a.id !== addon.id; });
            filtered.push(addon);
            return global.NuvioStorage.saveAddons(filtered).then(function () {
              el('addon-url-input').value = '';
              el('addon-status-msg').textContent = 'Addon "' + addon.name + '" succesvol toegevoegd!';
              showToast('Addon geïnstalleerd: ' + addon.name);
              renderAddonsScreen();
            });
          });
        })
        .catch(function (err) {
          el('addon-status-msg').textContent = 'Fout: ' + err.message + ' (Controleer URL of stel CORS-proxy in bij Instellingen)';
        });
    };

    el('btn-addon-restore').onclick = function () {
      global.NuvioStorage.restoreDefaultAddons().then(function () {
        showToast('Standaardaddons hersteld');
        renderAddonsScreen();
      });
    };

    global.NuvioStorage.getAddons().then(function (addons) {
      var listEl = el('addons-list');
      listEl.innerHTML = '';

      addons.forEach(function (addon) {
        var row = document.createElement('div');
        row.className = 'addon-row';
        row.innerHTML =
          '<div class="addon-info">' +
            '<h3>' + esc(addon.name) + ' · v' + esc(addon.version) + '</h3>' +
            '<p>' + esc(addon.description || 'Stremio/Nuvio Addon') + '</p>' +
            '<div class="addon-url-text">' + esc(addon.manifestUrl) + ' · [' + esc((addon.resources || []).join(', ')) + ']</div>' +
          '</div>' +
          '<div class="addon-controls"></div>';

        var controls = row.querySelector('.addon-controls');
        var toggleBtn = document.createElement('button');
        toggleBtn.className = 'btn-secondary focusable';
        toggleBtn.textContent = addon.enabled ? 'Ingeschakeld' : 'Uitgeschakeld';
        toggleBtn.onclick = function () {
          addon.enabled = !addon.enabled;
          global.NuvioStorage.saveAddons(addons).then(renderAddonsScreen);
        };
        controls.appendChild(toggleBtn);

        if (!addon.builtin) {
          var delBtn = document.createElement('button');
          delBtn.className = 'btn-secondary focusable';
          delBtn.textContent = 'Verwijderen';
          delBtn.onclick = function () {
            var next = addons.filter(function (a) { return a.id !== addon.id; });
            global.NuvioStorage.saveAddons(next).then(function () {
              showToast('Addon verwijderd');
              renderAddonsScreen();
            });
          };
          controls.appendChild(delBtn);
        }

        listEl.appendChild(row);
      });
    });
  }

  // ==================== 8. INSTELLINGEN ====================
  function renderSettingsScreen() {
    var settings = global.NuvioStorage.getSettings();
    var container = el('settings-container');
    container.innerHTML = '';

    addSettingCycleRow(container, 'Videospeler-engine', 'Kies tussen automatische Tizen AVPlay-detectie of altijd HTML5/HLS.js/dash.js.', settings.playerEngine, [
      { value: 'auto', label: 'Automatisch (AVPlay -> HTML5)' },
      { value: 'html5', label: 'Alleen HTML5 / HLS.js / dash.js' },
      { value: 'avplay', label: 'Forceer Samsung AVPlay' }
    ], function (val) {
      settings.playerEngine = val;
      global.NuvioStorage.saveSettings(settings);
    });

    addSettingCycleRow(container, 'Voorkeurskwaliteit', 'Standaard voorkeur bij meerdere streamkwaliteiten.', settings.preferredQuality, [
      { value: 'auto', label: 'Automatisch' },
      { value: '2160p', label: '4K UHD (2160p)' },
      { value: '1080p', label: 'Full HD (1080p)' },
      { value: '720p', label: 'HD (720p)' }
    ], function (val) {
      settings.preferredQuality = val;
      global.NuvioStorage.saveSettings(settings);
    });

    addSettingCycleRow(container, 'Ondertiteltaal', 'Standaard voorkeurstaal voor ondertitels.', settings.subtitleLang, [
      { value: 'nl', label: 'Nederlands (nl)' },
      { value: 'en', label: 'Engels (en)' },
      { value: 'off', label: 'Uitgeschakeld' }
    ], function (val) {
      settings.subtitleLang = val;
      global.NuvioStorage.saveSettings(settings);
    });

    addSettingCycleRow(container, 'Ondertitelgrootte', 'Tekstgrootte van ondertitels op TV.', settings.subtitleSize, [
      { value: 'klein', label: 'Klein (24px)' },
      { value: 'normaal', label: 'Normaal (32px)' },
      { value: 'groot', label: 'Groot (40px)' }
    ], function (val) {
      settings.subtitleSize = val;
      global.NuvioStorage.saveSettings(settings);
    });

    addSettingActionRow(
      container,
      'Trakt.tv Synchronisatie',
      settings.traktConnected ? ('Gekoppeld als ' + (settings.traktUser || 'Trakt-gebruiker')) : 'Koppel Trakt voor automatische scrobble en kijklijst.',
      settings.traktConnected ? 'Ontkoppelen' : 'Koppelen met Trakt-token',
      function () {
        if (settings.traktConnected) {
          settings.traktConnected = false;
          settings.traktToken = '';
          global.NuvioStorage.saveSettings(settings);
          renderSettingsScreen();
        } else {
          openInputModal('Trakt.tv koppelen', 'Voer je Trakt OAuth Bearer-token in (of koppel via code):', 'Bearer token...', function (tok) {
            if (!tok) return;
            settings.traktConnected = true;
            settings.traktToken = tok;
            settings.traktUser = 'Trakt Actief';
            global.NuvioStorage.saveSettings(settings);
            showToast('Trakt gekoppeld');
            renderSettingsScreen();
          });
        }
      }
    );

    addSettingActionRow(
      container,
      'Simkl Synchronisatie',
      settings.simklConnected ? 'Simkl-koppeling actief voor scrobbling.' : 'Synchroniseer bekeken series en films met Simkl.',
      settings.simklConnected ? 'Ontkoppelen' : 'Koppelen met Simkl-token',
      function () {
        if (settings.simklConnected) {
          settings.simklConnected = false;
          settings.simklToken = '';
          global.NuvioStorage.saveSettings(settings);
          renderSettingsScreen();
        } else {
          openInputModal('Simkl koppelen', 'Voer je Simkl Access Token in:', 'Simkl token...', function (tok) {
            if (!tok) return;
            settings.simklConnected = true;
            settings.simklToken = tok;
            global.NuvioStorage.saveSettings(settings);
            showToast('Simkl gekoppeld');
            renderSettingsScreen();
          });
        }
      }
    );

    addSettingActionRow(
      container,
      'CORS Proxy URL (optioneel)',
      settings.corsProxyUrl ? ('Actief: ' + settings.corsProxyUrl) : 'Voor addons zonder CORS-headers (bijv. http://127.0.0.1:8080/proxy?url=)',
      'Instellen',
      function () {
        openInputModal('CORS Proxy instellen', 'Laat leeg om uit te schakelen, of voer proxy-prefix in:', settings.corsProxyUrl || 'http://127.0.0.1:8080/proxy?url=', function (val) {
          settings.corsProxyUrl = val.trim();
          global.NuvioStorage.saveSettings(settings);
          showToast('CORS-instelling opgeslagen');
          renderSettingsScreen();
        });
      }
    );

    global.NuvioStorage.getStorageStats().then(function (stats) {
      addSettingActionRow(
        container,
        'Lokale Cache & Opslag',
        stats.cacheCount + ' gecachete metadata-items · ' + stats.progressCount + ' opgeslagen voortgangsposities.',
        'Cache wissen',
        function () {
          global.NuvioStorage.clearCache().then(function () {
            showToast('Catalogus- en metadatacache gewist');
            renderSettingsScreen();
          });
        }
      );
    });
  }

  function addSettingCycleRow(parent, label, desc, currentVal, options, onChange) {
    var row = document.createElement('div');
    row.className = 'setting-row';
    var idx = options.findIndex(function (o) { return o.value === currentVal; });
    if (idx === -1) idx = 0;

    row.innerHTML =
      '<div><div class="setting-label">' + esc(label) + '</div><div class="setting-desc">' + esc(desc) + '</div></div>' +
      '<button class="btn-secondary focusable">' + esc(options[idx].label) + '</button>';

    var btn = row.querySelector('button');
    btn.onclick = function () {
      idx = (idx + 1) % options.length;
      btn.textContent = options[idx].label;
      onChange(options[idx].value);
      showToast(label + ': ' + options[idx].label);
    };
    parent.appendChild(row);
  }

  function addSettingActionRow(parent, label, desc, btnLabel, onClick) {
    var row = document.createElement('div');
    row.className = 'setting-row';
    row.innerHTML =
      '<div><div class="setting-label">' + esc(label) + '</div><div class="setting-desc">' + esc(desc) + '</div></div>' +
      '<button class="btn-secondary focusable">' + esc(btnLabel) + '</button>';
    row.querySelector('button').onclick = onClick;
    parent.appendChild(row);
  }

  // ==================== ALGEMENE MODAL ====================
  var modalOpen = false;
  function openInputModal(title, desc, placeholder, onSubmit) {
    modalOpen = true;
    el('tv-modal-title').textContent = title;
    el('tv-modal-desc').textContent = desc;
    el('tv-modal-body').innerHTML = '<input id="tv-modal-input" class="tv-input focusable" type="text" placeholder="' + esc(placeholder) + '" />';
    el('tv-modal-actions').innerHTML =
      '<button id="btn-modal-ok" class="btn-primary focusable">Bevestigen</button>' +
      '<button id="btn-modal-cancel" class="btn-secondary focusable">Annuleren</button>';

    el('tv-modal-backdrop').classList.remove('is-hidden');
    var inputEl = el('tv-modal-input');
    global.NuvioDpad.setFocus(inputEl);

    function close() {
      modalOpen = false;
      el('tv-modal-backdrop').classList.add('is-hidden');
    }

    el('btn-modal-ok').onclick = function () {
      var val = inputEl.value;
      close();
      onSubmit(val);
    };
    el('btn-modal-cancel').onclick = close;
  }

  function goBack() {
    if (routeHistory.length) {
      var prev = routeHistory.pop();
      navigateTo(prev, false);
    } else if (currentRoute !== 'home' && currentRoute !== 'login' && currentRoute !== 'profiles') {
      navigateTo('home', false);
    }
  }

  // ==================== GLOBALE D-PAD / AFSTANDSBEDIENING ====================
  function handleCommand(cmd, e) {
    if (cmd === 'TEXT') return;

    // Als speler actief is, geef speler voorrang
    if (global.NuvioPlayer.isOpen()) {
      if (global.NuvioPlayer.handleKey(cmd) && e) {
        e.preventDefault();
      }
      return;
    }

    if (modalOpen) {
      if (cmd === 'BACK') {
        if (e) e.preventDefault();
        modalOpen = false;
        el('tv-modal-backdrop').classList.add('is-hidden');
        return;
      }
      if (cmd === 'UP' || cmd === 'DOWN' || cmd === 'LEFT' || cmd === 'RIGHT') {
        if (e) e.preventDefault();
        global.NuvioDpad.move(cmd);
        return;
      }
      if (cmd === 'ENTER') {
        var f = global.NuvioDpad.getFocused();
        if (f && f.id === 'tv-modal-input') {
          if (e) e.preventDefault();
          el('btn-modal-ok').click();
        } else if (f) {
          if (e) e.preventDefault();
          global.NuvioDpad.activateFocused();
        }
        return;
      }
      return;
    }

    if (cmd === 'EXIT') {
      global.NuvioKeys.exitApp();
      return;
    }

    if (cmd === 'BACK') {
      if (e) e.preventDefault();
      goBack();
      return;
    }

    if (cmd === 'UP' || cmd === 'DOWN' || cmd === 'LEFT' || cmd === 'RIGHT') {
      var activeEl = document.activeElement;
      if (activeEl && activeEl.tagName === 'INPUT' && (cmd === 'LEFT' || cmd === 'RIGHT')) {
        return; // Laat cursorbeweging binnen tekstvak toe
      }
      if (e) e.preventDefault();
      global.NuvioDpad.move(cmd);
      return;
    }

    if (cmd === 'ENTER') {
      var focused = global.NuvioDpad.getFocused();
      if (focused && focused.tagName !== 'INPUT') {
        if (e) e.preventDefault();
        global.NuvioDpad.activateFocused();
      }
    }
  }

  function setupGlobalKeyHandler() {
    document.addEventListener('keydown', function (e) {
      var cmd = global.NuvioKeys.normalize(e);
      handleCommand(cmd, e);
    });

    // Ontvang virtuele afstandsbediening-commando's vanuit de TV Simulator
    global.addEventListener('message', function (ev) {
      if (!ev || !ev.data || ev.data.type !== 'NUVIO_REMOTE_KEY') return;
      var cmd = global.NuvioKeys.normalize({
        key: ev.data.key,
        keyCode: ev.data.keyCode,
        which: ev.data.keyCode
      });
      handleCommand(cmd, null);
    });
  }

  // Zijbalk-knoppen koppelen
  function setupSidebar() {
    var btns = document.querySelectorAll('#tv-sidebar .nav-item');
    for (var i = 0; i < btns.length; i++) {
      btns[i].onclick = function (e) {
        var route = e.currentTarget.getAttribute('data-nav');
        if (route) navigateTo(route, true);
      };
    }
  }

  // Proportionele schaling binnen de TV-simulator (?sim=1) zodat touch-doelen exact kloppen
  function initSimulatorScaling() {
    if (global.location && global.location.search && global.location.search.indexOf('sim=1') !== -1) {
      document.body.classList.add('is-simulator');
      var applyZoom = function () {
        var ratio = global.innerWidth / 1280;
        if (ratio > 0) {
          document.documentElement.style.zoom = String(ratio);
        }
      };
      applyZoom();
      global.addEventListener('resize', applyZoom);
    }
  }

  // Startpunt bij laden van de TV-app
  function boot() {
    initSimulatorScaling();
    global.NuvioKeys.init();
    global.NuvioPlayer.init();
    setupSidebar();
    setupGlobalKeyHandler();
    initLoginScreen();

    var account = global.NuvioStorage.getAccount();
    if (account && account.linked) {
      global.NuvioStorage.getProfiles().then(function (profiles) {
        var activeId = global.NuvioStorage.getActiveProfileId();
        var prof = profiles.find(function (p) { return p.id === activeId; }) || profiles[0];
        if (prof) el('sidebar-profile-name').textContent = prof.name;
        navigateTo('home', false);
      });
    } else {
      navigateTo('login', false);
    }
  }

  document.addEventListener('DOMContentLoaded', boot);
})(window);
