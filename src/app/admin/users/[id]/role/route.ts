import { NextResponse } from "next/server";
import { ensureStoreLoaded, getUserByIdAsync, saveUserAsync, requireAdminAsync } from "@/lib/server-otp";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdminAsync(req);
    if (!auth.ok) {
      return NextResponse.json({ detail: auth.detail }, { status: auth.status });
    }
    await ensureStoreLoaded();
    const { id } = await params;
    const body = await req.json();
    const newRole = (body.role || "").toString().trim().toUpperCase();

    if (!["CUSTOMER", "VENDOR", "ADMIN"].includes(newRole)) {
      return NextResponse.json({ detail: "Invalid role specified." }, { status: 400 });
    }

    const user = await getUserByIdAsync(id);
    if (!user) {
      return NextResponse.json({ detail: "User not found" }, { status: 404 });
    }

    user.role = newRole as "CUSTOMER" | "VENDOR" | "ADMIN";
    user.is_shop_owner = newRole === "VENDOR";
    await saveUserAsync(user);

    return NextResponse.json({ status: "success", role: newRole });
  } catch (err: any) {
    return NextResponse.json({ detail: err.message || "Failed to update user role" }, { status: 500 });
  }
}

