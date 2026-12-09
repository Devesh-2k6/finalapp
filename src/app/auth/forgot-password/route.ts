import { NextResponse } from "next/server";
import {
  ensureStoreLoaded,
  generateOtp,
  saveOtpAsync,
  sendSmtpOtp,
  getUserAsync,
  validateEmailSyntaxAndTypos,
} from "@/lib/server-otp";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const rawEmail = (body.email || "").trim().toLowerCase();

    const emailCheck = validateEmailSyntaxAndTypos(rawEmail);
    if (!emailCheck.valid) {
      return NextResponse.json({ detail: emailCheck.message }, { status: 400 });
    }
    const email = emailCheck.clean;

    await ensureStoreLoaded();
    const user = await getUserAsync(email);
    if (!user) {
      return NextResponse.json(
        { detail: `No account found with email "${email}".` },
        { status: 404 }
      );
    }

    const code = generateOtp();
    await sendSmtpOtp(email, code, user.name);
    await saveOtpAsync(email, code, { intent: "reset" });

    return NextResponse.json({
      success: true,
      message: `Password reset OTP has been sent to ${email}. Please check your Inbox or Spam folder.`,
      expires_in_seconds: 600,
    });
  } catch (err: any) {
    return NextResponse.json({ detail: err.message || "Failed to process forgot password" }, { status: 500 });
  }
}
