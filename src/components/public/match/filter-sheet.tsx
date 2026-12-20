"use client";
import { SlidersHorizontal } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";

/**
 * Phone layout for the Fixtures filters: one "Filters" button (with the number of active filters) that opens the filter
 * form in a popup, instead of putting every field on the page. The form itself is rendered by the server page and passed in.
 */
export function FilterSheet({ activeCount, children }: { activeCount: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="gap-2">
          <SlidersHorizontal className="h-4 w-4 text-gold" aria-hidden />
          Filters
          {activeCount > 0 ? <span className="ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-gold px-1.5 text-xs font-semibold text-pitch-950" aria-label={`${activeCount} active`}>{activeCount}</span> : null}
        </Button>
      </DialogTrigger>
      <DialogContent title="Filter fixtures" description="Narrow the list by date, team, venue or tournament." className="max-h-[90vh] overflow-y-auto">
        {children}
      </DialogContent>
    </Dialog>
  );
}
