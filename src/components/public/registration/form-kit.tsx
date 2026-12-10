import type { ReactNode } from "react";
import { Label } from "@/components/ui/input";

/** Bengali text in Hind Siliguri (the font is loaded in the root layout). Bengali needs more line height than Latin text. */
export function Bn({ children, className }: { children: ReactNode; className?: string }) {
  return <span lang="bn" className={`font-bn leading-relaxed ${className ?? ""}`}>{children}</span>;
}

/** Bilingual label: Bengali first, then English. The English stays one text node so assistive tech and tests read it intact. */
export const bi = (bn: string, en: string): ReactNode => <><Bn>{bn}</Bn>{` · ${en}`}</>;

/** Bilingual hint: a Bengali line above the English one. */
export const hintOf = (bn: string, en?: string): ReactNode => <><Bn className="block">{bn}</Bn>{en ? <span className="block">{en}</span> : null}</>;

/** Label, control, hint and error in one accessible unit. The control gets `id`; errors are announced to screen readers. */
export function FormField({ id, label, required, hint, error, errorBn, children, className }: {
  id: string; label: ReactNode; required?: boolean; hint?: ReactNode; error?: string; errorBn?: string; children: ReactNode; className?: string;
}) {
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}{required ? <span className="text-gold" aria-hidden> *</span> : <span className="ml-1 text-xs font-normal text-chalk-mute"><Bn>ঐচ্ছিক</Bn> (optional)</span>}</Label>
      {children}
      {hint && !error ? <p id={`${id}-hint`} className="mt-1 text-xs text-chalk-mute">{hint}</p> : null}
      {error ? <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-live">{errorBn ? <Bn className="block">{errorBn}</Bn> : null}{error}</p> : null}
    </div>
  );
}

export const describedBy = (id: string, hasHint: boolean, hasError: boolean) =>
  hasError ? `${id}-error` : hasHint ? `${id}-hint` : undefined;

export function Section({ title, description, children }: { title: ReactNode; description?: ReactNode; children: ReactNode }) {
  return (
    <fieldset className="rounded-lg border border-chalk/10 bg-pitch-800/40 p-5 md:p-7">
      <legend className="px-2 font-display text-2xl text-gold">{title}</legend>
      {description ? <p className="-mt-1 mb-4 text-sm text-chalk-mute">{description}</p> : null}
      <div className="grid gap-5 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}
