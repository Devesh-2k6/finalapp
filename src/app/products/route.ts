import { NextResponse } from "next/server";
import {
  ensureStoreLoaded,
  getAllProductsAsync,
  addProductAsync,
  getAllShopsAsync,
  getShopByOwnerIdAsync,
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
    const category = searchParams.get("category");
    const q = searchParams.get("q")?.toLowerCase();
    const limitRaw = searchParams.get("limit");
    const limit = limitRaw ? Number(limitRaw) : NaN;

    // Prevent returning other vendors' public products while a vendor dashboard is still resolving its own shopId
    if (shopId === "pending_shop_load") {
      return NextResponse.json([]);
    }

    const products = await getAllProductsAsync();
    const shops = await getAllShopsAsync();
    const now = Date.now();

    let normalized = products.map((p) => {
      const s = shops.find((shop) => shop.id === p.shop_id);
      return normalizeProduct(p, s);
    });

    if (shopId) {
      normalized = normalized.filter((p) => p.shop_id === shopId || p.shop?.id === shopId);
    } else {
      // Public feed: show only active, in-stock, non-expired deals from approved active stores
      normalized = normalized.filter((p) => {
        if (!p.is_active || p.quantity <= 0) return false;
        const expMs = new Date(p.expiry_date).getTime();
        if (!isNaN(expMs) && expMs < now) return false;
        if (p.shop?.approval_status && p.shop.approval_status !== "APPROVED") return false;
        if (p.shop?.is_active === false) return false;
        return true;
      });
    }
    if (category && category.toUpperCase() !== "ALL") {
      const targetCat = category.trim().toUpperCase();
      normalized = normalized.filter((p) => String(p.category || "").toUpperCase() === targetCat);
    }
    if (q) {
      normalized = normalized.filter((p) => p.name.toLowerCase().includes(q));
    }
    if (!isNaN(limit) && limit > 0) {
      normalized = normalized.slice(0, Math.floor(limit));
    }

    return NextResponse.json(normalized);
  } catch (err: any) {
    return NextResponse.json([], { status: 200 });
  }
}

export async function POST(req: Request) {
  try {
    await ensureStoreLoaded();
    const body = await req.json();

    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    const payload = token ? verifyToken(token) : null;
    if (!payload?.sub) {
      return NextResponse.json({ detail: "Authentication required to list products." }, { status: 401 });
    }

    const shop = await getShopByOwnerIdAsync(payload.sub);
    if (!shop) {
      return NextResponse.json(
        { detail: "Vendor shop profile not found. Please register a store first." },
        { status: 403 }
      );
    }

    const name = (body.name || "").toString().trim();
    const origPrice = Number(body.original_price);
    const discPrice = body.discount_price !== undefined ? Number(body.discount_price) : undefined;
    const qty = Number(body.quantity ?? 1);

    if (!name) {
      return NextResponse.json({ detail: "Product name is required." }, { status: 400 });
    }
    if (!origPrice || isNaN(origPrice) || origPrice <= 0) {
      return NextResponse.json({ detail: "Original MRP price must be greater than 0." }, { status: 400 });
    }
    if (discPrice !== undefined && (!isNaN(discPrice) && (discPrice <= 0 || discPrice > origPrice))) {
      return NextResponse.json(
        { detail: "Discount price must be greater than 0 and not exceed original MRP price." },
        { status: 400 }
      );
    }
    if (isNaN(qty) || qty < 1) {
      return NextResponse.json({ detail: "Product quantity must be at least 1." }, { status: 400 });
    }

    if (body.expiry_date) {
      const expMs = new Date(body.expiry_date).getTime();
      if (isNaN(expMs) || expMs < Date.now() - 86400000) {
        return NextResponse.json({ detail: "Cannot list an already expired product." }, { status: 400 });
      }
      if (body.manufacturing_date) {
        const mfgMs = new Date(body.manufacturing_date).getTime();
        if (!isNaN(mfgMs) && expMs <= mfgMs) {
          return NextResponse.json(
            { detail: "Expiry date must be after the manufacturing date." },
            { status: 400 }
          );
        }
      }
    }

    const newProduct = normalizeProduct(body, shop);
    await addProductAsync(newProduct);
    return NextResponse.json(newProduct, { status: 201 });
  } catch (err: any) {
    return NextResponse.json(
      { detail: err.message || "Failed to create product" },
      { status: 500 }
    );
  }
}
