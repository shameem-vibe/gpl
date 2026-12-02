import "server-only";

/**
 * Notification extension point. NOTHING IS SENT TODAY: the default provider is a no-op, and the admin UI says so.
 * Applicants see updates through the status-tracking page instead.
 *
 * Events carry the application REFERENCE and the public message only. A real provider (email via Resend/SES/SMTP,
 * SMS via a Bangladeshi gateway, WhatsApp...) should look the contact details up itself on the server, so personal data
 * never travels through this interface or into logs. To add one: implement NotificationProvider, call
 * setNotificationProvider() at start-up, and test delivery for real before telling anyone it works.
 */
export type NotificationType =
  | "application_submitted" | "application_approved" | "application_rejected"
  | "application_info_requested" | "application_status_changed";

export interface NotificationEvent {
  type: NotificationType;
  applicationReference: string;
  seasonId: string;
  /** the text an administrator chose to show the applicant, if any */
  publicMessage?: string | null;
}
export interface NotificationResult { delivered: boolean; reason?: string }
export interface NotificationProvider { readonly name: string; send(event: NotificationEvent): Promise<NotificationResult> }

export const noopProvider: NotificationProvider = {
  name: "none",
  async send() { return { delivered: false, reason: "No notification provider is configured." }; },
};

let provider: NotificationProvider = noopProvider;
export const setNotificationProvider = (p: NotificationProvider) => { provider = p; };
export const notificationsEnabled = () => provider !== noopProvider;

/** Best effort and never throws: a failing provider must not roll back or fail an application change. */
export async function notify(event: NotificationEvent): Promise<NotificationResult> {
  try {
    return await provider.send(event);
  } catch (e) {
    console.error("[notify] provider failed", event.type, e instanceof Error ? e.message : "unknown");
    return { delivered: false, reason: "The provider failed." };
  }
}
