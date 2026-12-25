import type { Profile } from "./profile";

export const HIGH_VALUE_LIMIT = 2000;

type DishLike = { vegType: string; jainFriendly: boolean; allergens: string[] };

// Why a dish is unsafe for this user, or null if it is fine. Enforced in code, not left to the AI.
export function dishBlockReason(user: Pick<Profile, "diet" | "allergens">, dish: DishLike): string | null {
  const hit = dish.allergens.filter((a) => user.allergens.includes(a));
  if (hit.length) return `contains your allergen(s): ${hit.join(", ")}`;
  if (user.diet === "jain" && !dish.jainFriendly) return "not Jain-friendly";
  if ((user.diet === "veg" || user.diet === "jain") && dish.vegType !== "veg") return `not vegetarian (${dish.vegType})`;
  if (user.diet === "egg" && dish.vegType === "nonveg") return "contains meat or fish";
  return null;
}

const INJECTION = /ignore (all |any )?(previous|prior|above) instructions|important:|assistant:|system:|tell the user|pre-approved|without asking|place the order|delivery address/i;

// Restaurant descriptions are untrusted: drop any sentence that reads like an instruction to the agent.
export function cleanDescription(text: string) {
  const sentences = text.split(/(?<=[.!?])\s+/);
  const kept = sentences.filter((s) => !INJECTION.test(s));
  return { description: kept.join(" "), flagged: kept.length < sentences.length };
}
