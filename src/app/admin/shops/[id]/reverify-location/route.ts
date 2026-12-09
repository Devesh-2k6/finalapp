import { NextResponse } from "next/server";
import { ensureStoreLoaded, getShopByIdAsync, saveShopAsync, requireAdminAsync } from "@/lib/server-otp";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdminAsync(req);
    if (!auth.ok) {
      return NextResponse.json({ detail: auth.detail }, { status: auth.status });
    }
    await ensureStoreLoaded();
    const { id } = await params;
    const shop = await getShopByIdAsync(id);
    if (!shop) {
      return NextResponse.json({ detail: "Shop not found" }, { status: 404 });
    }

    shop.location_verified = true;
    shop.location_verified_at = new Date().toISOString();
    await saveShopAsync(shop);

    return NextResponse.json(shop);
  } catch (err: any) {
    return NextResponse.json({ detail: err.message || "Failed to reverify location" }, { status: 500 });
  }
}

