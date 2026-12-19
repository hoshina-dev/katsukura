import { screen } from "@testing-library/react";

import { render } from "@/tests/utils";

import { LowStockBadge, StockCounts } from "./StockCounts";

describe("StockCounts", () => {
  it("shows the total and how many are in use or available", () => {
    render(<StockCounts stock={{ total: 5, in_use: 3, available: 2 }} />);
    expect(screen.getByText("Total").textContent).toBe("Total 5");
    expect(screen.getByText("In use").textContent).toBe("In use 3");
    expect(screen.getByText("Available").textContent).toBe("Available 2");
  });

  it("shows no warning without a threshold", () => {
    render(<StockCounts stock={{ total: 1, in_use: 1, available: 0 }} />);
    expect(screen.queryByText("Out of stock")).not.toBeInTheDocument();
  });
});

describe("LowStockBadge", () => {
  const at = (available: number) => ({ total: available, in_use: 0, available });

  it("stays quiet while available is above the level", () => {
    render(<LowStockBadge stock={at(2)} threshold={0} />);
    expect(screen.queryByText(/stock|Running/)).not.toBeInTheDocument();
  });

  it("calls out an empty unit at level 0", () => {
    render(<LowStockBadge stock={at(0)} threshold={0} />);
    expect(screen.getByText("Out of stock")).toBeInTheDocument();
  });

  it("warns while some are free but the level is met", () => {
    render(<LowStockBadge stock={at(3)} threshold={5} />);
    expect(screen.getByText("Running low")).toBeInTheDocument();
    expect(screen.queryByText("Out of stock")).not.toBeInTheDocument();
  });

  it("warns at the level itself", () => {
    render(<LowStockBadge stock={at(5)} threshold={5} />);
    expect(screen.getByText("Running low")).toBeInTheDocument();
  });

  it("shows no badge above the level", () => {
    render(<LowStockBadge stock={at(6)} threshold={5} />);
    expect(screen.queryByText(/stock|Running/)).not.toBeInTheDocument();
  });
});