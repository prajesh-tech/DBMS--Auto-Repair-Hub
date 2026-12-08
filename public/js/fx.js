/* UI effects: smooth cursor, button ripple, jelly filter pills, border glow, night stars.
 * Pure progressive enhancement: if anything here fails, the app still works.
 * Everything is off for prefers-reduced-motion; cursor/glow are off on touch devices. */
(function () {
  'use strict';
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  /* ---------------------------------------------------------------
   * 1. Button ripple (every <button> / .btn / [role=button])
   * ------------------------------------------------------------- */
  function initRipple() {
    if (reduce) return;
    var SEL = 'button, .btn, [role="button"], input[type="submit"], input[type="button"]';
    document.addEventListener('pointerdown', function (e) {
      if (e.button && e.button !== 0) return;
      var host = e.target.closest && e.target.closest(SEL);
      if (!host || host.disabled || host.getAttribute('aria-disabled') === 'true') return;
      if (host.tagName === 'INPUT') return; // void element, can't hold children
      var rect = host.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      var prevOverflow = host.style.overflow;
      var prevPosition = host.style.position;
      if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
      host.style.overflow = 'hidden';

      var size = Math.max(rect.width, rect.height) * 2.2;
      var ripple = document.createElement('span');
      ripple.className = 'fx-ripple';
      ripple.setAttribute('aria-hidden', 'true');
      ripple.style.width = ripple.style.height = size + 'px';
      ripple.style.left = (e.clientX - rect.left - size / 2) + 'px';
      ripple.style.top = (e.clientY - rect.top - size / 2) + 'px';
      host.appendChild(ripple);

      var done = function () {
        if (ripple.parentNode) ripple.parentNode.removeChild(ripple);
        if (!host.querySelector(':scope > .fx-ripple')) {
          host.style.overflow = prevOverflow;
          host.style.position = prevPosition;
        }
      };
      ripple.addEventListener('animationend', done);
      setTimeout(done, 450);
    }, { passive: true });
  }

  /* ---------------------------------------------------------------
   * 2. Smooth cursor (mouse devices only)
   * ------------------------------------------------------------- */
  function initCursor() {
    if (reduce || !finePointer) return;
    var el = document.createElement('div');
    el.className = 'smooth-cursor';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<svg viewBox="0 0 28 30" width="28" height="30"><path d="M3 2 L3 22.5 L8.6 17.6 L12.3 26.2 L16.1 24.6 L12.4 16.2 L19.8 15.9 Z" /></svg>';
    document.body.appendChild(el);

    var tx = -100, ty = -100;        // target (real mouse)
    var x = -100, y = -100;          // drawn position
    var rot = 0, rotTarget = 0, scale = 1, scaleTarget = 1;
    var raf = 0, lastMove = 0, shown = false, textMode = false;
    var FOLLOW = 0.78;               // 1 = glued to the mouse; higher = less lag

    function frame() {
      raf = 0;
      var now = performance.now();
      x += (tx - x) * FOLLOW;
      y += (ty - y) * FOLLOW;
      if (now - lastMove > 60) rotTarget = 0;
      rot += (rotTarget - rot) * 0.35;
      scale += (scaleTarget - scale) * 0.4;
      el.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0) rotate(' + rot.toFixed(1) + 'deg) scale(' + scale.toFixed(3) + ')';
      var moving = Math.abs(tx - x) > 0.1 || Math.abs(ty - y) > 0.1 || Math.abs(rot - rotTarget) > 0.2 || Math.abs(scale - scaleTarget) > 0.005;
      if (moving) raf = requestAnimationFrame(frame);
    }
    function kick() { if (!raf) raf = requestAnimationFrame(frame); }

    function setTextMode(on) {
      if (on === textMode) return;
      textMode = on;
      document.documentElement.classList.toggle('cursor-text-mode', on);
      el.classList.toggle('is-hidden', on || !shown);
    }

    document.addEventListener('pointermove', function (e) {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      var dx = e.clientX - tx, dy = e.clientY - ty;
      tx = e.clientX; ty = e.clientY;
      if (!shown) {
        shown = true; x = tx; y = ty;
        document.documentElement.classList.add('has-smooth-cursor');
        el.classList.remove('is-hidden');
      }
      var speed = Math.sqrt(dx * dx + dy * dy);
      if (speed > 2) {
        // tilt the arrow a little towards the direction of travel
        rotTarget = Math.max(-18, Math.min(18, dx * 0.6));
        lastMove = performance.now();
      }
      var t = e.target;
      setTextMode(!!(t.closest && t.closest('input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]), textarea, [contenteditable="true"]')));
      scaleTarget = (t.closest && t.closest('a, button, [role="button"], select, label, summary, .cursor-pointer')) ? 1.18 : 1;
      kick();
    }, { passive: true });

    document.addEventListener('pointerdown', function () { scaleTarget = 0.85; kick(); }, { passive: true });
    document.addEventListener('pointerup', function () { scaleTarget = 1; kick(); }, { passive: true });
    document.documentElement.addEventListener('mouseleave', function () { el.classList.add('is-hidden'); });
    document.documentElement.addEventListener('mouseenter', function () { if (shown && !textMode) el.classList.remove('is-hidden'); });
  }

  /* ---------------------------------------------------------------
   * 3. Jelly segmented filters (Today / 7 Days / All Time, All / Pending ...)
   * ------------------------------------------------------------- */
  function initJelly() {
    var groups = document.querySelectorAll('[role="group"]');
    Array.prototype.forEach.call(groups, function (group) {
      var items = group.querySelectorAll(':scope > .tf-btn, :scope > .tbl-filter');
      if (!items.length || group.querySelector(':scope > .jelly-pill')) return;

      var pill = document.createElement('span');
      pill.className = 'jelly-pill';
      pill.setAttribute('aria-hidden', 'true');
      group.insertBefore(pill, group.firstChild);
      group.classList.add('jelly-ready');

      var current = null; // {l, t, w, h}
      function active() {
        return group.querySelector(':scope > .bg-secondary, :scope > .active-timeframe');
      }
      function rectOf(btn) {
        return { l: btn.offsetLeft, t: btn.offsetTop, w: btn.offsetWidth, h: btn.offsetHeight };
      }
      function place(r) {
        pill.style.left = r.l + 'px'; pill.style.top = r.t + 'px';
        pill.style.width = r.w + 'px'; pill.style.height = r.h + 'px';
      }
      function sync(animate) {
        var btn = active();
        if (!btn || !btn.offsetWidth) { pill.style.opacity = '0'; current = null; return; }
        var next = rectOf(btn);
        pill.style.opacity = '1';
        if (current && animate && !reduce && pill.animate &&
            (current.l !== next.l || current.w !== next.w)) {
          var from = current;
          var left = Math.min(from.l, next.l);
          var right = Math.max(from.l + from.w, next.l + next.w);
          var dir = next.l > from.l ? 1 : -1;
          // 1) stretch to cover both buttons (the jelly "reaches"), 2) overshoot, 3) settle
          pill.animate([
            { left: from.l + 'px', width: from.w + 'px', top: next.t + 'px', height: next.h + 'px', transform: 'scale(1,1)', offset: 0 },
            { left: left + 'px', width: (right - left) + 'px', top: next.t + 'px', height: next.h + 'px', transform: 'scale(1,0.88)', offset: 0.38 },
            { left: (next.l + dir * 4) + 'px', width: (next.w + 6) + 'px', top: next.t + 'px', height: next.h + 'px', transform: 'scale(1,1.06)', offset: 0.72 },
            { left: next.l + 'px', width: next.w + 'px', top: next.t + 'px', height: next.h + 'px', transform: 'scale(1,1)', offset: 1 }
          ], { duration: 300, easing: 'cubic-bezier(0.34, 1.2, 0.5, 1)' });
        }
        place(next);
        current = next;
      }

      sync(false);
      new MutationObserver(function () { sync(true); })
        .observe(group, { attributes: true, attributeFilter: ['class'], subtree: true });
      if (window.ResizeObserver) new ResizeObserver(function () { sync(false); }).observe(group);
      window.addEventListener('resize', function () { sync(false); });
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { sync(false); });
    });
  }

  /* ---------------------------------------------------------------
   * 4. Border glow on cards (follows the cursor around the card edge)
   * ------------------------------------------------------------- */
  function initGlow() {
    if (!finePointer) return;
    var last = null, pending = null, raf = 0;

    function paint() {
      raf = 0;
      var e = pending; if (!e) return;
      var card = e.target.closest && e.target.closest('.glass-card');
      if (last && last !== card) last.style.setProperty('--edge-proximity', '0');
      last = card;
      if (!card) return;
      var r = card.getBoundingClientRect();
      var cx = r.width / 2, cy = r.height / 2;
      var x = e.clientX - r.left, y = e.clientY - r.top;
      var dx = x - cx, dy = y - cy;
      var kx = dx ? cx / Math.abs(dx) : Infinity;
      var ky = dy ? cy / Math.abs(dy) : Infinity;
      var edge = Math.min(Math.max(1 / Math.min(kx, ky), 0), 1);
      var angle = (Math.atan2(dy, dx) * 180 / Math.PI + 90 + 360) % 360;
      card.style.setProperty('--edge-proximity', (edge * 100).toFixed(1));
      card.style.setProperty('--cursor-angle', angle.toFixed(1) + 'deg');
      card.style.setProperty('--mx', x.toFixed(0) + 'px');
      card.style.setProperty('--my', y.toFixed(0) + 'px');
    }
    document.addEventListener('pointermove', function (e) {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      pending = e;
      if (!raf) raf = requestAnimationFrame(paint);
    }, { passive: true });
    document.documentElement.addEventListener('mouseleave', function () {
      if (last) last.style.setProperty('--edge-proximity', '0');
    });
  }

  /* ---------------------------------------------------------------
   * 5. Night sky (twinkling stars, shown only in the dark theme)
   * ------------------------------------------------------------- */
  function initStars() {
    var sky = document.createElement('div');
    sky.className = 'theme-stars';
    sky.setAttribute('aria-hidden', 'true');
    // deterministic pseudo-random so stars don't jump between pages
    var seed = 7;
    function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
    for (var i = 0; i < 46; i++) {
      var s = document.createElement('span');
      s.className = 'theme-star';
      var size = 1.6 + rnd() * 2.4;
      s.style.left = (rnd() * 100).toFixed(1) + '%';
      s.style.top = (rnd() * 100).toFixed(1) + '%';
      s.style.width = s.style.height = size.toFixed(1) + 'px';
      s.style.animationDelay = (rnd() * 3).toFixed(2) + 's';
      s.style.animationDuration = (2.4 + rnd() * 2.4).toFixed(2) + 's';
      sky.appendChild(s);
    }
    document.body.appendChild(sky);
  }

  function start() {
    try { initStars(); } catch (e) { }
    try { initRipple(); } catch (e) { }
    try { initCursor(); } catch (e) { }
    try { initGlow(); } catch (e) { }
    try { initJelly(); } catch (e) { }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
