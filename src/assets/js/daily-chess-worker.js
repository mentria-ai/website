importScripts('/assets/js/chess-engine.js', '/assets/js/daily-chess-mate.js');
self.onmessage = (e) => {
  const { id, pos, n } = e.data;
  self.postMessage({ id, answer: self.DailyMate.within(900, () => self.DailyMate.escape(pos, n)) || null });
};
