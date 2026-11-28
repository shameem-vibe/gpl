"use client";
import { ImagePlus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { StorageImage } from "@/components/shared/storage-image";
import { useMutation } from "@/components/admin/league/form-kit";
import { apiRequest, optimizeImage, uploadImage } from "@/lib/client/api";

export function ImageUploader({ kind, entityId, currentUrl, label, maxEdge, enabled, storageReady, shape = "square" }: {
  kind: string; entityId: string; currentUrl: string | null; label: string; maxEdge: number;
  /** false = the viewer may look but not change (no permission, or the record is locked) */
  enabled: boolean; storageReady: boolean; shape?: "square" | "wide";
}) {
  const input = useRef<HTMLInputElement>(null);
  const { pending, error, run } = useMutation();
  const [confirm, setConfirm] = useState(false);
  const box = shape === "wide" ? "h-28 w-56" : "h-28 w-28";

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    await run(async () => uploadImage(kind, entityId, await optimizeImage(file, maxEdge)));
  }

  return (
    <div>
      <p className="mb-2 text-sm font-medium text-chalk-dim">{label}</p>
      <div className="flex flex-wrap items-center gap-4">
        <div className={`flex ${box} items-center justify-center overflow-hidden rounded-md border border-dashed border-chalk/20 bg-pitch-950`}>
          {currentUrl ? <StorageImage src={currentUrl} alt={label} width={shape === "wide" ? 448 : 224} height={224} className="h-full w-full object-cover" /> : <ImagePlus className="h-7 w-7 text-chalk-mute" aria-hidden />}
        </div>
        {enabled && storageReady ? (
          <div className="flex flex-wrap gap-2">
            <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label={`Choose ${label.toLowerCase()}`} onChange={onPick} disabled={pending} />
            <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()} disabled={pending}>{pending ? "Uploading…" : currentUrl ? "Replace" : "Upload"}</Button>
            {currentUrl ? <Button type="button" variant="ghost" size="sm" onClick={() => setConfirm(true)} disabled={pending}><Trash2 className="h-4 w-4" aria-hidden />Remove</Button> : null}
          </div>
        ) : null}
      </div>
      {!storageReady && enabled ? <Alert variant="info" className="mt-3">Image uploads need Firebase Storage, which is not configured on this site. See docs/SETUP.md.</Alert> : null}
      {error ? <Alert variant="error" className="mt-3">{error}</Alert> : null}
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title={`Remove ${label.toLowerCase()}?`} description="The image is deleted from storage. You can upload another one afterwards." confirmLabel="Remove" danger pending={pending}
        onConfirm={async () => { await run(() => apiRequest("DELETE", "/api/admin/uploads", { kind, entityId })); setConfirm(false); }} />
    </div>
  );
}
