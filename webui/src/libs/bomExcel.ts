import ExcelJS from "exceljs";

import type { PartComponent, PartDetail } from "./inventory";

export function bomExcelFilename(sku: string) {
  const safe = sku.replace(/[^\w.-]+/g, "_").replace(/_+/g, "_");
  return `${safe || "unit"}-bom.xlsx`;
}

function effectivePrice(part: PartDetail) {
  return part.effective_unit_price ?? part.unit_price ?? part.composite_price ?? "0.00";
}

function priceKind(part: PartDetail) {
  return part.components.length > 0 && part.unit_price == null
    ? "Composite price"
    : "Unit price";
}

function childKind(component: PartComponent) {
  const count = component.child_part?.component_count ?? 0;
  return count > 0 ? "Assembly" : "Part";
}

function childUnitPrice(component: PartComponent) {
  const child = component.child_part;
  if (!child) return "";
  return child.effective_unit_price ?? child.unit_price ?? child.composite_price ?? "";
}

const thinBorder: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFD4D4CF" } },
  left: { style: "thin", color: { argb: "FFD4D4CF" } },
  bottom: { style: "thin", color: { argb: "FFD4D4CF" } },
  right: { style: "thin", color: { argb: "FFD4D4CF" } },
};

const titleFill: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF14211E" },
};

const headerFill: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFE9ECE8" },
};

const metaLabelFill: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFF5F5F2" },
};

function styleCell(
  cell: ExcelJS.Cell,
  options: {
    bold?: boolean;
    size?: number;
    color?: string;
    fill?: ExcelJS.Fill;
    border?: Partial<ExcelJS.Borders>;
    alignment?: Partial<ExcelJS.Alignment>;
    numFmt?: string;
  } = {},
) {
  cell.font = {
    bold: options.bold,
    size: options.size,
    color: options.color ? { argb: options.color } : undefined,
  };
  if (options.fill) cell.fill = options.fill;
  if (options.border) cell.border = options.border;
  if (options.alignment) cell.alignment = options.alignment;
  if (options.numFmt) cell.numFmt = options.numFmt;
}

export async function buildBomWorkbook(part: PartDetail) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Katsukura";
  workbook.created = new Date();
  workbook.modified = new Date();

  const sheet = workbook.addWorksheet("BOM", {
    properties: { defaultRowHeight: 18 },
    views: [{ state: "frozen", ySplit: 8, activeCell: "A9" }],
  });

  sheet.getColumn(1).width = 5;
  sheet.getColumn(2).width = 22;
  sheet.getColumn(3).width = 14;
  sheet.getColumn(4).width = 28;
  sheet.getColumn(5).width = 12;
  sheet.getColumn(6).width = 14;
  sheet.getColumn(7).width = 10;

  sheet.mergeCells("A1:G1");
  const title = sheet.getCell("A1");
  title.value = `Bill of materials — ${part.name}`;
  styleCell(title, {
    bold: true,
    size: 14,
    color: "FFFFFFFF",
    fill: titleFill,
    alignment: { vertical: "middle" },
  });
  sheet.getRow(1).height = 28;

  sheet.mergeCells("A2:G2");
  const subtitle = sheet.getCell("A2");
  subtitle.value = part.sku;
  styleCell(subtitle, {
    size: 11,
    color: "FFE9ECE8",
    fill: titleFill,
    alignment: { vertical: "middle" },
  });
  sheet.getRow(2).height = 20;

  const metaRows: [string, string | number, string, string | number][] = [
    ["Price type", priceKind(part), "Effective unit price", effectivePrice(part)],
    ["Slots", part.components.length, "Direct components only", "No exploded sub-BOMs"],
    [
      "Exported",
      new Date().toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }),
      "",
      "",
    ],
  ];

  metaRows.forEach((row, index) => {
    const line = 4 + index;
    const [labelA, valueA, labelB, valueB] = row;
    const labelCellA = sheet.getCell(line, 1);

    labelCellA.value = labelA;
    styleCell(labelCellA, { bold: true, fill: metaLabelFill, border: thinBorder });

    if (labelB) {
      const valueCellA = sheet.getCell(line, 2);
      const labelCellB = sheet.getCell(line, 4);
      const valueCellB = sheet.getCell(line, 5);

      valueCellA.value = valueA;
      styleCell(valueCellA, { border: thinBorder });
      sheet.mergeCells(line, 2, line, 3);

      labelCellB.value = labelB;
      valueCellB.value = valueB;
      styleCell(labelCellB, { bold: true, fill: metaLabelFill, border: thinBorder });
      styleCell(valueCellB, { border: thinBorder });
      sheet.mergeCells(line, 5, line, 7);
    } else {
      const valueCellA = sheet.getCell(line, 2);
      valueCellA.value = valueA;
      styleCell(valueCellA, { border: thinBorder });
      sheet.mergeCells(line, 2, line, 7);
    }
  });

  const tableHeaderRow = 8;
  const headers = [
    "#",
    "Slot",
    "Component SKU",
    "Component name",
    "Kind",
    "Unit price",
    "Qty",
  ] as const;

  headers.forEach((label, index) => {
    const cell = sheet.getCell(tableHeaderRow, index + 1);
    cell.value = label;
    styleCell(cell, {
      bold: true,
      fill: headerFill,
      border: thinBorder,
      alignment: index >= 5 ? { horizontal: "right" } : undefined,
    });
  });

  const sorted = [...part.components].sort((a, b) =>
    a.slot.localeCompare(b.slot, undefined, { sensitivity: "base" }),
  );

  let totalQty = 0;
  sorted.forEach((row, index) => {
    const line = tableHeaderRow + 1 + index;
    totalQty += row.required_quantity;
    const values: (string | number)[] = [
      index + 1,
      row.slot,
      row.child_part?.sku ?? row.child_part_id,
      row.child_part?.name ?? "",
      childKind(row),
      childUnitPrice(row),
      row.required_quantity,
    ];
    values.forEach((value, colIndex) => {
      const cell = sheet.getCell(line, colIndex + 1);
      cell.value = value;
      const stripe =
        index % 2 === 1
          ? ({ type: "pattern", pattern: "solid", fgColor: { argb: "FFFAFAF8" } } as const)
          : undefined;
      styleCell(cell, {
        border: thinBorder,
        fill: stripe,
        alignment: colIndex >= 5 ? { horizontal: "right" } : undefined,
      });
      if (colIndex === 5 && typeof value === "string" && /^\d/.test(value)) {
        cell.numFmt = "0.00";
      }
    });
  });

  const totalRow = tableHeaderRow + 1 + sorted.length;
  sheet.mergeCells(totalRow, 1, totalRow, 6);
  const totalLabel = sheet.getCell(totalRow, 1);
  totalLabel.value = "Total quantity (direct slots)";
  styleCell(totalLabel, {
    bold: true,
    fill: metaLabelFill,
    border: thinBorder,
    alignment: { horizontal: "right" },
  });
  const totalValue = sheet.getCell(totalRow, 7);
  totalValue.value = totalQty;
  styleCell(totalValue, {
    bold: true,
    fill: metaLabelFill,
    border: thinBorder,
    alignment: { horizontal: "right" },
  });

  if (sorted.length > 0) {
    sheet.autoFilter = {
      from: { row: tableHeaderRow, column: 1 },
      to: { row: totalRow - 1, column: headers.length },
    };
  }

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