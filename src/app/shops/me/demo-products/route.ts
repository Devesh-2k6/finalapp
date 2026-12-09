import { NextResponse } from "next/server";
import {
  ensureStoreLoaded,
  verifyToken,
  getShopByOwnerIdAsync,
  getAllProductsAsync,
  addProductsBatchAsync,
} from "@/lib/server-otp";
import { normalizeProduct } from "@/lib/products/normalize";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface DemoTemplate {
  name: string;
  category: string;
  original_price: number;
  discount_price: number;
  auto_discount_min_price: number;
  quantity: number;
  mfgOffsetHours: number;
  expiryOffsetHours: number;
  front_image_url: string;
  description: string;
  is_surprise_bag?: boolean;
}

const GROCERY_DEMO_PRODUCTS: DemoTemplate[] = [
  {
    name: "Amul Taaza Toned Milk (500ml)",
    category: "DAIRY",
    original_price: 27,
    discount_price: 19,
    auto_discount_min_price: 17,
    quantity: 8,
    mfgOffsetHours: -48,
    expiryOffsetHours: 48,
    front_image_url: "https://images.unsplash.com/photo-1550583724-b2692b85b150?w=500",
    description: "Fresh pasteurized toned milk pouch. Chilled and sealed, ideal for daily tea, coffee, or cooking.",
  },
  {
    name: "Britannia 100% Whole Wheat Bread (400g)",
    category: "BAKERY",
    original_price: 55,
    discount_price: 34,
    auto_discount_min_price: 28,
    quantity: 6,
    mfgOffsetHours: -36,
    expiryOffsetHours: 54,
    front_image_url: "https://images.unsplash.com/photo-1509440159596-0249088772ff?w=500",
    description: "Soft sliced whole wheat bread loaf baked with 100% whole wheat flour.",
  },
  {
    name: "Mother Dairy Classic Dahi (400g)",
    category: "DAIRY",
    original_price: 35,
    discount_price: 24,
    auto_discount_min_price: 20,
    quantity: 10,
    mfgOffsetHours: -24,
    expiryOffsetHours: 72,
    front_image_url: "https://images.unsplash.com/photo-1488477181946-6428a0291777?w=500",
    description: "Rich and creamy set curd prepared from pasteurized milk with active probiotic cultures.",
  },
  {
    name: "Fresh Farm Organic Produce Basket (1kg)",
    category: "PRODUCE",
    original_price: 120,
    discount_price: 68,
    auto_discount_min_price: 55,
    quantity: 5,
    mfgOffsetHours: -18,
    expiryOffsetHours: 36,
    front_image_url: "/images/hero_grocery.jpg",
    description: "Curated daily basket of crisp tomatoes, onions, leafy greens, and capsicum ready for immediate cooking.",
  },
  {
    name: "Aashirvaad Shudh Chakki Atta (5kg)",
    category: "PANTRY",
    original_price: 295,
    discount_price: 215,
    auto_discount_min_price: 195,
    quantity: 4,
    mfgOffsetHours: -240,
    expiryOffsetHours: 240,
    front_image_url: "/images/hero_pantry.jpg",
    description: "100% whole wheat chakki flour with natural dietary fiber in a factory-sealed 5kg pack.",
  },
  {
    name: "Evening Grocery Rescue Surprise Bag",
    category: "BAKERY",
    original_price: 250,
    discount_price: 99,
    auto_discount_min_price: 89,
    quantity: 4,
    mfgOffsetHours: -12,
    expiryOffsetHours: 16,
    front_image_url: "/images/hero_surprise.jpg",
    description: "Assorted near-expiry dairy, snacks, and bakery essentials packed fresh from today's store shelf.",
    is_surprise_bag: true,
  },
];

const BAKERY_DEMO_PRODUCTS: DemoTemplate[] = [
  {
    name: "Artisan Sourdough Country Loaf (450g)",
    category: "BAKERY",
    original_price: 140,
    discount_price: 75,
    auto_discount_min_price: 65,
    quantity: 5,
    mfgOffsetHours: -10,
    expiryOffsetHours: 28,
    front_image_url: "/images/hero_bakery.jpg",
    description: "Slow-fermented crusty sourdough loaf baked fresh in-house with unbleached flour.",
  },
  {
    name: "Butter Croissant Twin Pack",
    category: "BAKERY",
    original_price: 160,
    discount_price: 85,
    auto_discount_min_price: 70,
    quantity: 6,
    mfgOffsetHours: -8,
    expiryOffsetHours: 20,
    front_image_url: "https://images.unsplash.com/photo-1509440159596-0249088772ff?w=500",
    description: "Flaky, golden laminated French butter croissants from today's morning bake.",
  },
  {
    name: "Good Day Butter Cookies Family Pack (200g)",
    category: "BAKERY",
    original_price: 60,
    discount_price: 38,
    auto_discount_min_price: 32,
    quantity: 8,
    mfgOffsetHours: -72,
    expiryOffsetHours: 144,
    front_image_url: "https://images.unsplash.com/photo-1499636136210-6f4ee915583e?w=500",
    description: "Crisp butter cookies baked to golden perfection, sealed pack.",
  },
  {
    name: "Bakery Closing Magic Box",
    category: "BAKERY",
    original_price: 260,
    discount_price: 110,
    auto_discount_min_price: 95,
    quantity: 4,
    mfgOffsetHours: -6,
    expiryOffsetHours: 14,
    front_image_url: "/images/hero_surprise.jpg",
    description: "Assorted breads, tea cakes, and muffins curated from today's unsold fresh batch.",
    is_surprise_bag: true,
  },
];

