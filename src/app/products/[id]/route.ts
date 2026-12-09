import { NextResponse } from "next/server";
import {
  ensureStoreLoaded,
  getAllProductsAsync,
  saveStoreAsync,
  getAllShopsAsync,
  getAuthFromRequest,
} from "@/lib/server-otp";
import { normalizeProduct } from "@/lib/products/normalize";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await ensureStoreLoaded();
    const { id } = await params;
    const products = await getAllProductsAsync();
    const shops = await getAllShopsAsync();
    const prod = products.find((p) => p.id === id);
    if (!prod) {
      return NextResponse.json({ detail: "Product not found" }, { status: 404 });
    }
    const shop = shops.find((s) => s.id === prod.shop_id);
    return NextResponse.json(normalizeProduct(prod, shop));
  } catch (err: any) {
    return NextResponse.json({ detail: err.message || "Failed to fetch product" }, { status: 500 });
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = getAuthFromRequest(req);
    if (!auth?.sub) {
      return NextResponse.json({ detail: "Authentication required" }, { status: 401 });
    }

    const store = await ensureStoreLoaded();
    const { id } = await params;
    const body = await req.json();
    const index = (store.products || []).findIndex((p: any) => p.id === id);
    if (index === -1) {
      return NextResponse.json({ detail: "Product not found" }, { status: 404 });
    }
    const shops = Object.values(store.shops);
    const existing = store.products[index];
    const shop = shops.find((s) => s.id === existing.shop_id);
    if (auth.role !== "ADMIN" && shop && shop.owner_id !== auth.sub) {
      return NextResponse.json({ detail: "Not authorized to edit this product" }, { status: 403 });
    }
    const updated = normalizeProduct({ ...existing, ...body, id }, shop);
    store.products[index] = updated;
    await saveStoreAsync(store);
    return NextResponse.json(updated);
  } catch (err: any) {
    return NextResponse.json({ detail: err.message || "Failed to update product" }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = getAuthFromRequest(req);
    if (!auth?.sub) {
      return NextResponse.json({ detail: "Authentication required" }, { status: 401 });
    }

    const store = await ensureStoreLoaded();
    const { id } = await params;
    const existing = (store.products || []).find((p: any) => p.id === id);
    if (!existing) {
      return NextResponse.json({ detail: "Product not found" }, { status: 404 });
    }
    const shop = store.shops[existing.shop_id];
    if (auth.role !== "ADMIN" && shop && shop.owner_id !== auth.sub) {
      return NextResponse.json({ detail: "Not authorized to delete this product" }, { status: 403 });
    }
    store.products = (store.products || []).filter((p: any) => p.id !== id);
    await saveStoreAsync(store);
    return NextResponse.json({ success: true, message: "Product deleted" });
  } catch (err: any) {
    return NextResponse.json({ detail: err.message || "Failed to delete product" }, { status: 500 });
  }
}
