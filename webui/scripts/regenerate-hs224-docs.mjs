import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { buildBomWorkbook } from "../src/libs/bomExcel.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const docs = join(root, "docs/hs-224");

const parentId = "3e4332dc-55b6-59a5-aa5f-73f85a800146";

const cabinetBom = {
  id: parentId,
  sku: "IKE-C-001",
  name: "Cabinet",
  description: "Synthetic IKEA-inspired test SKU",
  metadata: {},
  composite_price: "149.00",
  unit_price: null,
  effective_unit_price: "149.00",
  archived_at: null,
  serial_aware: true,
  low_stock_threshold: 0,
  project_id: null,
  specification_pdf_urls: null,
  components: [
    row("cabinet_door_1", 2, "IKE-C-002", "Cabinet Door", "149.00", 5),
    row("shelf_module_2", 3, "IKE-C-009", "Shelf Module", "24.00", 0),
    row("cabinet_side_panel_3", 2, "IKE-P-017", "Cabinet Side Panel", "18.50", 0),
    row("cabinet_back_panel_4", 1, "IKE-P-018", "Cabinet Back Panel", "12.00", 0),
    row("cabinet_top_panel_5", 1, "IKE-P-019", "Cabinet Top Panel", "14.00", 0),
    row("cabinet_base_panel_6", 1, "IKE-P-020", "Cabinet Base Panel", "14.00", 0),
    row("cam_lock_7", 8, "IKE-P-007", "Cam Lock", "1.25", 0),
    row("wood_dowel_8", 12, "IKE-P-008", "Wood Dowel", "0.35", 0),
  ],
  parents: [],
};

function row(slot, qty, sku, name, price, componentCount) {
  const childId = `child-${slot}`;
  return {
    id: `cmp-${slot}`,
    parent_part_id: parentId,
    child_part_id: childId,
    slot,
    required_quantity: qty,
    child_part: {
      id: childId,
      sku,
      name,
      description: null,
      metadata: {},
      composite_price: componentCount > 0 ? price : "0.00",
      unit_price: componentCount > 0 ? null : price,
      effective_unit_price: price,
      archived_at: null,
      serial_aware: true,
      low_stock_threshold: 0,
      project_id: null,
      specification_pdf_urls: null,
      component_count: componentCount,
    },
  };
}

const workbook = await buildBomWorkbook(cabinetBom);
const buffer = await workbook.xlsx.writeBuffer();
writeFileSync(join(docs, "03-excel-workbook-sample.xlsx"), Buffer.from(buffer));
console.log("Wrote sample workbook to docs/hs-224/");