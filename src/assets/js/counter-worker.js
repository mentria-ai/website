(function (root) {
  'use strict';

  const busy = typeof root.importScripts === 'function';
  if (busy) {
    const v = root.location.search;
    root.importScripts('/assets/js/counter-model.js' + v, '/assets/js/counter-paper.js' + v);
  }

  function survey(text, ask) {
    const { CounterModel: Model, CounterPaper: Paper } = root;
    const opts = { crlf: ask.crlf };
    const counts = Model.count(text, opts);
    const paper = Paper.layout(text, { rows: ask.rows, pair: ask.pair });
    delete paper.text;
    const limit = ask.limit;
    const sms = limit && limit.unit === 'sms' ? Model.sms(text) : null;
    let value = counts.chars;
    let over = -1;
    if (limit) {
      value = sms ? sms.units : limit.unit === 'sheets' ? paper.sheets : limit.unit === 'post' ? Model.post(text).count : counts[limit.unit];
      if (limit.unit === 'sheets') over = Paper.overAt(paper, limit.max);
      else if (limit.max && value > limit.max) over = Model.indexAt(text, limit.unit, limit.max, opts);
    }
    return { counts, paper, sms, value, over };
  }

  root.CounterSurvey = survey;
  if (busy) {
    root.onmessage = (e) => {
      root.postMessage({ id: e.data.id, started: true });
      const made = survey(e.data.text, e.data.ask);
      const p = made.paper;
      root.postMessage({ id: e.data.id, made }, [p.starts, p.ends, p.hangs, p.from, p.heads, p.tails].map((a) => a.buffer));
    };
  }
})(self);
