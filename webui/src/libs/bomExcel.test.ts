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
  child: { id: string; sku: string; name: string },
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
      effective_unit_price: "0.00",
      archived_at: null,
      serial_aware: false,
      low_stock_threshold: 0,
      project_id: null,
      specification_pdf_urls: null,
    },
  };
}

function cellValue(sheet: ExcelJS.Worksheet, row: number, col: number) {
  return sheet.getCell(row, col).value;
}

describe("bomExcelFilename", () => {
  it("sanitizes unsafe characters for download names", () => {
    expect(bomExcelFilename("IKE/C-001")).toBe("IKE_C-001-bom.xlsx");
    expect(bomExcelFilename("  foo//bar  ")).toBe("_foo_bar_-bom.xlsx");
    expect(bomExcelFilename("")).toBe("unit-bom.xlsx");
  });
});

describe("buildBomWorkbook", () => {
  it("writes part metadata and table headers", async () => {
    const part = partDetail({ sku: "ASM-1", name: "Main assembly", effective_unit_price: "99.00" });
    part.components = [component("A", { id: "c1", sku: "BOLT", name: "Bolt" }, 2)];

    const workbook = await buildBomWorkbook(part);
    const sheet = workbook.getWorksheet("BOM")!;

    expect(cellValue(sheet, 1, 1)).toBe("SKU");
    expect(cellValue(sheet, 1, 2)).toBe("ASM-1");
    expect(cellValue(sheet, 2, 1)).toBe("Name");
    expect(cellValue(sheet, 2, 2)).toBe("Main assembly");
    expect(cellValue(sheet, 3, 1)).toBe("Price");
    expect(cellValue(sheet, 3, 2)).toBe("99.00");

    expect(cellValue(sheet, 5, 1)).toBe("Slot");
    expect(cellValue(sheet, 5, 2)).toBe("Component SKU");
    expect(cellValue(sheet, 5, 3)).toBe("Component name");
    expect(cellValue(sheet, 5, 4)).toBe("Quantity");
  });

  it("lists direct BOM lines sorted by slot", async () => {
    const bolt = { id: "bolt", sku: "BOLT-1", name: "Bolt" };
    const nut = { id: "nut", sku: "NUT-1", name: "Nut" };
    const washer = { id: "wash", sku: "WASH-1", name: "Washer" };

    const part = partDetail({ sku: "UNIT", name: "Unit" });
    part.components = [
      component("Z-frame", bolt, 1),
      component("alpha", nut, 3),
      component("Beta", washer, 2),
    ];

    const workbook = await buildBomWorkbook(part);
    const sheet = workbook.getWorksheet("BOM")!;

    expect([
      [cellValue(sheet, 6, 1), cellValue(sheet, 6, 2), cellValue(sheet, 6, 3), cellValue(sheet, 6, 4)],
      [cellValue(sheet, 7, 1), cellValue(sheet, 7, 2), cellValue(sheet, 7, 3), cellValue(sheet, 7, 4)],
      [cellValue(sheet, 8, 1), cellValue(sheet, 8, 2), cellValue(sheet, 8, 3), cellValue(sheet, 8, 4)],
    ]).toEqual([
      ["alpha", "NUT-1", "Nut", 3],
      ["Beta", "WASH-1", "Washer", 2],
      ["Z-frame", "BOLT-1", "Bolt", 1],
    ]);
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

    expect(cellValue(sheet, 6, 1)).toBe("only");
    expect(cellValue(sheet, 6, 2)).toBe("orphan-id");
    expect(cellValue(sheet, 6, 3)).toBe("");
    expect(cellValue(sheet, 6, 4)).toBe(5);
  });

  it("round-trips through xlsx buffer", async () => {
    const part = partDetail({ sku: "X", name: "Y" });
    part.components = [component("slot", { id: "c", sku: "S", name: "Part" }, 1)];

    const built = await buildBomWorkbook(part);
    const buffer = await built.xlsx.writeBuffer();

    const loaded = new ExcelJS.Workbook();
    await loaded.xlsx.load(buffer);
    const sheet = loaded.getWorksheet("BOM")!;

    expect(cellValue(sheet, 1, 2)).toBe("X");
    expect(cellValue(sheet, 6, 2)).toBe("S");
  });
});