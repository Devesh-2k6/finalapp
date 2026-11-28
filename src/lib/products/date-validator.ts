/**
 * Product Date Validation and Urgency Calculator
 * Enforces logical integrity between Manufacturing Date, Expiry Date, and Current Time.
 */

export interface ProductDateValidation {
  isValid: boolean;
  isExpired: boolean;
  isBeforeMfg: boolean;
  isMfgFuture: boolean;
  daysLeft: number;
  label: string;
  errorMessage: string | null;
}

export function validateProductDates(
  manufacturingDate?: string | null,
  expiryDate?: string | null
): ProductDateValidation {
  if (!expiryDate || !expiryDate.trim()) {
    return {
      isValid: true,
      isExpired: false,
      isBeforeMfg: false,
      isMfgFuture: false,
      daysLeft: 0,
      label: "",
      errorMessage: null,
    };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Clean date string if contains time component
  const cleanExpStr = expiryDate.split("T")[0].trim();
  const [expY, expM, expD] = cleanExpStr.split("-").map(Number);
  
  if (!expY || !expM || !expD) {
    return {
      isValid: false,
      isExpired: false,
      isBeforeMfg: false,
      isMfgFuture: false,
      daysLeft: 0,
      label: "Invalid Format",
      errorMessage: "Please select a valid expiry date.",
    };
  }

  const expDate = new Date(expY, expM - 1, expD, 0, 0, 0, 0);

  // Calendar days difference (midnight to midnight)
  const diffMs = expDate.getTime() - today.getTime();
  const calendarDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

  // 1. Strict Expiry in Past Check
  if (calendarDays < 0) {
    return {
      isValid: false,
      isExpired: true,
      isBeforeMfg: false,
      isMfgFuture: false,
      daysLeft: calendarDays,
      label: "Already Expired",
      errorMessage: `This product expired ${Math.abs(calendarDays)} day${
        Math.abs(calendarDays) > 1 ? "s" : ""
      } ago (${cleanExpStr}). Food rescue strictly prohibits listing expired items.`,
    };
  }

  // 2. Manufacturing Date Checks
  if (manufacturingDate && manufacturingDate.trim()) {
    const cleanMfgStr = manufacturingDate.split("T")[0].trim();
    const [mfgY, mfgM, mfgD] = cleanMfgStr.split("-").map(Number);

    if (mfgY && mfgM && mfgD) {
      const mfgDate = new Date(mfgY, mfgM - 1, mfgD, 0, 0, 0, 0);

      // Cannot be produced in the future
      if (mfgDate.getTime() > today.getTime()) {
        return {
          isValid: false,
          isExpired: false,
          isBeforeMfg: false,
          isMfgFuture: true,
          daysLeft: calendarDays,
          label: "Future Manufacturing",
          errorMessage: "Manufacturing date cannot be in the future.",
        };
      }

      // Expiry must be strictly after manufacturing date
      if (expDate.getTime() <= mfgDate.getTime()) {
        return {
          isValid: false,
          isExpired: false,
          isBeforeMfg: true,
          isMfgFuture: false,
          daysLeft: calendarDays,
          label: "Invalid Date Order",
          errorMessage: `Expiry date (${cleanExpStr}) cannot be on or before manufacturing date (${cleanMfgStr}). Expiry must be after production.`,
        };
      }
    }
  }

  // 3. Valid Labels
  let label = "";
  if (calendarDays === 0) {
    label = "Expiring Today";
  } else if (calendarDays === 1) {
    label = "1 Day Left (Tomorrow)";
  } else {
    label = `${calendarDays} Days`;
  }

  return {
    isValid: true,
    isExpired: false,
    isBeforeMfg: false,
    isMfgFuture: false,
    daysLeft: calendarDays,
    label,
    errorMessage: null,
  };
}
