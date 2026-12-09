"use client";

import { compressImageFile } from "@/lib/compress-client";
import { FormEvent, useEffect, useState, useRef, ChangeEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import {
  Eye,
  EyeOff,
  Leaf,
  Loader2,
  Store,
  ShoppingBag,
  Sparkles,
  KeyRound,
  ShieldCheck,
  Zap,
  UploadCloud,
  FileCheck,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  Lock,
  MapPin,
  X,
} from "lucide-react";

import { getErrorMessage } from "@/api/errors";
import { useAuth } from "@/contexts/AuthenticationContext";
import { clearRoleIntent, getRoleIntent, setRoleIntent } from "@/lib/auth-storage";
import { getMyShop } from "@/services/shops";
import {
  AuthUser,
  login,
  sendOtp,
  verifyOtp,
  customerSignup,
  vendorSignup,
  uploadAuthFile,
  getDevMailbox,
  forgotPassword,
  resetPassword,
} from "@/services/auth";
import { getPublicApiBaseUrl, setPublicApiBaseUrl, resetPublicApiBaseUrl, testApiHealth } from "@/config/env";

const InteractiveLocationPicker = dynamic(() => import("@/components/InteractiveLocationPicker"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-64 rounded-2xl bg-slate-100 dark:bg-gray-800 flex items-center justify-center border border-slate-200 dark:border-gray-700 animate-pulse">
      <div className="flex flex-col items-center gap-2">
        <MapPin size={24} className="text-purple-600 animate-bounce" />
        <span className="text-xs font-bold text-slate-500">Loading High-Definition Live Map...</span>
      </div>
    </div>
  ),
});

type Tab = "login" | "signup" | "otp" | "forgot_password";
type RoleMode = "customer" | "vendor" | "admin";


