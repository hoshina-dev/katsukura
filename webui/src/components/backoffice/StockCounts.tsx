import { Badge, Box, Group, Text } from "@mantine/core";

import { isLowStock, lowStockLabel, type Stock } from "@/libs/inventory";

// Installed share of stock in the primary colour, free share tinted; no
// stock is an empty dashed outline so it can't pass for "none in use"
export function StockMeter({
  stock,
  w = 96,
}: {
  stock: Stock;
  w?: number | string;
}) {
  const inUse = stock.total > 0 ? (stock.in_use / stock.total) * 100 : 0;
  return (
    <Box
      w={w}
      h={6}
      aria-hidden
      style={{
        borderRadius: 3,
        overflow: "hidden",
        ...(stock.total > 0
          ? { background: "var(--app-meter-free)" }
          : { border: "1px dashed var(--mantine-color-gray-5)" }),
      }}
    >
      <Box h="100%" w={`${inUse}%`} bg="signal.8" />
    </Box>
  );
}

// Orange light badge while available stock is at or below the unit's own level.
// Rendered nowhere when the level is not met, so callers do not check first.
export function LowStockBadge({
  stock,
  threshold,
  size = "xs",
}: {
  stock: Stock;
  threshold: number;
  size?: "xs" | "sm";
}) {
  if (!isLowStock(stock, threshold)) return null;
  return (
    <Badge color="orange" variant="light" radius="sm" size={size}>
      {lowStockLabel(stock, threshold)}
    </Badge>
  );
}

// Total items of a SKU, and how many are installed or free. Total and In use stay
// informational; only Available drives the warning.
export function StockCounts({
  stock,
  threshold,
}: {
  stock: Stock;
  threshold?: number;
}) {
  const counts = [
    ["Total", stock.total],
    ["In use", stock.in_use],
    ["Available", stock.available],
  ] as const;
  return (
    <Group gap="lg" className="tabular">
      {counts.map(([label, count]) => (
        <Text key={label} size="sm" c="dimmed">
          {label}{" "}
          <Text span fw={600} c="var(--mantine-color-text)">
            {count}
          </Text>
        </Text>
      ))}
      <StockMeter stock={stock} w={120} />
      {threshold !== undefined && (
        <LowStockBadge stock={stock} threshold={threshold} size="sm" />
      )}
    </Group>
  );
}
