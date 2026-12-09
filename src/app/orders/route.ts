import { NextResponse } from "next/server";
import crypto from "crypto";
import {
  ensureStoreLoaded,
  getAllProductsAsync,
  getAllShopsAsync,
  getAllOrdersAsync,
  addOrderAsync,
  adjustProductStockAsync,
  getUserByIdAsync,
  verifyToken,
} from "@/lib/server-otp";
import { normalizeProduct } from "@/lib/products/normalize";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: Request) {
  try {
    await ensureStoreLoaded();
    const { searchParams } = new URL(req.url);
    const shopId = searchParams.get("shop_id");
    const userId = searchParams.get("user_id");

    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    const authUser = token ? verifyToken(token) : null;

    let orders = await getAllOrdersAsync();
    if (shopId) {
      if (!authUser) return NextResponse.json({ detail: "Authentication required" }, { status: 401 });
      orders = orders.filter((o) => o.shop_id === shopId || o.product?.shop?.id === shopId);
    } else if (userId) {
      if (!authUser || (authUser.sub !== userId && authUser.role !== "ADMIN")) {
        return NextResponse.json({ detail: "Not authorized" }, { status: 403 });
      }
      orders = orders.filter((o) => o.customer_id === userId);
    } else if (authUser?.role === "ADMIN") {
      // Admin sees all orders
    } else if (authUser?.sub) {
      orders = orders.filter((o) => o.customer_id === authUser.sub);
    } else {
      return NextResponse.json([]);
    }
    return NextResponse.json(orders);
  } catch (err: any) {
    return NextResponse.json([], { status: 200 });
  }
}

export async function POST(req: Request) {
  try {
    await ensureStoreLoaded();
    const body = await req.json();

    if (!body.product_id) {
      return NextResponse.json({ detail: "Product ID is required." }, { status: 400 });
    }

    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    const payload = token ? verifyToken(token) : null;
    if (!payload?.sub) {
      return NextResponse.json({ detail: "Please sign in to place an order." }, { status: 401 });
    }

    const customerId = payload.sub;
    const customerUser = await getUserByIdAsync(customerId);

    const products = await getAllProductsAsync();
    const shops = await getAllShopsAsync();
    const rawProduct = products.find((p) => p.id === body.product_id);

    if (!rawProduct) {
      return NextResponse.json({ detail: "Product not found or no longer available." }, { status: 404 });
    }

    const shop = shops.find((s) => s.id === rawProduct.shop_id) || rawProduct.shop;
    const product = normalizeProduct(rawProduct, shop);

    if (!product.is_active) {
      return NextResponse.json({ detail: "This deal is currently inactive." }, { status: 400 });
    }
    if (product.shop?.approval_status && product.shop.approval_status !== "APPROVED") {
      return NextResponse.json({ detail: "This store is not currently active." }, { status: 400 });
    }
    const expMs = new Date(product.expiry_date).getTime();
    if (!isNaN(expMs) && expMs < Date.now()) {
      return NextResponse.json({ detail: "This product has expired and can no longer be ordered." }, { status: 400 });
    }

    const quantity = Math.max(1, Math.floor(Number(body.quantity) || 1));
    if (product.quantity < quantity) {
      return NextResponse.json(
        {
          detail:
            product.quantity <= 0
              ? "Sorry, this item is out of stock."
              : `Only ${product.quantity} unit(s) available in stock.`,
        },
        { status: 400 }
      );
    }

    const unitPrice =
      product.current_price ?? product.discount_price ?? product.original_price ?? 0;
    const deliveryFee = body.order_type === "DELIVERY" ? (Number(body.delivery_fee ?? product.shop?.delivery_fee) || 0) : 0;
    const totalPrice = unitPrice * quantity + deliveryFee;

    // 4-digit delivery PIN
    const deliveryPin = String(crypto.randomInt(1000, 9999));

    const order = {
      id: `ord_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      customer_id: customerId,
      customer_email: customerUser?.email,
      shopkeeper_id: product.shop?.owner_id || shop?.owner_id || "",
      shop_id: product.shop?.id || product.shop_id,
      product_id: product.id,
      order_type: body.order_type || "PICKUP",
      status: "PENDING",
      payment_method: "UPI",
      payment_status: "UNPAID",
      quantity,
      unit_price: unitPrice,
      delivery_fee: deliveryFee,
      total_price: totalPrice,
      delivery_pin: deliveryPin,
      customer_name: body.customer_name || customerUser?.name || "Customer",
      customer_phone: body.customer_phone || customerUser?.phone_number || "",
      delivery_address: body.delivery_address || "",
      created_at: new Date().toISOString(),
      product,
    };

    await adjustProductStockAsync(product.id, -quantity);
    await addOrderAsync(order);

    return NextResponse.json(order, { status: 201 });
  } catch (err: any) {
    return NextResponse.json(
      { detail: err.message || "Failed to create order" },
      { status: 500 }
    );
  }
}
