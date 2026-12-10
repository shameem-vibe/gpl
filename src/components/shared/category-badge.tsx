import { teamTheme } from "@/lib/utils/team-theme";

/** A player price category tag ("A", "Gold"...). Falls back to a neutral tag when the category has no colour. */
export function CategoryBadge({ name, color, className }: { name: string; color?: string | null; className?: string }) {
  const style = color ? teamTheme(color).surface : undefined;
  return (
    <span style={style} className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-semibold ${color ? "" : "bg-pitch-700 text-chalk-dim"} ${className ?? ""}`}>{name}</span>
  );
}
