import { useEffect, useState } from "react";
import { CheckIcon, ShoppingCartIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTranslations } from "@/i18n";
import type { GoalInput } from "@/lib/shopping/list";
import { addShoppingGoal } from "@/lib/state/store";

/** Adds a goal to the shopping list and briefly confirms it. `onAdd` replaces the default action. */
export function AddToListButton({
  goal,
  label,
  onAdd,
  size = "xs",
  name,
  iconOnly = false,
}: {
  /** Icon-only button for list rows; the accessible label names the thing. */
  name?: string;
  goal?: GoalInput;
  label?: string;
  onAdd?: () => void;
  size?: "xs" | "sm";
  /** Icon-only button that keeps `label` as its accessible name and tooltip. */
  iconOnly?: boolean;
}) {
  const t = useTranslations();
  const [added, setAdded] = useState(false);
  useEffect(() => {
    if (!added) return;
    const id = setTimeout(() => setAdded(false), 1800);
    return () => clearTimeout(id);
  }, [added]);
  const text = label ?? (name ? t("shopping.addNamed", { name }) : t("shopping.addToList"));
  const icon = iconOnly || !!name;
  return (
    <Button
      type="button"
      size={icon ? "icon-xs" : size}
      title={icon ? text : undefined}
      variant="outline"
      aria-label={added ? `${t("shopping.added")}: ${text}` : text}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (onAdd) onAdd();
        else if (goal) addShoppingGoal(goal);
        setAdded(true);
      }}
    >
      {added ? (
        <CheckIcon data-icon="inline-start" />
      ) : (
        <ShoppingCartIcon data-icon="inline-start" />
      )}
      {icon ? (
        added && (
          <span role="status" className="sr-only">
            {t("shopping.added")}
          </span>
        )
      ) : (
        <span role={added ? "status" : undefined}>{added ? t("shopping.added") : text}</span>
      )}
    </Button>
  );
}
