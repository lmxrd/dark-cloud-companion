import { cn } from "cn";

/** A two- or three-way switch of equal buttons, the chosen one raised (How to plan, Start). */
export function Segmented<T extends string | boolean>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <div role="group" aria-label={label} className="bg-muted/60 flex rounded-lg border-2 p-0.5">
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex-1 rounded-[5px] border-2 px-3 py-1.5 text-sm font-semibold",
              value === o.value
                ? "bg-card shadow-sticker-sm"
                : "text-muted-foreground border-transparent",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
