// Native buttons keep their ordinary activation and click handlers. Within a palette
// arrows move focus for comparison; within tabs an arrow also opens the new tab.
(() => {
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const field = event.target;
    if (event.key === 'Escape' && field instanceof HTMLInputElement && field.matches('[data-clear-search]') && field.value) {
      event.preventDefault();
      field.value = '';
      field.dispatchEvent(new Event('input', {bubbles: true}));
      return;
    }
    const button = event.target.closest?.('button');
    const group = button?.closest('[data-choice-navigation]');
    if (!group) return;
    const options = Array.from(group.querySelectorAll('button:not(:disabled)')).filter(el => el.getClientRects().length);
    const index = options.indexOf(button);
    if (index < 0) return;
    const grid = group.dataset.choiceNavigation === 'grid';
    const columns = grid ? Math.max(1, getComputedStyle(group).gridTemplateColumns.trim().split(/\s+/).length) : 1;
    const steps = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns };
    let next;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = options.length - 1;
    else if (event.key in steps) {
      next = index + steps[event.key];
      next = grid ? Math.max(0, Math.min(options.length - 1, next)) : (next + options.length) % options.length;
    } else return;
    event.preventDefault();
    if (!grid) options[next].click();
    const current = group.querySelectorAll('button:not(:disabled)');
    const target = options[next].isConnected ? options[next] : current[next];
    target?.focus({preventScroll: true});
    target?.scrollIntoView({block:'nearest', inline:'nearest'});
  });
  document.addEventListener('focusin', event => {
    const button = event.target.closest?.('[data-choice-navigation="grid"] button');
    if (!button) return;
    const grid = button.closest('[data-choice-navigation]');
    for (const previous of grid.querySelectorAll('button[tabindex="0"]')) previous.tabIndex = -1;
    button.tabIndex = 0;
  });
})();
