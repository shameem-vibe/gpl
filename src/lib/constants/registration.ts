import type { ApplicationStatus } from "@/types/registration";

/** Shown next to the consent checkbox. Bump REGISTRATION_CONSENT_VERSION in the domain file when this text changes. */
export const CONSENT_TEXT =
  "I confirm the details are true and I agree to the GPL registration privacy policy: my phone, address and date of birth are kept private and used only to run the league. If I am approved, my name, village, playing role and cricket details, and the photograph link if I gave one, may be shown publicly on the GPL website. If I am under 18, my parent or guardian has agreed.";

export const APPLICATION_STATUS_VARIANT: Record<ApplicationStatus, "neutral" | "gold" | "win" | "live"> = {
  submitted: "gold", under_review: "gold", approved: "win", rejected: "live", waitlisted: "neutral", additional_info_requested: "gold",
};

export const REGISTRATION_LIMITS = {
  submitPerIpPerHour: 10,
  trackPerIpPerHour: 20,
  respondPerIpPerHour: 10,
} as const;
