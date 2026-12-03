/* Chapter reveal only: 展开这一列始终由点击门扇决定，滚动不抢动作。 */
(function () {
  'use strict';
  var form = document.getElementById('charForm');
  var basic = document.getElementById('registrationBasics');
  var palette = document.getElementById('registrationPalette');
  var registration = document.getElementById('characterRegistration');
  var mount = document.getElementById('registrationMount');
  if (!form || !basic || !palette) return;
  form.insertBefore(basic, palette);
  if (mount && registration && registration.parentNode !== mount) mount.appendChild(registration);
  var cleanups = [];
  function listen(target, type, callback, options) {
    target.addEventListener(type, callback, options);
    cleanups.push(function () { target.removeEventListener(type, callback, options); });
  }
  var chapters = Array.from(form.children).filter(function (node) { return node.classList.contains('section'); });
  chapters.forEach(function (node) { node.classList.add('form-chapter'); });
  if (window.IntersectionObserver) {
    var reveal = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) entry.target.classList.add('is-revealed');
        else if (entry.boundingClientRect.top > innerHeight * .88) entry.target.classList.remove('is-revealed');
      });
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0 });
    chapters.forEach(function (node) { reveal.observe(node); });
    cleanups.push(function () { reveal.disconnect(); });
  } else chapters.forEach(function (node) { node.classList.add('is-revealed'); });
  listen(form, 'focusin', function (event) {
    var chapter = event.target.closest('.form-chapter');
    if (chapter) chapter.classList.add('is-revealed');
  });
  listen(window, 'pagehide', function () { cleanups.forEach(function (remove) { remove(); }); }, { once: true });
})();
