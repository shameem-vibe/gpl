import { Label } from "@/components/ui/input";

/** Label, control, hint and error in one accessible unit. The control gets `id`; errors are announced to screen readers. */
export function FormField({ id, label, required, hint, error, children, className }: {
  id: string; label: string; required?: boolean; hint?: string; error?: string; children: React.ReactNode; className?: string;
}) {
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}{required ? <span className="text-gold" aria-hidden> *</span> : <span className="ml-1 text-xs font-normal text-chalk-mute">(optional)</span>}</Label>
      {children}
      {hint && !error ? <p id={`${id}-hint`} className="mt-1 text-xs text-chalk-mute">{hint}</p> : null}
      {error ? <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-live">{error}</p> : null}
    </div>
  );
}

export const describedBy = (id: string, hasHint: boolean, hasError: boolean) =>
  hasError ? `${id}-error` : hasHint ? `${id}-hint` : undefined;

export function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <fieldset className="rounded-lg border border-chalk/10 bg-pitch-800/40 p-5 md:p-7">
      <legend className="px-2 font-display text-2xl text-gold">{title}</legend>
      {description ? <p className="-mt-1 mb-4 text-sm text-chalk-mute">{description}</p> : null}
      <div className="grid gap-5 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}