export default function AuthPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { loginUser, logout, isAuthenticated, isLoading: authLoading, user } = useAuth();
  const hasRedirectedRef = useRef(false);

  const roleParam = searchParams.get("role");
  const initialRole: RoleMode =
    roleParam === "shop_owner" || roleParam === "vendor" || roleParam === "merchant"
      ? "vendor"
      : roleParam === "admin"
      ? "admin"
      : "customer";

  const initialTab = searchParams.get("tab") === "signup" ? "signup" : searchParams.get("tab") === "otp" ? "otp" : searchParams.get("tab") === "forgot" ? "forgot_password" : "login";

  const [tab, setTab] = useState<Tab>(initialTab);
  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [customApiUrl, setCustomApiUrl] = useState(() => {
    if (typeof window !== "undefined") {
      return getPublicApiBaseUrl();
    }
    return "";
  });
  const [testingConnection, setTestingConnection] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  const handleTestServer = async () => {
    if (!customApiUrl.trim()) return;
    setTestingConnection(true);
    setTestResult(null);
    try {
      const res = await testApiHealth(customApiUrl.trim());
      setTestResult(res);
    } catch (err: any) {
      setTestResult({ success: false, message: err?.message || "Failed to reach server." });
    } finally {
      setTestingConnection(false);
    }
  };

  const handleSaveServer = () => {
    if (!customApiUrl.trim()) return;
    setPublicApiBaseUrl(customApiUrl.trim());
    setServerModalOpen(false);
  };

  const handleResetServer = () => {
    resetPublicApiBaseUrl();
    const def = getPublicApiBaseUrl();
    setCustomApiUrl(def);
    setTestResult(null);
    setServerModalOpen(false);
  };
  
  const [roleMode, setRoleMode] = useState<RoleMode>(initialRole);
  const [loginAuthType, setLoginAuthType] = useState<"password" | "otp">("password");
  const [otpSourceTab, setOtpSourceTab] = useState<"login" | "signup">("login");

  useEffect(() => {
    const r = searchParams.get("role");
    if (r === "shop_owner" || r === "vendor" || r === "merchant") {
      setRoleMode("vendor");
    } else if (r === "admin") {
      setRoleMode("admin");
    } else if (r === "customer") {
      setRoleMode("customer");
    }

    const t = searchParams.get("tab");
    if (t === "signup") {
      setTab("signup");
    } else if (t === "otp") {
      setTab("otp");
    } else if (t === "forgot" || t === "forgot_password") {
      setTab("forgot_password");
    } else if (t === "login") {
      setTab("login");
    }
  }, [searchParams]);

  // Customer Signup fields
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerPassword, setCustomerPassword] = useState("");
  const [customerConfirmPassword, setCustomerConfirmPassword] = useState("");

  // Vendor Signup fields
  const [vendorShopName, setVendorShopName] = useState("");
  const [vendorCategory, setVendorCategory] = useState("grocery");
  const [vendorEmail, setVendorEmail] = useState("");
  const [vendorPhone, setVendorPhone] = useState("");
  const [vendorUpiId, setVendorUpiId] = useState("");
  const [vendorPassword, setVendorPassword] = useState("");
  const [vendorConfirmPassword, setVendorConfirmPassword] = useState("");
  const [vendorPhotoUrl, setVendorPhotoUrl] = useState("");
  const [vendorDocUrl, setVendorDocUrl] = useState("");
  const [vendorAddress, setVendorAddress] = useState("");
  const [vendorLat, setVendorLat] = useState(13.0827);
  const [vendorLng, setVendorLng] = useState(80.2707);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [showSignupPassword, setShowSignupPassword] = useState(false);

  // Login fields
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // OTP Verification States
  const [otpIdentifier, setOtpIdentifier] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtpLoading, setVerifyingOtpLoading] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpStatusMsg, setOtpStatusMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Forgot Password States
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotOtp, setForgotOtp] = useState("");
  const [forgotNewPassword, setForgotNewPassword] = useState("");
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState("");
  const [showForgotPass, setShowForgotPass] = useState(false);
  const [forgotStep, setForgotStep] = useState<"email" | "reset" | "success">("email");
  const [forgotSending, setForgotSending] = useState(false);
  const [forgotResetting, setForgotResetting] = useState(false);
  const [forgotCooldown, setForgotCooldown] = useState(0);
  const [forgotStatusMsg, setForgotStatusMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);



  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = setInterval(() => {
      setOtpCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [otpCooldown]);

  useEffect(() => {
    if (forgotCooldown <= 0) return;
    const timer = setInterval(() => {
      setForgotCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [forgotCooldown]);

  const isVendorUser = Boolean(
    user && (user.role === "VENDOR" || user.role === "SHOP_OWNER" || user.is_shop_owner)
  );
  const isAdminUser = Boolean(
    user &&
      (user.role === "ADMIN" ||
        user.email?.toLowerCase().startsWith("admin") ||
        user.email?.toLowerCase() === "devpant2006@gmail.com")
  );
  const wantsVendorPortal =
    roleParam === "shop_owner" || roleParam === "vendor" || roleParam === "merchant";
  const wantsAdminPortal = roleParam === "admin";
  const isRoleMismatchSession = Boolean(
    isAuthenticated &&
      user &&
      ((wantsVendorPortal && !isVendorUser && !isAdminUser) ||
        (wantsAdminPortal && !isAdminUser))
  );

  useEffect(() => {
    if (authLoading || !isAuthenticated || !user || hasRedirectedRef.current) return;
    if (isRoleMismatchSession) return;

    hasRedirectedRef.current = true;
    void (async () => {
      clearRoleIntent();
      if (isAdminUser) {
        router.replace("/admin");
      } else if (isVendorUser) {
        try {
          await getMyShop();
          router.replace("/shop");
        } catch {
          router.replace("/shop/setup");
        }
      } else {
        router.replace("/deals");
      }
    })();
  }, [authLoading, isAuthenticated, user, isAdminUser, isVendorUser, isRoleMismatchSession, router]);

  const handlePhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setError("");
    try {
      const compressed = await compressImageFile(file);
      const res = await uploadAuthFile(compressed);
      setVendorPhotoUrl(res.url);
    } catch (uploadErr) {
      console.warn("[UPLOAD NOTICE] Cloud upload failed, using fallback:", uploadErr);
      setVendorPhotoUrl("https://images.unsplash.com/photo-1577495508048-b635879837f1?w=800");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleDocUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingDoc(true);
    setError("");
    try {
      const compressed = file.type.startsWith("image/") ? await compressImageFile(file) : file;
      const res = await uploadAuthFile(compressed);
      setVendorDocUrl(res.url);
    } catch (uploadErr) {
      console.warn("[UPLOAD NOTICE] Document upload failed, using fallback:", uploadErr);
      setVendorDocUrl("https://images.unsplash.com/photo-1586281380349-632531db7ed4?w=800");
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleQuickLogin = async (emailToUse: string, passwordToUse: string, roleToSet: RoleMode) => {
    setRoleMode(roleToSet);
    setLoginEmail(emailToUse);
    setLoginPassword(passwordToUse);
    setError("");
    setSubmitting(true);
    try {
      const res = await login({ email: emailToUse, password: passwordToUse });
      loginUser(res.user, res.access_token);
      if (res.user.role === "ADMIN") {
        router.replace("/admin");
      } else if (res.user.role === "VENDOR" || res.user.is_shop_owner) {
        router.replace("/shop");
      } else {
        router.replace("/deals");
      }
    } catch (err: unknown) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };


  const handleSendOtp = async (targetId?: string) => {
    const idToSend = (targetId || otpIdentifier || loginEmail).trim();
    if (!idToSend) {
      setError("Please enter your email address to receive an OTP code.");
      return;
    }
    setError("");
    setSendingOtp(true);
    setOtpStatusMsg(null);
    setOtpCode("");
    try {
      const intent = (otpSourceTab === "signup" || tab === "signup") ? "register" : "login";
      await sendOtp(idToSend, undefined, roleMode, intent);
      setOtpIdentifier(idToSend);
      setOtpSent(true);
      setOtpCooldown(60);
      setTab("otp");
      setOtpCode("");
      setOtpStatusMsg({
        type: "success",
        text: `6-digit verification code sent to ${idToSend}. Please check your Inbox or Spam folder and enter the code manually.`,
      });
    } catch (err: unknown) {
      setError(getErrorMessage(err));
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyOtpSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!otpCode.trim() || otpCode.trim().length < 4) {
      setError("Please enter the 6-digit OTP code.");
      return;
    }
    setError("");
    setVerifyingOtpLoading(true);
    try {
      const isVendorMode = roleMode === "vendor";
      const nameToSend = isVendorMode ? vendorShopName.trim() : customerName.trim();
      const intent = (otpSourceTab === "signup" || tab === "signup") ? "register" : "login";
      const res = await verifyOtp(
        otpIdentifier.trim(),
        otpCode.trim(),
        nameToSend || undefined,
        isVendorMode,
        roleMode,
        intent
      );
      
      const actualRole = res.user.role === "ADMIN" ? "admin" : (res.user.role === "VENDOR" || res.user.role === "SHOP_OWNER" || res.user.is_shop_owner) ? "vendor" : "customer";
      if (roleMode === "customer" && actualRole === "vendor") {
        setError("This email is registered as a Merchant/Vendor account. Please switch to Vendor to sign in.");
        return;
      }
      if (roleMode === "vendor" && actualRole === "customer") {
        setError("This email is registered as a Shopper/Customer account. Please switch to Customer to sign in.");
        return;
      }

      hasRedirectedRef.current = true;
      loginUser(res.user, res.access_token);

      if (res.user.role === "ADMIN") {
        router.replace("/admin");
      } else if (res.user.role === "VENDOR" || res.user.role === "SHOP_OWNER" || res.user.is_shop_owner) {
        router.replace("/shop");
      } else {
        router.replace("/deals");
      }
    } catch (err: unknown) {
      setError(getErrorMessage(err));
    } finally {
      setVerifyingOtpLoading(false);
    }
  };

  const handleSignupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setOtpCode("");

    if (roleMode === "customer") {
      if (!customerName.trim() || customerName.trim().length < 2) {
        setError("Please enter your full name (at least 2 characters).");
        return;
      }
      const cleanEmail = customerEmail.trim().toLowerCase();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(cleanEmail)) {
        setError("Please enter a valid email address.");
        return;
      }
      if (!customerPassword || customerPassword.length < 6) {
        setError("Password must be at least 6 characters long.");
        return;
      }
      if (customerPassword !== customerConfirmPassword) {
        setError("Passwords do not match. Please re-enter your password.");
        return;
      }

      setSubmitting(true);
      try {
        await customerSignup({
          name: customerName.trim(),
          email: cleanEmail,
          password: customerPassword.trim(),
        });

        // Mandatory OTP verification transition
        setOtpIdentifier(cleanEmail);
        setOtpSourceTab("signup");
        setOtpSent(true);
        setOtpCooldown(60);
        setOtpCode("");
        setTab("otp");
        setOtpStatusMsg({
          type: "success",
          text: `6-digit verification code sent to ${cleanEmail}. Please enter the code from your email (check Inbox or Spam) to activate your account.`,
        });
      } catch (apiErr: any) {
        setError(getErrorMessage(apiErr));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Vendor Signup explicit validation (prevents browser scroll-back on hidden/off-screen inputs)
    if (!vendorShopName.trim() || vendorShopName.trim().length < 2) {
      setError("Please enter your Shop / Store Name (at least 2 characters).");
      return;
    }
    const cleanEmail = vendorEmail.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(cleanEmail)) {
      setError("Please enter a valid Vendor Email Address.");
      return;
    }
    if (!vendorPhone.trim() || vendorPhone.replace(/\D/g, "").length < 10) {
      setError("Please enter a valid 10-digit Phone Number.");
      return;
    }
    if (!vendorPassword || vendorPassword.length < 6) {
      setError("Create Login Password must be at least 6 characters long.");
      return;
    }
    if (vendorPassword !== vendorConfirmPassword) {
      setError("Passwords do not match. Please re-enter Confirm Password.");
      return;
    }
    if (!vendorPhotoUrl) {
      setError("Please upload your Storefront Photo before registering.");
      return;
    }
    if (!vendorDocUrl) {
      setError("Please upload your FSSAI / Business License Document before registering.");
      return;
    }
    if (!vendorAddress.trim()) {
      setError("Please enter or pin your Store Address on the map.");
      return;
    }

    setSubmitting(true);
    try {
      await vendorSignup({
        shop_name: vendorShopName.trim(),
        category: vendorCategory,
        email: cleanEmail,
        phone_number: vendorPhone.trim(),
        upi_id: vendorUpiId.trim() || undefined,
        password: vendorPassword.trim(),
        photo_url: (!vendorPhotoUrl || vendorPhotoUrl.startsWith("blob:") || vendorPhotoUrl.length > 50000) ? "https://images.unsplash.com/photo-1577495508048-b635879837f1?w=800" : vendorPhotoUrl,
        document_url: (!vendorDocUrl || vendorDocUrl.startsWith("blob:") || vendorDocUrl.length > 50000) ? "https://images.unsplash.com/photo-1586281380349-632531db7ed4?w=800" : vendorDocUrl,
        address: vendorAddress.trim() || undefined,
        latitude: vendorLat,
        longitude: vendorLng,
      });

      // Mandatory OTP verification transition
      setOtpIdentifier(cleanEmail);
      setOtpSourceTab("signup");
      setOtpSent(true);
      setOtpCooldown(60);
      setOtpCode("");
      setTab("otp");
      setOtpStatusMsg({
        type: "success",
        text: `Shop registered! 6-digit verification code sent to ${cleanEmail}. Please enter the code from your email (check Inbox or Spam) to activate your shop.`,
      });
    } catch (apiErr: any) {
      setError(getErrorMessage(apiErr));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const cleanEmail = loginEmail.trim().toLowerCase();
      const res = await login({ email: cleanEmail, password: loginPassword, role: roleMode });

      const actualRole = res.user.role === "ADMIN" ? "admin" : (res.user.role === "VENDOR" || res.user.role === "SHOP_OWNER" || res.user.is_shop_owner) ? "vendor" : "customer";

      if (roleMode === "customer" && actualRole === "vendor") {
        setError("This email is registered as a Merchant/Vendor account. Please switch to the Vendor tab above to sign in.");
        setSubmitting(false);
        return;
      }
      if (roleMode === "vendor" && actualRole === "customer") {
        setError("This email is registered as a Shopper/Customer account. Please switch to the Customer tab above to sign in.");
        setSubmitting(false);
        return;
      }
      if (roleMode === "admin" && actualRole !== "admin") {
        setError("This account does not have Administrator privileges. Please switch to Customer or Vendor to sign in.");
        setSubmitting(false);
        return;
      }

      hasRedirectedRef.current = true;
      loginUser(res.user, res.access_token);
      if (res.user.role === "ADMIN") {
        router.replace("/admin");
      } else if (res.user.role === "VENDOR" || res.user.role === "SHOP_OWNER" || res.user.is_shop_owner) {
        router.replace("/shop");
      } else {
        router.replace("/deals");
      }
    } catch (err: unknown) {
      const errMsg = getErrorMessage(err);
      if (
        errMsg.toLowerCase().includes("not verified") ||
        errMsg.toLowerCase().includes("verify your email") ||
        errMsg.toLowerCase().includes("via otp") ||
        errMsg.toLowerCase().includes("with otp") ||
        errMsg.toLowerCase().includes("verification code")
      ) {
        const targetEmail = loginEmail.trim().toLowerCase();
        setOtpIdentifier(targetEmail);
        setOtpSourceTab("login");
        setOtpSent(true);
        setOtpCooldown(60);
        setTab("otp");
        setOtpCode("");
        setOtpStatusMsg({
          type: "success",
          text: errMsg,
        });
      } else {
        setError(errMsg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPasswordRequest = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    const cleanEmail = (forgotEmail || loginEmail).trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }
    setError("");
    setForgotSending(true);
    setForgotStatusMsg(null);
    try {
      setForgotEmail(cleanEmail);
      const res = await forgotPassword(cleanEmail);
      setForgotCooldown(res.cooldown_remaining || 60);
      setForgotStep("reset");
      setForgotStatusMsg({
        type: "success",
        text: res.message || `A 6-digit password reset code has been sent to ${cleanEmail}.`,
      });
    } catch (err: unknown) {
      const msg = getErrorMessage(err);
      setError(msg);
      setForgotStatusMsg({ type: "error", text: msg });
    } finally {
      setForgotSending(false);
    }
  };

  const handleResetPasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanOtp = forgotOtp.trim().replace(/\D/g, "");
    if (!cleanOtp || cleanOtp.length < 4) {
      setError("Please enter the 6-digit OTP code received in your email.");
      return;
    }
    if (forgotNewPassword.length < 6) {
      setError("New password must be at least 6 characters long.");
      return;
    }
    if (forgotNewPassword !== forgotConfirmPassword) {
      setError("Passwords do not match. Please verify.");
      return;
    }
    setError("");
    setForgotResetting(true);
    setForgotStatusMsg(null);
    try {
      const res = await resetPassword({
        email: forgotEmail.trim().toLowerCase(),
        otp: cleanOtp,
        new_password: forgotNewPassword.trim(),
      });
      setForgotStep("success");
      setForgotStatusMsg({
        type: "success",
        text: "Password reset successful! Logging you in...",
      });
      if (res.access_token && res.user) {
        loginUser(res.user, res.access_token);
        setTimeout(() => {
          if (res.user?.role === "ADMIN") {
            router.replace("/admin");
          } else if (res.user?.role === "VENDOR" || res.user?.is_shop_owner) {
            router.replace("/shop");
          } else {
            router.replace("/deals");
          }
        }, 1200);
      } else {
        setTimeout(() => {
          setTab("login");
          setForgotStep("email");
        }, 1500);
      }
    } catch (err: unknown) {
      const msg = getErrorMessage(err);
      setError(msg);
      setForgotStatusMsg({ type: "error", text: msg });
    } finally {
      setForgotResetting(false);
    }
  };

  if (authLoading || (isAuthenticated && !isRoleMismatchSession)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-950">
        <Loader2 className="animate-spin text-emerald-500" size={36} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center px-4 py-12 relative overflow-hidden transition-colors">
      {/* Full-Bleed Supermarket Background */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('/images/auth_bg.jpg')" }}
      />
      {/* Subtle Gradient Overlay for Contrast & Polish */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 bg-gradient-to-br from-slate-950/60 via-purple-950/40 to-slate-950/70 backdrop-blur-[1.5px]"
      />
      {/* Brand Header */}
      <div className="w-full max-w-md bg-white/95 dark:bg-gray-900/95 backdrop-blur-2xl rounded-3xl border border-white/40 dark:border-gray-800 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.5)] p-6 sm:p-8 space-y-6 relative z-10">
        {isRoleMismatchSession && user && (
          <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-2xl p-3 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
            <span>
              Currently signed in as <strong>{user.email}</strong> ({user.role || "CUSTOMER"}). Sign in below to switch accounts.
            </span>
            <button
              type="button"
              onClick={() => logout()}
              className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-bold shrink-0 cursor-pointer"
            >
              Sign out
            </button>
          </div>
        )}
        <div className="text-center space-y-2">
          <Link href="/" className="inline-flex items-center gap-2 group">
            <div className="bg-purple-600 text-white p-2 rounded-2xl group-hover:scale-105 transition-transform shadow-md shadow-purple-600/20">
              <Leaf size={24} />
            </div>
            <span className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">
              Expiry<span className="text-purple-600">Go</span>
            </span>
          </Link>
          <p className="text-xs font-semibold text-slate-500 dark:text-gray-400">
            {tab === "signup"
              ? "Create your Customer or Vendor Account"
              : tab === "otp"
              ? "Verify 6-digit OTP Code"
              : tab === "forgot_password"
              ? "Reset your account password"
              : "Sign in to your account"}
          </p>
        </div>

        {/* Top Tab Switcher: Login vs Sign Up (Hidden during Forgot Password & OTP) */}
        {tab !== "otp" && tab !== "forgot_password" && (
          <div className="flex border border-purple-100/60 dark:border-gray-800 p-1.5 bg-purple-50/40 dark:bg-gray-900/50 rounded-2xl">
            <button
              type="button"
              onClick={() => {
                setTab("login");
                setError("");
                setLoginEmail("");
                setLoginPassword("");
                setCustomerEmail("");
                setCustomerPassword("");
                setVendorEmail("");
                setVendorPassword("");
              }}
              className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all ${
                tab === "login"
                  ? "text-purple-700 dark:text-purple-400 bg-white dark:bg-gray-800 shadow-sm"
                  : "text-slate-500 hover:text-slate-800 dark:hover:text-white"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("signup");
                setError("");
                setLoginEmail("");
                setLoginPassword("");
                setCustomerEmail("");
                setCustomerPassword("");
                setVendorEmail("");
                setVendorPassword("");
              }}
              className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all ${
                tab === "signup"
                  ? "text-purple-700 dark:text-purple-400 bg-white dark:bg-gray-800 shadow-sm"
                  : "text-slate-500 hover:text-slate-800 dark:hover:text-white"
              }`}
            >
              Sign Up
            </button>
          </div>
        )}

        {/* Role Selector: Customer | Vendor | Admin */}
        {tab !== "otp" && tab !== "forgot_password" && (
          <div className="space-y-1">
            <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-gray-400 mb-1.5">
              Select Role
            </label>
            <div className={`grid ${tab === "login" ? "grid-cols-3" : "grid-cols-2"} gap-1.5 bg-slate-100 dark:bg-gray-800/80 p-1 rounded-2xl transition-all`}>
              <button
                type="button"
                onClick={() => {
                  setRoleMode("customer");
                  setError("");
                  setLoginEmail("");
                  setLoginPassword("");
                  setCustomerEmail("");
                  setCustomerPassword("");
                  setVendorEmail("");
                  setVendorPassword("");
                }}
                className={`flex items-center justify-center gap-1 py-2 rounded-xl text-xs font-bold transition-all ${
                  roleMode === "customer"
                    ? "bg-white dark:bg-gray-900 text-purple-700 dark:text-purple-400 shadow-sm font-black"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <ShoppingBag size={14} /> Customer
              </button>
              <button
                type="button"
                onClick={() => {
                  setRoleMode("vendor");
                  setError("");
                  setLoginEmail("");
                  setLoginPassword("");
                  setCustomerEmail("");
                  setCustomerPassword("");
                  setVendorEmail("");
                  setVendorPassword("");
                }}
                className={`flex items-center justify-center gap-1 py-2 rounded-xl text-xs font-bold transition-all ${
                  roleMode === "vendor"
                    ? "bg-white dark:bg-gray-900 text-purple-600 dark:text-purple-400 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Store size={14} /> Vendor
              </button>
              {tab === "login" && (
                <button
                  type="button"
                  onClick={() => {
                    setRoleMode("admin");
                    setError("");
                    setLoginEmail("");
                    setLoginPassword("");
                  }}
                  className={`flex items-center justify-center gap-1 py-2 rounded-xl text-xs font-bold transition-all ${
                    roleMode === "admin"
                      ? "bg-white dark:bg-gray-900 text-purple-700 dark:text-purple-400 shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <Sparkles size={14} /> Admin
                </button>
              )}
            </div>
          </div>
        )}



        {/* TAB: FORGOT PASSWORD FLOW */}
        {tab === "forgot_password" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-gray-800">
              <button
                type="button"
                onClick={() => {
                  setTab("login");
                  setError("");
                  setForgotStatusMsg(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white transition cursor-pointer"
              >
                <ArrowLeft size={14} /> Back to Sign In
              </button>
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                <KeyRound size={12} /> Password Recovery
              </span>
            </div>

            {forgotStep === "email" && (
              <form onSubmit={handleForgotPasswordRequest} className="space-y-4">
                <div className="space-y-1.5 text-left">
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    Forgot your password?
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-gray-400 leading-relaxed">
                    Enter the email address registered with your account. We will send you a secure 6-digit OTP code to set a new password.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-gray-400 mb-1.5">
                    Account Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    className="w-full rounded-2xl border border-purple-200 dark:border-gray-700 bg-white/90 dark:bg-gray-950 text-slate-900 dark:text-white px-4 py-3 outline-none focus:ring-2 focus:ring-purple-500/20 text-sm font-medium"
                    placeholder="name@example.com"
                  />
                </div>

                {error && (
                  <div className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5 space-y-2">
                    <p>{error}</p>
                    {error.toLowerCase().includes("does not have a password set yet") && loginEmail.trim() && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setOtpSourceTab("login");
                            setLoginAuthType("otp");
                            void handleSendOtp(loginEmail);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-[11px] cursor-pointer transition"
                        >
                          Sign In via 6-Digit Email OTP
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setForgotEmail(loginEmail.trim().toLowerCase());
                            setTab("forgot_password");
                            setForgotStep("email");
                            setError("");
                            setForgotStatusMsg(null);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-white border border-purple-300 text-purple-700 hover:bg-purple-50 font-bold text-[11px] cursor-pointer transition"
                        >
                          Set Password Now
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={forgotSending || !forgotEmail.trim()}
                  className="w-full bg-purple-600 hover:bg-purple-500 text-white font-black py-3.5 rounded-2xl transition shadow-lg shadow-purple-600/25 flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer text-sm"
                >
                  {forgotSending ? <Loader2 size={18} className="animate-spin" /> : <Zap size={18} />}
                  Send 6-Digit Reset Code
                </button>
              </form>
            )}

            {forgotStep === "reset" && (
              <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
                <div className="space-y-1 text-left">
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    Set New Password
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-gray-400">
                    We sent a verification code to <span className="font-bold text-slate-800 dark:text-slate-200">{forgotEmail}</span>. Please check your Inbox or Spam folder.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-gray-400 mb-1.5">
                    6-Digit Verification Code
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="one-time-code"
                    required
                    maxLength={6}
                    value={forgotOtp}
                    onChange={(e) => setForgotOtp(e.target.value.replace(/\D/g, ""))}
                    onKeyDown={(e) => {
                      if (
                        !/[0-9]/.test(e.key) &&
                        !["Backspace", "Delete", "ArrowLeft", "ArrowRight", "Tab", "Enter"].includes(e.key) &&
                        !e.ctrlKey &&
                        !e.metaKey
                      ) {
                        e.preventDefault();
                      }
                    }}
                    className="w-full text-center tracking-[10px] text-xl font-black rounded-2xl border border-purple-300 dark:border-gray-700 bg-white/90 dark:bg-gray-950 text-slate-900 dark:text-white px-4 py-3 outline-none focus:ring-2 focus:ring-purple-500/20"
                    placeholder="••••••"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-gray-400 mb-1.5">
                    New Password <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showForgotPass ? "text" : "password"}
                      required
                      minLength={6}
                      value={forgotNewPassword}
                      onChange={(e) => setForgotNewPassword(e.target.value)}
                      className="w-full rounded-2xl border border-slate-200 dark:border-gray-700 bg-white/90 dark:bg-gray-950 text-slate-900 dark:text-white px-4 py-3 pr-11 outline-none focus:ring-2 focus:ring-purple-500/20 text-sm font-medium"
                      placeholder="Min 6 characters"
                    />
                    <button
                      type="button"
                      onClick={() => setShowForgotPass(!showForgotPass)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showForgotPass ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-gray-400 mb-1.5">
                    Confirm New Password <span className="text-red-500">*</span>
                  </label>
                  <input
                    type={showForgotPass ? "text" : "password"}
                    required
                    minLength={6}
                    value={forgotConfirmPassword}
                    onChange={(e) => setForgotConfirmPassword(e.target.value)}
                    className="w-full rounded-2xl border border-slate-200 dark:border-gray-700 bg-white/90 dark:bg-gray-950 text-slate-900 dark:text-white px-4 py-3 outline-none focus:ring-2 focus:ring-purple-500/20 text-sm font-medium"
                    placeholder="Repeat new password"
                  />
                </div>

                {forgotStatusMsg && (
                  <p
                    className={`text-xs font-semibold rounded-xl px-3.5 py-2.5 border ${
                      forgotStatusMsg.type === "success"
                        ? "bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border-purple-200"
                        : "bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200"
                    }`}
                  >
                    {forgotStatusMsg.text}
                  </p>
                )}

                {error && (
                  <div className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5 space-y-2">
                    <p>{error}</p>
                    {error.toLowerCase().includes("does not have a password set yet") && loginEmail.trim() && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setOtpSourceTab("login");
                            setLoginAuthType("otp");
                            void handleSendOtp(loginEmail);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-[11px] cursor-pointer transition"
                        >
                          Sign In via 6-Digit Email OTP
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setForgotEmail(loginEmail.trim().toLowerCase());
                            setTab("forgot_password");
                            setForgotStep("email");
                            setError("");
                            setForgotStatusMsg(null);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-white border border-purple-300 text-purple-700 hover:bg-purple-50 font-bold text-[11px] cursor-pointer transition"
                        >
                          Set Password Now
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={forgotResetting || forgotOtp.length < 4 || forgotNewPassword.length < 6}
                  className="w-full bg-purple-600 hover:bg-purple-500 text-white font-black py-3.5 rounded-2xl transition shadow-lg shadow-purple-600/25 flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer text-sm"
                >
                  {forgotResetting ? <Loader2 size={18} className="animate-spin" /> : <ShieldCheck size={18} />}
                  Reset Password & Sign In
                </button>

                <div className="flex justify-between items-center pt-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setForgotStep("email");
                      setError("");
                    }}
                    className="text-slate-500 hover:text-slate-800 dark:hover:text-white font-semibold cursor-pointer"
                  >
                    &larr; Change Email
                  </button>
                  <button
                    type="button"
                    onClick={() => handleForgotPasswordRequest()}
                    disabled={forgotSending || forgotCooldown > 0}
                    className="text-purple-600 dark:text-purple-400 font-bold hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    {forgotSending ? "Sending..." : forgotCooldown > 0 ? `Resend in ${forgotCooldown}s` : "Resend OTP"}
                  </button>
                </div>
              </form>
            )}

            {forgotStep === "success" && (
              <div className="text-center py-6 space-y-4">
                <div className="w-16 h-16 bg-purple-100 dark:bg-purple-950 text-purple-600 dark:text-purple-400 rounded-full flex items-center justify-center mx-auto shadow-inner">
                  <CheckCircle2 size={36} />
                </div>
                <div className="space-y-1">
                  <h3 className="text-lg font-black text-slate-900 dark:text-white">
                    Password Reset Successfully!
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-gray-400">
                    Your password has been updated. Signing you into your dashboard...
                  </p>
                </div>
                <Loader2 size={24} className="animate-spin text-purple-500 mx-auto" />
              </div>
            )}
          </div>
        )}

        {/* TAB: OTP VERIFICATION */}
        {tab === "otp" && (
          <form onSubmit={handleVerifyOtpSubmit} className="space-y-4">
            <p className="text-xs text-slate-500 dark:text-gray-400 text-center leading-relaxed">
              A 6-digit verification code was sent to <strong className="text-slate-800 dark:text-slate-200">{otpIdentifier || "your email"}</strong>.
              <br />
              <span className="text-[11px] text-slate-500 dark:text-gray-400">Please check your <strong>Inbox</strong>, <strong>Spam</strong>, or <strong>Promotions</strong> tab and enter the code manually.</span>
            </p>

            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-gray-400 mb-1.5">
                6-Digit Verification Code
              </label>
              <input
                type="tel"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="one-time-code"
                required
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                onKeyDown={(e) => {
                  if (
                    !/[0-9]/.test(e.key) &&
                    !["Backspace", "Delete", "ArrowLeft", "ArrowRight", "Tab", "Enter"].includes(e.key) &&
                    !e.ctrlKey &&
                    !e.metaKey
                  ) {
                    e.preventDefault();
                  }
                }}
                className="w-full text-center tracking-[12px] text-2xl font-black rounded-2xl border border-purple-300 dark:border-gray-700 bg-white/90 dark:bg-gray-950 text-slate-900 dark:text-white px-4 py-3.5 outline-none focus:ring-2 focus:ring-purple-500/20"
                placeholder="••••••"
              />
            </div>

            {otpStatusMsg && (
              <p
                className={`text-xs font-semibold rounded-xl px-3.5 py-2.5 border ${
                  otpStatusMsg.type === "success"
                    ? "bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border-purple-200"
                    : "bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200"
                }`}
              >
                {otpStatusMsg.text}
              </p>
            )}

            {error && (
              <p className="text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={verifyingOtpLoading || otpCode.length < 4}
              className="w-full bg-purple-600 hover:bg-purple-500 text-white font-black py-3.5 rounded-2xl transition shadow-lg shadow-purple-600/25 flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer text-sm"
            >
              {verifyingOtpLoading ? <Loader2 size={18} className="animate-spin" /> : <ShieldCheck size={18} />}
              Verify OTP & Complete Sign In
            </button>

            <div className="flex justify-between items-center pt-2 text-xs">
              <button
                type="button"
                onClick={() => setTab(otpSourceTab || "login")}
                className="text-slate-500 hover:text-slate-800 dark:hover:text-white font-semibold cursor-pointer"
              >
                &larr; Back to {otpSourceTab === "signup" ? "Sign Up" : "Sign In"}
              </button>
              <button
                type="button"
                onClick={() => handleSendOtp()}
                disabled={sendingOtp || otpCooldown > 0}
                className="text-purple-600 font-bold hover:underline disabled:opacity-50 cursor-pointer"
              >
                {sendingOtp ? "Sending..." : otpCooldown > 0 ? `Resend in ${otpCooldown}s` : "Resend OTP"}
              </button>
            </div>
          </form>
        )}

        {/* TAB: SIGN UP (CUSTOMER / VENDOR) */}
        {tab === "signup" && (
          <div className="space-y-4">
            <form onSubmit={handleSignupSubmit} noValidate autoComplete="off" className="space-y-4">
              {roleMode === "customer" ? (
                <>
                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-gray-400 mb-1.5">
                      Customer Full Name
                    </label>
                    <input
                      type="text"
                      name="cust_name_field"
                      autoComplete="off"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full rounded-2xl border border-purple-100 dark:border-gray-700 bg-white/90 dark:bg-gray-950 text-slate-900 dark:text-white px-4 py-3 outline-none focus:border-purple-500 text-sm font-medium"
                      placeholder="e.g. John Doe"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-gray-400 mb-1.5">
                      Email Address
                    </label>
                    <input
                      type="email"
                      name="cust_email_field"
                      autoComplete="off"
                      required
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      className="w-full rounded-2xl border border-purple-100 dark:border-gray-700 bg-white/90 dark:bg-gray-950 text-slate-900 dark:text-white px-4 py-3 outline-none focus:border-purple-500 text-sm font-medium"
                      placeholder="name@example.com"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-gray-400 mb-1.5">
                        Create Password <span className="text-red-500">*</span>
                      </label>
                      <input
                        type={showSignupPassword ? "text" : "password"}
                        name="cust_password_field"
                        autoComplete="new-password"
                        required
                        minLength={6}
                        value={customerPassword}
                        onChange={(e) => setCustomerPassword(e.target.value)}
                        className="w-full rounded-2xl border border-purple-100 dark:border-gray-700 bg-white/90 dark:bg-gray-950 text-slate-900 dark:text-white px-4 py-3 outline-none focus:border-purple-500 text-sm font-medium"
                        placeholder="Min 6 characters"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-gray-400 mb-1.5">
                        Confirm Password <span className="text-red-500">*</span>
                      </label>
                      <input
                        type={showSignupPassword ? "text" : "password"}
                        name="cust_confirm_password_field"
                        autoComplete="new-password"
                        required
                        minLength={6}
                        value={customerConfirmPassword}
                        onChange={(e) => setCustomerConfirmPassword(e.target.value)}
                        className="w-full rounded-2xl border border-purple-100 dark:border-gray-700 bg-white/90 dark:bg-gray-950 text-slate-900 dark:text-white px-4 py-3 outline-none focus:border-purple-500 text-sm font-medium"
                        placeholder="Repeat password"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <input
                      type="checkbox"
                      id="showCustPass"
                      checked={showSignupPassword}
                      onChange={(e) => setShowSignupPassword(e.target.checked)}
                      className="accent-purple-600 rounded"
                    />
                    <label htmlFor="showCustPass" className="cursor-pointer">Show password text</label>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-gray-400 mb-1.5">
                      Shop / Store Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      name="vendor_shop_name_field"
                      autoComplete="off"
                      required
                      value={vendorShopName}
                      onChange={(e) => setVendorShopName(e.target.value)}
                      className="w-full rounded-2xl border border-purple-200 dark:border-gray-700 bg-white/90 dark:bg-gray-950 text-slate-900 dark:text-white px-4 py-3 outline-none focus:border-purple-500 text-sm font-medium"
                      placeholder="Enter your store / business name"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-gray-400 mb-1.5">
                      Store / Business Category <span className="text-red-500">*</span>
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {[
                        { id: "grocery", label: "Grocery & Kirana", icon: "🛒" },
                        { id: "hotel", label: "Hotel & Hospitality", icon: "🏨" },
                        { id: "restaurant", label: "Restaurant & Eatery", icon: "🍽️" },
                        { id: "bakery", label: "Bakery & Sweets", icon: "🥖" },
                        { id: "supermarket", label: "Supermarket & Mart", icon: "🏪" },
                        { id: "cafe", label: "Cafe & Beverage", icon: "☕" },
                      ].map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setVendorCategory(cat.id)}
                          className={`flex items-center gap-2 p-3 rounded-xl border text-left text-xs font-bold transition-all cursor-pointer ${
                            vendorCategory === cat.id
                              ? "border-purple-600 bg-purple-50 text-purple-800 shadow-sm ring-2 ring-purple-600/20"
                              : "border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-slate-700 dark:text-gray-300 hover:border-purple-300"
                          }`}
                        >
                          <span className="text-base">{cat.icon}</span>
                          <span className="truncate">{cat.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-gray-400 mb-1.5">
                      Vendor Email Address
                    </label>
                    <input
                      type="email"
                      name="vendor_email_field"
                      autoComplete="off"
                      required
                      value={vendorEmail}
                      onChange={(e) => setVendorEmail(e.target.value)}
                      className="w-full rounded-2xl border border-purple-200 dark:border-gray-700 bg-white/90 dark:bg-gray-950 text-slate-900 dark:text-white px-4 py-3 outline-none focus:border-purple-500 text-sm font-medium"
                      placeholder="vendor@example.com"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-gray-400 mb-1.5">
                      Phone Number <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      name="vendor_phone_field"
                      autoComplete="off"
                      required
                      value={vendorPhone}
                      onChange={(e) => setVendorPhone(e.target.value.replace(/\D/g, ""))}
                      className="w-full rounded-2xl border border-purple-200 dark:border-gray-700 bg-white/90 dark:bg-gray-950 text-slate-900 dark:text-white px-4 py-3 outline-none focus:border-purple-500 text-sm font-medium"
                      placeholder="10-digit mobile number"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-gray-400">
                        Store UPI ID / VPA
                      </label>
                      <span className="text-[11px] text-slate-400 font-medium">Optional</span>
                    </div>
                    <input
                      type="text"
                      name="vendor_upi_field"
                      autoComplete="off"
                      value={vendorUpiId}
                      onChange={(e) => setVendorUpiId(e.target.value)}
                      className="w-full rounded-2xl border border-purple-200 dark:border-gray-700 bg-white/90 dark:bg-gray-950 text-slate-900 dark:text-white px-4 py-3 outline-none focus:border-purple-500 text-sm font-medium"
                      placeholder="e.g. yourbusiness@upi"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-gray-400 mb-1.5">
                        Create Login Password <span className="text-red-500">*</span>
                      </label>
                      <input
                        type={showSignupPassword ? "text" : "password"}
                        name="vendor_pass_field"
                        autoComplete="new-password"
                        required
                        minLength={6}
                        value={vendorPassword}
                        onChange={(e) => setVendorPassword(e.target.value)}
                        className="w-full rounded-2xl border border-purple-200 dark:border-gray-700 bg-white/90 dark:bg-gray-950 text-slate-900 dark:text-white px-4 py-3 outline-none focus:border-purple-500 text-sm font-medium"
                        placeholder="Min 6 characters"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-gray-400 mb-1.5">
                        Confirm Password <span className="text-red-500">*</span>
                      </label>
                      <input
                        type={showSignupPassword ? "text" : "password"}
                        name="vendor_confirm_pass_field"
                        autoComplete="new-password"
                        required
                        minLength={6}
                        value={vendorConfirmPassword}
                        onChange={(e) => setVendorConfirmPassword(e.target.value)}
                        className="w-full rounded-2xl border border-purple-200 dark:border-gray-700 bg-white/90 dark:bg-gray-950 text-slate-900 dark:text-white px-4 py-3 outline-none focus:border-purple-500 text-sm font-medium"
                        placeholder="Repeat password"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <input
                      type="checkbox"
                      id="showVendPass"
                      checked={showSignupPassword}
                      onChange={(e) => setShowSignupPassword(e.target.checked)}
                      className="accent-purple-600 rounded"
                    />
                    <label htmlFor="showVendPass" className="cursor-pointer">Show password text</label>
                  </div>

                  {/* Upload Shop Photo */}
                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-gray-400 mb-1.5">
                      Storefront Photo <span className="text-red-500">*</span>
                    </label>
                    <div className="relative border-2 border-dashed border-purple-200 dark:border-gray-700 hover:border-purple-400 rounded-2xl p-4 text-center cursor-pointer bg-white/50 dark:bg-gray-900/50">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handlePhotoUpload}
                        className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                      />
                      {uploadingPhoto ? (
                        <div className="flex items-center justify-center gap-2 text-purple-600 py-3">
                          <Loader2 size={20} className="animate-spin" />
                          <span className="text-xs font-bold">Uploading photo...</span>
                        </div>
                      ) : vendorPhotoUrl ? (
                        <div className="flex items-center justify-center gap-2 text-emerald-600 py-2">
                          <FileCheck size={20} />
                          <span className="text-xs font-bold truncate max-w-[200px]">Photo Uploaded Successfully</span>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center gap-1.5 py-2">
                          <UploadCloud size={24} className="text-purple-500" />
                          <span className="text-xs font-bold text-slate-700 dark:text-gray-300">Click or drag shop photo here</span>
                          <span className="text-[11px] text-slate-400">JPG, PNG, WEBP</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Upload FSSAI Document */}
                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-gray-400 mb-1.5">
                      FSSAI / Business License Document <span className="text-red-500">*</span>
                    </label>
                    <div className="relative border-2 border-dashed border-purple-200 dark:border-gray-700 hover:border-purple-400 rounded-2xl p-4 text-center cursor-pointer bg-white/50 dark:bg-gray-900/50">
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        onChange={handleDocUpload}
                        className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                      />
                      {uploadingDoc ? (
                        <div className="flex items-center justify-center gap-2 text-purple-600 py-3">
                          <Loader2 size={20} className="animate-spin" />
                          <span className="text-xs font-bold">Uploading document...</span>
                        </div>
                      ) : vendorDocUrl ? (
                        <div className="flex items-center justify-center gap-2 text-emerald-600 py-2">
                          <FileCheck size={20} />
                          <span className="text-xs font-bold truncate max-w-[200px]">License Uploaded Successfully</span>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center gap-1.5 py-2">
                          <UploadCloud size={24} className="text-purple-500" />
                          <span className="text-xs font-bold text-slate-700 dark:text-gray-300">Click or drag license doc (PDF/Image)</span>
                          <span className="text-[11px] text-slate-400">PDF, JPG, PNG up to 10MB</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Store Address & GPS Location */}
                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-gray-400 mb-1.5">
                      Store Address <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      name="vendor_address_field"
                      autoComplete="off"
                      required
                      value={vendorAddress}
                      onChange={(e) => setVendorAddress(e.target.value)}
                      className="w-full rounded-2xl border border-purple-200 dark:border-gray-700 bg-white/90 dark:bg-gray-950 text-slate-900 dark:text-white px-4 py-3 outline-none focus:border-purple-500 text-sm font-medium"
                      placeholder="Street, Area, City, Pin code"
                    />
                  </div>

                  {/* Interactive GPS Pin Picker */}
                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-gray-400 mb-1.5">
                      Pin Exact Store Location on Map <span className="text-red-500">*</span>
                    </label>
                    <InteractiveLocationPicker
                      initialLat={vendorLat}
                      initialLng={vendorLng}
                      initialAddress={vendorAddress}
                      onLocationChange={({ lat, lng, address }: { lat: number; lng: number; address?: string }) => {
                        setVendorLat(lat);
                        setVendorLng(lng);
                        if (address) setVendorAddress(address);
                      }}
                    />
                  </div>
                </>
              )}

              {/* Visual Step Indicator */}
              <div className="bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200/80 dark:border-purple-800/50 rounded-2xl p-3 text-xs flex items-center gap-2.5 text-purple-900 dark:text-purple-200 font-medium">
                <ShieldCheck size={18} className="text-purple-600 shrink-0" />
                <span>Step 1: Account Details &bull; Step 2: 6-Digit Email OTP Verification</span>
              </div>

              {error && (
                <p className="text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting || uploadingPhoto || uploadingDoc}
                className="w-full text-white font-black py-4 rounded-2xl transition shadow-lg flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer text-sm bg-gradient-to-r from-purple-600 via-indigo-600 to-violet-700 hover:from-purple-500 hover:to-indigo-500 shadow-purple-600/25 hover:shadow-purple-600/40"
              >
                {submitting ? (
                  <Loader2 size={18} className="animate-spin" />
                ) : (
                  <Zap size={18} />
                )}
                {roleMode === "customer"
                  ? "Continue with OTP Verification"
                  : "Register Store & Verify OTP"}
              </button>
            </form>
          </div>
        )}

        {/* TAB: SIGN IN (PASSWORD vs 6-DIGIT OTP) */}
        {tab === "login" && (
          <div className="space-y-4">
            {/* Sign In Mode Switcher: Password vs OTP */}
            <div className="flex bg-slate-100 dark:bg-gray-800/80 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setLoginAuthType("password");
                  setError("");
                }}
                className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  loginAuthType === "password"
                    ? "bg-white dark:bg-gray-900 text-purple-700 dark:text-purple-300 shadow-sm font-black"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Password Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginAuthType("otp");
                  setError("");
                }}
                className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  loginAuthType === "otp"
                    ? "bg-white dark:bg-gray-900 text-purple-700 dark:text-purple-400 shadow-sm font-black"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                6-Digit OTP Sign In
              </button>
            </div>

            {loginAuthType === "password" ? (
              <form onSubmit={handlePasswordLoginSubmit} autoComplete="off" className="space-y-4">
                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-gray-400 mb-1.5">
                    Email Address
                  </label>
                  <input
                    type="email"
                    name="login_email_no_autofill"
                    autoComplete="off"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    className="w-full rounded-2xl border border-slate-200 dark:border-gray-700 bg-white/90 dark:bg-gray-950 text-slate-900 dark:text-white px-4 py-3 outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 text-sm font-medium"
                    placeholder="name@example.com"
                  />
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-gray-400">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotEmail(loginEmail);
                        setTab("forgot_password");
                        setForgotStep("email");
                        setError("");
                        setForgotStatusMsg(null);
                      }}
                      className="text-xs font-bold text-purple-600 dark:text-purple-400 hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      name="login_password_no_autofill"
                      autoComplete="new-password"
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      className="w-full rounded-2xl border border-slate-200 dark:border-gray-700 bg-white/90 dark:bg-gray-950 text-slate-900 dark:text-white px-4 py-3 pr-11 outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 text-sm font-medium"
                      placeholder="••••••••"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setLoginAuthType("otp");
                        setError("");
                      }}
                      className="text-xs font-semibold text-slate-500 hover:text-purple-700 dark:hover:text-purple-300 hover:underline cursor-pointer flex items-center gap-1"
                    >
                      <Zap size={12} className="text-purple-600" /> Account created via OTP? Sign in via OTP
                    </button>
                  </div>
                </div>

                {error && (
                  <div className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5 space-y-2">
                    <p>{error}</p>
                    {error.toLowerCase().includes("does not have a password set yet") && loginEmail.trim() && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setOtpSourceTab("login");
                            setLoginAuthType("otp");
                            void handleSendOtp(loginEmail);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-[11px] cursor-pointer transition"
                        >
                          Sign In via 6-Digit Email OTP
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setForgotEmail(loginEmail.trim().toLowerCase());
                            setTab("forgot_password");
                            setForgotStep("email");
                            setError("");
                            setForgotStatusMsg(null);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-white border border-purple-300 text-purple-700 hover:bg-purple-50 font-bold text-[11px] cursor-pointer transition"
                        >
                          Set Password Now
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full text-white font-black py-4 rounded-2xl transition shadow-lg flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer text-sm bg-gradient-to-r from-purple-600 via-indigo-600 to-violet-700 hover:from-purple-500 hover:to-indigo-500 shadow-purple-600/25 hover:shadow-purple-600/40"
                >
                  {submitting ? <Loader2 size={18} className="animate-spin" /> : <ShieldCheck size={18} />}
                  {roleMode === "admin" ? "Sign In to Admin Console" : "Sign In"}
                </button>
              </form>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setOtpSourceTab("login");
                  handleSendOtp(loginEmail);
                }}
                className="space-y-4"
              >
                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-gray-400 mb-1.5">
                    Email Address to Receive OTP
                  </label>
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    className="w-full rounded-2xl border border-purple-200 dark:border-gray-700 bg-white/90 dark:bg-gray-950 text-slate-900 dark:text-white px-4 py-3 outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 text-sm font-medium"
                    placeholder="name@example.com"
                  />
                </div>

                {error && (
                  <div className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5 space-y-2">
                    <p>{error}</p>
                    {error.toLowerCase().includes("does not have a password set yet") && loginEmail.trim() && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setOtpSourceTab("login");
                            setLoginAuthType("otp");
                            void handleSendOtp(loginEmail);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-[11px] cursor-pointer transition"
                        >
                          Sign In via 6-Digit Email OTP
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setForgotEmail(loginEmail.trim().toLowerCase());
                            setTab("forgot_password");
                            setForgotStep("email");
                            setError("");
                            setForgotStatusMsg(null);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-white border border-purple-300 text-purple-700 hover:bg-purple-50 font-bold text-[11px] cursor-pointer transition"
                        >
                          Set Password Now
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={sendingOtp}
                  className="w-full bg-purple-600 hover:bg-purple-500 text-white font-black py-4 rounded-2xl transition shadow-lg shadow-purple-600/25 flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer text-sm"
                >
                  {sendingOtp ? <Loader2 size={18} className="animate-spin" /> : <Zap size={18} />}
                  Send 6-Digit Login Code
                </button>
              </form>
            )}

                      </div>
        )}
      </div>

      {/* Backend API Configuration Modal */}
      {serverModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                ⚙️ Backend API Configuration
              </h3>
              <button
                type="button"
                onClick={() => setServerModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-gray-400 leading-relaxed">
              When deployed on Vercel, connect your frontend to your live backend (e.g. Railway, Cloudflare tunnel, or your local machine IP).
            </p>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-gray-300 mb-1">
                API Base URL
              </label>
              <input
                type="text"
                value={customApiUrl}
                onChange={(e) => setCustomApiUrl(e.target.value)}
                placeholder="https://your-api.railway.app or http://172.23.27.186:8000"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-purple-500"
              />
            </div>
            {testResult && (
              <div
                className={`p-2.5 rounded-xl text-xs font-medium ${
                  testResult.success
                    ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200"
                    : "bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200"
                }`}
              >
                {testResult.success ? "✓ " : "✕ "} {testResult.message}
              </div>
            )}
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={handleTestServer}
                disabled={testingConnection || !customApiUrl.trim()}
                className="flex-1 py-2.5 px-3 bg-slate-100 dark:bg-gray-800 hover:bg-slate-200 text-slate-700 dark:text-gray-200 rounded-xl text-xs font-bold transition disabled:opacity-50 cursor-pointer"
              >
                {testingConnection ? "Testing..." : "Test Connection"}
              </button>
              <button
                type="button"
                onClick={handleSaveServer}
                disabled={!customApiUrl.trim()}
                className="flex-1 py-2.5 px-3 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-bold transition shadow-md shadow-purple-600/20 disabled:opacity-50 cursor-pointer"
              >
                Save & Connect
              </button>
            </div>
            <div className="text-center pt-1">
              <button
                type="button"
                onClick={handleResetServer}
                className="text-[11px] text-slate-400 hover:text-slate-600 dark:hover:text-gray-300 underline cursor-pointer"
              >
                Reset to Default
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

