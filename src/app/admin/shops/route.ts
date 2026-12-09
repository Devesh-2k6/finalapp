import { NextResponse } from "next/server";
import { ensureStoreLoaded, getAllShopsAsync, getUserByIdAsync, requireAdminAsync } from "@/lib/server-otp";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: Request) {
  try {
    const auth = await requireAdminAsync(req);
    if (!auth.ok) {
      return NextResponse.json({ detail: auth.detail }, { status: auth.status });
    }
    await ensureStoreLoaded();
    const { searchParams } = new URL(req.url);
    const statusFilter = searchParams.get("status");

    let shops = await getAllShopsAsync();
    if (statusFilter && statusFilter !== "ALL") {
      shops = shops.filter(
        (s) => (s.approval_status || "PENDING").toUpperCase() === statusFilter.toUpperCase()
      );
    }

    const enriched = await Promise.all(
      shops.map(async (s) => {
        const owner = await getUserByIdAsync(s.owner_id);
        const st = (s.approval_status || "PENDING").toUpperCase();
        return {
          ...s,
          owner_name: s.owner_name || owner?.name || "Merchant",
          owner_email: s.owner_email || owner?.email || "",
          owner_phone: s.owner_phone || s.phone_number || owner?.phone_number || "",
          location_verified: s.location_verified ?? true,
          approval_status: st,
        };
      })
    );

    return NextResponse.json(enriched, {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
      },
    });
  } catch (err: any) {
    return NextResponse.json({ detail: err.message || "Failed to fetch shops" }, { status: 500 });
  }
}
