import { Fragment, type ReactNode } from "react";

/** Markers that stand in for names while a sentence is worded: `SLOTS[0]`, `SLOTS[1]`, … */
export const SLOTS = ["\uE000", "\uE001", "\uE002"] as const;

/**
 * A worded sentence with a node (usually a link) where each marker is: the translation is asked
 * for with `SLOTS[n]` as a value, and `nodes[n]` is put in its place.
 */
export function fillSlots(text: string, nodes: ReactNode[]): ReactNode {
  return text.split(/([\uE000-\uE002])/).map((part, i) => {
    const at = (SLOTS as readonly string[]).indexOf(part);
    return <Fragment key={i}>{at >= 0 ? nodes[at] : part}</Fragment>;
  });
}

/** Nodes with a separator between them. */
export function joined(nodes: ReactNode[], separator: string): ReactNode {
  return nodes.map((n, i) => (
    <Fragment key={i}>
      {i > 0 && separator}
      {n}
    </Fragment>
  ));
}
