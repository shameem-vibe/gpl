"use client";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { Field, firstIssue, useMutation } from "@/components/admin/league/form-kit";
import { CategoryBadge } from "@/components/shared/category-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest } from "@/lib/client/api";
import { createPlayerCategorySchema, updatePlayerCategorySchema } from "@/lib/validation/player-category";
import type { PlayerCategory } from "@/types/player-category";

/** Create or edit a player price category. A new base price applies to players added to an auction pool afterwards. */
export function CategoryFormDialog({ category }: { category?: PlayerCategory }) {
  const editing = Boolean(category);
  const [open, setOpen] = useState(false);
  const { pending, error, setError, run } = useMutation();
  const initial = {
    name: category?.name ?? "", basePrice: String(category?.basePrice ?? ""), color: category?.color ?? "#D4A93C",
    order: String(category?.order ?? 0), description: category?.description ?? "", status: category?.status ?? "active",
  };
  const [v, setV] = useState(initial);
  const set = (k: keyof typeof initial) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setV((x) => ({ ...x, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const body = { name: v.name, basePrice: v.basePrice.trim() === "" ? undefined : Number(v.basePrice), color: v.color, order: v.order.trim() === "" ? 0 : Number(v.order), description: v.description };
    if (!editing) {
      const parsed = createPlayerCategorySchema.safeParse(body);
      if (!parsed.success) return setError(firstIssue(parsed));
      await run(() => apiRequest("POST", "/api/admin/player-categories", parsed.data), () => setOpen(false));
      return;
    }
    const changed = Object.fromEntries(Object.entries({ ...body, status: v.status }).filter(([k, x]) => {
      const was = k === "basePrice" || k === "order" ? Number((initial as Record<string, string>)[k]) : (initial as Record<string, unknown>)[k];
      return x !== was;
    }));
    if (!Object.keys(changed).length) return setError("Nothing changed.");
    const parsed = updatePlayerCategorySchema.safeParse(changed);
    if (!parsed.success) return setError(firstIssue(parsed));
    await run(() => apiRequest("PATCH", `/api/admin/player-categories/${category!.id}`, parsed.data), () => setOpen(false));
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setV(initial); setError(null); } }}>
      <DialogTrigger asChild>
        {editing ? <Button variant="outline" size="sm"><Pencil className="h-4 w-4" aria-hidden />Edit<span className="sr-only"> {category!.name}</span></Button> : <Button><Plus className="h-4 w-4" aria-hidden />New category</Button>}
      </DialogTrigger>
      <DialogContent title={editing ? `Edit category ${category!.name}` : "New player category"} description="Players tagged with this category get its base price when they are added to an auction." className="max-h-[90vh] overflow-y-auto">
        <form onSubmit={submit} className="space-y-4" noValidate aria-busy={pending}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="c-name" label="Category name" hint="For example A, B, C or Gold, Platinum."><Input id="c-name" value={v.name} onChange={set("name")} maxLength={30} disabled={pending} required /></Field>
            <Field id="c-price" label="Base price (৳)" hint={editing ? "Applies to players added to a pool from now on. Players already in a pool keep their price." : "Whole taka."}><Input id="c-price" type="number" inputMode="numeric" min={1} step={1} value={v.basePrice} onChange={set("basePrice")} disabled={pending} required /></Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="c-color" label="Badge colour"><Input id="c-color" type="color" value={v.color} onChange={set("color")} disabled={pending} className="p-1" /></Field>
            <Field id="c-order" label="Display order" hint="Lower numbers are listed first."><Input id="c-order" type="number" inputMode="numeric" min={0} max={999} step={1} value={v.order} onChange={set("order")} disabled={pending} /></Field>
          </div>
          <p className="flex items-center gap-2 text-sm text-chalk-mute">Preview: <CategoryBadge name={v.name || "Category"} color={v.color} /></p>
          <Field id="c-desc" label="Description (optional)"><Textarea id="c-desc" value={v.description} onChange={set("description")} maxLength={200} disabled={pending} /></Field>
          {editing ? (
            <Field id="c-status" label="Status" hint="Inactive categories cannot be given to more players. Players who already have one keep it.">
              <Select id="c-status" value={v.status} onChange={set("status")} disabled={pending}><option value="active">Active</option><option value="inactive">Inactive</option></Select>
            </Field>
          ) : null}
          {error ? <Alert variant="error">{error}</Alert> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" disabled={pending}>{pending ? "Saving…" : editing ? "Save changes" : "Create category"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
