import { z } from "zod";
import { decodeCardImage } from "@/domain/match-card-image";
import { longText, text } from "@/lib/validation/league";

/** Post-match news: Bengali text written from the match, plus the summary image (base64 JPEG/PNG, checked by its bytes). */
export const matchNewsSchema = z.object({
  title: text(3, 140, "Headline"),
  excerpt: text(3, 300, "Summary"),
  body: longText(20000, "Article text").refine((v) => v.trim().length > 0, "Article text is required."),
  status: z.enum(["draft", "published"]),
  image: z.string().min(100, "The match image is missing.").max(1_100_000, "The image is too large.").superRefine((v, ctx) => {
    try { decodeCardImage(v); } catch (e) { ctx.addIssue({ code: "custom", message: (e as Error).message }); }
  }),
}).strict();
export type MatchNewsInput = z.infer<typeof matchNewsSchema>;
