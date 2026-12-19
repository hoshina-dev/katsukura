import ExcelJS from "exceljs";

import { bomExcelFilename, buildBomWorkbook } from "./bomExcel";
import type { PartComponent, PartDetail } from "./inventory";

function partDetail(overrides: Partial<PartDetail> & Pick<PartDetail, "sku" | "name">): PartDetail {
  return {
    id: "part-1",
    description: null,
    metadata: {},
    composite_price: "0.00",
    unit_price: null,
    effective_unit_price: "12.50",
    archived_at: null,
    serial_aware: false,
    low_stock_threshold: 0,
    project_id: null,
    specification_pdf_urls: null,
    components: [],
    parents: [],
    ...overrides,
  };
}

function component(
  slot: string,
  child: {
    id: string;
    sku: string;
    name: string;
    component_count?: number;
    effective_unit_price?: string;
  },
  quantity: number,
): PartComponent {
  return {
    id: `cmp-${slot}`,
    parent_part_id: "part-1",
    child_part_id: child.id,
    slot,
    required_quantity: quantity,
    child_part: {
      id: child.id,
      sku: child.sku,
      name: child.name,
      description: null,
      metadata: {},
      composite_price: "0.00",
      unit_price: null,
      effective_unit_price: child.effective_unit_price ?? "0.00",
      archived_at: null,
      serial_aware: false,
      low_stock_threshold: 0,
      project_id: null,
      specification_pdf_urls: null,
      component_count: child.component_count ?? 0,
    },
  };
}

function cellValue(sheet: ExcelJS.Worksheet, row: number, col: number) {
  const value = sheet.getCell(row, col).value;
  if (value && typeof value === "object" && "result" in value) {
    return value.result;
  }
  return value;
}

describe("bomExcelFilename", () => {
  it("sanitizes unsafe characters for download names", () => {
    expect(bomExcelFilename("IKE/C-001")).toBe("IKE_C-001-bom.xlsx");
    expect(bomExcelFilename("  foo//bar  ")).toBe("_foo_bar_-bom.xlsx");
    expect(bomExcelFilename("")).toBe("unit-bom.xlsx");
  });
});

describe("buildBomWorkbook", () => {
  it("writes a title block and priced metadata", async () => {
    const part = partDetail({
      sku: "ASM-1",
      name: "Main assembly",
      effective_unit_price: "99.00",
    });
    part.components = [component("A", { id: "c1", sku: "BOLT", name: "Bolt" }, 2)];

    const workbook = await buildBomWorkbook(part);
    const sheet = workbook.getWorksheet("BOM")!;

    expect(cellValue(sheet, 1, 1)).toBe("Bill of materials — Main assembly");
    expect(cellValue(sheet, 2, 1)).toBe("ASM-1");
    expect(cellValue(sheet, 4, 1)).toBe("Price type");
    expect(cellValue(sheet, 4, 2)).toBe("Composite price");
    expect(cellValue(sheet, 4, 4)).toBe("Effective unit price");
    expect(cellValue(sheet, 4, 5)).toBe("99.00");

    expect(cellValue(sheet, 8, 1)).toBe("#");
    expect(cellValue(sheet, 8, 5)).toBe("Kind");
    expect(cellValue(sheet, 8, 7)).toBe("Qty");
  });

  it("lists direct BOM lines sorted by slot with kind and totals", async () => {
    const bolt = { id: "bolt", sku: "BOLT-1", name: "Bolt", effective_unit_price: "1.00" };
    const nut = { id: "nut", sku: "NUT-1", name: "Nut" };
    const door = {
      id: "door",
      sku: "DOOR-1",
      name: "Door module",
      component_count: 3,
      effective_unit_price: "45.00",
    };

    const part = partDetail({ sku: "UNIT", name: "Unit" });
    part.components = [
      component("Z-frame", bolt, 1),
      component("alpha", nut, 3),
      component("cabinet_door_1", door, 2),
    ];

    const workbook = await buildBomWorkbook(part);
    const sheet = workbook.getWorksheet("BOM")!;

    expect([
      [cellValue(sheet, 9, 2), cellValue(sheet, 9, 3), cellValue(sheet, 9, 5), cellValue(sheet, 9, 7)],
      [cellValue(sheet, 10, 2), cellValue(sheet, 10, 3), cellValue(sheet, 10, 5), cellValue(sheet, 10, 7)],
      [cellValue(sheet, 11, 2), cellValue(sheet, 11, 3), cellValue(sheet, 11, 5), cellValue(sheet, 11, 7)],
    ]).toEqual([
      ["alpha", "NUT-1", "Part", 3],
      ["cabinet_door_1", "DOOR-1", "Assembly", 2],
      ["Z-frame", "BOLT-1", "Part", 1],
    ]);

    expect(cellValue(sheet, 12, 1)).toBe("Total quantity (direct slots)");
    expect(cellValue(sheet, 12, 7)).toBe(6);
  });

  it("falls back to child_part_id when child_part is missing", async () => {
    const part = partDetail({ sku: "UNIT", name: "Unit" });
    part.components = [
      {
        id: "cmp-1",
        parent_part_id: "part-1",
        child_part_id: "orphan-id",
        slot: "only",
        required_quantity: 5,
      },
    ];

    const workbook = await buildBomWorkbook(part);
    const sheet = workbook.getWorksheet("BOM")!;

    expect(cellValue(sheet, 9, 2)).toBe("only");
    expect(cellValue(sheet, 9, 3)).toBe("orphan-id");
    expect(cellValue(sheet, 9, 7)).toBe(5);
  });

  it("round-trips through xlsx buffer", async () => {
    const part = partDetail({ sku: "X", name: "Y" });
    part.components = [component("slot", { id: "c", sku: "S", name: "Part" }, 1)];

    const built = await buildBomWorkbook(part);
    const buffer = await built.xlsx.writeBuffer();

    const loaded = new ExcelJS.Workbook();
    await loaded.xlsx.load(buffer);
    const sheet = loaded.getWorksheet("BOM")!;

    expect(cellValue(sheet, 2, 1)).toBe("X");
    expect(cellValue(sheet, 9, 3)).toBe("S");
  });
});