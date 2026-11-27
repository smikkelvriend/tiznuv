/**
 * storage.js — Lokale opslaglaag voor Nuvio TizenBrew
 * Combineert localStorage (snelle tokens & actieve status) en IndexedDB
 * (profielen, voortgang, kijklijsten, addons en cataloguscache).
 */
(function (global) {
  'use strict';

  var DB_NAME = 'nuvio_tizenbrew_db';
  var DB_VERSION = 1;
  var LS_PREFIX = 'nuvio_tb_';

  var DEFAULT_ADDONS = [
    {
      id: 'nuvio.open.cinema',
      name: 'Nuvio Open Cinema (HLS & DASH)',
      version: '1.0.0',
      description: 'Ingebouwde open-source filmcollectie met echte HLS (.m3u8) en DASH (.mpd) teststreams.',
      manifestUrl: 'builtin://nuvio-open-cinema/manifest.json',
      enabled: true,
      builtin: true,
      types: ['movie', 'series'],
      resources: ['catalog', 'meta', 'stream', 'subtitles']
    },
    {
      id: 'com.linvo.cinemeta',
      name: 'Cinemeta (Stremio Catalogus)',
      version: '3.0.14',
      description: 'Publieke metadata en populaire film-/seriecatalogi via het Stremio-protocol.',
      manifestUrl: 'https://v3-cinemeta.strem.io/manifest.json',
      enabled: true,
      builtin: false,
      types: ['movie', 'series'],
      resources: ['catalog', 'meta']
    }
  ];

  var DEFAULT_PROFILES = [
    {
      id: 'prof_main',
      name: 'Woonkamer TV',
      color: '#E5A00D',
      avatar: 'assets/avatar_cinema.jpg',
      pin: '',
      isKids: false
    },
    {
      id: 'prof_guest',
      name: 'Gastprofiel',
      color: '#2563EB',
      avatar: '',
      pin: '',
      isKids: false
    }
  ];

  var DEFAULT_SETTINGS = {
    playerEngine: 'auto', // 'auto' | 'html5' | 'avplay'
    preferredQuality: 'auto', // 'auto' | '2160p' | '1080p' | '720p'
    subtitleLang: 'nl', // 'nl' | 'en' | 'off'
    subtitleSize: 'normaal', // 'klein' | 'normaal' | 'groot'
    autoNextEpisode: true,
    corsProxyUrl: '',
    debridAddonHint: '',
    traktConnected: false,
    traktUser: '',
    traktToken: '',
    simklConnected: false,
    simklUser: '',
    simklToken: '',
    autoScrobble: true
  };

  function lsGet(key, fallback) {
    try {
      var raw = global.localStorage.getItem(LS_PREFIX + key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function lsSet(key, val) {
    try {
      global.localStorage.setItem(LS_PREFIX + key, JSON.stringify(val));
    } catch (e) {
      // Negeer quota-fouten stilzwijgend; IndexedDB vangt grote data op
    }
  }

  // IndexedDB wrapper met fallback naar localStorage als IDB niet beschikbaar is
  var dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve) {
      if (!global.indexedDB) {
        resolve(null);
        return;
      }
      var settled = false;
      var finish = function (val) {
        if (!settled) {
          settled = true;
          resolve(val);
        }
      };
      var timer = setTimeout(function () { finish(null); }, 1000);
      try {
        var req = global.indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = function (event) {
          try {
            var db = event.target.result;
            if (!db.objectStoreNames.contains('kv')) {
              db.createObjectStore('kv', { keyPath: 'key' });
            }
            if (!db.objectStoreNames.contains('progress')) {
              db.createObjectStore('progress', { keyPath: 'id' });
            }
            if (!db.objectStoreNames.contains('cache')) {
              db.createObjectStore('cache', { keyPath: 'key' });
            }
          } catch (err) { /* negeer */ }
        };
        req.onsuccess = function (event) {
          clearTimeout(timer);
          finish(event.target.result);
        };
        req.onerror = function () {
          clearTimeout(timer);
          finish(null);
        };
        req.onblocked = function () {
          clearTimeout(timer);
          finish(null);
        };
      } catch (e) {
        clearTimeout(timer);
        finish(null);
      }
    });
    return dbPromise;
  }

  function idbGet(storeName, key) {
    return openDB().then(function (db) {
      if (!db) return lsGet('idb_' + storeName + '_' + key, null);
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(storeName, 'readonly');
          var store = tx.objectStore(storeName);
          var req = store.get(key);
          req.onsuccess = function () {
            resolve(req.result || null);
          };
          req.onerror = function () {
            resolve(lsGet('idb_' + storeName + '_' + key, null));
          };
        } catch (e) {
          resolve(lsGet('idb_' + storeName + '_' + key, null));
        }
      });
    });
  }

  function idbPut(storeName, record) {
    var k = record.key || record.id;
    lsSet('idb_' + storeName + '_' + k, record);
    return openDB().then(function (db) {
      if (!db) return true;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(storeName, 'readwrite');
          var store = tx.objectStore(storeName);
          store.put(record);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (e) {
          resolve(true);
        }
      });
    });
  }

  function idbGetAll(storeName) {
    return openDB().then(function (db) {
      if (!db) return [];
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(storeName, 'readonly');
          var store = tx.objectStore(storeName);
          var req = store.getAll();
          req.onsuccess = function () {
            resolve(req.result || []);
          };
          req.onerror = function () {
            resolve([]);
          };
        } catch (e) {
          resolve([]);
        }
      });
    });
  }

  function idbClear(storeName) {
    return openDB().then(function (db) {
      if (!db) return true;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(storeName, 'readwrite');
          tx.objectStore(storeName).clear();
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (e) {
          resolve(false);
        }
      });
    });
  }

  // Publieke opslag-API
  var NuvioStorage = {
    getAccount: function () {
      return lsGet('account', { mode: 'guest', linked: false, email: '', token: '' });
    },
    setAccount: function (account) {
      lsSet('account', account);
    },

    getActiveProfileId: function () {
      return lsGet('active_profile_id', 'prof_main');
    },
    setActiveProfileId: function (id) {
      lsSet('active_profile_id', id);
    },

    getProfiles: function () {
      return idbGet('kv', 'profiles').then(function (rec) {
        return rec && Array.isArray(rec.value) && rec.value.length ? rec.value : DEFAULT_PROFILES.slice();
      });
    },
    saveProfiles: function (profiles) {
      return idbPut('kv', { key: 'profiles', value: profiles });
    },

    getAddons: function () {
      return idbGet('kv', 'addons').then(function (rec) {
        return rec && Array.isArray(rec.value) && rec.value.length ? rec.value : DEFAULT_ADDONS.slice();
      });
    },
    saveAddons: function (addons) {
      return idbPut('kv', { key: 'addons', value: addons });
    },
    restoreDefaultAddons: function () {
      return idbPut('kv', { key: 'addons', value: DEFAULT_ADDONS.slice() }).then(function () {
        return DEFAULT_ADDONS.slice();
      });
    },

    getSettings: function () {
      var saved = lsGet('settings', {});
      return Object.assign({}, DEFAULT_SETTINGS, saved);
    },
    saveSettings: function (settings) {
      lsSet('settings', settings);
    },

    // Voortgang per profiel + item + optionele aflevering opslaan
    saveProgress: function (profileId, item, positionSec, durationSec, episodeId) {
      var mediaKey = episodeId ? (item.id + '::' + episodeId) : item.id;
      var recordId = profileId + '::' + mediaKey;
      var record = {
        id: recordId,
        profileId: profileId,
        itemId: item.id,
        episodeId: episodeId || '',
        type: item.type || 'movie',
        name: item.name || item.title || 'Onbekend',
        poster: item.poster || '',
        background: item.background || '',
        position: Math.floor(positionSec || 0),
        duration: Math.floor(durationSec || 0),
        updatedAt: Date.now()
      };
      return idbPut('progress', record);
    },

    getProgress: function (profileId, itemId, episodeId) {
      var mediaKey = episodeId ? (itemId + '::' + episodeId) : itemId;
      return idbGet('progress', profileId + '::' + mediaKey);
    },

    getContinueWatching: function (profileId) {
      return idbGetAll('progress').then(function (all) {
        return all
          .filter(function (r) {
            if (r.profileId !== profileId) return false;
            if (!r.duration || r.duration < 30) return r.position > 10;
            var pct = r.position / r.duration;
            return r.position > 10 && pct < 0.94;
          })
          .sort(function (a, b) {
            return b.updatedAt - a.updatedAt;
          });
      });
    },

    getWatchlist: function (profileId) {
      return idbGet('kv', 'watchlist_' + profileId).then(function (rec) {
        return rec && Array.isArray(rec.value) ? rec.value : [];
      });
    },
    toggleWatchlist: function (profileId, item) {
      return NuvioStorage.getWatchlist(profileId).then(function (list) {
        var exists = list.some(function (x) { return x.id === item.id; });
        var next = exists
          ? list.filter(function (x) { return x.id !== item.id; })
          : [{
              id: item.id,
              type: item.type,
              name: item.name,
              poster: item.poster,
              background: item.background,
              year: item.year || '',
              imdbRating: item.imdbRating || ''
            }].concat(list);
        return idbPut('kv', { key: 'watchlist_' + profileId, value: next }).then(function () {
          return { added: !exists, list: next };
        });
      });
    },

    // Cataloguscache (TTL standaard 15 minuten)
    getCache: function (key) {
      return idbGet('cache', key).then(function (rec) {
        if (!rec) return null;
        if (Date.now() > rec.expiresAt) return null;
        return rec.value;
      });
    },
    setCache: function (key, value, ttlMs) {
      return idbPut('cache', {
        key: key,
        value: value,
        expiresAt: Date.now() + (ttlMs || 15 * 60 * 1000)
      });
    },
    clearCache: function () {
      return idbClear('cache');
    },
    clearAll: function () {
      try {
        Object.keys(global.localStorage).forEach(function (k) {
          if (k.indexOf(LS_PREFIX) === 0) global.localStorage.removeItem(k);
        });
      } catch (e) { /* negeer */ }
      return Promise.all([idbClear('kv'), idbClear('progress'), idbClear('cache')]);
    },
    getStorageStats: function () {
      return Promise.all([idbGetAll('progress'), idbGetAll('cache')]).then(function (res) {
        return {
          progressCount: res[0].length,
          cacheCount: res[1].length
        };
      });
    }
  };

  global.NuvioStorage = NuvioStorage;
})(window);
