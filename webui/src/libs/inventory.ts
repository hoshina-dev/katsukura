// Shared Katsukura REST types and helpers (safe to import from client components)

// Metadata keys and types are defined by the API's schema
// (GET /metadata/schema); the UI only reads image_urls itself
export type Metadata = Record<string, unknown> & {
  image_urls?: string[] | null;
};

// Decimal string from the API, e.g. "12.50"
export type Money = string;

export type Part = {
  id: string;
  sku: string;
  name: string;
  description: string | null;
  metadata: Metadata;
  // Resolved from the BOM for assemblies; stored on leaf parts (default "0.00")
  composite_price: Money;
  // Optional override; null means effective_unit_price follows composite_price
  unit_price: Money | null;
  effective_unit_price: Money;
  archived_at: string | null;
  serial_aware: boolean;
  // Available stock at or below which the unit warns; 0 warns only when nothing
  // is free
  low_stock_threshold: number;
  // Null is the General group
  project_id: string | null;
  // Public URLs of uploaded specification PDFs (at most 10)
  specification_pdf_urls: string[] | null;
  // Filled on part lists and details
  stock?: Stock;
  component_count?: number;
};

// Counts of a SKU's items
export type Stock = {
  total: number;
  // Installed in another item
  in_use: number;
  // Not installed anywhere
  available: number;
};

export type PartComponent = {
  id: string;
  parent_part_id: string;
  child_part_id: string;
  slot: string;
  required_quantity: number;
  child_part?: Part;
  parent_part?: Part;
};

export type PartDetail = Part & {
  components: PartComponent[];
  // BOM rows of other units that use this one, with parent_part loaded
  parents: PartComponent[];
};

export type BomUnit = Pick<Part, "id" | "sku" | "name" | "archived_at">;

export type BomSlot = Omit<PartComponent, "child_part" | "parent_part">;

export type BomGraph = {
  units: BomUnit[];
  slots: BomSlot[];
};

export type Item = {
  id: string;
  part_id: string;
  serial_number: string | null;
  project_id: string | null;
  metadata: Metadata;
  archived_at: string | null;
  part?: Part;
  // Where the item is installed, with parent_item loaded; absent when free
  parent?: Installation;
};

export type Installation = {
  id: string;
  parent_item_id: string;
  component_item_id: string;
  part_component_id: string;
  position: string | null;
  installed_at: string;
  removed_at: string | null;
  component_item?: Item;
  parent_item?: Item;
};

export type ItemDetail = Item & {
  components: Installation[];
  // Removed installations, newest first
  history: Installation[];
};

export type Project = {
  id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  // Active parts and items
  part_count: number;
  item_count: number;
};

export type ProjectList = {
  data: Project[];
  general: Pick<Project, "part_count" | "item_count">;
};

// Catalog filter value for parts without a project
export const GENERAL_PROJECT = "none";

export const UNITS_HREF = "/units";

// New unit form, with the catalog's project filter filled in
export function newUnitHref(filters?: CatalogFilters) {
  const project = filters?.project;
  return project && project !== GENERAL_PROJECT
    ? `${UNITS_HREF}/new?project=${encodeURIComponent(project)}`
    : `${UNITS_HREF}/new`;
}

export function projectHref(projectId: string) {
  return `${UNITS_HREF}?project=${encodeURIComponent(projectId)}`;
}

export type List<T> = {
  data: T[];
  total: number;
  limit: number;
  offset: number;
};

// Catalog

export const CATALOG_PAGE_SIZE = 12;
// Rows fetched per step by the scrolling list view
export const LIST_PAGE_SIZE = 25;
export const ITEMS_PAGE_SIZE = 20;
export const ITEMS_PAGE_PARAM = "items_page";
export const ITEMS_SEARCH_PARAM = "items_q";

export type CatalogView = "grid" | "table";
export const catalogSortDefaults = {
  default: "desc",
  name: "asc",
  price: "asc",
  amount: "desc",
  in_use: "desc",
  available: "desc",
  utilisation: "desc",
  slots: "desc",
  editing: "asc",
} as const;

export type CatalogSort = keyof typeof catalogSortDefaults;
export type CatalogOrder = "asc" | "desc";
export const catalogFilterKeys = [
  "project",
  "unit_type",
  "bom_editing",
  "stock",
  "tracking",
  "category",
  "manufacturer",
  "country_of_origin",
  "temperature_stage",
] as const;
export type CatalogFilter = (typeof catalogFilterKeys)[number];
export type CatalogFilters = Partial<Record<CatalogFilter, string>>;
export type CatalogFacets = Record<
  Exclude<CatalogFilter, "project" | "unit_type" | "bom_editing" | "stock" | "tracking">,
  string[]
