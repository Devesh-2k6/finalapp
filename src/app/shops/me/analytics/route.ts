import { NextResponse } from "next/server";
import { authenticateShopOwner, computeShopAnalytics } from "@/lib/shop-analytics";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: Request) {
  try {
    const auth = await authenticateShopOwner(req);
    if (!auth.ok) {
      return NextResponse.json({ detail: auth.detail }, { status: auth.status });
    }

    const { analytics } = computeShopAnalytics(auth.store, auth.shop);
    return NextResponse.json(analytics, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (err: any) {
    return NextResponse.json(
      { detail: err?.message || "Failed to load shop analytics" },
      { status: 500 }
    );
  }
}