const HOTEL_DEMO_PRODUCTS: DemoTemplate[] = [
  {
    name: "Deluxe Veg Thali Surplus Box",
    category: "PREPARED_FOOD",
    original_price: 180,
    discount_price: 90,
    auto_discount_min_price: 75,
    quantity: 5,
    mfgOffsetHours: -3,
    expiryOffsetHours: 8,
    front_image_url: "/images/hero_surprise.jpg",
    description: "Chef-prepared dinner thali with Paneer curry, Dal tadka, 3 rotis, Jeera rice, and dessert.",
  },
  {
    name: "Cafe Artisan Bakery & Pastry Box",
    category: "BAKERY",
    original_price: 220,
    discount_price: 105,
    auto_discount_min_price: 90,
    quantity: 4,
    mfgOffsetHours: -5,
    expiryOffsetHours: 12,
    front_image_url: "/images/hero_bakery.jpg",
    description: "2 butter croissants, 1 chocolate muffin, and baked tea biscuits prepared fresh today.",
    is_surprise_bag: true,
  },
  {
    name: "Gourmet Club Sandwich & Fries Combo",
    category: "PREPARED_FOOD",
    original_price: 150,
    discount_price: 79,
    auto_discount_min_price: 69,
    quantity: 6,
    mfgOffsetHours: -2,
    expiryOffsetHours: 9,
    front_image_url: "https://images.unsplash.com/photo-1509440159596-0249088772ff?w=500",
    description: "Freshly grilled multi-layer club sandwich with cheese slice and crisp seasoned fries.",
  },
  {
    name: "Fresh Cold Brew & Snack Rescue Pack",
    category: "PREPARED_FOOD",
    original_price: 190,
    discount_price: 95,
    auto_discount_min_price: 80,
    quantity: 4,
    mfgOffsetHours: -4,
    expiryOffsetHours: 14,
    front_image_url: "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=500",
    description: "Bottled house cold brew paired with a freshly baked savory puff.",
  },
];

function getTemplatesForShopCategory(category?: string): DemoTemplate[] {
  const cat = (category || "").toLowerCase();
  if (cat.includes("hotel") || cat.includes("restaurant") || cat.includes("cafe")) {
    return HOTEL_DEMO_PRODUCTS;
  }
  if (cat.includes("bakery")) {
    return BAKERY_DEMO_PRODUCTS;
  }
  return GROCERY_DEMO_PRODUCTS;
}

export async function POST(req: Request) {
  try {
    await ensureStoreLoaded();

    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    const payload = token ? verifyToken(token) : null;
    if (!payload?.sub) {
      return NextResponse.json(
        { detail: "Authentication required to load demo products." },
        { status: 401 }
      );
    }

    const shop = await getShopByOwnerIdAsync(payload.sub);
    if (!shop) {
      return NextResponse.json(
        { detail: "Vendor shop profile not found. Please register a store first." },
        { status: 403 }
      );
    }

    if (shop.approval_status !== "APPROVED" || shop.is_active === false) {
      return NextResponse.json(
        { detail: "Your shop must be approved by an administrator before listing products." },
        { status: 403 }
      );
    }

    const allProducts = await getAllProductsAsync();
    const existingNames = new Set(
      allProducts
        .filter((p) => p.shop_id === shop.id && p.is_active !== false)
        .map((p) => String(p.name || "").trim().toLowerCase())
    );

    const nowMs = Date.now();
    const templates = getTemplatesForShopCategory(shop.category);
    const toAdd = templates
      .filter((t) => !existingNames.has(t.name.trim().toLowerCase()))
      .map((t) => {
        const mfgIso = new Date(nowMs + t.mfgOffsetHours * 3600 * 1000).toISOString();
        const expIso = new Date(nowMs + t.expiryOffsetHours * 3600 * 1000).toISOString();
        return normalizeProduct(
          {
            name: t.name,
            category: t.category,
            original_price: t.original_price,
            discount_price: t.discount_price,
            auto_discount_min_price: t.auto_discount_min_price,
            auto_discount_enabled: true,
            quantity: t.quantity,
            manufacturing_date: mfgIso,
            expiry_date: expIso,
            front_image_url: t.front_image_url,
            expiry_image_url: t.front_image_url,
            description: t.description,
            is_surprise_bag: Boolean(t.is_surprise_bag),
            is_active: true,
          },
          shop
        );
      });

    if (toAdd.length > 0) {
      await addProductsBatchAsync(toAdd);
    }

    const updatedProducts = await getAllProductsAsync();
    const totalShopProducts = updatedProducts.filter((p) => p.shop_id === shop.id).length;

    return NextResponse.json(
      {
        created_count: toAdd.length,
        skipped_count: templates.length - toAdd.length,
        total_shop_products: totalShopProducts,
        products: toAdd,
        message:
          toAdd.length > 0
            ? `Loaded ${toAdd.length} demo product${toAdd.length === 1 ? "" : "s"} for ${shop.name}.`
            : `All ${templates.length} demo products are already active in ${shop.name}.`,
      },
      { status: toAdd.length > 0 ? 201 : 200 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { detail: err.message || "Failed to load demo products" },
      { status: 500 }
    );
  }
}
