// Hyphenates words too long for a line.
const SHY = "\u00AD", ZWSP = "\u200B";

/** Break points for one over-long word: after / _ and -, and a soft hyphen inside long runs of letters (never in numbers). */
export function breakable(word) {
  return word
    .replace(/([/_-])(?=\p{L})/gu, `$1${ZWSP}`)
    .replace(/\p{L}{8,}/gu, (run) => {
      const c = [...run];
      return c.map((ch, i) => (i >= 4 && i <= c.length - 4 ? SHY + ch : ch)).join("");
    });
}

const WORD = /[^\s\u00AD\u200B]{8,}/g;

function fix(node) {
  const text = node.data;
  if (text.length < 8 || text.includes(SHY) || !node.parentElement || node.parentElement.closest("textarea, script, style, svg")) return;
  const range = document.createRange();
  let out = "", from = 0;
  for (const m of text.matchAll(WORD)) {
    range.setStart(node, m.index);
    range.setEnd(node, m.index + m[0].length);
    const tops = [...range.getClientRects()].filter((r) => r.width > 1).map((r) => r.top);
    // Two lines for one word means the browser had to cut it.
    if (tops.length < 2 || Math.max(...tops) - Math.min(...tops) < 4) continue;
    out += text.slice(from, m.index) + breakable(m[0]);
    from = m.index + m[0].length;
  }
  if (from) node.data = out + text.slice(from);
}

export function watchLongWords(root = document.body) {
  const pending = new Set();
  let queued = false;
  const run = () => {
    queued = false;
    for (const el of pending) {
      if (!el.isConnected) continue;
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const nodes = el.nodeType === Node.TEXT_NODE ? [el] : [];
      while (walk.nextNode()) nodes.push(walk.currentNode);
      nodes.forEach(fix);
    }
    pending.clear();
  };
  const add = (node) => {
    pending.add(node);
    if (!queued) { queued = true; requestAnimationFrame(run); }
  };
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "characterData") add(m.target);
      else m.addedNodes.forEach(add);
    }
  }).observe(root, { childList: true, subtree: true, characterData: true });
  window.addEventListener("resize", () => add(root));
  add(root);
}
