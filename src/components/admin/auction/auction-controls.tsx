"use client";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useMutation } from "@/components/admin/league/form-kit";
import { apiRequest } from "@/lib/client/api";
import type { AuctionRunStatus } from "@/types/auction";

type Step = { label: string; to: "draft" | "scheduled" | "ready" | "cancelled"; danger?: boolean; confirm?: string };
const STEPS: Record<AuctionRunStatus, Step[]> = {
  draft: [{ label: "Mark scheduled", to: "scheduled" }, { label: "Mark ready", to: "ready" }, { label: "Cancel auction", to: "cancelled", danger: true, confirm: "The auction will be cancelled and its players released. This cannot be undone." }],
  scheduled: [{ label: "Mark ready", to: "ready" }, { label: "Back to draft", to: "draft" }, { label: "Cancel auction", to: "cancelled", danger: true, confirm: "The auction will be cancelled and its players released. This cannot be undone." }],
  ready: [{ label: "Back to scheduled", to: "scheduled" }, { label: "Cancel auction", to: "cancelled", danger: true, confirm: "The auction will be cancelled and its players released. This cannot be undone." }],
  live: [], paused: [{ label: "Cancel auction", to: "cancelled", danger: true, confirm: "Players already sold stay in their squads. The rest are released. This cannot be undone." }], completed: [], cancelled: [],
};

/** Pre-start lifecycle (auction:setup). Starting and running the auction is done from the auction room. */
export function StatusControls({ id, status }: { id: string; status: AuctionRunStatus }) {
  const { pending, error, run } = useMutation();
  const [ask, setAsk] = useState<Step | null>(null);
  const steps = STEPS[status];
  if (!steps.length) return null;
  const go = (s: Step) => run(() => apiRequest("POST", `/api/admin/auctions/${id}/status`, { to: s.to }), () => setAsk(null));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">{steps.map((s) => <Button key={s.to} variant={s.danger ? "outline" : "secondary"} disabled={pending} onClick={() => (s.confirm ? setAsk(s) : go(s))}>{s.label}</Button>)}</div>
      {error && !ask ? <Alert variant="error">{error}</Alert> : null}
      <ConfirmDialog open={Boolean(ask)} onOpenChange={(o) => !o && setAsk(null)} title={ask?.label ?? ""} description={ask?.confirm ?? ""} confirmLabel={ask?.label ?? "Confirm"} danger pending={pending} onConfirm={() => ask && go(ask)} />
      {ask && error ? <Alert variant="error">{error}</Alert> : null}
    </div>
  );
}
