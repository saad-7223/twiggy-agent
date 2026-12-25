// Delivery address = city centre (mean of that city's restaurant coordinates); the dataset has no user addresses.
export const CITY_CENTRES: Record<string, [number, number]> = {
  Bengaluru: [12.968, 77.5871], Mumbai: [19.059, 72.8782], Delhi: [28.6225, 77.2146],
  Hyderabad: [17.3892, 78.4804], Pune: [18.5116, 73.8745], Chennai: [13.0689, 80.2747],
};
const SPEED_KMH = 20; // average city traffic

// Minutes to ride from the restaurant to the user's city centre (straight-line distance).
export function travelMinutes(lat: number, lng: number, city: string) {
  const [clat, clng] = CITY_CENTRES[city];
  const rad = (x: number) => (x * Math.PI) / 180;
  const a = Math.sin(rad(clat - lat) / 2) ** 2 + Math.cos(rad(lat)) * Math.cos(rad(clat)) * Math.sin(rad(clng - lng) / 2) ** 2;
  const km = 2 * 6371 * Math.asin(Math.sqrt(a));
  return Math.ceil((km / SPEED_KMH) * 60);
}

export type OrderStatus = "placed" | "preparing" | "out_for_delivery" | "delivered" | "cancelled";

// No background jobs: status is worked out from how much of the ETA has passed since the order was placed.
export function orderStatus(placedAt: Date, etaMinutes: number, cancelledAt: Date | null, now = new Date()): OrderStatus {
  if (cancelledAt) return "cancelled";
  const progress = (now.getTime() - placedAt.getTime()) / (etaMinutes * 60_000);
  if (progress < 0.1) return "placed";
  if (progress < 0.6) return "preparing";
  if (progress < 1) return "out_for_delivery";
  return "delivered";
}

export const canCancel = (s: OrderStatus) => s === "placed" || s === "preparing";
