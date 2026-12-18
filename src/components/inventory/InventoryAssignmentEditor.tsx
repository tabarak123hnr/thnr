import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { FancySelect } from "../ui/FancySelect";
import { Input } from "../ui/Page";
import type { InventoryAssignment, InventoryItem } from "../../types/inventory";

export function InventoryAssignmentEditor({
  items,
  assignments,
  onChange,
  disabled = false,
}: {
  items: InventoryItem[];
  assignments: InventoryAssignment[];
  onChange: (assignments: InventoryAssignment[]) => void;
  disabled?: boolean;
}) {
  const [selectedItemId, setSelectedItemId] = useState("");
  const [quantityDrafts, setQuantityDrafts] = useState<Record<string, string>>({});
  const assignableItems = items.filter(
    (item) => !assignments.some((assignment) => assignment.inventoryItemId === item.id),
  );
  const options = assignableItems.map((item) => ({
    value: item.id,
    label: `${item.name} · ${item.quantity} ${item.unit} on hand`,
  }));

  function addItem() {
    const item = assignableItems.find(({ id }) => id === selectedItemId);
    if (!item) return;
    onChange([
      ...assignments,
      {
        inventoryItemId: item.id,
        name: item.name,
        unit: item.unit,
        quantity: 1,
      },
    ]);
    setSelectedItemId("");
  }

  return (
    <Card className="!p-4">
      <div className="mb-3">
        <p className="text-sm font-bold">Stay inventory</p>
        <p className="mt-1 text-xs text-muted">
          {disabled
            ? "These assigned quantities were deducted when the guest checked out."
            : "Stock is not reserved during the stay. Assigned quantities are deducted at checkout; shortages appear on Inventory."}
        </p>
      </div>

      {assignments.length ? (
        <div className="mb-3 space-y-2">
          {assignments.map((assignment) => (
            <div
              key={assignment.inventoryItemId}
              className="grid gap-2 rounded-xl border border-app bg-app p-2 sm:grid-cols-[minmax(0,1fr)_8rem_auto] sm:items-center"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{assignment.name}</p>
                <p className="text-xs text-muted">{assignment.unit}</p>
              </div>
              <Input
                type="number"
                min={0.01}
                step="any"
                aria-label={`Quantity of ${assignment.name}`}
                value={
                  quantityDrafts[assignment.inventoryItemId] ??
                  String(assignment.quantity)
                }
                disabled={disabled}
                onChange={(event) => {
                  const raw = event.target.value;
                  setQuantityDrafts((current) => ({
                    ...current,
                    [assignment.inventoryItemId]: raw,
                  }));
                  const quantity = Number(raw);
                  onChange(
                    assignments.map((current) =>
                      current.inventoryItemId === assignment.inventoryItemId
                        ? { ...current, quantity: raw.trim() ? quantity : 0 }
                        : current,
                    ),
                  );
                }}
              />
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label={`Remove ${assignment.name}`}
                disabled={disabled}
                onClick={() => {
                  setQuantityDrafts((current) => {
                    const next = { ...current };
                    delete next[assignment.inventoryItemId];
                    return next;
                  });
                  onChange(
                    assignments.filter(
                      (current) =>
                        current.inventoryItemId !== assignment.inventoryItemId,
                    ),
                  );
                }}
              >
                <Trash2 aria-hidden="true" className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <p className="mb-3 rounded-xl bg-app px-3 py-2 text-sm text-muted">
          No inventory assigned to this stay.
        </p>
      )}

      {!disabled ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <FancySelect
            value={selectedItemId}
            onChange={setSelectedItemId}
            placeholder={
              !items.length
                ? "No inventory available"
                : assignableItems.length
                  ? "Select inventory item"
                  : "All inventory items assigned"
            }
            options={options}
            disabled={!assignableItems.length}
          />
          <Button
            type="button"
            variant="secondary"
            icon={<Plus aria-hidden="true" className="h-4 w-4" />}
            disabled={!selectedItemId}
            onClick={addItem}
            className="shrink-0"
          >
            Add item
          </Button>
        </div>
      ) : null}
    </Card>
  );
}
