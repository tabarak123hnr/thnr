export type InventoryStockType =
  | "permanent"
  | "daily"
  | "tangible"
  | "non_tangible";

export type InventoryCondition = "good" | "fair" | "damaged" | "expired";

export interface InventoryItem {
  id: string;
  name: string;
  sku: string;
  stockType: InventoryStockType;
  category: string;
  quantity: number;
  unit: string;
  minStockLevel: number;
  unitCost: number;
  location: string;
  supplier: string;
  condition: InventoryCondition;
  purchaseDate: string;
  warrantyOrExpiryDate: string;
  licenseOrSerial: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy?: string;
}

export interface InventoryAssignment {
  inventoryItemId: string;
  name: string;
  unit: string;
  quantity: number;
}

export interface InventoryItemInput {
  name: string;
  sku?: string;
  stockType: InventoryStockType;
  category: string;
  quantity: number;
  unit: string;
  minStockLevel?: number;
  unitCost?: number;
  location?: string;
  supplier?: string;
  condition?: InventoryCondition;
  purchaseDate?: string;
  warrantyOrExpiryDate?: string;
  licenseOrSerial?: string;
  notes?: string;
}

export const INVENTORY_STOCK_TYPES: {
  value: InventoryStockType;
  label: string;
  labelUr: string;
  description: string;
}[] = [
  {
    value: "permanent",
    label: "Permanent",
    labelUr: "مستقل",
    description: "Fixed assets & long-term equipment (beds, ACs, kitchen gear)",
  },
  {
    value: "daily",
    label: "Daily",
    labelUr: "روزانہ",
    description: "Daily consumables & perishables (food supplies, toiletries, fuel)",
  },
  {
    value: "tangible",
    label: "Tangible",
    labelUr: "مادی",
    description: "Physical trackable stock (linens, towels, crockery, uniforms)",
  },
  {
    value: "non_tangible",
    label: "Non-Tangible",
    labelUr: "غیر مادی",
    description: "Licenses, software subscriptions, permits, digital services",
  },
];

export const INVENTORY_CONDITIONS: {
  value: InventoryCondition;
  label: string;
  labelUr: string;
}[] = [
  { value: "good", label: "Good", labelUr: "بہتر" },
  { value: "fair", label: "Fair", labelUr: "مناسب" },
  { value: "damaged", label: "Damaged", labelUr: "خراب" },
  { value: "expired", label: "Expired", labelUr: "زائد المیعاد" },
];

export const INVENTORY_CATEGORIES = [
  "Kitchen & Pantry",
  "Housekeeping & Linen",
  "Furniture & Fixtures",
  "Appliances & Electronics",
  "Maintenance & Tools",
  "Guest Amenities",
  "Software & Licenses",
  "Utilities & Services",
  "Other",
] as const;

export const INVENTORY_UNITS = [
  "pcs",
  "kg",
  "g",
  "liters",
  "packs",
  "boxes",
  "sets",
  "bottles",
  "licenses",
  "months",
] as const;
