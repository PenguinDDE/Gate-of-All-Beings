/* Keep the editor and its draft mounted while switching registration views. */
(function () {
  'use strict';
  var form = document.getElementById('charForm');
  var saved = document.getElementById('savedSection');
  var registration = document.getElementById('characterRegistration');
  var mount = document.getElementById('registrationMount');
  var modes = registration.querySelector('.registration-modes');
  var hint = registration.querySelector('.registration-reading-hint');
  var basics = document.getElementById('registrationBasics');
  var palette = document.getElementById('registrationPalette');
  if (basics && palette) form.insertBefore(basics, palette);
  mount.appendChild(registration);
  Array.from(form.children).filter(node => node.classList.contains('section'))
    .forEach(node => node.classList.add('form-chapter', 'is-revealed'));

  function showEditor(editing) {
    form.hidden = !editing;
    saved.hidden = editing;
    hint.hidden = !editing;
    for (const button of modes.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.getAttribute('aria-controls') === (editing ? form.id : saved.id)));
    }
  }
  modes.addEventListener('click', function (event) {
    var button = event.target.closest('button[aria-controls]');
    if (button) showEditor(button.getAttribute('aria-controls') === form.id);
  });
  document.addEventListener('huiguan:edit-registration', function () { showEditor(true); });
  window.addEventListener('hashchange', function () { if (location.hash === '#charForm') showEditor(true); });
  showEditor(true);
})();
