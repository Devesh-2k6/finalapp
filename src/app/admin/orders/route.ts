import { NextResponse } from "next/server";
import { ensureStoreLoaded, getAllOrdersAsync, requireAdminAsync } from "@/lib/server-otp";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: Request) {
  try {
    const auth = await requireAdminAsync(req);
    if (!auth.ok) {
      return NextResponse.json({ detail: auth.detail }, { status: auth.status });
    }
    await ensureStoreLoaded();
    const orders = await getAllOrdersAsync();
    return NextResponse.json(
      { total: orders.length, orders },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        },
      }
    );
  } catch (err: any) {
    return NextResponse.json({ detail: err.message || "Failed to fetch orders" }, { status: 500 });
  }
}

