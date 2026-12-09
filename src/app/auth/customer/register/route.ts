import { NextResponse } from "next/server";
import crypto from "crypto";
import {
  ensureStoreLoaded,
  generateOtp,
  saveOtpAsync,
  sendSmtpOtp,
  getUserAsync,
  saveUserAsync,
  validateEmailDeliverableAsync,
  type StoredUser,
} from "@/lib/server-otp";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const rawEmail = (body.email || "").trim().toLowerCase();
    const name = (body.name || "").trim();
    const password = (body.password || "").trim();

    if (!name || name.length < 2) {
      return NextResponse.json({ detail: "Please enter your full name (at least 2 characters)." }, { status: 400 });
    }
    if (!password || password.length < 6) {
      return NextResponse.json({ detail: "Password must be at least 6 characters long." }, { status: 400 });
    }

    const emailCheck = await validateEmailDeliverableAsync(rawEmail);
    if (!emailCheck.valid) {
      return NextResponse.json({ detail: emailCheck.message }, { status: 400 });
    }
    const email = emailCheck.clean;

    await ensureStoreLoaded();

    // Check existing account state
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
      name,
      role: "CUSTOMER",
      is_shop_owner: false,
      email_verified: false,
      password_hash: password,
      created_at: existingUser?.created_at || new Date().toISOString(),
    };

    const code = generateOtp();
    await sendSmtpOtp(email, code, user.name);

    await saveUserAsync(user);
    await saveOtpAsync(email, code, {
      name: user.name,
      is_vendor: false,
      intent: "register",
      role: "customer",
      password,
    });

    return NextResponse.json({
      success: true,
      message: `6-digit verification code sent to ${email}. Please check your Inbox or Spam folder.`,
      expires_in_seconds: 600,
    });
  } catch (err: any) {
    return NextResponse.json({ detail: err.message || "Failed to process registration" }, { status: 500 });
  }
}
