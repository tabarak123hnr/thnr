import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from "firebase/firestore";
import { auth, db } from "../config/firebase";
import {
  type InventoryCondition,
  type InventoryItem,
  type InventoryItemInput,
  type InventoryStockType,
} from "../types/inventory";

const COLLECTION = "inventory";

function normalizeStockType(raw: unknown): InventoryStockType {
  const s = String(raw ?? "").trim();
  if (
    s === "permanent" ||
    s === "daily" ||
    s === "tangible" ||
    s === "non_tangible"
  ) {
    return s;
  }
  return "tangible";
}

function normalizeCondition(raw: unknown): InventoryCondition {
  const s = String(raw ?? "").trim();
  if (s === "good" || s === "fair" || s === "damaged" || s === "expired") {
    return s;
  }
  return "good";
}

function mapItem(id: string, data: Record<string, unknown>): InventoryItem {
  return {
    id,
    name: String(data.name ?? ""),
    sku: String(data.sku ?? ""),
    stockType: normalizeStockType(data.stockType),
    category: String(data.category ?? "Other"),
    quantity: Math.max(0, Number(data.quantity) || 0),
    unit: String(data.unit ?? "pcs"),
    minStockLevel: Math.max(0, Number(data.minStockLevel) || 0),
    unitCost: Math.max(0, Number(data.unitCost) || 0),
    location: String(data.location ?? ""),
    supplier: String(data.supplier ?? ""),
    condition: normalizeCondition(data.condition),
    purchaseDate: String(data.purchaseDate ?? ""),
    warrantyOrExpiryDate: String(data.warrantyOrExpiryDate ?? ""),
    licenseOrSerial: String(data.licenseOrSerial ?? ""),
    notes: String(data.notes ?? ""),
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
    createdBy: data.createdBy ? String(data.createdBy) : undefined,
  };
}

function sanitizePayload(input: InventoryItemInput) {
  const name = input.name.trim();
  if (!name) throw new Error("Item name is required.");

  const quantity = Math.max(0, Number(input.quantity) || 0);
  const minStockLevel = Math.max(0, Number(input.minStockLevel) || 0);
  const unitCost = Math.max(0, Number(input.unitCost) || 0);

  return {
    name,
    sku: (input.sku ?? "").trim(),
    stockType: normalizeStockType(input.stockType),
    category: (input.category ?? "Other").trim() || "Other",
    quantity,
    unit: (input.unit ?? "pcs").trim() || "pcs",
    minStockLevel,
    unitCost,
    location: (input.location ?? "").trim(),
    supplier: (input.supplier ?? "").trim(),
    condition: normalizeCondition(input.condition),
    purchaseDate: (input.purchaseDate ?? "").trim(),
    warrantyOrExpiryDate: (input.warrantyOrExpiryDate ?? "").trim(),
    licenseOrSerial: (input.licenseOrSerial ?? "").trim(),
    notes: (input.notes ?? "").trim(),
  };
}

export function subscribeInventory(
  onData: (rows: InventoryItem[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const q = query(collection(db, COLLECTION), orderBy("name", "asc"));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => mapItem(d.id, d.data() as Record<string, unknown>)));
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        console.error("Could not load inventory.", error);
      }
    },
  );
}

export async function fetchInventory(): Promise<InventoryItem[]> {
  const q = query(collection(db, COLLECTION), orderBy("name", "asc"));
  const snap = await getDocs(q);
  return snap.docs.map((d) => mapItem(d.id, d.data() as Record<string, unknown>));
}

export async function createInventoryItem(input: InventoryItemInput) {
  if (!auth.currentUser) {
    throw new Error("You must be signed in to add an inventory item.");
  }
  const payload = sanitizePayload(input);
  const ref = await addDoc(collection(db, COLLECTION), {
    ...payload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: auth.currentUser.uid,
  });
  return ref.id;
}

export async function updateInventoryItem(
  id: string,
  input: InventoryItemInput,
) {
  if (!auth.currentUser) {
    throw new Error("You must be signed in to update an inventory item.");
  }
  const payload = sanitizePayload(input);
  await updateDoc(doc(db, COLLECTION, id), {
    ...payload,
    updatedAt: serverTimestamp(),
  });
}

export async function adjustInventoryQuantity(id: string, quantity: number) {
  if (!auth.currentUser) {
    throw new Error("You must be signed in to adjust inventory stock.");
  }
  await updateDoc(doc(db, COLLECTION, id), {
    quantity: Math.max(0, Number(quantity) || 0),
    updatedAt: serverTimestamp(),
  });
}

export async function deleteInventoryItem(id: string) {
  if (!auth.currentUser) {
    throw new Error("You must be signed in to delete an inventory item.");
  }
  const activeStays = await getDocs(
    query(collection(db, "checkIns"), where("status", "==", "checked_in")),
  );
  const assignedToActiveStay = activeStays.docs.some((stay) => {
    const assignments = stay.data().inventoryAssignments;
    return (
      Array.isArray(assignments) &&
      assignments.some(
        (assignment) =>
          assignment &&
          typeof assignment === "object" &&
          (assignment as Record<string, unknown>).inventoryItemId === id,
      )
    );
  });
  if (assignedToActiveStay) {
    throw new Error("This item is assigned to an active guest stay and cannot be deleted.");
  }
  await deleteDoc(doc(db, COLLECTION, id));
}
