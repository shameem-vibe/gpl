"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Label } from "@/components/ui/input";

export function Field({ id, label, hint, children, className }: { id: string; label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint ? <p className="mt-1 text-xs text-chalk-mute">{hint}</p> : null}
    </div>
  );
}

/** Pending/error state around one server call; refreshes server components on success. */
export function useMutation() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run<T>(fn: () => Promise<T>, after?: (result: T) => void): Promise<boolean> {
    if (pending) return false;
    setPending(true);
    setError(null);
    try {
      const result = await fn();
      router.refresh();
      after?.(result);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
      return false;
    } finally {
      setPending(false);
    }
  }
  return { pending, error, setError, run, router };
}

export const numOrNull = (v: string): number | null => (v.trim() === "" ? null : Number(v));
export const firstIssue = (r: { success: false; error: { issues: { message: string }[] } }) => r.error.issues[0]?.message ?? "Check the form.";
