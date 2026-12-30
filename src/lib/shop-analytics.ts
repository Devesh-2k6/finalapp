import {
  ensureStoreLoaded,
  getShopByOwnerIdAsync,
  verifyToken,
  type StoreData,
  type StoredShop,
} from "@/lib/server-otp";
import { calculateAiForecast } from "@/lib/products/forecast";

const COMPLETED_ORDER_STATUSES = new Set(["DELIVERED", "COMPLETED"]);
const CANCELLED_ORDER_STATUSES = new Set(["CANCELLED", "REJECTED"]);
const COMPLETED_RESERVATION_STATUSES = new Set(["COMPLETED"]);
const CANCELLED_RESERVATION_STATUSES = new Set(["CANCELLED", "EXPIRED"]);

function matchesShop(item: any, shopId: string): boolean {
  return item?.shop_id === shopId || item?.product?.shop?.id === shopId;
}

function getItemUnitPrice(item: any, qty: number): number {
  if (item?.unit_price != null && !isNaN(Number(item.unit_price))) {
    return Number(item.unit_price);
  }
  const prodPrice =
    item?.product?.current_price ??
    item?.product?.discount_price ??
    item?.product?.original_price;
  if (prodPrice != null && !isNaN(Number(prodPrice))) {
    return Number(prodPrice);
  }
  const total = Number(item?.total_price);
  return !isNaN(total) && qty > 0 ? total / qty : 0;
}

function getItemTotalPrice(item: any): number {
  const total = item?.total_price != null ? Number(item.total_price) : NaN;
  if (!isNaN(total)) return Math.max(0, total);
  const qty = Math.max(1, Number(item?.quantity) || 1);
  return getItemUnitPrice(item, qty) * qty;
}

function getItemCustomerSavings(item: any): number {
  const qty = Math.max(1, Number(item?.quantity) || 1);
  const orig = Number(item?.product?.original_price);
  if (isNaN(orig) || orig <= 0) return 0;
  const paidUnit = getItemUnitPrice(item, qty);
  return Math.max(0, (orig - paidUnit) * qty);
}

export async function authenticateShopOwner(req: Request): Promise<
  | { ok: true; store: StoreData; shop: StoredShop }
  | { ok: false; status: number; detail: string }
> {
  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();

  if (!token) {
    return { ok: false, status: 401, detail: "Not authenticated" };
  }

  const payload = verifyToken(token);
  if (!payload?.sub) {
    return { ok: false, status: 401, detail: "Invalid token" };
  }

  const store = await ensureStoreLoaded();
  const shop = await getShopByOwnerIdAsync(payload.sub);
  if (!shop) {
    return { ok: false, status: 404, detail: "Shop not found" };
  }

  return { ok: true, store, shop };
}