>;

export type CatalogQuery = {
  search: string;
  sort: CatalogSort;
  order?: CatalogOrder;
  filters?: CatalogFilters;
  page: number;
};

export type CatalogEntry = {
  id: string;
  sku: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  stock: Stock;
  // The unit's own low stock level, 0 when unset
  lowStockThreshold: number;
  componentCount: number;
  effectiveUnitPrice: Money;
  hasUnitPriceOverride: boolean;
};

export type SearchParams = Record<string, string | string[] | undefined>;

function param(params: SearchParams, key: string) {
  const value = params[key];
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export function textParam(params: SearchParams, key: string) {
  return param(params, key).trim();
}

export function pageParam(params: SearchParams, key: string) {
  const page = Number.parseInt(param(params, key), 10);
  return Number.isFinite(page) && page > 0 ? page : 1;
}

export function parseCatalogQuery(
  params: SearchParams,
  defaultSort: CatalogSort = "default",
): CatalogQuery {
  const sort = param(params, "sort");
  const order = param(params, "order");
  const page = pageParam(params, "page");
  const query: CatalogQuery = {
    search: textParam(params, "q"),
    sort: Object.hasOwn(catalogSortDefaults, sort) ? sort as CatalogSort : defaultSort,
    page: page <= Math.floor(Number.MAX_SAFE_INTEGER / LIST_PAGE_SIZE) ? page : 1,
  };
  if (order === "asc" || order === "desc") query.order = order;
  const filters: CatalogFilters = {};
  for (const key of catalogFilterKeys) {
    const value = textParam(params, key);
    if (key === "unit_type" && value !== "assembly" && value !== "part") continue;
    if (key === "bom_editing" && value !== "editable" && value !== "locked") continue;
    if (value) filters[key] = value;
  }
  if (Object.keys(filters).length > 0) query.filters = filters;
  return query;
}

export function parseBomCatalogQuery(params: SearchParams): CatalogQuery {
  const query = parseCatalogQuery(params, "name");
  const allUnits = textParam(params, "unit_type") === "all" || textParam(params, "view") === "all";
  if (!query.filters?.unit_type && !allUnits) {
    query.filters = { ...query.filters, unit_type: "assembly" };
  }
  return query;
}

export function parseCatalogView(params: SearchParams): CatalogView {
  return param(params, "view") === "grid" ? "grid" : "table";
}

// Part image uploads; the server action checks these again
export const MAX_IMAGE_BYTES = 1024 * 1024;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_PDF_BYTES = 10 * 1024 * 1024;
export const MAX_SPECIFICATION_PDFS = 10;

export function imageUrls(metadata: Metadata) {
  return (metadata.image_urls ?? []).filter(
    (url) => typeof url === "string" && url,
  );
}

export function skuHref(sku: string) {
  return `/units/${encodeURIComponent(sku)}`;
}

export function bomHref(partId: string) {
  return `/bom/${encodeURIComponent(partId)}`;
}

export function itemHref(sku: string, itemId: string) {
  return `${skuHref(sku)}/items/${itemId}`;
}

export function serialLabel(item?: { serial_number: string | null }) {
  return item?.serial_number ?? "Unserialized";
}

// Whole number of at least 1, e.g. a quantity typed into a NumberInput
// Same "RF-SN-" plus 12 digits format as the API's newSerialNumber, so a
// suggested serial looks like one the API would have generated
export function generateSerialNumber() {
  const digits = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) =>
    String(b % 10),
  );
  digits[0] = String((Number(digits[0]) % 9) + 1);
  return `RF-SN-${digits.join("")}`;
}

export function isPositiveInt(value: unknown) {
  return Number.isInteger(Number(value)) && Number(value) >= 1;
}

// Warn when available stock (items not installed in another item) is at or below
// the unit's own threshold. 0 is the starting level and still warns once the last
// free item is gone.
export function isLowStock(stock: Stock, threshold: number) {
  return stock.available <= threshold;
}

// Only meaningful when isLowStock is true: nothing left is "Out of stock",
// while some free items remain but are at or below the level.
export function lowStockLabel(stock: Stock, threshold: number) {
  return stock.available === 0 ? "Out of stock" : "Running low";
}

export function itemsLabel(count: number) {
  return `${count} ${count === 1 ? "item" : "items"}`;
}

// Default slot name for a new BOM row, e.g. "Door Handle" -> "door_handle"
export function slotName(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}
