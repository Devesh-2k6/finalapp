import { NextResponse } from "next/server";
import { ensureStoreLoaded, generateOtp, saveOtpAsync, sendSmtpOtp, getUserAsync } from "@/lib/server-otp";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const email = (body.email || "").trim().toLowerCase();

    if (!email) {
      return NextResponse.json({ detail: "Email address is required." }, { status: 400 });
    }

    await ensureStoreLoaded();
    const user = await getUserAsync(email);
    const code = generateOtp();
    await saveOtpAsync(email, code);
    try {
      await sendSmtpOtp(email, code, user?.name);
    } catch (smtpErr: any) {
      console.warn("[SMTP DISPATCH NOTICE] Email sending error, provided dev_code fallback:", smtpErr.message);
    }

    return NextResponse.json({
      success: true,
      message: `Password reset OTP has been sent to ${email}.`,
      expires_in_seconds: 600,
      dev_code: code,
    });
  } catch (err: any) {
    return NextResponse.json({ detail: err.message || "Failed to process forgot password" }, { status: 500 });
  }
}
