import { z } from "zod";
import { normalizeReference, REFERENCE_PATTERN } from "@/domain/registration-rules";
import { BATTING_STYLES, BOWLING_STYLES, PLAYING_ROLES } from "@/types/league";
import { APPLICATION_ACTIONS, APPLICATION_STATUSES } from "@/types/registration";
import { optionalImageUrl } from "@/lib/validation/image-url";
import { dobSchema, emailOptional, idSchema, jersey, longText, phoneSchema, text } from "@/lib/validation/league";

/** "" and missing both mean "no jersey preference". */
const optionalJersey = z.preprocess((v) => (v === "" || v === undefined || v === null ? null : typeof v === "string" ? Number(v) : v), jersey);

/**
 * The public application. Shared by the browser form (React Hook Form) and the server. `.strict()` rejects unknown
 * keys, so a client cannot smuggle in `status`, `playerId`, `teamId`, notes or anything else. `website` is a honeypot:
 * real people never see or fill it.
 */
export const registrationFormSchema = z.object({
  seasonId: idSchema,
  fullName: text(2, 80, "Full name"),
  dateOfBirth: dobSchema,
  phoneNumber: phoneSchema,
  // The browser submits the parsed form, where "no email" is already null, so null must round-trip.
  email: z.preprocess((v) => (v === null ? "" : v), emailOptional),
  village: text(2, 80, "Village"),
  /** No longer asked on the public form (the village is enough); kept optional so older clients and saved data still validate. */
  address: longText(200, "Address").default(""),
  playingRole: z.enum(PLAYING_ROLES, { errorMap: () => ({ message: "Choose your playing role." }) }),
  battingStyle: z.enum(BATTING_STYLES, { errorMap: () => ({ message: "Choose your batting style." }) }),
  bowlingStyle: z.enum(BOWLING_STYLES).default("none"),
  previousExperience: longText(1000, "Previous experience").default(""),
  previousTeam: longText(120, "Previous team or tournament").default(""),
  /** Optional link to a photograph hosted elsewhere (no uploads). */
  photoUrl: optionalImageUrl.default(null),
  preferredJerseyNumber: optionalJersey,
  additionalInformation: longText(1000, "Additional information").default(""),
  consent: z.literal(true, { errorMap: () => ({ message: "You must accept the privacy policy to apply." }) }),
  website: z.string().max(0, "Could not submit the form.").default(""),
}).strict();
export type RegistrationFormInput = z.input<typeof registrationFormSchema>;
export type RegistrationFormData = z.output<typeof registrationFormSchema>;

const referenceSchema = z.string().max(40).transform(normalizeReference).pipe(z.string().regex(REFERENCE_PATTERN, "Enter your application reference, like GPL-2026-ABCD2345."));
export const trackSchema = z.object({ reference: referenceSchema, phoneNumber: phoneSchema }).strict();
export const respondSchema = z.object({ reference: referenceSchema, phoneNumber: phoneSchema, message: text(5, 1000, "Your reply") }).strict();

// ---------------- admin ----------------
export const applicationActionSchema = z.object({
  action: z.enum(APPLICATION_ACTIONS),
  /** shown to the applicant: the rejection reason */
  reason: longText(500, "Reason").optional(),
  /** shown to the applicant: what is needed / an optional note on other actions */
  message: longText(1000, "Message").optional(),
  /** approve only: link to this existing player instead of creating one (server verifies the identity match) */
  linkPlayerId: idSchema.optional(),
}).strict();
export const noteSchema = z.object({ text: text(2, 1000, "Note") }).strict();
export const registrationToggleSchema = z.object({ enabled: z.boolean() }).strict();

export const applicationListQuerySchema = z.object({
  season: idSchema.optional(),
  status: z.enum(APPLICATION_STATUSES).optional(),
  q: z.string().trim().max(80).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  sort: z.enum(["newest", "oldest", "name"]).optional(),
  after: idSchema.optional(),
});
export type ApplicationListQuery = z.infer<typeof applicationListQuerySchema>;
