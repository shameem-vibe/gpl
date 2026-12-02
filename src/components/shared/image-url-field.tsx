"use client";
import { ImageOff } from "lucide-react";
import { Input } from "@/components/ui/input";
import { RemoteImage } from "@/components/shared/remote-image";
import { imageUrlProblem } from "@/lib/validation/image-url";

/** Live preview under an image-link input, so a wrong or dead link is obvious before saving. */
export function ImageUrlPreview({ url, label, wide }: { url: string; label: string; wide?: boolean }) {
  const value = url.trim();
  if (!value) return null;
  const problem = imageUrlProblem(value);
  const box = wide ? "h-20 w-40" : "h-20 w-20";
  return (
    <div className="mt-2 flex items-center gap-3" aria-live="polite">
      <div className={`flex ${box} shrink-0 items-center justify-center overflow-hidden rounded-md border border-chalk/15 bg-pitch-950`}>
        {problem ? <ImageOff className="h-6 w-6 text-chalk-mute" aria-hidden /> : (
          <RemoteImage key={value} src={value} alt={`Preview of ${label}`} width={160} height={80} className="h-full w-full object-cover" fallback={<ImageOff className="h-6 w-6 text-chalk-mute" aria-label="The image could not be loaded" />} />
        )}
      </div>
      <p className="text-xs text-chalk-mute">{problem ?? "Preview. If it does not appear, the link is not a direct link to a picture."}</p>
    </div>
  );
}

/** Input + preview used by the admin forms (controlled). */
export function ImageUrlInput({ id, label, value, onChange, disabled, wide }: {
  id: string; label: string; value: string; onChange: (v: string) => void; disabled?: boolean; wide?: boolean;
}) {
  return (
    <div>
      <Input id={id} type="url" inputMode="url" placeholder="https://…" autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} />
      <ImageUrlPreview url={value} label={label} wide={wide} />
    </div>
  );
}
