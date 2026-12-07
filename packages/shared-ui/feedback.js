(function () {
  'use strict';
  if (window.IridescentlyFeedback) return;

  var stackEl = null;
  var dialogEl = null;
  var nextSession = 0;
  var activeSession = 0;
  var activeFinish = null;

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
    var hasDuration = typeof opts.duration === 'number';
    var duration = hasDuration ? opts.duration : 3500;
    var persistent = duration === 0;
    var stack = ensureStack();
    var item = document.createElement('div');
    item.className = 'qc-toast qc-toast--' + tone;
    item.setAttribute('role', tone === 'error' ? 'alert' : 'status');
    item.setAttribute('aria-live', tone === 'error' ? 'assertive' : 'polite');

    var text = document.createElement('span');
    text.className = 'qc-toast__text';
    text.textContent = String(message == null ? '' : message);
    item.appendChild(text);

    if (tone === 'error' || persistent) {
      var closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'qc-toast__close';
      closeBtn.setAttribute('aria-label', '关闭提示');
      closeBtn.textContent = '×';
      closeBtn.addEventListener('click', function () {
        item.remove();
      });
      item.appendChild(closeBtn);
    }

    stack.appendChild(item);
    if (!persistent && duration > 0) {
      setTimeout(function () {
        item.remove();
      }, duration);
    }
    return item;
  }

  function ensureDialog() {
    if (dialogEl && dialogEl.isConnected) return dialogEl;
    dialogEl = document.createElement('dialog');
    dialogEl.className = 'qc-dialog';
    dialogEl.setAttribute('aria-labelledby', 'qc-dialog-title');
    dialogEl.setAttribute('aria-describedby', 'qc-dialog-body');

    var form = document.createElement('form');
    form.method = 'dialog';

    var title = document.createElement('h3');
    title.id = 'qc-dialog-title';
    title.className = 'qc-dialog__title';
    form.appendChild(title);

    var body = document.createElement('p');
    body.id = 'qc-dialog-body';
    body.className = 'qc-dialog__body';
    form.appendChild(body);

    var label = document.createElement('label');
    label.className = 'qc-dialog__label';
    label.setAttribute('for', 'qc-dialog-input');
    label.hidden = true;
    form.appendChild(label);

    var input = document.createElement('input');
    input.id = 'qc-dialog-input';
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
      if (!dialogEl.open) return;
      var rect = dialogEl.getBoundingClientRect();
      var outside = ev.clientX < rect.left || ev.clientX > rect.right ||
        ev.clientY < rect.top || ev.clientY > rect.bottom;
      if (outside && activeFinish) {
        activeFinish(undefined, true);
      }
    });

    return dialogEl;
  }

  function openModal(mode, rawOpts) {
    var opts = typeof rawOpts === 'string' ? { message: rawOpts } : (rawOpts || {});
    var dlg = ensureDialog();
    if (activeFinish) {
      activeFinish(mode === 'prompt' ? null : false, true);
    } else if (dlg.open) {
      dlg.close('cancel');
    }

    var sessionId = ++nextSession;
    activeSession = sessionId;

    var titleEl = dlg.querySelector('#qc-dialog-title');
    var bodyEl = dlg.querySelector('#qc-dialog-body');
    var labelEl = dlg.querySelector('.qc-dialog__label');
    var inputEl = dlg.querySelector('#qc-dialog-input');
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
      labelEl.hidden = false;
      labelEl.textContent = opts.inputLabel || opts.title || '输入内容';
      inputEl.hidden = false;
      inputEl.type = opts.inputType || 'text';
      inputEl.placeholder = opts.placeholder || '';
      inputEl.value = opts.defaultValue != null ? String(opts.defaultValue) : '';
    } else {
      labelEl.hidden = true;
      labelEl.textContent = '';
      inputEl.hidden = true;
      inputEl.value = '';
    }

    return new Promise(function (resolve) {
      var settled = false;

      function finish(val, shouldClose) {
        if (settled || sessionId !== activeSession) return;
        settled = true;
        activeSession = 0;
        activeFinish = null;
        form.removeEventListener('submit', onSubmit);
        cancelBtn.removeEventListener('click', onCancel);
        dlg.removeEventListener('cancel', onDialogCancel);
        dlg.removeEventListener('close', onClose);
        var resolvedVal = val === undefined ? (mode === 'prompt' ? null : false) : val;
        inputEl.value = '';
        if (shouldClose && dlg.open) {
          dlg.close(resolvedVal === true || typeof resolvedVal === 'string' ? 'confirm' : 'cancel');
        }
        if (trigger && typeof trigger.focus === 'function' && trigger.isConnected) {
          try { trigger.focus({ preventScroll: true }); } catch (e) { trigger.focus(); }
        }
        resolve(resolvedVal);
      }

      activeFinish = finish;

      function onSubmit(ev) {
        ev.preventDefault();
        if (sessionId !== activeSession) return;
        var val = mode === 'prompt' ? inputEl.value : true;
        finish(val, true);
      }

      function onCancel() {
        if (sessionId !== activeSession) return;
        finish(mode === 'prompt' ? null : false, true);
      }

      function onDialogCancel(ev) {
        ev.preventDefault();
        onCancel();
      }

      function onClose() {
        if (dlg.open || sessionId !== activeSession) return;
        finish(mode === 'prompt' ? null : false, false);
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
