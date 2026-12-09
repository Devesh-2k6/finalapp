import { NextResponse } from "next/server";
import {
  ensureStoreLoaded,
  getUserAsync,
  generateOtp,
  saveOtpAsync,
  sendSmtpOtp,
  validateEmailDeliverableAsync,
} from "@/lib/server-otp";

export async function POST(req: Request) {
  try {
    await ensureStoreLoaded();
    const body = await req.json();
    const rawIdentifier = (body.identifier || "").trim().toLowerCase();
    const role = (body.role || "").trim().toLowerCase(); // "customer" | "vendor" | "admin"
    const intent = (body.intent || "login").trim().toLowerCase(); // "login" | "register"

    const emailCheck = await validateEmailDeliverableAsync(rawIdentifier);
    if (!emailCheck.valid) {
      return NextResponse.json({ detail: emailCheck.message }, { status: 400 });
    }
    const identifier = emailCheck.clean;

    const user = await getUserAsync(identifier);

    // ── 1. SIGN IN FLOW (Strict User & Role Verification) ──
    if (intent === "login") {
      if (!user) {
        return NextResponse.json(
          {
            detail: `No account found with email "${identifier}". Fake account creation is blocked during Sign In. Please create an account under Sign Up first.`,
          },
          { status: 404 }
        );
      }

      const isVendorAccount =
        user.role === "VENDOR" ||
        Boolean(user.is_shop_owner);
      const isAdminAccount = user.role === "ADMIN";

      // If user is trying to Sign In under the VENDOR tab:
      if (role === "vendor" || role === "shop_owner") {
        if (!isVendorAccount) {
          return NextResponse.json(
            {
              detail: `"${identifier}" is registered as a Customer account, not a Vendor. Please switch to Customer to sign in, or register your store under Sign Up.`,
            },
            { status: 403 }
          );
        }
      }

      // If user is trying to Sign In under the CUSTOMER tab:
      if (role === "customer") {
        if (isVendorAccount) {
          return NextResponse.json(
            {
              detail: `"${identifier}" is registered as a Vendor / Merchant account. Please switch to Vendor to sign in to your store portal.`,
            },
            { status: 403 }
          );
        }
        if (isAdminAccount) {
          return NextResponse.json(
            {
              detail: `"${identifier}" is an Admin account. Please switch to Admin to sign in.`,
            },
            { status: 403 }
          );
        }
      }

      // If user is trying to Sign In under the ADMIN tab:
      if (role === "admin") {
        if (!isAdminAccount) {
          return NextResponse.json(
            {
              detail: `"${identifier}" does not have Admin privileges.`,
            },
            { status: 403 }
          );
        }
      }
    }

    // ── 2. SIGN UP / REGISTRATION FLOW (Prevent Duplicate Accounts) ──
    if (intent === "register") {
      // Only block if the account already exists AND is already email-verified
      if (user && user.email_verified) {
        return NextResponse.json(
          {
            detail: `An account with email "${identifier}" already exists. Please select Sign In to log into your account.`,
          },
          { status: 409 }
        );
      }
      // If user exists but email_verified is false, allow resending OTP to complete activation
    }

    // Generate & Dispatch 6-Digit OTP Code via SMTP
    const code = generateOtp();
    await saveOtpAsync(identifier, code, {
      role: role || (user?.role?.toLowerCase() ?? "customer"),
      intent,
      is_vendor: role === "vendor" || role === "shop_owner",
      name: user?.name,
    });

    await sendSmtpOtp(identifier, code, user?.name);

    return NextResponse.json({
      success: true,
      message: `6-digit verification code sent to ${identifier}. Please check your Inbox or Spam folder.`,
      expires_in_seconds: 600,
    });
  } catch (err: any) {
    return NextResponse.json({ detail: err.message || "Failed to dispatch OTP" }, { status: 500 });
  }
}
