(function () {
  'use strict';

  const T = window.FANCY_WORDS;
  const UI = window.MentriaUI;
  const Store = window.MentriaStore;
  const Fancy = window.FancyText;
  const $ = (id) => document.getElementById(id);
  const box = $('ft-text');
  if (!box || !Fancy) return;

  const KEY = 'fancy_text_draft';
  const KEEP = 100000;
  const PLAIN = /[A-Za-z0-9]/;
  const say = (line, name) => line.replace('{name}', name);
  const touch = window.matchMedia('(pointer: coarse)');

  const rows = [...document.querySelectorAll('[data-style]')].map((el) => {
    const name = el.querySelector('.ft__name').textContent;
    const button = el.querySelector('.ft__copy');
    button.setAttribute('aria-label', say(T.copy_name, name));
    return { el, name, button, id: el.dataset.style, view: el.querySelector('.ft__view') };
  });

  let copied = null;
  let resting = 0;
  function settle() {
    clearTimeout(resting);
    if (copied) copied.el.classList.remove('is-copied');
    copied = null;
    $('ft-live').textContent = '';
  }

  function draw() {
    settle();
    const text = box.value;
    const some = !!text.trim();
    $('ft').classList.toggle('is-empty', !some);
    $('ft-clear').hidden = !text;
    for (const row of rows) {
      row.view.textContent = Fancy.preview(row.id, some ? text : T.sample);
      row.button.disabled = !some;
    }
    $('ft-same').hidden = !some || PLAIN.test(text) || PLAIN.test(text.normalize('NFD'));
  }

  function copy(row) {
    const text = box.value;
    const made = Fancy.make(row.id, text);
    UI.copyText(made).then((ok) => {
      if (box.value !== text) return;
      settle();
      if (!ok) {
        row.view.textContent = made;
        getSelection().selectAllChildren(row.view);
        UI.toast(T.copy_failed, { duration: 5000 });
        return;
      }
      copied = row;
      row.el.classList.add('is-copied');
      $('ft-live').textContent = say(T.copied, row.name);
      resting = setTimeout(settle, 1800);
    });
  }
  for (const row of rows) row.button.addEventListener('click', () => copy(row));

  let saving = 0;
  let dirty = false;
  function kept(ok) {
    $('ft-kept').textContent = ok ? T.kept : T.not_kept;
    $('ft-kept').classList.toggle('is-bad', !ok);
  }
  function save() {
    clearTimeout(saving);
    if (!dirty) return;
    dirty = false;
    const text = box.value;
    const fits = text.length <= KEEP;
    let ok = !!Store;
    if (Store && !text) Store.remove('tools', KEY);
    else if (Store && fits) ok = Store.set('tools', KEY, text) !== false;
    kept(!text || (fits && ok));
  }
  function touched() {
    dirty = true;
    clearTimeout(saving);
    saving = setTimeout(save, 400);
    draw();
  }
  function catchUp() {
    if (!Store || dirty) return;
    const now = Store.get('tools', KEY);
    const next = typeof now === 'string' ? now : '';
    if (next === box.value) return;
    box.value = next;
    draw();
  }

  box.addEventListener('input', touched);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  document.addEventListener('mentria:localereload', save);
  window.addEventListener('pagehide', save);
  window.addEventListener('pageshow', (e) => { if (e.persisted) catchUp(); });
  window.addEventListener('storage', (e) => {
    if (e.key === 'mentria.store.tools.' + KEY && !(document.hasFocus() && document.activeElement === box)) catchUp();
  });

  $('ft-clear').addEventListener('click', () => {
    const before = box.value;
    box.value = '';
    touched();
    save();
    if (touch.matches) $('ft-list-title').focus({ preventScroll: true });
    else box.focus();
    UI.undoToast(T.cleared, () => {
      const since = box.value;
      box.value = since ? before + '\n' + since : before;
      touched();
      save();
    });
  });

  draw();
})();
