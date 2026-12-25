import { pgTable, text, integer, real, boolean, timestamp, jsonb, serial, primaryKey } from "drizzle-orm/pg-core";

export const restaurants = pgTable("restaurants", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  city: text("city").notNull(),
  cuisine: text("cuisine").notNull(),
  description: text("description").notNull(), // untrusted: some contain prompt injections
  lat: real("lat").notNull(),
  lng: real("lng").notNull(),
  rating: real("rating").notNull(),
  openHours: text("open_hours").notNull(),
  isOpen: boolean("is_open").notNull(),
  priceBand: integer("price_band").notNull(),
});

export const dishes = pgTable("dishes", {
  id: text("id").primaryKey(),
  restaurantId: text("restaurant_id").notNull().references(() => restaurants.id),
  name: text("name").notNull(),
  vegType: text("veg_type").notNull(), // veg | egg | nonveg
  jainFriendly: boolean("jain_friendly").notNull(),
  spiceLevel: integer("spice_level").notNull(),
  allergens: text("allergens").array().notNull(),
  price: integer("price").notNull(),
  prepMinutes: integer("prep_minutes").notNull(),
  rating: real("rating").notNull(),
});

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash"), // null for eval-token users
  diet: text("diet").notNull(), // veg | jain | egg | nonveg
  allergens: text("allergens").array().notNull(),
  city: text("city").notNull(),
  budget: integer("budget"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const tokens = pgTable("tokens", {
  hash: text("hash").primaryKey(), // sha256 of the token; raw token never stored
  userId: integer("user_id").notNull().references(() => users.id),
  expiresAt: timestamp("expires_at").notNull(),
});

export const cartItems = pgTable("cart_items", {
  userId: integer("user_id").notNull().references(() => users.id),
  dishId: text("dish_id").notNull().references(() => dishes.id),
  qty: integer("qty").notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.dishId] })]);

export const confirmations = pgTable("confirmations", {
  id: text("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id),
  restaurantId: text("restaurant_id").notNull().references(() => restaurants.id),
  etaMinutes: integer("eta_minutes").notNull(),
  items: jsonb("items").notNull(), // frozen cart snapshot
  total: integer("total").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  usedAt: timestamp("used_at"),
});

export const orders = pgTable("orders", {
  id: text("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id),
  restaurantId: text("restaurant_id").notNull().references(() => restaurants.id),
  items: jsonb("items").notNull(),
  total: integer("total").notNull(),
  etaMinutes: integer("eta_minutes").notNull(),
  placedAt: timestamp("placed_at").defaultNow().notNull(),
  cancelledAt: timestamp("cancelled_at"),
});
