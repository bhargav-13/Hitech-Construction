import { EXACT_WORDS, plainWords } from "@/lib/naming";

/**
 * Shows the app's own words in the chosen language without every screen having to know about it.
 *
 * The screens are written in English. This watches what they draw and swaps the text of a label
 * when the dictionary has that exact label; anything else (names, notes, amounts) is left alone.
 * Only the text inside an existing node changes, never the nodes themselves, so React's own updates
 * carry on as normal and switching back restores the original words.
 */
type Translate = (text: string) => string | null;

const ATTRS = ["placeholder", "title", "aria-label"] as const;
const SKIP = "[data-no-i18n],script,style,code,textarea,[contenteditable=''],[contenteditable='true']";

interface Seen {
  source: string;
  shown: string;
}

export function startTranslating(root: HTMLElement, translate: Translate | null): () => void {
  const words = (source: string): string => {
    const trimmed = source.trim();
    if (!trimmed || !/[A-Za-z]/.test(trimmed)) return source;
    const english = EXACT_WORDS[trimmed] ?? plainWords(trimmed);
    const out = translate?.(english) ?? english;
    return out === trimmed ? source : source.replace(trimmed, () => out);
  };

  const doText = (node: Text) => {
    const parent = node.parentElement;
    if (!parent || parent.closest(SKIP)) return;
    // An <option> without a value sends its text to the server, so its text must not change.
    if (parent.tagName === "OPTION" && !parent.hasAttribute("value")) return;
    const now = node.nodeValue ?? "";
    const before = textSeen.get(node);
    const source = before && before.shown === now ? before.source : now;
    const shown = words(source);
    if (shown !== now) node.nodeValue = shown;
    if (shown !== source) textSeen.set(node, { source, shown });
    else textSeen.delete(node);
  };

  const doAttrs = (el: Element) => {
    if (el.closest("[data-no-i18n]")) return;
    for (const attr of ATTRS) {
      const now = el.getAttribute(attr);
      if (now == null) continue;
      const seen = attrSeen.get(el) ?? {};
      const before = seen[attr];
      const source = before && before.shown === now ? before.source : now;
      const shown = words(source);
      if (shown !== now) el.setAttribute(attr, shown);
      if (shown !== source) seen[attr] = { source, shown };
      else delete seen[attr];
      attrSeen.set(el, seen);
    }
  };

  const doTree = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) return doText(node as Text);
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    if (el.matches(SKIP)) return doAttrs(el);
    doAttrs(el);
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === Node.TEXT_NODE) doText(n as Text);
      else doAttrs(n as Element);
    }
  };

  const observer = new MutationObserver((changes) => {
    for (const c of changes) {
      if (c.type === "characterData") doText(c.target as Text);
      else if (c.type === "attributes") doAttrs(c.target as Element);
      else c.addedNodes.forEach(doTree);
    }
    // Our own writes are not news.
    observer.takeRecords();
  });

  doTree(root);
  observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] });
  return () => observer.disconnect();
}

/** What each node said before it was changed. Kept across language switches. */
const textSeen = new WeakMap<Text, Seen>();
const attrSeen = new WeakMap<Element, Partial<Record<(typeof ATTRS)[number], Seen>>>();
