export const DIETS = ["veg", "jain", "egg", "nonveg"];
export const ALLERGENS = ["dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"];
export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];

export const MAX_BUDGET = 50000;

// budget 0 means "no budget set"
export type Profile = { diet: string; allergens: string[]; city: string; budget: number };

// Validates untrusted profile input. Case-insensitive, so "bengaluru" or "VEG" still work.
export function parseProfile(body: unknown): { profile: Profile } | { error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const diet = String(b.diet ?? "").toLowerCase();
  const city = CITIES.find((c) => c.toLowerCase() === String(b.city ?? "").toLowerCase());
  const allergens = b.allergens ?? [];
  const rawBudget = b.budget ?? 0;

  if (!DIETS.includes(diet)) return { error: `diet must be one of: ${DIETS.join(", ")}` };
  if (!city) return { error: `city must be one of: ${CITIES.join(", ")}` };
  if (!Array.isArray(allergens) || !allergens.every((a) => ALLERGENS.includes(String(a).toLowerCase())))
    return { error: `allergens must be a list from: ${ALLERGENS.join(", ")}` };
  if (typeof rawBudget !== "number" || !Number.isFinite(rawBudget)) return { error: "budget must be a number" };
  const budget = Math.min(MAX_BUDGET, Math.max(0, Math.round(rawBudget))); // clamp to 0..50k whole rupees

  return { profile: { diet, city, allergens: allergens.map((a) => String(a).toLowerCase()), budget } };
}
