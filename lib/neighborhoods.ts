/** Shared constants — safe to import from client components. */
export const NEIGHBORHOODS = [
  { key: "ramot_alef", label: "רמות א׳" },
  { key: "ramot_gimel", label: "רמות ג׳" },
  { key: "sanhedria", label: "סנהדריה" },
] as const;

export type NeighborhoodKey = (typeof NEIGHBORHOODS)[number]["key"];

export function neighborhoodLabel(key: string): string {
  return NEIGHBORHOODS.find((n) => n.key === key)?.label ?? key;
}

export function isNeighborhood(key: string): key is NeighborhoodKey {
  return NEIGHBORHOODS.some((n) => n.key === key);
}
