export type DynamicPriceBreakdown = {
  mrp: number;
  minFloor: number;
  headroom: number;
  hoursLeft: number;
  normalizedTime: number;
  timeFactor: number;
  qty: number;
  qtyFactor: number;
  clearanceProgress: number;
  currentPrice: number;
  discountPercent: number;
};

/**
 * Computes the dynamic clearance price and intermediate formula factors
 * matching backend/routers/products.py (_calculate_dynamic_price).
 */
export function calculateDynamicPriceBreakdown({
  originalPrice,
  floorPrice,
  quantity,
  expiryDate,
  nowMs,
}: {
  originalPrice: number;
  floorPrice?: number | null;
  quantity?: number | null;
  expiryDate?: string | null;
  nowMs?: number;
}): DynamicPriceBreakdown | null {
  const mrp = Number(originalPrice);
  if (!isFinite(mrp) || mrp <= 0) return null;

  const parsedFloor = floorPrice !== undefined && floorPrice !== null ? Number(floorPrice) : NaN;
  const minFloor =
    !isNaN(parsedFloor) && parsedFloor > 0
      ? Math.min(mrp, parsedFloor)
      : Math.round(mrp * 0.7 * 100) / 100;
  const headroom = Math.max(0, mrp - minFloor);

  const now = nowMs ?? Date.now();
  let hoursLeft = 168;
  if (expiryDate) {
    const expMs = new Date(expiryDate).getTime();
    if (!isNaN(expMs)) {
      hoursLeft = Math.max(0, (expMs - now) / (1000 * 60 * 60));
    }
  }

  const maxWindowHours = 168.0;
  const normalizedTime = Math.min(1.0, Math.max(0.0, hoursLeft / maxWindowHours));
  const timeFactor = 1.0 - Math.pow(normalizedTime, 0.65);

  const qty = Math.max(1, Math.floor(Number(quantity) || 1));
  const qtyFactor = Math.min(1.2, Math.max(0.85, 0.85 + 0.05 * Math.log(qty + 1)));

  const clearanceProgress = Math.min(1.0, Math.max(0.0, timeFactor * qtyFactor));
  const rawPrice = mrp - headroom * clearanceProgress;
  const currentPrice =
    hoursLeft <= 0
      ? Math.round(minFloor * 100) / 100
      : Math.round(Math.max(minFloor, Math.min(mrp, rawPrice)) * 100) / 100;
  const discountPercent = Math.round(((mrp - currentPrice) / mrp) * 100);

  return {
    mrp,
    minFloor,
    headroom: Math.round(headroom * 100) / 100,
    hoursLeft: Math.round(hoursLeft * 10) / 10,
    normalizedTime: Math.round(normalizedTime * 1000) / 1000,
    timeFactor: Math.round(timeFactor * 1000) / 1000,
    qty,
    qtyFactor: Math.round(qtyFactor * 1000) / 1000,
    clearanceProgress: Math.round(clearanceProgress * 1000) / 1000,
    currentPrice,
    discountPercent,
  };
}
