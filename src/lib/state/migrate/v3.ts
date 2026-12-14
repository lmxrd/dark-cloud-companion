// What state version 3 stored and exported, read only to migrate it (`to-v4.ts`): a profile's
// guides and plans were one kind of guide, switched on by id, ticked as `g:<guide>:<step>[:…]`.
import * as z from "zod/mini";
import { Guide as View } from "@/lib/guide/types";
import { TITLE_MAX } from "@/lib/guide/ids";
import { Profile } from "../profiles";

/** A guide as version 3 stored it (built-in plan files had this shape too). */
export const GuideV3 = z.extend(z.omit(View, { tick: true, source: true, collection: true }), {
  /** A started built-in plan: the plan it was copied from and that plan's version then. */
  from: z.optional(
    z.object({
      id: z.string().check(z.minLength(1)),
      version: z.string().check(z.minLength(1)),
    }),
  ),
  /** The collection the guide belonged to: the plans of a combined plan. */
  collection: z.optional(
    z.object({
      id: z.string().check(z.minLength(1)),
      name: z.string().check(z.minLength(1), z.maxLength(TITLE_MAX)),
      fit: z.optional(
        z.object({
          buffer: z.number().check(z.minimum(0), z.maximum(10)),
          ahead: z._default(z.boolean(), true),
        }),
      ),
    }),
  ),
});
export type GuideV3 = z.infer<typeof GuideV3>;

const ShoppingGoalV3 = z.discriminatedUnion("kind", [
  z.object({
    id: z.string(),
    kind: z.enum(["item", "invention", "georama"]),
    name: z.string(),
    qty: z.int().check(z.minimum(1)),
  }),
  z.object({
    id: z.string(),
    kind: z.literal("build"),
    guideId: z.string(),
    stepIds: z.array(z.string()).check(z.minLength(1)),
  }),
]);
export type ShoppingGoalV3 = z.infer<typeof ShoppingGoalV3>;

const ShoppingV3 = z.extend(Profile.shape.shopping, { goals: z.array(ShoppingGoalV3) });

export const ProfileV3 = z.extend(
  z.omit(Profile, { guides: true, plans: true, collections: true, followed: true }),
  {
    /** Guides switched on (built-in ids and the ids of the user's own guides). */
    activeGuides: z.array(z.string()),
    /** The user's own guides in the order they were listed. */
    guides: z.array(GuideV3),
    /** The guides listed before the main walkthrough, by id (left out: the walkthrough is first). */
    walkthroughAfter: z.catch(z.optional(z.array(z.string())), undefined),
    shopping: ShoppingV3,
  },
);
export type ProfileV3 = z.infer<typeof ProfileV3>;

export const AppStateV3 = z.object({
  version: z.literal(3),
  activeProfile: z.string(),
  profiles: z.record(z.string(), ProfileV3),
});
export type AppStateV3 = z.infer<typeof AppStateV3>;

/** A version 3 profile export. */
export const ExportFileV3 = z.object({
  app: z.literal("dark-chronicle-companion"),
  version: z.literal(3),
  profiles: z.array(ProfileV3).check(z.minLength(1)),
});
export type ExportFileV3 = z.infer<typeof ExportFileV3>;

/** A version 3 guides export (custom guides only). */
export const ContentFileV3 = z.object({
  app: z.literal("dark-chronicle-companion"),
  kind: z.literal("content"),
  version: z.literal(3),
  guides: z.array(GuideV3).check(z.maxLength(200)),
});
export type ContentFileV3 = z.infer<typeof ContentFileV3>;
