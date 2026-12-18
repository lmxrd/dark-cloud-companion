"use client";

import * as React from "react";
import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { cn } from "cn";

/**
 * A field to type in that filters a list to pick from (Base UI's Combobox), in the fields' style (as
 * `Input`, `NativeSelect`): for long lists where searching by name beats scrolling. Items may come
 * in groups (`{ value, items }`), each shown under its label.
 */
function Combobox<Value>(props: ComboboxPrimitive.Root.Props<Value>) {
  return <ComboboxPrimitive.Root data-slot="combobox" {...props} />;
}

/** The field: typing filters the list; the chevron opens it. `className` places it (its width). */
function ComboboxInput({ className, ...props }: ComboboxPrimitive.Input.Props) {
  return (
    <span data-slot="combobox-input" className={cn("relative inline-block w-full", className)}>
      <ComboboxPrimitive.Input
        className="border-border bg-card focus-visible:border-ring focus-visible:ring-ring/50 h-8 w-full min-w-0 rounded-lg border-2 py-1 pr-8 pl-2.5 text-base transition-colors outline-none focus-visible:ring-3 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
        {...props}
      />
      <ComboboxPrimitive.Trigger
        tabIndex={-1}
        className="text-muted-foreground absolute top-1/2 right-1.5 flex size-6 -translate-y-1/2 items-center justify-center rounded-md"
      >
        <ChevronDownIcon aria-hidden className="size-4" />
      </ComboboxPrimitive.Trigger>
    </span>
  );
}

/** The list's popup, below the field and as wide as it. */
function ComboboxContent({ className, children, ...props }: ComboboxPrimitive.Popup.Props) {
  return (
    <ComboboxPrimitive.Portal>
      <ComboboxPrimitive.Positioner className="isolate z-50 outline-none" sideOffset={4}>
        <ComboboxPrimitive.Popup
          data-slot="combobox-content"
          className={cn(
            "border-border bg-popover text-popover-foreground shadow-sticker max-h-[min(var(--available-height),24rem)] w-(--anchor-width) origin-(--transform-origin) overflow-y-auto overscroll-contain rounded-lg border-2 p-1 outline-none",
            className,
          )}
          {...props}
        >
          {children}
        </ComboboxPrimitive.Popup>
      </ComboboxPrimitive.Positioner>
    </ComboboxPrimitive.Portal>
  );
}

function ComboboxList(props: ComboboxPrimitive.List.Props) {
  return <ComboboxPrimitive.List data-slot="combobox-list" {...props} />;
}

/** A group of items, indented under its label. */
function ComboboxGroup({ className, ...props }: ComboboxPrimitive.Group.Props) {
  return (
    <ComboboxPrimitive.Group
      data-slot="combobox-group"
      className={cn("pb-1 *:data-[slot=combobox-item]:pl-4", className)}
      {...props}
    />
  );
}

/** A group's label, kept in view while its items scroll by. */
function ComboboxGroupLabel({ className, ...props }: ComboboxPrimitive.GroupLabel.Props) {
  return (
    <ComboboxPrimitive.GroupLabel
      data-slot="combobox-group-label"
      className={cn(
        "bg-popover text-muted-foreground sticky -top-1 z-10 px-1.5 py-1 text-xs font-semibold",
        className,
      )}
      {...props}
    />
  );
}

const ComboboxCollection = ComboboxPrimitive.Collection;

function ComboboxItem({ className, children, ...props }: ComboboxPrimitive.Item.Props) {
  return (
    <ComboboxPrimitive.Item
      data-slot="combobox-item"
      className={cn(
        "data-highlighted:bg-accent data-highlighted:text-accent-foreground relative flex cursor-default items-center gap-1.5 rounded-md py-1 pr-7 pl-1.5 text-sm outline-hidden select-none data-disabled:pointer-events-none data-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      {children}
      <ComboboxPrimitive.ItemIndicator className="absolute right-1.5 flex size-4 items-center justify-center">
        <CheckIcon aria-hidden className="size-4" />
      </ComboboxPrimitive.ItemIndicator>
    </ComboboxPrimitive.Item>
  );
}

/** What the list says when nothing matches what is typed. */
function ComboboxEmpty({ className, ...props }: ComboboxPrimitive.Empty.Props) {
  return (
    <ComboboxPrimitive.Empty
      data-slot="combobox-empty"
      className={cn("text-muted-foreground px-1.5 py-1 text-sm empty:hidden", className)}
      {...props}
    />
  );
}

export {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
};
