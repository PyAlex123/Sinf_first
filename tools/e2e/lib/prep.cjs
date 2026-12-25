// Stage 9: a lesson started by its button now asks a teacher who has not read its preparation
// «Вы ещё не подготовились к уроку» (L2) and opens in a waiting room (L7). The scenarios written
// before that are about other things: for them the question is answered «Всё равно начать» and the
// lesson is started from the waiting room the moment either comes up. `l2.cjs` and `l7.cjs` check
// the two themselves and do not use this. The lesson's own feedback window on the results page
// (fix_bug F1) is put off with «Позже» the same way; `l5.cjs` checks it and does not use this.
const answer = () => {
  if (window.__startsAnyway) return;
  window.__startsAnyway = true;
  new MutationObserver(() => {
    document.querySelector('dialog[open] [data-choice="start"]')?.click();
    document.querySelector('[data-lobby-start]')?.click();
    document.querySelector('dialog[open] [data-feedback-later]')?.click();
  }).observe(document, { subtree: true, childList: true, attributes: true });
};

exports.startAnyway = async (page) => {
  // For every page loaded from now on, and for the one that is open already.
  await page.addInitScript(answer);
  await page.evaluate(answer).catch(() => undefined);
};
