/**
 * tizen-keys.js — Samsung Tizen Afstandsbediening & Toetsenbord abstractie
 * Registreert mediatoetsen en Return/Exit op echte Samsung Tizen TV's (Tizen 6/7/8)
 * en mapt browsertoetsen zodat alles ook identiek werkt in desktop-testmodus.
 */
(function (global) {
  'use strict';

  var TIZEN_KEYS_TO_REGISTER = [
    'MediaPlayPause',
    'MediaPlay',
    'MediaPause',
    'MediaStop',
    'MediaRewind',
    'MediaFastForward',
    'ColorF0Red',
    'ColorF1Green',
    'ColorF2Yellow',
    'ColorF3Blue',
    'Info'
  ];

  // Dynamisch $WEBAPIS script laden alleen op echte Tizen-apparaten
  function initTizenWebApis() {
    var ua = (global.navigator && global.navigator.userAgent) || '';
    var isTizen = ua.indexOf('Tizen') !== -1 || typeof global.tizen !== 'undefined';

    if (isTizen && typeof global.webapis === 'undefined') {
      var s = document.createElement('script');
      s.src = '$WEBAPIS/webapis/webapis.js';
      s.async = false;
      document.head.appendChild(s);
    }

    try {
      if (global.tizen && global.tizen.tvinputdevice) {
        TIZEN_KEYS_TO_REGISTER.forEach(function (keyName) {
          try {
            global.tizen.tvinputdevice.registerKey(keyName);
          } catch (err) {
            // Sommige oudere/nieuwere afstandsbedieningen missen specifieke kleurtoetsen
          }
        });
      }
    } catch (e) {
      // Niet-Tizen omgeving (browser/simulator)
    }
  }

  // Vertaal ruwe keyCode / event.key naar logische TV-commando's
  function normalizeKey(e) {
    var code = e.keyCode || e.which;
    var key = e.key || '';

    if (code === 37 || key === 'ArrowLeft') return 'LEFT';
    if (code === 38 || key === 'ArrowUp') return 'UP';
    if (code === 39 || key === 'ArrowRight') return 'RIGHT';
    if (code === 40 || key === 'ArrowDown') return 'DOWN';
    if (code === 13 || key === 'Enter') return 'ENTER';

    // Samsung Tizen Return (10009), Browser Escape (27) en Backspace (8)
    if (code === 10009 || code === 27 || key === 'Escape') return 'BACK';
    if (code === 8 && !(document.activeElement && document.activeElement.tagName === 'INPUT')) {
      return 'BACK';
    }
    if (code === 10182) return 'EXIT';

    // Mediatoetsen Samsung Smart Remote + spatiebalk
    if (code === 10252 || code === 32 || key === ' ') {
      if (document.activeElement && document.activeElement.tagName === 'INPUT' && code === 32) {
        return 'TEXT';
      }
      return 'PLAY_PAUSE';
    }
    if (code === 415) return 'PLAY';
    if (code === 19) return 'PAUSE';
    if (code === 413) return 'STOP';
    if (code === 412 || key === '[') return 'REWIND';
    if (code === 417 || key === ']') return 'FAST_FORWARD';

    // Kleurtoetsen op Samsung afstandsbediening
    if (code === 403) return 'RED';
    if (code === 404) return 'GREEN';
    if (code === 405) return 'YELLOW';
    if (code === 406) return 'BLUE';
    if (code === 457 || key === 'i') return 'INFO';

    return 'OTHER';
  }

  global.NuvioKeys = {
    init: initTizenWebApis,
    normalize: normalizeKey,
    isTizenEnvironment: function () {
      var ua = (global.navigator && global.navigator.userAgent) || '';
      return ua.indexOf('Tizen') !== -1 || typeof global.tizen !== 'undefined';
    },
    exitApp: function () {
      try {
        if (global.tizen && global.tizen.application) {
          global.tizen.application.getCurrentApplication().exit();
          return true;
        }
      } catch (e) { /* negeer */ }
      return false;
    }
  };
})(window);
