import { draftParts } from "../composer-format";
import {
  zaloDisplayMarks,
  zaloParts,
  type ZaloStyle,
  type ZaloToken,
} from "../zalo-format";

const anchor = "\u200b";

export function readRichDraft(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.nodeValue ?? "";
  const text = Array.from(node.childNodes, readRichDraft).join("");
  return node instanceof HTMLElement && node.hasAttribute("data-draft-anchor")
    ? text.replace(anchor, "")
    : text;
}

export function richDraftSelection(node: HTMLElement) {
  const selection = node.ownerDocument.getSelection();
  if (
    !selection?.rangeCount ||
    !node.contains(selection.anchorNode) ||
    !node.contains(selection.focusNode)
  )
    return;
  return richDraftRange(node, selection.getRangeAt(0));
}

export function richDraftRange(node: HTMLElement, range: AbstractRange) {
  function offset(container: Node, at: number) {
    const prefix = node.ownerDocument.createRange();
    prefix.setStart(node, 0);
    prefix.setEnd(container, at);
    return readRichDraft(prefix.cloneContents()).length;
  }
  const start = offset(range.startContainer, range.startOffset);
  return {
    start,
    end: range.collapsed ? start : offset(range.endContainer, range.endOffset),
  };
}

export function setRichDraftSelection(
  node: HTMLElement,
  start: number,
  end: number,
) {
  function point(at: number): [Node, number] {
    let offset = 0;
    for (const child of node.children) {
      const length = readRichDraft(child).length;
      if (
        !child.hasAttribute("hidden") &&
        at >= offset &&
        at <= offset + length &&
        child.firstChild instanceof Text
      ) {
        const text = child.firstChild;
        const sentinel = child.hasAttribute("data-draft-anchor")
          ? text.data.indexOf(anchor)
          : -1;
        const index = Math.min(text.length, at - offset);
        return [text, sentinel >= 0 && index >= sentinel ? index + 1 : index];
      }
      offset += length;
    }
    return [node, node.childNodes.length];
  }
  const selection = node.ownerDocument.getSelection();
  const [first, from] = point(start);
  const [last, to] = point(end);
  selection?.setBaseAndExtent(first, from, last, to);
}

export function syncRichDraft(
  node: HTMLElement,
  value: string,
  styles?: ZaloStyle[],
  pending?: ZaloToken[],
) {
  const parts = styles
    ? zaloParts(value, styles, pending).map(
        ({ text, marks, prefix, indent }) => ({
          text,
          formats: zaloDisplayMarks(marks),
          marker: false,
          prefix,
          indent,
        }),
      )
    : draftParts(value).map((part) => ({ ...part, prefix: "", indent: 0 }));
  const existing = node.children;
  if (
    node.childNodes.length === parts.length &&
    parts.every(({ text, formats, marker, prefix, indent }, index) => {
      const child = existing[index];
      return (
        child instanceof HTMLElement &&
        child.dataset.draftFormat === formats.join(" ") &&
        (child.dataset.listPrefix ?? "") === prefix &&
        (child.style.marginInlineStart || "") ===
          (indent ? `${indent}px` : "") &&
        child.hidden === marker &&
        child.textContent === (text || anchor)
      );
    })
  )
    return false;

  const children = parts.map(({ text, formats, marker, prefix, indent }) => {
    const tag = formats.includes("bold")
      ? "strong"
      : formats.includes("italic")
        ? "em"
        : "span";
    const child = node.ownerDocument.createElement(tag);
    child.dataset.draftFormat = formats.join(" ");
    if (prefix) child.dataset.listPrefix = prefix;
    if (indent) child.style.marginInlineStart = `${indent}px`;
    child.hidden = marker;
    if (!text) child.setAttribute("data-draft-anchor", "");
    child.textContent = text || anchor;
    return child;
  });
  node.replaceChildren(...children);
  return true;
}
