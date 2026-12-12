import * as React from "react";
import { ChevronDownIcon } from "lucide-react";
import { cn } from "cn";

/**
 * A browser's own dropdown dressed as the app's fields (as `Input`): its list stays the system's,
 * which a phone shows as its own picker. `className` places it (its width); the select fills it.
 */
function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <span data-slot="native-select" className={cn("relative inline-block w-full", className)}>
      <select
        className="border-border bg-card focus-visible:border-ring focus-visible:ring-ring/50 h-8 w-full min-w-0 appearance-none rounded-lg border-2 py-1 pr-8 pl-2.5 text-base transition-colors outline-none focus-visible:ring-3 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
        {...props}
      />
      <ChevronDownIcon
        aria-hidden
        className="text-muted-foreground pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2"
      />
    </span>
  );
}

export { NativeSelect };
