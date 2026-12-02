import { handle, ok, readJson } from "@/lib/api/respond";
import { guardPublic } from "@/lib/api/public-route";
import { REGISTRATION_LIMITS } from "@/lib/constants/registration";
import { submitApplication } from "@/lib/services/registration";
import { registrationFormSchema } from "@/lib/validation/registration";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** JSON body: the application. The photograph, if any, is a link inside it (`photoUrl`); nothing is uploaded. */
export function POST(req: Request) {
  return handle(async () => {
    await guardPublic(req, "register", REGISTRATION_LIMITS.submitPerIpPerHour);
    const input = registrationFormSchema.parse(await readJson(req));
    return ok(await submitApplication(input), { status: 201 });
  });
}
