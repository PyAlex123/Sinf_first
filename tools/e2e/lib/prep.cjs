// Stage 9, L2: a teacher's first start of a lesson asks «Вы ещё не подготовились к уроку». The
// scenarios written before that are about other things: for them the question is answered «Всё
// равно начать» the moment it comes up. `l2.cjs` checks the question itself and does not use this.
const answer = () => {
  if (window.__startsAnyway) return;
  window.__startsAnyway = true;
  new MutationObserver(() => {
    document.querySelector('dialog[open] [data-choice="start"]')?.click();
  }).observe(document, { subtree: true, childList: true, attributes: true });
};

exports.startAnyway = async (page) => {
  // For every page loaded from now on, and for the one that is open already.
  await page.addInitScript(answer);
  await page.evaluate(answer).catch(() => undefined);
};
