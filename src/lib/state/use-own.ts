// A profile's own guides and plans as shown, for the islands (see content/own.ts).
import { useMemo } from "react";
import { activeIds, ownRows, ownViews } from "@/lib/content/own";
import "@/lib/plans/combine/fit";
import { useProfile } from "./use-app-store";

/** The rows the profile follows: the story, guides, plans and collections, in order. */
export function useOwnRows() {
  const p = useProfile();
  return useMemo(() => ownRows(p), [p.guides, p.plans, p.collections, p.followed]);
}

/** Every guide and plan of the profile's own as shown. */
export function useOwnViews() {
  const p = useProfile();
  return useMemo(() => ownViews(p), [p.guides, p.plans, p.collections, p.followed]);
}

/** The ids switched on, in order (the story as `MAIN_GUIDE_ID`). */
export function useActiveIds() {
  const p = useProfile();
  return useMemo(() => activeIds(p), [p.guides, p.plans, p.collections, p.followed]);
}
