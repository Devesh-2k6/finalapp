import { NextResponse } from "next/server";
import {
  ensureStoreLoaded,
  getUserAsync,
  getShopByOwnerIdAsync,
  generateOtp,
  saveOtpAsync,
  sendSmtpOtp,
  createToken,
  validateEmailSyntaxAndTypos,
} from "@/lib/server-otp";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const rawEmail = (body.email || "").trim().toLowerCase();
    const password = (body.password || "").trim();

    if (!rawEmail || !password) {
      return NextResponse.json({ detail: "Email and password are required." }, { status: 400 });
    }

    const emailCheck = validateEmailSyntaxAndTypos(rawEmail);
    if (!emailCheck.valid) {
      return NextResponse.json({ detail: emailCheck.message }, { status: 400 });
    }
    const email = emailCheck.clean;

    // Always ensure fresh data from persistent cloud store
    await ensureStoreLoaded();

    const user = await getUserAsync(email);
    if (!user) {
      return NextResponse.json(
        { detail: "Account not found with this email. Please sign up first." },
        { status: 401 }
      );
    }

    const expectedPassword =
      user.password_hash ||
      (user.role === "ADMIN" ? process.env.ADMIN_PASSWORD : undefined);

    if (!expectedPassword) {
      return NextResponse.json(
        {
          detail:
            "This account does not have a password set yet. Please use 6-Digit OTP Sign In or click 'Forgot password?' to set one.",
        },
        { status: 401 }
      );
    }

    if (expectedPassword !== password) {
      return NextResponse.json(
        { detail: "Invalid password. Please check your credentials." },
        { status: 401 }
      );
    }

    const requestedRole = (body.role || "").trim().toLowerCase();
    const ownedShop = await getShopByOwnerIdAsync(user.id);
    const isVendorAccount =
      user.role === "VENDOR" ||
      String(user.role).toUpperCase() === "SHOP_OWNER" ||
      Boolean(user.is_shop_owner) ||
      Boolean(ownedShop);

    if (requestedRole === "vendor" || requestedRole === "shop_owner") {
      if (!isVendorAccount) {
        return NextResponse.json(
          {
            detail: `"${email}" is registered as a Customer account, not a Vendor. Please switch to Customer to sign in, or register your store under Sign Up.`,
          },
          { status: 403 }
        );
      }
    }

    if (requestedRole === "customer") {
      if (isVendorAccount) {
        return NextResponse.json(
          {
            detail: `"${email}" is registered as a Vendor account. Please switch to Vendor to sign in to your merchant portal.`,
          },
          { status: 403 }
        );
      }
      if (user.role === "ADMIN") {
        return NextResponse.json(
          {
            detail: `"${email}" is an Admin account. Please switch to Admin to sign in.`,
          },
          { status: 403 }
        );
      }
    }

    if (requestedRole === "admin" && user.role !== "ADMIN") {
      return NextResponse.json(
        { detail: "This account does not have Admin privileges." },
        { status: 403 }
      );
    }

    // Strict Email Verification Gate: never auto-verify on password login!
    if (!user.email_verified) {
      const code = generateOtp();
      await sendSmtpOtp(email, code, user.name);
      await saveOtpAsync(email, code, {
        role: user.role.toLowerCase(),
        intent: "login",
        is_vendor: isVendorAccount,
        name: user.name,
      });

      return NextResponse.json(
        {
          detail:
            "Your email is not verified yet. We sent a fresh 6-digit verification code to your email. Please enter it to activate your account.",
        },
        { status: 403 }
      );
    }

    const resolvedRole = user.role === "ADMIN" ? "ADMIN" : isVendorAccount ? "VENDOR" : user.role;
    const token = createToken(user.id, resolvedRole);

    return NextResponse.json({
      access_token: token,
      token_type: "bearer",
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: resolvedRole,
        is_shop_owner: isVendorAccount,
        email_verified: user.email_verified,
        phone_number: user.phone_number,
        total_money_saved: 0,
        total_items_saved: 0,
        co2_saved_kg: 0,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ detail: err.message || "Failed to log in." }, { status: 500 });
  }
}
