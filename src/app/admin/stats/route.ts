import { NextResponse } from "next/server";
import { ensureStoreLoaded, getAllShopsAsync, getAllUsersAsync, getAllProductsAsync, requireAdminAsync } from "@/lib/server-otp";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: Request) {
  try {
    const auth = await requireAdminAsync(req);
    if (!auth.ok) {
      return NextResponse.json({ detail: auth.detail }, { status: auth.status });
    }
    await ensureStoreLoaded();
    const shops = await getAllShopsAsync();
    const users = await getAllUsersAsync();
    const products = await getAllProductsAsync();

    const activeShops = shops.filter((s) => s.approval_status === "APPROVED" && s.is_active).length;
    const pendingShops = shops.filter((s) => s.approval_status === "PENDING").length;
    const rejectedShops = shops.filter((s) => s.approval_status === "REJECTED").length;
    const suspendedShops = shops.filter((s) => s.approval_status === "SUSPENDED").length;

    const totalCustomers = users.filter((u) => u.role === "CUSTOMER").length;
    const totalMerchants = users.filter((u) => u.role === "VENDOR" || u.is_shop_owner).length;

    return NextResponse.json(
      {
        total_users: users.length,
        total_customers: totalCustomers,
        total_merchants: totalMerchants,
        active_shops: activeShops,
        pending_shops: pendingShops,
        rejected_shops: rejectedShops,
        suspended_shops: suspendedShops,
        total_products: products.length,
        total_deals: products.length,
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        },
      }
    );
  } catch (err: any) {
    return NextResponse.json({ detail: err.message || "Failed to fetch admin stats" }, { status: 500 });
  }
}
