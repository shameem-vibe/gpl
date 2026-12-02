import { leagueMutation, param } from "@/lib/api/league-route";
import { addInternalNote } from "@/lib/services/registration-admin";
import { noteSchema } from "@/lib/validation/registration";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "registrations:review", async (actor, body) => {
    await addInternalNote(actor, param((await params).id), noteSchema.parse(body).text);
  }, 201);
}
