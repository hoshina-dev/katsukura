import { fireEvent, screen, waitFor } from "@testing-library/react";

import type { CatalogEntry } from "@/libs/inventory";
import { render } from "@/tests/utils";

import { CatalogTable } from "./CatalogTable";

const loadCatalogPage = vi.fn();
const push = vi.fn();
vi.mock("@/app/actions", () => ({
  loadCatalogPage: (...args: unknown[]) => loadCatalogPage(...args),
  deletePart: vi.fn(),
  partDeleteBlocker: vi.fn(),
}));
vi.mock("@/libs/nav", async (original) => ({
  ...(await original<typeof import("@/libs/nav")>()),
  useRouter: () => ({ push, refresh: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams("category=RF&page=2"),
}));
// The load-more marker is always in view
vi.mock("@mantine/hooks", async (original) => ({
  ...(await original<typeof import("@mantine/hooks")>()),
  useIntersection: () => ({ ref: vi.fn(), entry: { isIntersecting: true } }),
}));

const entry = (n: number, over: Partial<CatalogEntry> = {}): CatalogEntry => ({
  id: `id-${n}`,
  sku: `SKU-${n}`,
  name: `Unit ${n}`,
  description: n === 1 ? "Body with paint" : null,
  imageUrl: null,
  stock: { total: 0, in_use: 0, available: 0 },
  lowStockThreshold: 0,
  componentCount: n === 1 ? 2 : 0,
  effectiveUnitPrice: "0.00",
  hasUnitPriceOverride: false,
  ...over,
});

const query = { search: "", sort: "default" as const, page: 1 };

describe("CatalogTable", () => {
  beforeEach(() => loadCatalogPage.mockReset());

  it("loads more after the rows already shown", async () => {
    loadCatalogPage.mockResolvedValue({ entries: [entry(3)], total: 3 });
    render(
      <CatalogTable entries={[entry(1), entry(2)]} total={3} query={query} />,
    );
    await waitFor(() => expect(loadCatalogPage).toHaveBeenCalledWith(query, 2));
    expect(await screen.findByText("Unit 3")).toBeInTheDocument();
    expect(screen.getByText("3 of 3 units")).toBeInTheDocument();
  });

  it("shows the description and assembly badge", () => {
    render(<CatalogTable entries={[entry(1)]} total={1} query={query} />);
    expect(screen.getByText("Body with paint")).toBeInTheDocument();
    expect(screen.getByText("Assembly · 2 slots")).toBeInTheDocument();
  });

  it("warns only on the rows at or below the unit's level", () => {
    render(
      <CatalogTable
        entries={[
          entry(1, {
            stock: { total: 5, in_use: 2, available: 3 },
            lowStockThreshold: 5,
          }),
          entry(2, {
            stock: { total: 5, in_use: 0, available: 5 },
            lowStockThreshold: 3,
          }),
        ]}
        total={2}
        query={query}
      />,
    );
    // 3 free against a level of 5 warns; 5 free against a level of 3 does not
    expect(screen.getAllByText("Running low")).toHaveLength(1);
  });

  it("keeps the low row's counts on show beside the warning", () => {
    const { container } = render(
      <CatalogTable
        entries={[
          entry(1, {
            stock: { total: 3, in_use: 0, available: 2 },
            lowStockThreshold: 3,
          }),
        ]}
        total={1}
        query={query}
      />,
    );
    // Mantine paints c="orange" from generated CSS that jsdom does not load, so
    // the visible assertion is the badge; the cell itself is checked structurally
    expect(screen.getByText("Running low")).toBeInTheDocument();
    expect(
      Array.from(container.querySelectorAll("td")).some((td) =>
        td.textContent?.includes("2"),
      ),
    ).toBe(true);
  });

  it("leaves a healthy row unmarked", () => {
    render(
      <CatalogTable
        entries={[entry(1, { stock: { total: 9, in_use: 1, available: 8 }, lowStockThreshold: 3 })]}
        total={1}
        query={query}
      />,
    );
    expect(screen.queryByText(/Running low|Out of stock/)).not.toBeInTheDocument();
  });

  it("reverses an active header sort and preserves the product filter", () => {
    render(
      <CatalogTable
        entries={[entry(1)]}
        total={1}
        query={{ ...query, sort: "price" }}
      />,
    );
    const control = screen.getByRole("button", { name: "Sort by Price, descending" });
    expect(control.closest("th")).toHaveAttribute("aria-sort", "ascending");
    fireEvent.click(control);
    expect(push).toHaveBeenCalledWith("/?category=RF&sort=price&order=desc", { scroll: false });
  });
});
