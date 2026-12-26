(() => {
  'use strict';
  const coarse = window.matchMedia('(pointer: coarse)');
  const SHOW = 2200;

  function address() {
    const el = document.querySelector('link[rel="canonical"]');
    return (el && el.href) || location.href.split(/[?#]/)[0];
  }

  async function send(text) {
    if (navigator.share && coarse.matches) {
      try { await navigator.share({ text }); return ''; } catch (e) { if (e.name === 'AbortError') return ''; }
    }
    return window.MentriaUI && (await window.MentriaUI.copyText(text)) ? 'done' : 'failed';
  }

  function wire(button, text) {
    const parts = [...button.querySelectorAll('[data-say]')];
    const show = (name) => parts.forEach((el) => { el.hidden = el.dataset.say !== name; });
    let timer = 0;
    button.addEventListener('click', async () => {
      const how = await send(`${text()}\n${address()}`);
      if (!how) return;
      show(how);
      clearTimeout(timer);
      timer = setTimeout(() => show('share'), SHOW);
    });
  }

  window.ScoreShare = { wire };
})();
