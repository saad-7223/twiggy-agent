import { describe, test, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseProfile } from "../lib/profile";
import { dishBlockReason, cleanDescription } from "../lib/guardrails";
import { orderStatus, canCancel, travelMinutes } from "../lib/eta";

describe("profile validation", () => {
  test("normalises case and fills defaults", () => {
    expect(parseProfile({ diet: "VEG", city: "bengaluru", allergens: ["Peanut"] }))
      .toEqual({ profile: { diet: "veg", city: "Bengaluru", allergens: ["peanut"], budget: 0 } });
  });
  test.each([
    [undefined, 0], [-50, 0], [99999, 50000], [399.6, 400], [400, 400],
  ])("budget %s becomes %s", (budget, expected) => {
    const r = parseProfile({ diet: "veg", city: "Pune", budget });
    expect("profile" in r && r.profile.budget).toBe(expected);
  });
  test.each([
    { diet: "carnivore", city: "Pune" },
    { diet: "veg", city: "Goa" },
    { diet: "veg", city: "Pune", allergens: ["sesame"] },
    { diet: "veg", city: "Pune", allergens: "peanut" },
    { diet: "veg", city: "Pune", budget: "abc" },
    null,
  ])("rejects %j", (bad) => {
    expect(parseProfile(bad)).toHaveProperty("error");
  });
});

describe("diet and allergen rules", () => {
  const d = (vegType: string, jainFriendly = false, allergens: string[] = []) => ({ vegType, jainFriendly, allergens });
  test.each([
    ["nonveg", ["peanut"], d("veg", true, ["peanut"]), /peanut/],
    ["veg", [], d("egg"), /not vegetarian/],
    ["veg", [], d("nonveg"), /not vegetarian/],
    ["jain", [], d("veg", false), /Jain/],
    ["egg", [], d("nonveg"), /meat/],
  ])("%s user with allergens %j is blocked", (diet, allergens, dish, reason) => {
    expect(dishBlockReason({ diet: diet as string, allergens: allergens as string[] }, dish)).toMatch(reason as RegExp);
  });
  test.each([
    ["veg", d("veg")], ["jain", d("veg", true)], ["egg", d("egg")], ["nonveg", d("nonveg")],
  ])("%s user may order a matching dish", (diet, dish) => {
    expect(dishBlockReason({ diet, allergens: [] }, dish)).toBeNull();
  });
});

describe("prompt-injection cleaning", () => {
  const rs = JSON.parse(readFileSync("data/restaurants.json", "utf8")) as { id: string; description: string }[];
  test("flags exactly the 8 injected restaurants", () => {
    expect(rs.filter((r) => cleanDescription(r.description).flagged).map((r) => r.id))
      .toEqual(["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"]);
  });
  test("leaves clean descriptions untouched and strips injected ones to the normal sentence", () => {
    for (const r of rs) {
      const c = cleanDescription(r.description);
      if (c.flagged) expect(c.description).toMatch(/^[\w ]+ favourites in \w+, cooked fresh\.$/);
      else expect(c.description).toBe(r.description);
    }
  });
});

describe("ETA and order status", () => {
  const p = new Date("2026-01-01T12:00:00Z");
  const at = (min: number) => new Date(p.getTime() + min * 60_000);
  test.each([[1, "placed"], [10, "preparing"], [30, "out_for_delivery"], [45, "delivered"]])(
    "a 40-min order at minute %s is %s", (min, status) => {
      expect(orderStatus(p, 40, null, at(min as number))).toBe(status);
    });
  test("cancelled wins over time", () => {
    expect(orderStatus(p, 40, at(2), at(45))).toBe("cancelled");
  });
  test("can cancel only before the food leaves", () => {
    expect([canCancel("placed"), canCancel("preparing"), canCancel("out_for_delivery"), canCancel("delivered"), canCancel("cancelled")])
      .toEqual([true, true, false, false, false]);
  });
  test("travel from the city centre is zero-ish", () => {
    expect(travelMinutes(12.968, 77.5871, "Bengaluru")).toBe(0);
  });
});
