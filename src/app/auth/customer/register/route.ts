import { NextResponse } from "next/server";
import crypto from "crypto";
import {
  ensureStoreLoaded,
  generateOtp,
  saveOtpAsync,
  sendSmtpOtp,
  getUserAsync,
  saveUserAsync,
  type StoredUser,
} from "@/lib/server-otp";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const email = (body.email || "").trim().toLowerCase();
    const name = (body.name || "").trim();
    const password = (body.password || "").trim();

    if (!email || !email.includes("@")) {
      return NextResponse.json({ detail: "A valid email address is required." }, { status: 400 });
    }

    await ensureStoreLoaded();

    // Immediately save user record
    const existingUser = await getUserAsync(email);
    if (existingUser && existingUser.email_verified) {
      return NextResponse.json(
        { detail: `An account with email "${email}" already exists. Please select Sign In to log into your account.` },
        { status: 409 }
      );
    }
    const userId = existingUser?.id || crypto.randomUUID();
    const user: StoredUser = {
      id: userId,
      email,
      name: name || existingUser?.name || "Customer",
      role: "CUSTOMER",
      is_shop_owner: false,
      email_verified: false,
      password_hash: password || existingUser?.password_hash,
      created_at: existingUser?.created_at || new Date().toISOString(),
    };
    await saveUserAsync(user);

    const code = generateOtp();
    await saveOtpAsync(email, code, { name: user.name, is_vendor: false, password });
    try {
      await sendSmtpOtp(email, code, user.name);
    } catch (smtpErr: any) {
      console.warn("[SMTP DISPATCH NOTICE] Email sending error, provided dev_code fallback:", smtpErr.message);
    }

    return NextResponse.json({
      success: true,
      message: `6-digit verification code sent to ${email}.`,
      expires_in_seconds: 600,
      dev_code: code,
    });
  } catch (err: any) {
    return NextResponse.json({ detail: err.message || "Failed to process registration" }, { status: 500 });
  }
}
