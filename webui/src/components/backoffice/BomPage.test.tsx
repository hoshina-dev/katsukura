import { fireEvent, screen, waitFor } from "@testing-library/react";

import { NavigationProvider, useSearchParams } from "@/libs/nav";
import { render } from "@/tests/utils";

import { BomDetail, BomDirectory } from "./BomPage";

const getCatalog = vi.fn();
const getPart = vi.fn();
const downloadBomExcelMock = vi.fn((_part: unknown) => Promise.resolve());

vi.mock("@/libs/bomExcel", () => ({
  downloadBomExcel: (part: unknown) => downloadBomExcelMock(part),
  bomExcelFilename: (sku: string) => `${sku}-bom.xlsx`,
  buildBomWorkbook: vi.fn(),
}));

vi.mock("@/libs/katsukuraApi", async (original) => ({
  ...(await original<typeof import("@/libs/katsukuraApi")>()),
  getCatalog: (...args: unknown[]) => getCatalog(...args),
  getPart: (...args: unknown[]) => getPart(...args),
  searchParts: () => Promise.resolve({ data: [], total: 0, limit: 20, offset: 0 }),
  getCatalogFacets: () => Promise.resolve({
    category: [],
    manufacturer: [],
    country_of_origin: [],
    temperature_stage: [],
  }),
}));

function DirectoryFromURL() {
  return <BomDirectory params={Object.fromEntries(useSearchParams())} />;
}

function renderDirectory(path: string) {
  window.history.replaceState(null, "", path);
  return render(
    <NavigationProvider>
      <DirectoryFromURL />
    </NavigationProvider>,
  );
}

describe("BOM directory filters", () => {
  beforeEach(() => {
    getCatalog.mockReset();
    getCatalog.mockResolvedValue({ entries: [], total: 0 });
  });

  it("removing the default assembly filter switches to all units", async () => {
    renderDirectory("/bom");
    await screen.findByText("No bills of materials yet");
    expect(getCatalog).toHaveBeenLastCalledWith({
      search: "", sort: "name", page: 1, filters: { unit_type: "assembly" },
    }, 25);

    fireEvent.click(screen.getByRole("button", { name: "Remove Unit type filter" }));
    await screen.findByText("No units yet");
    expect(window.location.search).toBe("?unit_type=all");
    expect(getCatalog).toHaveBeenLastCalledWith({ search: "", sort: "name", page: 1 }, 25);
  });

  it("starts a BOM with eligible units and preserves the current sort", async () => {
    renderDirectory("/bom?sort=price&order=desc&q=old&stock=available&page=2");
    fireEvent.click(screen.getByRole("button", { name: "Start a BOM" }));

    await waitFor(() => expect(getCatalog).toHaveBeenLastCalledWith({
      search: "",
      sort: "price",
      order: "desc",
      page: 1,
      filters: { unit_type: "part", bom_editing: "editable" },
    }, 25));
    expect(await screen.findByText("No units are ready for a new BOM")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "New unit" })).toHaveAttribute("href", "/units/new");
  });
});

const assemblyEntry = {
  id: "asm-1",
  sku: "IKE-C-001",
  name: "Cabinet",
  description: null,
  imageUrl: null,
  stock: { total: 0, in_use: 0, available: 0 },
  lowStockThreshold: 0,
  componentCount: 2,
  effectiveUnitPrice: "99.00",
  hasUnitPriceOverride: false,
};

const partWithBom = {
  id: "asm-1",
  sku: "IKE-C-001",
  name: "Cabinet",
  description: null,
  metadata: {},
  composite_price: "99.00",
  unit_price: null,
  effective_unit_price: "99.00",
  archived_at: null,
  serial_aware: true,
  low_stock_threshold: 0,
  project_id: null,
  specification_pdf_urls: null,
  stock: { total: 0, in_use: 0, available: 0 },
  components: [
    {
      id: "c1",
      parent_part_id: "asm-1",
      child_part_id: "child-1",
      slot: "door",
      required_quantity: 2,
      child_part: {
        id: "child-1",
        sku: "IKE-C-002",
        name: "Door",
        description: null,
        metadata: {},
        composite_price: "0.00",
        unit_price: null,
        effective_unit_price: "5.00",
        archived_at: null,
        serial_aware: true,
        low_stock_threshold: 0,
        project_id: null,
        specification_pdf_urls: null,
      },
    },
  ],
  parents: [],
};

describe("BOM export", () => {
  beforeEach(() => {
    downloadBomExcelMock.mockClear();
    getPart.mockReset();
    getPart.mockResolvedValue(partWithBom);
  });

  it("shows a per-row export control for assemblies with slots", async () => {
    getCatalog.mockResolvedValue({ entries: [assemblyEntry], total: 1 });
    renderDirectory("/bom");
    expect(
      await screen.findByRole("button", { name: "Export Cabinet BOM to Excel" }),
    ).toBeInTheDocument();
  });

  it("downloads from the directory export control", async () => {
    getCatalog.mockResolvedValue({ entries: [assemblyEntry], total: 1 });
    renderDirectory("/bom");
    fireEvent.click(
      await screen.findByRole("button", { name: "Export Cabinet BOM to Excel" }),
    );
    await waitFor(() => expect(getPart).toHaveBeenCalledWith("asm-1"));
    await waitFor(() => expect(downloadBomExcelMock).toHaveBeenCalledWith(partWithBom));
  });

  it("shows Export Excel on the BOM detail page", async () => {
    render(
      <NavigationProvider>
        <BomDetail partId="asm-1" />
      </NavigationProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Export Excel" }));
    await waitFor(() => expect(downloadBomExcelMock).toHaveBeenCalledWith(partWithBom));
  });
});
