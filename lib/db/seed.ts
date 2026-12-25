/* eslint-disable @typescript-eslint/no-explicit-any -- raw dataset JSON, shape checked by the DB insert */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { db } from "./index";
import { restaurants, dishes } from "./schema";

const load = (file: string) => JSON.parse(readFileSync(`data/${file}`, "utf8"));

const restaurantRows = load("restaurants.json").map((r: any) => ({
  id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, description: r.description,
  lat: r.lat, lng: r.lng, rating: r.rating, openHours: r.open_hours, isOpen: r.is_open, priceBand: r.price_band,
}));

const dishRows = load("dishes.json").map((d: any) => ({
  id: d.id, restaurantId: d.restaurant_id, name: d.name, vegType: d.veg_type, jainFriendly: d.jain_friendly,
  spiceLevel: d.spice_level, allergens: d.allergens, price: d.price, prepMinutes: d.prep_minutes, rating: d.rating,
}));

async function main() {
  // Existing ids are skipped, so re-running never duplicates rows.
  await db.insert(restaurants).values(restaurantRows).onConflictDoNothing();
  for (let i = 0; i < dishRows.length; i += 500) {
    await db.insert(dishes).values(dishRows.slice(i, i + 500)).onConflictDoNothing();
  }
  console.log(`Seeded: ${await db.$count(restaurants)} restaurants, ${await db.$count(dishes)} dishes`);
}

main().catch((e) => { console.error(e); process.exit(1); });
