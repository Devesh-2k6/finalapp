import { NextResponse } from "next/server";
import crypto from "crypto";
import {
  ensureStoreLoaded,
  generateOtp,
  saveOtpAsync,
  sendSmtpOtp,
  saveShopAsync,
  getShopByOwnerIdAsync,
  getUserAsync,
  saveUserAsync,
  validateEmailDeliverableAsync,
  type StoredShop,
  type StoredUser,
} from "@/lib/server-otp";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const rawEmail = (body.email || "").trim().toLowerCase();
    const shopName = (body.shop_name || "").trim();
    const password = (body.password || "").trim();
    const phoneNumber = (body.phone_number || "").trim();
    const category = (body.category || "grocery").trim();
    const upiId = (body.upi_id || "").trim();
    const rawPhotoUrl = (body.photo_url || "").trim();
    const rawDocumentUrl = (body.document_url || "").trim();
    // Guard against giant raw base64 data URLs that exceed serverless quotas
    const photoUrl =
      rawPhotoUrl.length > 50000 || rawPhotoUrl.startsWith("blob:")
        ? "https://images.unsplash.com/photo-1577495508048-b635879837f1?w=800"
        : rawPhotoUrl;
    const documentUrl =
      rawDocumentUrl.length > 50000 || rawDocumentUrl.startsWith("blob:")
        ? "https://images.unsplash.com/photo-1586281380349-632531db7ed4?w=800"
        : rawDocumentUrl;
    const address = (body.address || "").trim();
    const latitude = typeof body.latitude === "number" ? body.latitude : 13.0827;
    const longitude = typeof body.longitude === "number" ? body.longitude : 80.2707;

    const emailCheck = await validateEmailDeliverableAsync(rawEmail);
    if (!emailCheck.valid) {
      return NextResponse.json({ detail: emailCheck.message }, { status: 400 });
    }
    const email = emailCheck.clean;

    if (!shopName || shopName.length < 2) {
      return NextResponse.json({ detail: "Store name is required (at least 2 characters)." }, { status: 400 });
    }
    if (!password || password.length < 6) {
      return NextResponse.json({ detail: "Password must be at least 6 characters long." }, { status: 400 });
    }
    if (phoneNumber && phoneNumber.replace(/\D/g, "").length < 10) {
      return NextResponse.json({ detail: "Please enter a valid 10-digit phone number." }, { status: 400 });
    }

    // Ensure store is synced from persistent cloud
    await ensureStoreLoaded();

    // 1. Immediately create or update the StoredUser record
    const existingUser = await getUserAsync(email);
    if (existingUser && existingUser.email_verified) {
      return NextResponse.json(
        { detail: `An account with email "${email}" already exists. Please select Sign In to log into your account.` },
        { status: 409 }
      );
    }
    const userId = existingUser?.id || crypto.randomUUID();
    const isAdminUser = email === "devpant2006@gmail.com" || existingUser?.role === "ADMIN";
    const user: StoredUser = {
      id: userId,
      email,
      name: shopName,
      role: isAdminUser ? "ADMIN" : "VENDOR",
      is_shop_owner: true,
      email_verified: false,
      phone_number: phoneNumber,
      password_hash: password || existingUser?.password_hash,
      created_at: existingUser?.created_at || new Date().toISOString(),
    };
    // 2. Prepare pending StoredShop record
    const ownerPlaceholder = `vendor_${email}`;
    const existingShop =
      (await getShopByOwnerIdAsync(userId)) || (await getShopByOwnerIdAsync(ownerPlaceholder));

    const shop: StoredShop = {
      id: existingShop?.id || crypto.randomUUID(),
      owner_id: userId,
      name: shopName,
      category,
      owner_name: shopName,
      owner_email: email,
      owner_phone: phoneNumber,
      phone_number: phoneNumber,
      address: address || "Commercial Market Location",
      latitude,
      longitude,
      upi_id: upiId || null,
      photo_url: photoUrl || null,
      document_url: documentUrl || null,
      verification_document_url: documentUrl || null,
      verification_document_name: "Business License Document",
      approval_status: existingShop?.approval_status || "PENDING",
      approval_reason: null,
      approved_at: null,
      approved_by: null,
      rejected_at: null,
      is_active: false,
      location_verified: true,
      created_at: existingShop?.created_at || new Date().toISOString(),
    };

    // 3. Send 6-digit OTP code through Gmail SMTP first (fail before saving if undeliverable)
    const code = generateOtp();
    await sendSmtpOtp(email, code, shopName);

    // 4. Persist pending user, shop, and OTP record
    await saveUserAsync(user);
    await saveShopAsync(shop);
    await saveOtpAsync(email, code, {
      name: shopName,
      is_vendor: true,
      intent: "register",
      role: "vendor",
      hashed_password: password,
      password,
      phone_number: phoneNumber,
      category,
      upi_id: upiId,
      photo_url: photoUrl,
      document_url: documentUrl,
      address,
      latitude,
      longitude,
    });

    return NextResponse.json({
      success: true,
      message: `Shop registered! 6-digit verification code sent to ${email}. Please check your Inbox or Spam folder.`,
      expires_in_seconds: 600,
    });
  } catch (err: any) {
    return NextResponse.json(
      { detail: err.message || "Failed to process vendor registration" },
      { status: 500 }
    );
  }
}
