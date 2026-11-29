import { Box, Group, Text } from "@mantine/core";
import { Link, usePathname } from "@/libs/nav";

export function AppHeader() {
  const pathname = usePathname();
  const unitsIndex = pathname === "/units" || pathname === "/units/";
  const bomIndex = pathname === "/bom" || pathname === "/bom/";

  return (
    <Box component="header" className="app-header">
      <Group h={48} px="md" maw={1280} mx="auto" wrap="nowrap">
        <Text c="#14211e" fw={600} size="sm" style={{ whiteSpace: "nowrap" }}>
          Inventory Manage Backoffice
        </Text>
        <Group component="nav" aria-label="Backoffice" gap={4} wrap="nowrap">
          <Link
            className="app-nav-link"
            href="/"
            aria-current={pathname === "/" ? "page" : undefined}
          >
            Projects
          </Link>
          <Link
            className="app-nav-link"
            href="/units"
            aria-current={
              unitsIndex
                ? "page"
                : pathname.startsWith("/units/")
                  ? "location"
                  : undefined
            }
          >
            Units
          </Link>
          <Link
            className="app-nav-link"
            href="/bom"
            aria-current={
              bomIndex
                ? "page"
                : pathname.startsWith("/bom/")
                  ? "location"
                  : undefined
            }
          >
            BOM
          </Link>
        </Group>
      </Group>
    </Box>
  );
}
