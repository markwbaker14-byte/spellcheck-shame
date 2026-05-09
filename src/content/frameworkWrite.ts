/**
 * Replace the first occurrence of `oldSentence` in the host field with
 * `newSentence`, dispatching events that React-controlled inputs and
 * contenteditable frameworks (ProseMirror/Slate/Lexical) listen to.
 */
export function replaceSentence(field: HTMLElement, oldSentence: string, newSentence: string): boolean {
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
    const idx = field.value.indexOf(oldSentence);
    if (idx < 0) return false;
    const next = field.value.slice(0, idx) + newSentence + field.value.slice(idx + oldSentence.length);
    setNativeValue(field, next);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }
  if (field.isContentEditable) {
    return replaceInContentEditable(field, oldSentence, newSentence);
  }
  return false;
}

function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) setter.call(el, value);
  else el.value = value;
}

function replaceInContentEditable(root: HTMLElement, oldSentence: string, newSentence: string): boolean {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const t = node as Text;
    const i = t.data.indexOf(oldSentence);
    if (i >= 0) {
      const before = t.data.slice(0, i);
      const after = t.data.slice(i + oldSentence.length);
      t.data = before + newSentence + after;
      const evt = new InputEvent("input", { bubbles: true, inputType: "insertReplacementText", data: newSentence });
      root.dispatchEvent(evt);
      return true;
    }
  }
  return false;
}
