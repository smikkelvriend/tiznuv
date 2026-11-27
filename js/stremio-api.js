/**
 * stremio-api.js — Nuvio / Stremio Addon Protocol Client & Trakt/Simkl Sync
 * Implementeert de standaard Stremio-eindpunten:
 *   - /manifest.json
 *   - /catalog/:type/:id.json (+ search=:query)
 *   - /meta/:type/:id.json
 *   - /stream/:type/:id.json
 *   - /subtitles/:type/:id.json
 */
(function (global) {
  'use strict';

  // Ingebouwde open-source demo-bibliotheek (Blender Foundation & publieke HLS/DASH teststreams)
  // Zodat de speler, series/afleveringen, ondertitels en scrubben altijd direct testbaar zijn op TV.
  var BUILTIN_ITEMS = [
    {
      id: 'nuvio:orbital-horizon',
      type: 'movie',
      name: 'Tears of Steel (4K Open Cinema)',
      year: '2012',
      imdbRating: '7.9',
      runtime: '12 min',
      genres: ['Sci-Fi', 'Actie', 'Open Cinema'],
      director: ['Ian Hubert'],
      cast: ['Derek de Lint', 'Sergio Hasselbaink', 'Vanja Rukavina'],
      description: 'In een futuristisch Amsterdam probeert een groep wetenschappers en strijders de vernietiging door mechanische robots te stoppen via een wanhopige herinnering aan het verleden.',
      poster: 'assets/poster_cyber.jpg',
      background: 'assets/hero_scifi.jpg',
      streams: [
        {
          name: 'Nuvio Open HLS',
          title: 'HLS Adaptive (1080p / 720p / 480p) · M3U8',
          url: 'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8',
          quality: '1080p HLS'
        },
        {
          name: 'Nuvio Open DASH',
          title: 'MPEG-DASH Multi-Audio · MPD',
          url: 'https://dash.akamaized.net/akamai/bbb_30fps/bbb_30fps.mpd',
          quality: '1080p DASH'
        },
        {
          name: 'Nuvio Direct MP4',
          title: 'Standaard MP4 (H.264 / AAC)',
          url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4',
          quality: '720p MP4'
        }
      ],
      subtitles: [
        {
          id: 'sub_nl_demo',
          lang: 'nl',
          label: 'Nederlands (Ingebouwd)',
          cues: [
            { start: 2, end: 7, text: 'Amsterdam, 40 jaar later — Nuvio Open Cinema testondertitel.' },
            { start: 8, end: 14, text: 'Schakel tussen HLS, DASH en audiotracks via het OSD-menu.' }
          ]
        },
        {
          id: 'sub_en_demo',
          lang: 'en',
          label: 'English (Built-in)',
          cues: [
            { start: 2, end: 7, text: 'Amsterdam, 40 years later — Nuvio Open Cinema sample subtitle.' },
            { start: 8, end: 14, text: 'Switch quality, audio tracks or scrub using the TV remote D-pad.' }
          ]
        }
      ]
    },
    {
      id: 'nuvio:nordic-beacon',
      type: 'series',
      name: 'Blender Open Anthology',
      year: '2024',
      imdbRating: '8.4',
      runtime: '3 afleveringen',
      genres: ['Animatie', 'Avontuur', 'Serie'],
      director: ['Blender Studio'],
      cast: ['Sintel', 'Scales', 'Buck', 'Proog'],
      description: 'Een anthologieserie van bekroonde open-source korte films met echte HLS- en DASH-streams om seizoensnavigatie, hervatten en automatische volgende aflevering te testen.',
      poster: 'assets/poster_nordic.jpg',
      background: 'assets/poster_alpine.jpg',
      videos: [
        {
          id: 'nuvio:nordic-beacon:1:1',
          season: 1,
          episode: 1,
          title: 'Sintel — De Zoektocht',
          released: '2024-01-10',
          overview: 'Een eenzame reizigster trekt over besneeuwde bergketens op zoek naar een jong draakje dat ze als vriend beschouwt.',
          streams: [
            {
              name: 'Nuvio Open HLS',
              title: 'Sintel HLS Stream (.m3u8)',
              url: 'https://bitdash-a.akamaihd.net/content/sintel/hls/playlist.m3u8',
              quality: '1080p HLS'
            },
            {
              name: 'Nuvio Direct MP4',
              title: 'Sintel MP4 Fallback',
              url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4',
              quality: '720p MP4'
            }
          ]
        },
        {
          id: 'nuvio:nordic-beacon:1:2',
          season: 1,
          episode: 2,
          title: 'Big Buck Bunny — Het Woud',
          released: '2024-01-17',
          overview: 'Een vriendelijk reuzenkonijn krijgt het aan de stok met drie ondeugende knaagdieren in het voorjaarsbos.',
          streams: [
            {
              name: 'Nuvio Open HLS',
              title: 'Big Buck Bunny Adaptive HLS (.m3u8)',
              url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
              quality: '1080p HLS'
            },
            {
              name: 'Nuvio Open DASH',
              title: 'Big Buck Bunny MPEG-DASH (.mpd)',
              url: 'https://dash.akamaized.net/akamai/bbb_30fps/bbb_30fps.mpd',
              quality: '1080p DASH'
            }
          ]
        },
        {
          id: 'nuvio:nordic-beacon:1:3',
          season: 1,
          episode: 3,
          title: 'Elephants Dream — De Machine',
          released: '2024-01-24',
          overview: 'Emo en Proog verkennen een surrealistische mechanische wereld waar elke kamer een eigen logica volgt.',
          streams: [
            {
              name: 'Nuvio Direct MP4',
              title: 'Elephants Dream MP4 (H.264)',
              url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
              quality: '720p MP4'
            }
          ]
        }
      ]
    },
    {
      id: 'nuvio:alpine-ridge',
      type: 'movie',
      name: 'Alpine Ridge: First Light',
      year: '2025',
      imdbRating: '8.1',
      runtime: '15 min',
      genres: ['Documentaire', 'Natuur'],
      director: ['Klara Lindqvist'],
      cast: ['Henrik Solberg', 'Maren Bakke'],
      description: 'Een adembenemende expeditie langs steile granietwanden boven het wolkendek, gestreamd via adaptieve HLS.',
      poster: 'assets/poster_alpine.jpg',
      background: 'assets/poster_alpine.jpg',
      streams: [
        {
          name: 'Mux Adaptive HLS',
          title: 'Adaptive 1080p HLS Teststream',
          url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
          quality: '1080p HLS'
        }
      ]
    }
  ];

  // Normaliseer addon-URL's (ondersteunt zowel stremio:// als https://)
  function normalizeManifestUrl(rawUrl) {
    var url = String(rawUrl || '').trim();
    if (!url) return '';
    if (url.indexOf('stremio://') === 0) {
      url = 'https://' + url.slice('stremio://'.length);
    }
    if (url.indexOf('http://') !== 0 && url.indexOf('https://') !== 0 && url.indexOf('builtin://') !== 0) {
      url = 'https://' + url;
    }
    if (url.indexOf('builtin://') !== 0 && !/\/manifest\.json(\?.*)?$/i.test(url)) {
      url = url.replace(/\/+$/, '') + '/manifest.json';
    }
    return url;
  }

  function getAddonBaseUrl(manifestUrl) {
    return manifestUrl.replace(/\/manifest\.json(\?.*)?$/i, '');
  }

  // Fetch met timeout + optionele CORS-proxy uit Instellingen
  function fetchJson(url, timeoutMs) {
    var settings = global.NuvioStorage.getSettings();
    var targetUrl = url;
    if (settings.corsProxyUrl && url.indexOf('builtin://') !== 0) {
      var proxy = settings.corsProxyUrl.trim();
      if (proxy.indexOf('{url}') !== -1) {
        targetUrl = proxy.replace('{url}', encodeURIComponent(url));
      } else {
        targetUrl = proxy + encodeURIComponent(url);
      }
    }

    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = null;
    if (controller) {
      timer = setTimeout(function () {
        controller.abort();
      }, timeoutMs || 9000);
    }

    return fetch(targetUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller ? controller.signal : undefined
    })
      .then(function (res) {
        if (timer) clearTimeout(timer);
        if (!res.ok) {
          throw new Error('HTTP ' + res.status + ' bij ophalen van ' + url);
        }
        return res.json();
      })
      .catch(function (err) {
        if (timer) clearTimeout(timer);
        throw err;
      });
  }

  // Valideer en haal een addon manifest op
  function fetchManifest(rawUrl) {
    var manifestUrl = normalizeManifestUrl(rawUrl);
    if (!manifestUrl) {
      return Promise.reject(new Error('Voer een geldige manifest-URL in.'));
    }
    if (manifestUrl.indexOf('builtin://') === 0) {
      return Promise.reject(new Error('Interne addon is al geïnstalleerd.'));
    }
    return fetchJson(manifestUrl, 8000).then(function (manifest) {
      if (!manifest || !manifest.id || !manifest.name) {
        throw new Error('Ongeldig Stremio/Nuvio manifest: id of name ontbreekt.');
      }
      return {
        id: manifest.id,
        name: manifest.name,
        version: manifest.version || '1.0.0',
        description: manifest.description || '',
        manifestUrl: manifestUrl,
        enabled: true,
        builtin: false,
        types: manifest.types || ['movie', 'series'],
        resources: normalizeResources(manifest.resources),
        catalogs: manifest.catalogs || []
      };
    });
  }

  function normalizeResources(resources) {
    if (!Array.isArray(resources)) return ['catalog', 'meta', 'stream'];
    return resources.map(function (r) {
      return typeof r === 'string' ? r : (r && r.name) || '';
    }).filter(Boolean);
  }

  // Catalogi ophalen uit alle actieve addons
  function loadHomeCatalogs() {
    return global.NuvioStorage.getAddons().then(function (addons) {
      var rows = [];

      // Altijd eerst ingebouwde Open Cinema-rij toevoegen als die addon actief is
      var openAddon = addons.find(function (a) { return a.builtin && a.enabled; });
      if (openAddon) {
        rows.push({
          title: 'Nuvio Open Cinema (Direct afspeelbaar op TV)',
          addonName: openAddon.name,
          metas: BUILTIN_ITEMS.slice()
        });
      }

      // Externe Stremio-addons parallel ophalen
      var remoteTasks = addons
        .filter(function (a) { return !a.builtin && a.enabled; })
        .map(function (addon) {
          var base = getAddonBaseUrl(addon.manifestUrl);
          // Haal standaard top films & top series catalogi op (of eerste 2 uit manifest)
          var catalogsToFetch = (addon.catalogs && addon.catalogs.length)
            ? addon.catalogs.slice(0, 2)
            : [
                { type: 'movie', id: 'top', name: 'Populaire Films' },
                { type: 'series', id: 'top', name: 'Populaire Series' }
              ];

          return Promise.all(
            catalogsToFetch.map(function (cat) {
              var catUrl = base + '/catalog/' + encodeURIComponent(cat.type) + '/' + encodeURIComponent(cat.id) + '.json';
              var cacheKey = 'cat::' + catUrl;
              return global.NuvioStorage.getCache(cacheKey).then(function (cached) {
                if (cached) return { cat: cat, metas: cached };
                return fetchJson(catUrl, 7000).then(function (data) {
                  var metas = (data && Array.isArray(data.metas)) ? data.metas.slice(0, 24) : [];
                  if (metas.length) global.NuvioStorage.setCache(cacheKey, metas);
                  return { cat: cat, metas: metas };
                });
              }).catch(function () {
                return { cat: cat, metas: [] };
              });
            })
          ).then(function (results) {
            results.forEach(function (r) {
              if (r.metas && r.metas.length) {
                var typeLabel = r.cat.type === 'series' ? 'Series' : 'Films';
                rows.push({
                  title: addon.name + ' · ' + (r.cat.name || typeLabel),
                  addonName: addon.name,
                  metas: r.metas
                });
              }
            });
          });
        });

      return Promise.all(remoteTasks).then(function () {
        return rows;
      });
    });
  }

  // Zoeken via /catalog/:type/:id/search=:query.json
  function searchCatalogs(query, typeFilter) {
    var q = String(query || '').trim();
    if (!q) return Promise.resolve(BUILTIN_ITEMS.slice());

    var lower = q.toLowerCase();
    var localMatches = BUILTIN_ITEMS.filter(function (item) {
      if (typeFilter && typeFilter !== 'all' && item.type !== typeFilter) return false;
      return (
        item.name.toLowerCase().indexOf(lower) !== -1 ||
        item.description.toLowerCase().indexOf(lower) !== -1 ||
        item.genres.join(' ').toLowerCase().indexOf(lower) !== -1
      );
    });

    return global.NuvioStorage.getAddons().then(function (addons) {
      var tasks = addons
        .filter(function (a) { return !a.builtin && a.enabled; })
        .map(function (addon) {
          var base = getAddonBaseUrl(addon.manifestUrl);
          var types = typeFilter && typeFilter !== 'all' ? [typeFilter] : ['movie', 'series'];
          return Promise.all(
            types.map(function (t) {
              var url = base + '/catalog/' + t + '/top/search=' + encodeURIComponent(q) + '.json';
              return fetchJson(url, 7000)
                .then(function (data) { return (data && data.metas) || []; })
                .catch(function () { return []; });
            })
          ).then(function (res) {
            return res.reduce(function (acc, list) { return acc.concat(list); }, []);
          });
        });

      return Promise.all(tasks).then(function (remoteLists) {
        var combined = localMatches.slice();
        var seen = {};
        combined.forEach(function (m) { seen[m.id] = true; });
        remoteLists.forEach(function (list) {
          list.forEach(function (item) {
            if (!seen[item.id]) {
              seen[item.id] = true;
              combined.push(item);
            }
          });
        });
        return combined;
      });
    });
  }

  // Metadata ophalen via /meta/:type/:id.json
  function fetchMeta(type, id) {
    var builtin = BUILTIN_ITEMS.find(function (x) { return x.id === id; });
    if (builtin) return Promise.resolve(builtin);

    var cacheKey = 'meta::' + type + '::' + id;
    return global.NuvioStorage.getCache(cacheKey).then(function (cached) {
      if (cached) return cached;

      return global.NuvioStorage.getAddons().then(function (addons) {
        var metaAddons = addons.filter(function (a) {
          return !a.builtin && a.enabled && a.resources.indexOf('meta') !== -1;
        });

        var chain = Promise.resolve(null);
        metaAddons.forEach(function (addon) {
          chain = chain.then(function (found) {
            if (found) return found;
            var url = getAddonBaseUrl(addon.manifestUrl) + '/meta/' + encodeURIComponent(type) + '/' + encodeURIComponent(id) + '.json';
            return fetchJson(url, 8000)
              .then(function (d) { return (d && d.meta) || null; })
              .catch(function () { return null; });
          });
        });

        return chain.then(function (meta) {
          if (meta) {
            global.NuvioStorage.setCache(cacheKey, meta, 30 * 60 * 1000);
          }
          return meta;
        });
      });
    });
  }

  // Streams ophalen via /stream/:type/:id.json
  // Alleen legitieme directe HTTP/HLS/DASH of geconfigureerde Debrid-HTTP bronnen worden gemarkeerd als afspeelbaar.
  function fetchStreams(type, id, metaContext) {
    // 1. Ingebouwde Open Cinema streams
    if (id.indexOf('nuvio:') === 0) {
      var baseId = id.split(':').slice(0, 2).join(':');
      var item = BUILTIN_ITEMS.find(function (x) { return x.id === baseId; });
      if (item) {
        if (item.videos) {
          var ep = item.videos.find(function (v) { return v.id === id; });
          if (ep && ep.streams) return Promise.resolve(ep.streams);
        }
        if (item.streams) return Promise.resolve(item.streams);
      }
    }

    // 2. Externe Stremio/Nuvio stream-addons
    return global.NuvioStorage.getAddons().then(function (addons) {
      var streamAddons = addons.filter(function (a) {
        return !a.builtin && a.enabled && a.resources.indexOf('stream') !== -1;
      });

      var tasks = streamAddons.map(function (addon) {
        var url = getAddonBaseUrl(addon.manifestUrl) + '/stream/' + encodeURIComponent(type) + '/' + encodeURIComponent(id) + '.json';
        return fetchJson(url, 9000)
          .then(function (data) {
            var rawStreams = (data && Array.isArray(data.streams)) ? data.streams : [];
            return rawStreams.map(function (st) {
              var hasDirectHttp = !!(st.url && /^https?:\/\//i.test(st.url));
              var isTorrentOnly = !hasDirectHttp && !!st.infoHash;
              return {
                addonName: addon.name,
                name: st.name || addon.name,
                title: st.title || st.description || st.url || 'Stream',
                url: hasDirectHttp ? st.url : '',
                externalUrl: st.externalUrl || '',
                infoHash: st.infoHash || '',
                playable: hasDirectHttp,
                requiresDebrid: isTorrentOnly,
                quality: detectQualityLabel(st.name, st.title),
                subtitles: st.subtitles || []
              };
            });
          })
          .catch(function () { return []; });
      });

      return Promise.all(tasks).then(function (lists) {
        var all = lists.reduce(function (acc, l) { return acc.concat(l); }, []);
        // Voeg een transparante fallback toe als gebruiker alleen Cinemeta heeft en wil testen
        if (!all.length && metaContext) {
          return [{
            name: 'Geen externe stream-addon geconfigureerd',
            title: 'Voeg een eigen stream/IPTV/Debrid-addon toe onder Addons, of probeer Nuvio Open Cinema.',
            url: '',
            playable: false,
            requiresDebrid: false,
            quality: 'Info'
          }];
        }
        return all;
      });
    });
  }

  function detectQualityLabel(name, title) {
    var txt = ((name || '') + ' ' + (title || '')).toLowerCase();
    if (txt.indexOf('2160') !== -1 || txt.indexOf('4k') !== -1) return '4K UHD';
    if (txt.indexOf('1080') !== -1) return '1080p';
    if (txt.indexOf('720') !== -1) return '720p';
    return 'Auto';
  }

  // Ondertitels ophalen via /subtitles/:type/:id.json
  function fetchSubtitles(type, id) {
    var baseId = id.split(':').slice(0, 2).join(':');
    var builtin = BUILTIN_ITEMS.find(function (x) { return x.id === baseId; });
    if (builtin && builtin.subtitles) {
      return Promise.resolve(builtin.subtitles);
    }

    return global.NuvioStorage.getAddons().then(function (addons) {
      var subAddons = addons.filter(function (a) {
        return !a.builtin && a.enabled && a.resources.indexOf('subtitles') !== -1;
      });
      var tasks = subAddons.map(function (addon) {
        var url = getAddonBaseUrl(addon.manifestUrl) + '/subtitles/' + encodeURIComponent(type) + '/' + encodeURIComponent(id) + '.json';
        return fetchJson(url, 7000)
          .then(function (d) { return (d && d.subtitles) || []; })
          .catch(function () { return []; });
      });
      return Promise.all(tasks).then(function (lists) {
        return lists.reduce(function (acc, l) { return acc.concat(l); }, []);
      });
    });
  }

  // Trakt / Simkl Scrobble helper (stuurt echte API-call wanneer gebruiker token heeft gekoppeld)
  function scrobbleProgress(action, item, progressPct) {
    var settings = global.NuvioStorage.getSettings();
    if (!settings.autoScrobble) return;

    var imdbId = item && item.id && item.id.indexOf('tt') === 0 ? item.id.split(':')[0] : null;
    if (!imdbId) return;

    if (settings.traktConnected && settings.traktToken) {
      fetch('https://api.trakt.tv/scrobble/' + action, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'trakt-api-version': '2',
          'Authorization': 'Bearer ' + settings.traktToken
        },
        body: JSON.stringify({
          movie: item.type === 'movie' ? { ids: { imdb: imdbId } } : undefined,
          show: item.type === 'series' ? { ids: { imdb: imdbId } } : undefined,
          progress: Math.min(100, Math.max(0, Math.round(progressPct || 0)))
        })
      }).catch(function () { /* voorkom crash bij offline scrobble */ });
    }

    if (settings.simklConnected && settings.simklToken) {
      fetch('https://api.simkl.com/scrobble/' + action, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + settings.simklToken
        },
        body: JSON.stringify({
          progress: Math.min(100, Math.max(0, Math.round(progressPct || 0)))
        })
      }).catch(function () { /* negeer netwerkfout */ });
    }
  }

  global.NuvioAPI = {
    BUILTIN_ITEMS: BUILTIN_ITEMS,
    normalizeManifestUrl: normalizeManifestUrl,
    fetchManifest: fetchManifest,
    loadHomeCatalogs: loadHomeCatalogs,
    searchCatalogs: searchCatalogs,
    fetchMeta: fetchMeta,
    fetchStreams: fetchStreams,
    fetchSubtitles: fetchSubtitles,
    scrobbleProgress: scrobbleProgress
  };
})(window);
