import {
  Download,
  Eye,
  Minus,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { FancySelect, SelectField } from "../components/ui/FancySelect";
import { Modal } from "../components/ui/Modal";
import {
  EmptyState,
  Field,
  Input,
  PageHeader,
  StatCard,
  TextArea,
} from "../components/ui/Page";
import { Table, Td, Tr } from "../components/ui/Table";
import { useApp } from "../context/app-context";
import { useToast } from "../context/toast-context";
import { downloadCsv, toCsv } from "../lib/exportSpreadsheet";
import { formatRs } from "../lib/utils";
import {
  adjustInventoryQuantity,
  createInventoryItem,
  deleteInventoryItem,
  fetchInventory,
  subscribeInventory,
  updateInventoryItem,
} from "../services/inventory";
import {
  INVENTORY_CATEGORIES,
  INVENTORY_CONDITIONS,
  INVENTORY_STOCK_TYPES,
  INVENTORY_UNITS,
  type InventoryCondition,
  type InventoryItem,
  type InventoryStockType,
} from "../types/inventory";

type StockLevelFilter = "all" | "in_stock" | "low_stock" | "out_of_stock";

type InventoryForm = {
  name: string;
  sku: string;
  stockType: InventoryStockType;
  category: string;
  quantity: string;
  unit: string;
  minStockLevel: string;
  unitCost: string;
  location: string;
  supplier: string;
  condition: InventoryCondition;
  purchaseDate: string;
  warrantyOrExpiryDate: string;
  licenseOrSerial: string;
  notes: string;
};

const emptyForm = (defaultType: InventoryStockType = "permanent"): InventoryForm => ({
  name: "",
  sku: "",
  stockType: defaultType,
  category:
    defaultType === "non_tangible"
      ? "Software & Licenses"
      : defaultType === "daily"
        ? "Kitchen & Pantry"
        : defaultType === "tangible"
          ? "Housekeeping & Linen"
          : "Furniture & Fixtures",
  quantity: "1",
  unit: defaultType === "non_tangible" ? "licenses" : "pcs",
  minStockLevel: defaultType === "daily" ? "5" : "1",
  unitCost: "",
  location: defaultType === "non_tangible" ? "Cloud / Office" : "Main Store",
  supplier: "",
  condition: "good",
  purchaseDate: "",
  warrantyOrExpiryDate: "",
  licenseOrSerial: "",
  notes: "",
});

const typeTone: Record<InventoryStockType, "gold" | "info" | "success" | "purple"> = {
  permanent: "gold",
  daily: "info",
  tangible: "success",
  non_tangible: "purple",
};

const conditionTone: Record<
  InventoryCondition,
  "success" | "info" | "warning" | "danger"
> = {
  good: "success",
  fair: "info",
  damaged: "warning",
  expired: "danger",
};

function stockStatusOf(item: InventoryItem): Exclude<StockLevelFilter, "all"> {
  if (item.quantity <= 0) return "out_of_stock";
  if (item.minStockLevel > 0 && item.quantity <= item.minStockLevel) return "low_stock";
  return "in_stock";
}

function stockBadge(status: Exclude<StockLevelFilter, "all">) {
  if (status === "out_of_stock") {
    return { label: "Out of stock", tone: "danger" as const };
  }
  if (status === "low_stock") {
    return { label: "Low stock", tone: "warning" as const };
  }
  return { label: "In stock", tone: "success" as const };
}

function typeLabel(stockType: InventoryStockType, language: "en" | "ur") {
  const found = INVENTORY_STOCK_TYPES.find((s) => s.value === stockType);
  if (!found) return stockType;
  return language === "ur" ? found.labelUr : found.label;
}

function conditionLabel(cond: InventoryCondition, language: "en" | "ur") {
  const found = INVENTORY_CONDITIONS.find((c) => c.value === cond);
  if (!found) return cond;
  return language === "ur" ? found.labelUr : found.label;
}

function contextualLabels(stockType: InventoryStockType) {
  if (stockType === "non_tangible") {
    return {
      dateLabel: "Renewal / Expiry date",
      identifierLabel: "License key / Account ID",
      identifierPlaceholder: "e.g. LIC-2026-8841 or account email",
      locationLabel: "Assigned system / Dept",
      supplierLabel: "Provider / Vendor",
    };
  }
  if (stockType === "daily") {
    return {
      dateLabel: "Expiry / Best-before date",
      identifierLabel: "Batch / Lot number",
      identifierPlaceholder: "e.g. BATCH-DEC-14",
      locationLabel: "Storage location",
      supplierLabel: "Supplier / Market",
    };
  }
  if (stockType === "permanent") {
    return {
      dateLabel: "Warranty until",
      identifierLabel: "Serial / Asset tag",
      identifierPlaceholder: "e.g. SN-AC-1042",
      locationLabel: "Room / Area",
      supplierLabel: "Manufacturer / Vendor",
    };
  }
  return {
    dateLabel: "Warranty / Replacement date",
    identifierLabel: "Batch / SKU / Serial",
    identifierPlaceholder: "e.g. LINEN-SET-09",
    locationLabel: "Storage / Floor",
    supplierLabel: "Supplier",
  };
}

export function InventoryPage() {
  const { t, language } = useApp();
  const { success: toastSuccess, error: toastError } = useToast();

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [typeFilter, setTypeFilter] = useState<"all" | InventoryStockType>("all");
  const [stockFilter, setStockFilter] = useState<StockLevelFilter>("all");
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<InventoryForm>(() => emptyForm("permanent"));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [viewRow, setViewRow] = useState<InventoryItem | null>(null);
  const [deleteRow, setDeleteRow] = useState<InventoryItem | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);

  useEffect(() => {
    return subscribeInventory(setItems);
  }, []);

  const stats = useMemo(() => {
    const counts: Record<InventoryStockType, number> = {
      permanent: 0,
      daily: 0,
      tangible: 0,
      non_tangible: 0,
    };
    let totalValue = 0;
    let lowOrOut = 0;
    for (const item of items) {
      counts[item.stockType] = (counts[item.stockType] ?? 0) + 1;
      totalValue += item.quantity * item.unitCost;
      const st = stockStatusOf(item);
      if (st === "low_stock" || st === "out_of_stock") lowOrOut += 1;
    }
    return {
      totalItems: items.length,
      totalValue: Math.round(totalValue * 100) / 100,
      lowOrOut,
      counts,
    };
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter !== "all" && item.stockType !== typeFilter) return false;
      if (stockFilter !== "all" && stockStatusOf(item) !== stockFilter) return false;
      if (!q) return true;
      const hay = [
        item.name,
        item.sku,
        item.category,
        item.location,
        item.supplier,
        item.licenseOrSerial,
        item.notes,
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [items, typeFilter, stockFilter, search]);

  const typeOptions = useMemo(
    () =>
      INVENTORY_STOCK_TYPES.map((s) => ({
        value: s.value,
        label: language === "ur" ? s.labelUr : s.label,
        description: s.description,
      })),
    [language],
  );

  const categoryOptions = useMemo(
    () => INVENTORY_CATEGORIES.map((c) => ({ value: c, label: c })),
    [],
  );

  const unitOptions = useMemo(
    () => INVENTORY_UNITS.map((u) => ({ value: u, label: u })),
    [],
  );

  const conditionOptions = useMemo(
    () =>
      INVENTORY_CONDITIONS.map((c) => ({
        value: c.value,
        label: language === "ur" ? c.labelUr : c.label,
      })),
    [language],
  );

  const formLabels = contextualLabels(form.stockType);
  const previewValue =
    (Math.max(0, Number(form.quantity) || 0)) *
    (Math.max(0, Number(form.unitCost) || 0));

  async function onRefresh() {
    setRefreshing(true);
    try {
      const next = await fetchInventory();
      setItems(next);
      toastSuccess("Refreshed", "Inventory stocks updated.");
    } catch (err) {
      toastError(
        "Refresh failed",
        err instanceof Error ? err.message : "Could not reload inventory.",
      );
    } finally {
      setRefreshing(false);
    }
  }

  function openCreate() {
    const initialType: InventoryStockType =
      typeFilter === "all" ? "permanent" : typeFilter;
    setEditingId(null);
    setForm(emptyForm(initialType));
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(row: InventoryItem) {
    setEditingId(row.id);
    setForm({
      name: row.name,
      sku: row.sku,
      stockType: row.stockType,
      category: row.category || "Other",
      quantity: String(row.quantity),
      unit: row.unit || "pcs",
      minStockLevel: String(row.minStockLevel),
      unitCost: row.unitCost ? String(row.unitCost) : "",
      location: row.location,
      supplier: row.supplier,
      condition: row.condition,
      purchaseDate: row.purchaseDate,
      warrantyOrExpiryDate: row.warrantyOrExpiryDate,
      licenseOrSerial: row.licenseOrSerial,
      notes: row.notes,
    });
    setFormError(null);
    setFormOpen(true);
  }

  async function onSave() {
    setFormError(null);
    if (!form.name.trim()) {
      setFormError("Item name is required.");
      return;
    }
    const quantity = Number(form.quantity);
    const minStockLevel = Number(form.minStockLevel || 0);
    const unitCost = Number(form.unitCost || 0);

    if (!Number.isFinite(quantity) || quantity < 0) {
      setFormError("Quantity must be 0 or greater.");
      return;
    }
    if (!Number.isFinite(minStockLevel) || minStockLevel < 0) {
      setFormError("Minimum stock level must be 0 or greater.");
      return;
    }
    if (!Number.isFinite(unitCost) || unitCost < 0) {
      setFormError("Unit cost must be 0 or greater.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name,
        sku: form.sku,
        stockType: form.stockType,
        category: form.category,
        quantity,
        unit: form.unit,
        minStockLevel,
        unitCost,
        location: form.location,
        supplier: form.supplier,
        condition: form.condition,
        purchaseDate: form.purchaseDate,
        warrantyOrExpiryDate: form.warrantyOrExpiryDate,
        licenseOrSerial: form.licenseOrSerial,
        notes: form.notes,
      };
      if (editingId) {
        await updateInventoryItem(editingId, payload);
        toastSuccess("Stock updated", form.name.trim());
      } else {
        await createInventoryItem(payload);
        toastSuccess("Stock added", form.name.trim());
      }
      setFormOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not save stock item.";
      setFormError(msg);
      toastError("Save failed", msg);
    } finally {
      setSaving(false);
    }
  }

  async function onQuickAdjust(row: InventoryItem, delta: number) {
    const nextQty = Math.max(0, row.quantity + delta);
    if (nextQty === row.quantity) return;
    setActingId(row.id);
    try {
      await adjustInventoryQuantity(row.id, nextQty);
    } catch (err) {
      toastError(
        "Update failed",
        err instanceof Error ? err.message : "Could not adjust stock quantity.",
      );
    } finally {
      setActingId(null);
    }
  }

  async function onConfirmDelete() {
    if (!deleteRow) return;
    setActingId(deleteRow.id);
    try {
      await deleteInventoryItem(deleteRow.id);
      toastSuccess("Deleted", `${deleteRow.name} removed from inventory.`);
      if (viewRow?.id === deleteRow.id) setViewRow(null);
      setDeleteRow(null);
    } catch (err) {
      toastError(
        "Delete failed",
        err instanceof Error ? err.message : "Could not delete stock item.",
      );
    } finally {
      setActingId(null);
    }
  }

  function onExportCsv() {
    if (!filtered.length) {
      toastError("Nothing to export", "No inventory items match this filter.");
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsv(
      `tabarak-inventory-${stamp}.csv`,
      toCsv(filtered, [
        { header: "Name", value: (r) => r.name },
        { header: "SKU", value: (r) => r.sku },
        { header: "Type", value: (r) => typeLabel(r.stockType, "en") },
        { header: "Category", value: (r) => r.category },
        { header: "Quantity", value: (r) => r.quantity },
        { header: "Unit", value: (r) => r.unit },
        { header: "Min Stock", value: (r) => r.minStockLevel },
        { header: "Unit Cost", value: (r) => r.unitCost },
        { header: "Total Value", value: (r) => r.quantity * r.unitCost },
        { header: "Location", value: (r) => r.location },
        { header: "Supplier", value: (r) => r.supplier },
        { header: "Condition", value: (r) => r.condition },
        { header: "Serial / License", value: (r) => r.licenseOrSerial },
        { header: "Purchase Date", value: (r) => r.purchaseDate },
        { header: "Warranty / Expiry", value: (r) => r.warrantyOrExpiryDate },
      ]),
    );
    toastSuccess("Exported", "Inventory CSV downloaded.");
  }

  return (
    <div>
      <PageHeader
        title={t.pages.inventoryTitle}
        subtitle={t.pages.inventorySub}
        actions={
          <>
            <Button
              variant="secondary"
              className="w-full sm:w-auto"
              icon={
                <RefreshCw
                  className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
                />
              }
              disabled={refreshing}
              onClick={() => void onRefresh()}
            >
              {refreshing ? "Refreshing…" : "Refresh"}
            </Button>
            <Button
              variant="secondary"
              className="w-full sm:w-auto"
              icon={<Download className="h-4 w-4" />}
              onClick={onExportCsv}
            >
              {t.common.export}
            </Button>
            <Button
              variant="gold"
              className="w-full sm:w-auto"
              icon={<Plus className="h-4 w-4" />}
              onClick={openCreate}
            >
              Add stock
            </Button>
          </>
        }
      />

      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total stock items"
          value={String(stats.totalItems)}
          hint={`${stats.counts.permanent} permanent · ${stats.counts.daily} daily`}
        />
        <StatCard
          label="Total stock value"
          value={formatRs(stats.totalValue, t.common.rs)}
          hint={`${stats.counts.tangible} tangible · ${stats.counts.non_tangible} non-tangible`}
        />
        <StatCard
          label="Low / out of stock"
          value={String(stats.lowOrOut)}
          alert={stats.lowOrOut || undefined}
          hint="Items at or below minimum level"
        />
        <StatCard
          label="Filtered results"
          value={String(filtered.length)}
          hint={
            typeFilter === "all"
              ? "Across all 4 inventory types"
              : `${typeLabel(typeFilter, language)} stock only`
          }
        />
      </div>

      {/* Stock type tabs */}
      <div className="mb-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={typeFilter === "all" ? "gold" : "secondary"}
          onClick={() => setTypeFilter("all")}
        >
          All ({stats.totalItems})
        </Button>
        {INVENTORY_STOCK_TYPES.map((st) => (
          <Button
            key={st.value}
            size="sm"
            variant={typeFilter === st.value ? "gold" : "secondary"}
            onClick={() => setTypeFilter(st.value)}
          >
            {language === "ur" ? st.labelUr : st.label} ({stats.counts[st.value]})
          </Button>
        ))}
      </div>

      {/* Search & stock status filter */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-md">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, SKU, category, location, supplier…"
            className="h-10 w-full rounded-xl border border-app bg-elevated ps-9 pe-9 text-sm text-app outline-none ring-accent focus:ring-2"
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute end-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-muted hover:text-app"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              ["all", "All levels"],
              ["in_stock", "In stock"],
              ["low_stock", "Low stock"],
              ["out_of_stock", "Out of stock"],
            ] as const
          ).map(([val, lbl]) => (
            <Button
              key={val}
              size="sm"
              variant={stockFilter === val ? "primary" : "secondary"}
              onClick={() => setStockFilter(val)}
            >
              {lbl}
            </Button>
          ))}
        </div>
      </div>

      <Card>
        {filtered.length === 0 ? (
          <EmptyState message="No inventory items yet. Click Add stock to add permanent, daily, tangible, or non-tangible stock." />
        ) : (
          <Table
            headers={[
              "Item",
              "Stock type",
              "Qty / Level",
              "Cost & Value",
              "Location / Supplier",
              "Condition",
              t.common.actions,
            ]}
            colWidths={["20%", "12%", "16%", "14%", "16%", "10%", "12%"]}
          >
            {filtered.map((item) => {
              const st = stockStatusOf(item);
              const sb = stockBadge(st);
              const totalVal = Math.round(item.quantity * item.unitCost * 100) / 100;
              return (
                <Tr key={item.id}>
                  <Td>
                    <div className="font-semibold">{item.name}</div>
                    <div className="text-xs text-muted">
                      {item.category}
                      {item.sku ? ` · ${item.sku}` : ""}
                    </div>
                  </Td>
                  <Td>
                    <Badge tone={typeTone[item.stockType]}>
                      {typeLabel(item.stockType, language)}
                    </Badge>
                  </Td>
                  <Td>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={actingId === item.id || item.quantity <= 0}
                        onClick={() => void onQuickAdjust(item, -1)}
                        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-app bg-elevated text-muted hover:text-app disabled:cursor-not-allowed disabled:opacity-40"
                        title="Decrease by 1"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="min-w-[3.5rem] text-center font-semibold">
                        {item.quantity} {item.unit}
                      </span>
                      <button
                        type="button"
                        disabled={actingId === item.id}
                        onClick={() => void onQuickAdjust(item, 1)}
                        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-app bg-elevated text-muted hover:text-app disabled:cursor-not-allowed disabled:opacity-40"
                        title="Increase by 1"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <Badge tone={sb.tone}>{sb.label}</Badge>
                      {item.minStockLevel > 0 ? (
                        <span className="text-[11px] text-muted">
                          Min {item.minStockLevel}
                        </span>
                      ) : null}
                    </div>
                  </Td>
                  <Td>
                    <div className="font-semibold">
                      {formatRs(totalVal, t.common.rs)}
                    </div>
                    <div className="text-xs text-muted">
                      {formatRs(item.unitCost, t.common.rs)} / {item.unit}
                    </div>
                  </Td>
                  <Td>
                    <div className="text-sm">{item.location || "—"}</div>
                    <div className="text-xs text-muted">
                      {item.supplier || item.licenseOrSerial || "—"}
                    </div>
                  </Td>
                  <Td>
                    <Badge tone={conditionTone[item.condition]}>
                      {conditionLabel(item.condition, language)}
                    </Badge>
                    {item.warrantyOrExpiryDate ? (
                      <div className="mt-1 text-[11px] text-muted">
                        {item.warrantyOrExpiryDate}
                      </div>
                    ) : null}
                  </Td>
                  <Td className="whitespace-nowrap">
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="!px-2"
                        title="View details"
                        onClick={() => setViewRow(item)}
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="!px-2"
                        title="Edit"
                        onClick={() => openEdit(item)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="!px-2 text-[var(--danger)]"
                        title="Delete"
                        onClick={() => setDeleteRow(item)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </Td>
                </Tr>
              );
            })}
          </Table>
        )}
      </Card>

      {/* Add / Edit Stock Modal */}
      <Modal
        open={formOpen}
        onClose={() => !saving && setFormOpen(false)}
        title={editingId ? "Edit inventory stock" : "Add inventory stock"}
        subtitle="Track permanent, daily, tangible, and non-tangible stock with relevant details."
        wide
        footer={
          <>
            <Button
              variant="secondary"
              disabled={saving}
              onClick={() => setFormOpen(false)}
            >
              {t.common.cancel}
            </Button>
            <Button
              variant="gold"
              icon={<Package className="h-4 w-4" />}
              disabled={saving}
              onClick={() => void onSave()}
            >
              {saving ? "Saving…" : editingId ? "Save changes" : "Add stock"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {formError ? (
            <div className="rounded-xl border border-[var(--danger)] bg-red-500/10 px-3 py-2 text-xs font-semibold text-[var(--danger)]">
              {formError}
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Item / Asset Name *">
              <Input
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Split AC 1.5 Ton, Cooking Oil, Bath Towels, POS License"
              />
            </Field>
            <SelectField label="Inventory Type *">
              <FancySelect
                value={form.stockType}
                onChange={(v) =>
                  setForm((p) => ({
                    ...p,
                    stockType: v as InventoryStockType,
                    unit:
                      v === "non_tangible" && p.unit === "pcs"
                        ? "licenses"
                        : v !== "non_tangible" && p.unit === "licenses"
                          ? "pcs"
                          : p.unit,
                  }))
                }
                options={typeOptions}
              />
            </SelectField>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <SelectField label="Category">
              <FancySelect
                value={form.category}
                onChange={(v) => setForm((p) => ({ ...p, category: v }))}
                options={categoryOptions}
              />
            </SelectField>
            <Field label="SKU / Code (optional)">
              <Input
                value={form.sku}
                onChange={(e) => setForm((p) => ({ ...p, sku: e.target.value }))}
                placeholder="e.g. INV-001"
              />
            </Field>
            <SelectField label="Condition / Status">
              <FancySelect
                value={form.condition}
                onChange={(v) =>
                  setForm((p) => ({ ...p, condition: v as InventoryCondition }))
                }
                options={conditionOptions}
              />
            </SelectField>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Quantity *">
              <Input
                type="number"
                min="0"
                step="any"
                value={form.quantity}
                onChange={(e) =>
                  setForm((p) => ({ ...p, quantity: e.target.value }))
                }
              />
            </Field>
            <SelectField label="Unit">
              <FancySelect
                value={form.unit}
                onChange={(v) => setForm((p) => ({ ...p, unit: v }))}
                options={unitOptions}
              />
            </SelectField>
            <Field label="Min stock alert">
              <Input
                type="number"
                min="0"
                step="any"
                value={form.minStockLevel}
                onChange={(e) =>
                  setForm((p) => ({ ...p, minStockLevel: e.target.value }))
                }
              />
            </Field>
            <Field label={`Unit cost (${t.common.rs})`}>
              <Input
                type="number"
                min="0"
                step="any"
                value={form.unitCost}
                onChange={(e) =>
                  setForm((p) => ({ ...p, unitCost: e.target.value }))
                }
                placeholder="0"
              />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={formLabels.locationLabel}>
              <Input
                value={form.location}
                onChange={(e) =>
                  setForm((p) => ({ ...p, location: e.target.value }))
                }
                placeholder="e.g. Main Store, Kitchen, Room 102"
              />
            </Field>
            <Field label={formLabels.supplierLabel}>
              <Input
                value={form.supplier}
                onChange={(e) =>
                  setForm((p) => ({ ...p, supplier: e.target.value }))
                }
                placeholder="Vendor or provider name"
              />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={formLabels.identifierLabel}>
              <Input
                value={form.licenseOrSerial}
                onChange={(e) =>
                  setForm((p) => ({ ...p, licenseOrSerial: e.target.value }))
                }
                placeholder={formLabels.identifierPlaceholder}
              />
            </Field>
            <Field label="Purchase / Start date">
              <Input
                type="date"
                value={form.purchaseDate}
                onChange={(e) =>
                  setForm((p) => ({ ...p, purchaseDate: e.target.value }))
                }
              />
            </Field>
            <Field label={formLabels.dateLabel}>
              <Input
                type="date"
                value={form.warrantyOrExpiryDate}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    warrantyOrExpiryDate: e.target.value,
                  }))
                }
              />
            </Field>
          </div>

          <Field label={t.common.notes}>
            <TextArea
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Maintenance schedule, vendor phone, renewal terms, etc."
            />
          </Field>

          <div className="flex items-center justify-between rounded-xl border border-app bg-app px-4 py-2.5 text-sm">
            <span className="text-muted">Estimated total stock value</span>
            <strong className="text-base">
              {formatRs(Math.round(previewValue * 100) / 100, t.common.rs)}
            </strong>
          </div>
        </div>
      </Modal>

      {/* View Item Modal */}
      <Modal
        open={Boolean(viewRow)}
        onClose={() => setViewRow(null)}
        title={viewRow?.name ?? "Stock item"}
        subtitle={
          viewRow
            ? `${typeLabel(viewRow.stockType, language)} · ${viewRow.category}`
            : undefined
        }
        footer={
          viewRow ? (
            <>
              <Button variant="secondary" onClick={() => setViewRow(null)}>
                Close
              </Button>
              <Button
                variant="gold"
                icon={<Pencil className="h-4 w-4" />}
                onClick={() => {
                  const target = viewRow;
                  setViewRow(null);
                  openEdit(target);
                }}
              >
                {t.common.edit}
              </Button>
            </>
          ) : null
        }
      >
        {viewRow ? (
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap gap-2">
              <Badge tone={typeTone[viewRow.stockType]}>
                {typeLabel(viewRow.stockType, language)}
              </Badge>
              <Badge tone={conditionTone[viewRow.condition]}>
                {conditionLabel(viewRow.condition, language)}
              </Badge>
              <Badge tone={stockBadge(stockStatusOf(viewRow)).tone}>
                {stockBadge(stockStatusOf(viewRow)).label}
              </Badge>
            </div>
            <div className="grid gap-3 rounded-xl border border-app bg-app p-3 sm:grid-cols-2">
              <div>
                <span className="text-xs text-muted">Quantity</span>
                <p className="font-semibold">
                  {viewRow.quantity} {viewRow.unit} (Min {viewRow.minStockLevel})
                </p>
              </div>
              <div>
                <span className="text-xs text-muted">Unit cost / Total value</span>
                <p className="font-semibold">
                  {formatRs(viewRow.unitCost, t.common.rs)} · Total{" "}
                  {formatRs(
                    Math.round(viewRow.quantity * viewRow.unitCost * 100) / 100,
                    t.common.rs,
                  )}
                </p>
              </div>
              <div>
                <span className="text-xs text-muted">SKU / Code</span>
                <p className="font-medium">{viewRow.sku || "—"}</p>
              </div>
              <div>
                <span className="text-xs text-muted">
                  {contextualLabels(viewRow.stockType).identifierLabel}
                </span>
                <p className="font-medium">{viewRow.licenseOrSerial || "—"}</p>
              </div>
              <div>
                <span className="text-xs text-muted">
                  {contextualLabels(viewRow.stockType).locationLabel}
                </span>
                <p className="font-medium">{viewRow.location || "—"}</p>
              </div>
              <div>
                <span className="text-xs text-muted">
                  {contextualLabels(viewRow.stockType).supplierLabel}
                </span>
                <p className="font-medium">{viewRow.supplier || "—"}</p>
              </div>
              <div>
                <span className="text-xs text-muted">Purchase / Start date</span>
                <p className="font-medium">{viewRow.purchaseDate || "—"}</p>
              </div>
              <div>
                <span className="text-xs text-muted">
                  {contextualLabels(viewRow.stockType).dateLabel}
                </span>
                <p className="font-medium">
                  {viewRow.warrantyOrExpiryDate || "—"}
                </p>
              </div>
            </div>
            {viewRow.notes ? (
              <div className="rounded-xl border border-app bg-app p-3">
                <span className="text-xs text-muted">{t.common.notes}</span>
                <p className="mt-1 whitespace-pre-wrap">{viewRow.notes}</p>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteRow)}
        onClose={() => !actingId && setDeleteRow(null)}
        title="Delete inventory stock"
        subtitle="This action cannot be undone."
        footer={
          <>
            <Button
              variant="secondary"
              disabled={Boolean(actingId)}
              onClick={() => setDeleteRow(null)}
            >
              {t.common.cancel}
            </Button>
            <Button
              variant="danger"
              icon={<Trash2 className="h-4 w-4" />}
              disabled={Boolean(actingId)}
              onClick={() => void onConfirmDelete()}
            >
              {actingId ? "Deleting…" : t.common.delete}
            </Button>
          </>
        }
      >
        {deleteRow ? (
          <p className="text-sm">
            Remove <strong>{deleteRow.name}</strong> ({deleteRow.quantity}{" "}
            {deleteRow.unit} · {typeLabel(deleteRow.stockType, language)}) from
            inventory?
          </p>
        ) : null}
      </Modal>
    </div>
  );
}
