import { NextResponse } from "next/server";
import crypto from "crypto";
import {
  ensureStoreLoaded,
  getAllProductsAsync,
  getAllShopsAsync,
  getAllReservationsAsync,
  addReservationAsync,
  adjustProductStockAsync,
  getUserByIdAsync,
  verifyToken,
} from "@/lib/server-otp";
import { normalizeProduct } from "@/lib/products/normalize";

export async function GET(req: Request) {
  try {
    await ensureStoreLoaded();
    const { searchParams } = new URL(req.url);
    const shopId = searchParams.get("shop_id");
    const userId = searchParams.get("user_id");

    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    let authUser: { sub: string; role: string } | null = null;
    if (token) {
      authUser = verifyToken(token);
    }

    let reservations = await getAllReservationsAsync();
    if (shopId) {
      reservations = reservations.filter((r) => r.shop_id === shopId || r.product?.shop?.id === shopId);
    }
    if (userId) {
      const cleanUid = userId.toLowerCase();
      reservations = reservations.filter(
        (r) =>
          (r.user_id || "").toLowerCase() === cleanUid ||
          ((r as any).customer_email || "").toLowerCase() === cleanUid
      );
    } else if (!shopId) {
      // Neither shop_id nor user_id provided: check auth role
      if (authUser && authUser.role === "ADMIN") {
        // Admin can view all reservations
      } else if (authUser) {
        // Standard user only sees their own
        const cleanSub = authUser.sub.toLowerCase();
        reservations = reservations.filter(
          (r) =>
            (r.user_id || "").toLowerCase() === cleanSub ||
            ((r as any).customer_email || "").toLowerCase() === cleanSub
        );
      } else {
        // Anonymous request without filters should never leak customer data
        return NextResponse.json([]);
      }
    }
    return NextResponse.json(reservations);
  } catch (err: any) {
    return NextResponse.json({ detail: err.message || "Failed to list reservations" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await ensureStoreLoaded();
    const body = await req.json();
    const productId = body.product_id;
    const quantity = Math.max(1, Number(body.quantity) || 1);

    if (!productId) {
      return NextResponse.json({ detail: "Product ID is required" }, { status: 400 });
    }

    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    const payload = token ? verifyToken(token) : null;
    if (!payload?.sub) {
      return NextResponse.json({ detail: "Please sign in to reserve deals." }, { status: 401 });
    }

    const userId = payload.sub;
    const user = await getUserByIdAsync(payload.sub);
    const userEmail = user?.email;
    const userName = user?.name;

    const products = await getAllProductsAsync();
    const shops = await getAllShopsAsync();
    const rawProduct = products.find((p) => p.id === productId);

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
      return NextResponse.json({ detail: "This product has expired." }, { status: 400 });
    }

    const safeQty = Math.max(1, Math.floor(quantity));
    if (product.quantity < safeQty) {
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
    const totalPrice = unitPrice * safeQty;

    // Persist stock decrement
    await adjustProductStockAsync(product.id, -safeQty);

    // 6-digit pickup code
    const pickupCode = String(crypto.randomInt(100000, 999999));

    const reservation = {
      id: `res_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      user_id: userId,
      customer_email: userEmail,
      customer_name: userName || body.customer_name,
      shop_id: product.shop?.id || product.shop_id,
      product_id: product.id,
      quantity: safeQty,
      total_price: totalPrice,
      status: "PENDING",
      payment_status: "UNPAID",
      pickup_code: pickupCode,
      created_at: new Date().toISOString(),
      product,
    };

    await addReservationAsync(reservation);

    return NextResponse.json(reservation, { status: 201 });
  } catch (err: any) {
    return NextResponse.json(
      { detail: err.message || "Failed to create reservation" },
      { status: 500 }
    );
  }
}

