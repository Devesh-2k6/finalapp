"use client";

import { useMemo, useCallback } from "react";
import useSWR from "swr";
import { getErrorMessage } from "@/api/errors";
import { getProducts, type GetProductsParams } from "@/services/products";
import type { ApiProduct, ProductCategory } from "@/types/product";
import { useWebSocket } from "@/hooks/useWebSocket";

const EMPTY_PRODUCTS: ApiProduct[] = [];

export type ProductsLoadStatus = "loading" | "success" | "empty" | "error";

export type UseProductsResult = {
  products: ApiProduct[];
  status: ProductsLoadStatus;
  errorMessage: string | null;
  refetch: () => Promise<void>;
};

export function useProducts(options?: {
  limit?: number;
  shopId?: string;
  hideExpired?: boolean;
  q?: string;
  category?: ProductCategory;
  lat?: number;
  lng?: number;
  radius_km?: number;
  refreshInterval?: number;
}): UseProductsResult {
  const limit = options?.limit;
  const shopId = options?.shopId;
  const hideExpired = options?.hideExpired;
  const q = options?.q;
  const category = options?.category;
  const lat = options?.lat;
  const lng = options?.lng;
  const radius_km = options?.radius_km;

  const key = useMemo(
    () => ({
      _key: "products",
      limit,
      shopId,
      hideExpired,
      q,
      category,
      lat,
      lng,
      radius_km,
    }),
    [limit, shopId, hideExpired, q, category, lat, lng, radius_km]
  );

  const fetcher = useCallback(async (params: GetProductsParams) => {
    const data = await getProducts(params);
    return Array.isArray(data) ? data : EMPTY_PRODUCTS;
  }, []);

  const { data, error, isLoading, mutate } = useSWR(key, fetcher, {
    refreshInterval: options?.refreshInterval ?? 0,
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
  });

  // Automatically synchronize in real-time when any deal/reservation changes on Mobile or Web
  useWebSocket(() => {
    void mutate();
  });

  const products = data ?? EMPTY_PRODUCTS;

  let status: ProductsLoadStatus = "success";
  if (isLoading && !data) status = "loading";
  else if (error && !data) status = "error";
  else if (products.length === 0) status = "empty";

  const refetch = useCallback(async () => {
    await mutate();
  }, [mutate]);

  return {
    products,
    status,
    errorMessage: error ? getErrorMessage(error) : null,
    refetch,
  };
}
