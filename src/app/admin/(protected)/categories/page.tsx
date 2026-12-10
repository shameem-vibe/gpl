import { AccessDenied } from "@/components/admin/access-denied";
import { CategoryFormDialog } from "@/components/admin/league/category-controls";
import { LoadError, load, PageTitle } from "@/components/admin/league/page-kit";
import { CategoryBadge } from "@/components/shared/category-badge";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { can } from "@/domain/permissions";
import { requirePagePermission } from "@/lib/auth/guard";
import { listPlayerCategories } from "@/lib/repositories/player-categories";
import { formatBdt } from "@/lib/utils/format";

export const metadata = { title: "Player categories" };

export default async function PlayerCategoriesPage() {
  const { user, allowed } = await requirePagePermission("auction:read");
  if (!allowed) return <AccessDenied />;
  const categories = user.preview ? null : await load(() => listPlayerCategories());
  const canEdit = can(user.role, "auction:setup") && !user.preview;
  return (
    <div className="mx-auto max-w-4xl">
      <PageTitle title="Player categories" description="Group players into categories such as A, B, C or Gold, Platinum. Each category has a base price that is used when its players enter an auction. Tag players on the season's Players page or while adding them to an auction pool."
        actions={canEdit ? <CategoryFormDialog /> : null} />
      <Card className="mt-6">
        {categories === null ? <div className="p-5"><LoadError preview={user.preview} /></div> : categories.length === 0 ? <p className="p-8 text-center text-chalk-mute">No categories yet. Create the first one, for example “A” with its base price.</p> : (
          <Table>
            <THead><tr><TH>Category</TH><TH>Base price</TH><TH className="hidden sm:table-cell">Order</TH><TH>Status</TH>{canEdit ? <TH><span className="sr-only">Actions</span></TH> : null}</tr></THead>
            <TBody>
              {categories.map((c) => (
                <TR key={c.id}>
                  <TD><div className="flex items-center gap-3"><CategoryBadge name={c.name} color={c.color} />{c.description ? <span className="hidden text-sm text-chalk-mute md:inline">{c.description}</span> : null}</div></TD>
                  <TD className="tabular-nums">{formatBdt(c.basePrice)}</TD>
                  <TD className="hidden tabular-nums text-chalk-mute sm:table-cell">{c.order}</TD>
                  <TD><Badge variant={c.status === "active" ? "win" : "neutral"}>{c.status === "active" ? "Active" : "Inactive"}</Badge></TD>
                  {canEdit ? <TD className="text-right"><CategoryFormDialog category={c} /></TD> : null}
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
      <p className="mt-4 text-sm text-chalk-mute">Changing a category&apos;s base price never changes players who are already in an auction pool. It applies to players added afterwards.</p>
    </div>
  );
}
