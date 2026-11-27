/**
 * dpad.js — 2D Ruimtelijke D-pad Focus-engine voor 10ft Smart TV UI
 * Berekent automatisch het dichtstbijzijnde focusbare element in de gekozen
 * richting (UP / DOWN / LEFT / RIGHT) op basis van getBoundingClientRect().
 */
(function (global) {
  'use strict';

  var currentFocus = null;
  var scopeSelector = '#nuvio-root';

  function isVisible(el) {
    if (!el || el.disabled) return false;
    if (el.closest('.is-hidden')) return false;
    var screen = el.closest('.tv-screen');
    if (screen && !screen.classList.contains('is-active')) return false;
    var rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function getCandidates() {
    var root = document.querySelector(scopeSelector) || document;
    var nodes = root.querySelectorAll('.focusable');
    var list = [];
    for (var i = 0; i < nodes.length; i++) {
      if (isVisible(nodes[i])) {
        list.push(nodes[i]);
      }
    }
    return list;
  }

  function setFocus(el, shouldScroll) {
    if (!el || !isVisible(el)) return false;
    if (currentFocus && currentFocus !== el) {
      currentFocus.classList.remove('tv-focused');
    }
    currentFocus = el;
    el.classList.add('tv-focused');
    try {
      el.focus({ preventScroll: true });
    } catch (e) {
      el.focus();
    }
    if (shouldScroll !== false) {
      try {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      } catch (e) {
        el.scrollIntoView(false);
      }
    }
    return true;
  }

  function getCenter(rect) {
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2
    };
  }

  function move(direction) {
    var candidates = getCandidates();
    if (!candidates.length) return false;

    if (!currentFocus || !isVisible(currentFocus)) {
      return setFocus(candidates[0]);
    }

    var originRect = currentFocus.getBoundingClientRect();
    var origin = getCenter(originRect);
    var best = null;
    var bestScore = Infinity;

    for (var i = 0; i < candidates.length; i++) {
      var cand = candidates[i];
      if (cand === currentFocus) continue;
      var rect = cand.getBoundingClientRect();
      var target = getCenter(rect);

      var dx = target.x - origin.x;
      var dy = target.y - origin.y;

      var valid = false;
      var primaryDist = 0;
      var crossDist = 0;

      if (direction === 'RIGHT' && dx > 6) {
        valid = true;
        primaryDist = dx;
        crossDist = Math.abs(dy);
      } else if (direction === 'LEFT' && dx < -6) {
        valid = true;
        primaryDist = -dx;
        crossDist = Math.abs(dy);
      } else if (direction === 'DOWN' && dy > 6) {
        valid = true;
        primaryDist = dy;
        crossDist = Math.abs(dx);
      } else if (direction === 'UP' && dy < -6) {
        valid = true;
        primaryDist = -dy;
        crossDist = Math.abs(dx);
      }

      if (!valid) continue;

      // Weging: directe uitlijning op dezelfde rij/kolom krijgt sterke voorkeur
      var score = primaryDist + crossDist * 2.6;
      if (score < bestScore) {
        bestScore = score;
        best = cand;
      }
    }

    if (best) {
      return setFocus(best);
    }
    return false;
  }

  function focusFirstIn(containerSelector) {
    var container = document.querySelector(containerSelector);
    if (!container) return false;
    var nodes = container.querySelectorAll('.focusable');
    for (var i = 0; i < nodes.length; i++) {
      if (isVisible(nodes[i])) {
        return setFocus(nodes[i]);
      }
    }
    return false;
  }

  global.NuvioDpad = {
    setScope: function (selector) {
      scopeSelector = selector || '#nuvio-root';
    },
    setFocus: setFocus,
    getFocused: function () {
      return currentFocus;
    },
    move: move,
    focusFirstIn: focusFirstIn,
    activateFocused: function () {
      if (currentFocus && isVisible(currentFocus)) {
        currentFocus.click();
        return true;
      }
      return false;
    }
  };
})(window);
