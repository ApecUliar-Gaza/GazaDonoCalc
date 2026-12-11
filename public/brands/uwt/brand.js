// UWT spells it "zakat". Swap the visible spelling everywhere, including chat messages added later.
(() => {
  const swap = (t) => t.replace(/Zakah/g, 'Zakat').replace(/zakah/g, 'zakat');
  const fix = (root) => {
    if (!root || !root.nodeType) return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) { const v = swap(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; }
    if (root.querySelectorAll) root.querySelectorAll('[placeholder]').forEach((el) => { el.placeholder = swap(el.placeholder); });
  };
  fix(document.body);
  new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => fix(n.nodeType === 3 ? (n.parentNode || null) : n)))).observe(document.body, { childList: true, subtree: true, characterData: false });
})();
