import { NextResponse } from "next/server";
import {
  ensureStoreLoaded,
  getOrderByIdAsync,
  updateOrderAsync,
  adjustProductStockAsync,
  getAuthFromRequest,
} from "@/lib/server-otp";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = getAuthFromRequest(req);
    if (!auth?.sub) {
      return NextResponse.json({ detail: "Authentication required" }, { status: 401 });
    }

    await ensureStoreLoaded();
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));
    const reason = body.reason || "Customer cancelled";

    const order = await getOrderByIdAsync(id);
    if (!order) {
      return NextResponse.json({ detail: "Order not found" }, { status: 404 });
    }

    if (["CANCELLED", "COMPLETED", "DELIVERED"].includes(String(order.status || "").toUpperCase())) {
      return NextResponse.json(
        { detail: `Order cannot be cancelled because it is already ${order.status}.` },
        { status: 400 }
      );
    }

    if (order.product_id && order.quantity) {
      await adjustProductStockAsync(order.product_id, Number(order.quantity));
    }

    const updated = await updateOrderAsync(id, {
      status: "CANCELLED",
      cancelled_at: new Date().toISOString(),
      cancellation_reason: reason,
    });

    return NextResponse.json(updated);
  } catch (err: any) {
    return NextResponse.json({ detail: err.message || "Failed to cancel order" }, { status: 500 });
  }
}

