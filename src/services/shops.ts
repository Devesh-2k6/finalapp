import { apiRequest } from "@/api/client";
import type { ApiShopSummary, ApiAnalytics, ApiFollower, ApiReview } from "@/types/product";

export type ShopWithDescription = ApiShopSummary & {
  description?: string | null;
  deal_count?: number;
};

export type ShopUpdatePayload = {
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  description?: string;
  category?: string | null;
  upi_id?: string | null;
  delivery_enabled?: boolean;
  delivery_fee?: number;
  min_order_amount?: number;
  verification_document_url?: string | null;
  verification_document_name?: string | null;
};

export type ShopDocumentUploadResponse = {
  document_url: string;
  filename: string;
};

export type ShopLocationVerifyPayload = {
  name: string;
  address: string;
  latitude: number;
  longitude: number;
};

export type ShopLocationVerifyResponse = {
  verified: boolean;
  is_error?: boolean;
  provider?: string | null;
  matched_business_name?: string | null;
  matched_address?: string | null;
  distance_meters?: number | null;
  category?: string | null;
  message: string;
};

export async function uploadShopDocument(file: File): Promise<ShopDocumentUploadResponse> {
  const formData = new FormData();
  formData.append("file", file);
  return apiRequest<ShopDocumentUploadResponse>("/shops/upload-document", {
    method: "POST",
    body: formData,
  });
}

export async function listShops(): Promise<ShopWithDescription[]> {
  const res = await apiRequest<ShopWithDescription[]>("/shops/");
  return Array.isArray(res) ? res : [];
}

export async function verifyShopLocation(
  data: ShopLocationVerifyPayload
): Promise<ShopLocationVerifyResponse> {
  return apiRequest<ShopLocationVerifyResponse>("/shops/verify-location", {
    method: "POST",
    json: data,
  });
}

export async function getMyShop(): Promise<ShopWithDescription> {
  return apiRequest<ShopWithDescription>("/shops/me");
}

export async function getShop(shopId: string): Promise<ShopWithDescription> {
  return apiRequest<ShopWithDescription>(`/shops/${shopId}`);
}

export async function updateShop(
  shopId: string,
  data: ShopUpdatePayload
): Promise<ShopWithDescription> {
  return apiRequest<ShopWithDescription>(`/shops/${shopId}`, {
    method: "PUT",
    json: data,
  });
}

export async function createShop(data: ShopUpdatePayload): Promise<ShopWithDescription> {
  return apiRequest<ShopWithDescription>("/shops/", {
    method: "POST",
    json: data,
  });
}

export async function getShopAnalytics(): Promise<ApiAnalytics> {
  return apiRequest<ApiAnalytics>("/shops/me/analytics");
}

export async function followShop(shopId: string): Promise<ApiFollower> {
  return apiRequest<ApiFollower>(`/shops/${shopId}/follow`, { method: "POST" });
}

export async function unfollowShop(shopId: string): Promise<void> {
  return apiRequest<void>(`/shops/${shopId}/follow`, { method: "DELETE" });
}

export async function getMyFollowing(): Promise<ApiFollower[]> {
  try {
    return await apiRequest<ApiFollower[]>("/users/me/following");
  } catch {
    return [];
  }
}

export async function leaveReview(shopId: string, rating: number, comment?: string): Promise<ApiReview> {
  return apiRequest<ApiReview>(`/shops/${shopId}/reviews`, {
    method: "POST",
    json: { rating, comment },
  });
}

export type MlDiagnosticsAlert = {
  severity: "high" | "medium" | "info";
  title: string;
  message: string;
};

export type MlProductDiagnostic = {
  id: string;
  name: string;
  category: string;
  original_price: number;
  current_price: number;
  discount_percent: number;
  quantity: number;
  expiry_date: string | null;
  hours_left: number | null;
  is_active: boolean;
  is_expired: boolean;
  stock_value_mrp: number;
  stock_value_clearance: number;
  rescue_probability: number;
  spoilage_risk: "High" | "Medium" | "Low" | "Expired" | "Inactive";
  sellout_hours: number;
  optimal_discount_percent: number;
  optimal_price: number;
  recommendation: string;
};

export type MlDiagnosticsResponse = {
  generated_at?: string;
  model_status?: "calibrated" | "awaiting_data";
  shop_details?: {
    id: string;
    name: string;
    category: string;
    address: string;
    approval_status: string;
    is_active: boolean;
    location_verified: boolean;
    upi_configured: boolean;
    delivery_enabled: boolean;
  };
  inventory_summary?: {
    total_products: number;
    active_products: number;
    expired_products: number;
    inactive_products: number;
    out_of_stock_products: number;
    total_units_in_stock: number;
    total_mrp_value: number;
    total_clearance_value: number;
    potential_revenue_recovery: number;
    avg_discount_percent: number;
    avg_shelf_life_hours: number;
    avg_rescue_probability: number;
    predicted_sellout_within_24h: number;
    risk_counts: { Low: number; Medium: number; High: number };
    categories: Array<{
      category: string;
      count: number;
      units: number;
      mrp_value: number;
      clearance_value: number;
    }>;
  };
  sales_summary?: {
    orders_received: number;
    orders_completed: number;
    orders_pending: number;
    orders_cancelled: number;
    reservations_total: number;
    reservations_completed: number;
    reservations_pending: number;
    items_rescued: number;
    recovered_revenue: number;
    pending_revenue: number;
    customer_savings: number;
    co2_saved_kg: number;
    water_saved_liters: number;
    recent_orders: Array<{
      id: string;
      product_name: string;
      quantity: number;
      total_price: number;
      status: string;
      order_type: string;
      created_at: string | null;
    }>;
  };
  product_diagnostics?: MlProductDiagnostic[];
  alerts?: MlDiagnosticsAlert[];
  weights: Record<string, number>;
  bias: number;
  epochs: number;
  learning_rate: number;
  sample_count: number;
  loss_history: Array<{ epoch: number; loss: number }>;
  algorithm: string;
  accuracy: number;
};

export async function getMlDiagnostics(): Promise<MlDiagnosticsResponse> {
  return apiRequest<MlDiagnosticsResponse>("/shops/me/ml-diagnostics");
}
