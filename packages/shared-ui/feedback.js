(function () {
  'use strict';
  if (window.IridescentlyFeedback) return;

  var stackEl = null;
  var dialogEl = null;
  var activeResolve = null;

  function ensureStack() {
    if (stackEl && stackEl.isConnected) return stackEl;
    stackEl = document.createElement('div');
    stackEl.className = 'qc-toast-stack';
    document.body.appendChild(stackEl);
    return stackEl;
  }

  function toast(message, opts) {
    opts = opts || {};
    var tone = opts.tone === 'success' || opts.tone === 'error' ? opts.tone : 'info';
    var duration = typeof opts.duration === 'number' && opts.duration > 0 ? opts.duration : 3500;
    var stack = ensureStack();
    var item = document.createElement('div');
    item.className = 'qc-toast qc-toast--' + tone;
    item.setAttribute('role', tone === 'error' ? 'alert' : 'status');
    item.setAttribute('aria-live', tone === 'error' ? 'assertive' : 'polite');
    item.textContent = String(message == null ? '' : message);
    stack.appendChild(item);
    setTimeout(function () {
      item.remove();
    }, duration);
    return item;
  }

  function ensureDialog() {
    if (dialogEl && dialogEl.isConnected) return dialogEl;
    dialogEl = document.createElement('dialog');
    dialogEl.className = 'qc-dialog';

    var form = document.createElement('form');
    form.method = 'dialog';

    var title = document.createElement('h3');
    title.className = 'qc-dialog__title';
    form.appendChild(title);

    var body = document.createElement('p');
    body.className = 'qc-dialog__body';
    form.appendChild(body);

    var input = document.createElement('input');
    input.className = 'qc-dialog__input';
    input.hidden = true;
    form.appendChild(input);

    var actions = document.createElement('div');
    actions.className = 'qc-dialog__actions';

    var cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'qc-dialog__btn qc-dialog__btn--ghost';
    cancelBtn.dataset.role = 'cancel';

    var confirmBtn = document.createElement('button');
    confirmBtn.type = 'submit';
    confirmBtn.className = 'qc-dialog__btn qc-dialog__btn--primary';
    confirmBtn.dataset.role = 'confirm';

    actions.appendChild(cancelBtn);
    actions.appendChild(confirmBtn);
    form.appendChild(actions);
    dialogEl.appendChild(form);
    document.body.appendChild(dialogEl);

    dialogEl.addEventListener('click', function (ev) {
      if (ev.target === dialogEl && dialogEl.open) {
        dialogEl.close('cancel');
      }
    });

    return dialogEl;
  }

  function openModal(mode, rawOpts) {
    var opts = typeof rawOpts === 'string' ? { message: rawOpts } : (rawOpts || {});
    var dlg = ensureDialog();
    if (dlg.open && activeResolve) {
      var prev = activeResolve;
      activeResolve = null;
      dlg.close('cancel');
      prev(mode === 'prompt' ? null : false);
    }

    var titleEl = dlg.querySelector('.qc-dialog__title');
    var bodyEl = dlg.querySelector('.qc-dialog__body');
    var inputEl = dlg.querySelector('.qc-dialog__input');
    var cancelBtn = dlg.querySelector('[data-role="cancel"]');
    var confirmBtn = dlg.querySelector('[data-role="confirm"]');
    var form = dlg.querySelector('form');
    var trigger = document.activeElement;

    titleEl.textContent = opts.title || (mode === 'prompt' ? '请输入' : '请确认');
    bodyEl.textContent = String(opts.message || '');
    cancelBtn.textContent = opts.cancelText || '取消';
    confirmBtn.textContent = opts.confirmText || '确定';
    confirmBtn.className = 'qc-dialog__btn ' + (opts.danger ? 'qc-dialog__btn--danger' : 'qc-dialog__btn--primary');

    if (mode === 'prompt') {
      inputEl.hidden = false;
      inputEl.type = opts.inputType || 'text';
      inputEl.placeholder = opts.placeholder || '';
      inputEl.value = opts.defaultValue != null ? String(opts.defaultValue) : '';
    } else {
      inputEl.hidden = true;
      inputEl.value = '';
    }

    return new Promise(function (resolve) {
      activeResolve = resolve;
      var settled = false;

      function finish(val) {
        if (settled) return;
        settled = true;
        activeResolve = null;
        form.removeEventListener('submit', onSubmit);
        cancelBtn.removeEventListener('click', onCancel);
        dlg.removeEventListener('cancel', onDialogCancel);
        dlg.removeEventListener('close', onClose);
        inputEl.value = '';
        if (trigger && typeof trigger.focus === 'function' && trigger.isConnected) {
          try { trigger.focus({ preventScroll: true }); } catch (e) { trigger.focus(); }
        }
        resolve(val);
      }

      function onSubmit(ev) {
        ev.preventDefault();
        var val = mode === 'prompt' ? inputEl.value : true;
        dlg.close('confirm');
        finish(val);
      }

      function onCancel() {
        dlg.close('cancel');
        finish(mode === 'prompt' ? null : false);
      }

      function onDialogCancel(ev) {
        ev.preventDefault();
        onCancel();
      }

      function onClose() {
        finish(mode === 'prompt' ? null : false);
      }

      form.addEventListener('submit', onSubmit);
      cancelBtn.addEventListener('click', onCancel);
      dlg.addEventListener('cancel', onDialogCancel);
      dlg.addEventListener('close', onClose);

      dlg.showModal();
      if (mode === 'prompt') {
        inputEl.focus();
        inputEl.select();
      } else if (opts.danger) {
        cancelBtn.focus();
      } else {
        confirmBtn.focus();
      }
    });
  }

  function confirmDialog(opts) {
    return openModal('confirm', opts);
  }

  function promptDialog(opts) {
    return openModal('prompt', opts);
  }

  window.IridescentlyFeedback = {
    toast: toast,
    confirmDialog: confirmDialog,
    promptDialog: promptDialog,
  };
})();
