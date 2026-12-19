import ExcelJS from "exceljs";

import type { PartDetail } from "./inventory";

export function bomExcelFilename(sku: string) {
  const safe = sku.replace(/[^\w.-]+/g, "_").replace(/_+/g, "_");
  return `${safe || "unit"}-bom.xlsx`;
}

function effectivePrice(part: PartDetail) {
  return part.effective_unit_price ?? part.unit_price ?? part.composite_price ?? "0.00";
}

export async function buildBomWorkbook(part: PartDetail) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Katsukura";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("BOM", {
    views: [{ state: "frozen", ySplit: 5 }],
  });

  sheet.getColumn(1).width = 22;
  sheet.getColumn(2).width = 14;
  sheet.getColumn(3).width = 28;
  sheet.getColumn(4).width = 10;

  const headerFont: Partial<ExcelJS.Font> = { bold: true };

  sheet.getCell("A1").value = "SKU";
  sheet.getCell("A1").font = headerFont;
  sheet.getCell("B1").value = part.sku;

  sheet.getCell("A2").value = "Name";
  sheet.getCell("A2").font = headerFont;
  sheet.getCell("B2").value = part.name;

  sheet.getCell("A3").value = "Price";
  sheet.getCell("A3").font = headerFont;
  sheet.getCell("B3").value = effectivePrice(part);

  const tableHeaderRow = 5;
  const headers = ["Slot", "Component SKU", "Component name", "Quantity"] as const;
  headers.forEach((label, index) => {
    const cell = sheet.getCell(tableHeaderRow, index + 1);
    cell.value = label;
    cell.font = headerFont;
  });

  const sorted = [...part.components].sort((a, b) =>
    a.slot.localeCompare(b.slot, undefined, { sensitivity: "base" }),
  );

  sorted.forEach((row, index) => {
    const line = tableHeaderRow + 1 + index;
    sheet.getCell(line, 1).value = row.slot;
    sheet.getCell(line, 2).value = row.child_part?.sku ?? row.child_part_id;
    sheet.getCell(line, 3).value = row.child_part?.name ?? "";
    sheet.getCell(line, 4).value = row.required_quantity;
  });

  return workbook;
}

export async function downloadBomExcel(part: PartDetail) {
  const workbook = await buildBomWorkbook(part);
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = bomExcelFilename(part.sku);
  link.click();
  URL.revokeObjectURL(url);
}