export function computeShopAnalytics(store: StoreData, shop: StoredShop) {
  const now = Date.now();
  const shopProducts = (store.products || []).filter((p) => matchesShop(p, shop.id));
  const activeProducts = shopProducts.filter((p) => {
    if (p?.is_active === false) return false;
    if ((Number(p?.quantity) || 0) <= 0) return false;
    const expMs = new Date(p?.expiry_date).getTime();
    if (!isNaN(expMs) && expMs <= now) return false;
    return true;
  });

  const riskCounts = { Low: 0, Medium: 0, High: 0 };
  let totalProbability = 0;
  let predictedSellout24h = 0;

  for (const p of activeProducts) {
    const qty = Number(p.quantity) || 1;
    const expMs = new Date(p.expiry_date).getTime();
    const diffMs = isNaN(expMs) ? 86400000 * 3 : expMs - now;
    const daysLeft = Math.max(0.1, diffMs / 86400000);

    if (daysLeft <= 1.5 || (daysLeft <= 3.0 && qty > 10)) {
      riskCounts.High++;
    } else if (daysLeft <= 4.0 || (daysLeft <= 7.0 && qty > 15)) {
      riskCounts.Medium++;
    } else {
      riskCounts.Low++;
    }

    const orig = Number(p.original_price) || 0;
    const curr = Number(p.current_price ?? p.discount_price ?? orig) || orig;
    const forecast = calculateAiForecast(orig, curr, qty, p.expiry_date);
    totalProbability += forecast.rescueProbability;
    if (forecast.selloutHours <= 24) {
      predictedSellout24h++;
    }
  }

  const averageRescueProbability =
    activeProducts.length > 0
      ? Math.round((totalProbability / activeProducts.length) * 10) / 10
      : 0;

  const shopOrders = (store.orders || []).filter((o) => matchesShop(o, shop.id));
  const shopReservations = (store.reservations || []).filter((r) => matchesShop(r, shop.id));

  const completedOrders = shopOrders.filter((o) =>
    COMPLETED_ORDER_STATUSES.has(String(o?.status || "").toUpperCase())
  );
  const completedReservations = shopReservations.filter((r) =>
    COMPLETED_RESERVATION_STATUSES.has(String(r?.status || "").toUpperCase())
  );

  const pendingOrdersCount = shopOrders.filter((o) => {
    const status = String(o?.status || "PENDING").toUpperCase();
    return !COMPLETED_ORDER_STATUSES.has(status) && !CANCELLED_ORDER_STATUSES.has(status);
  }).length;
  const pendingReservationsCount = shopReservations.filter((r) => {
    const status = String(r?.status || "PENDING").toUpperCase();
    return (
      !COMPLETED_RESERVATION_STATUSES.has(status) && !CANCELLED_RESERVATION_STATUSES.has(status)
    );
  }).length;

  const completedOrdersRevenue = completedOrders.reduce(
    (sum, o) => sum + getItemTotalPrice(o),
    0
  );
  const completedReservationsRevenue = completedReservations.reduce(
    (sum, r) => sum + getItemTotalPrice(r),
    0
  );
  const totalRecoveredRevenue =
    Math.round((completedOrdersRevenue + completedReservationsRevenue) * 100) / 100;

  const completedOrdersItems = completedOrders.reduce(
    (sum, o) => sum + (Number(o?.quantity) || 0),
    0
  );
  const completedReservationsItems = completedReservations.reduce(
    (sum, r) => sum + (Number(r?.quantity) || 0),
    0
  );
  const totalItemsSaved = completedOrdersItems + completedReservationsItems;

  const totalMoneySaved = Math.round(
    completedOrders.reduce((sum, o) => sum + getItemCustomerSavings(o), 0) +
      completedReservations.reduce((sum, r) => sum + getItemCustomerSavings(r), 0)
  );

  const ordersCompleted = completedOrders.length + completedReservations.length;
  const co2SavedKg = Math.round(totalItemsSaved * 2.5 * 10) / 10;
  const waterSavedLiters = Math.round(totalItemsSaved * 150 * 10) / 10;

  return {
    analytics: {
      total_revenue: totalRecoveredRevenue,
      total_items_saved: totalItemsSaved,
      active_reservations: pendingOrdersCount + pendingReservationsCount,
      average_rating: Number((shop as any).average_rating) || 0,
      recent_reviews: Array.isArray((shop as any).reviews)
        ? (shop as any).reviews.slice(0, 5)
        : [],
      total_products: shopProducts.length,
      active_deals: activeProducts.length,
      orders_received: shopOrders.length,
      orders_completed: ordersCompleted,
      revenue_summary: totalRecoveredRevenue,
    },
    aiInventory: {
      average_rescue_probability: averageRescueProbability,
      risk_counts: riskCounts,
      total_recovered_revenue: totalRecoveredRevenue,
      total_money_saved: totalMoneySaved,
      co2_saved_kg: co2SavedKg,
      water_saved_liters: waterSavedLiters,
      items_rescued: totalItemsSaved,
      orders_completed: ordersCompleted,
      predicted_sellout_within_24h: predictedSellout24h,
    },
  };
}
