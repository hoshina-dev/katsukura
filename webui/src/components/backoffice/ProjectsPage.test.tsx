import { fireEvent, screen, waitFor } from "@testing-library/react";

import { NavigationProvider } from "@/libs/nav";
import { render } from "@/tests/utils";

import { ProjectsPage } from "./ProjectsPage";

const listProjects = vi.fn();
const updateProject = vi.fn();

vi.mock("@/libs/katsukuraApi", async (original) => ({
  ...(await original<typeof import("@/libs/katsukuraApi")>()),
  listProjects: () => listProjects(),
  updateProject: (...args: unknown[]) => updateProject(...args),
}));

const project = {
  id: "p1",
  name: "Dilution refrigerator",
  description: "Cryogenics",
  image_url: null,
  part_count: 2,
  item_count: 21,
};

function renderPage() {
  window.history.replaceState(null, "", "/");
  return render(
    <NavigationProvider>
      <ProjectsPage />
    </NavigationProvider>,
  );
}

describe("ProjectsPage", () => {
  beforeEach(() => {
    listProjects.mockReset();
    updateProject.mockReset();
    listProjects.mockResolvedValue({
      data: [project],
      general: { part_count: 1, item_count: 1 },
    });
    updateProject.mockResolvedValue({ ...project, name: "Fridge" });
  });

  it("renames a project from the pencil on its card", async () => {
    renderPage();
    fireEvent.click(
      await screen.findByRole("button", { name: "Rename Dilution refrigerator" }),
    );
    const input = screen.getByRole("textbox", {
      name: "Name of Dilution refrigerator",
    });
    fireEvent.change(input, { target: { value: "Fridge" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() =>
      expect(updateProject).toHaveBeenCalledWith("p1", { name: "Fridge" }),
    );
  });

  it("does not save a blank project name", async () => {
    renderPage();
    fireEvent.click(
      await screen.findByRole("button", { name: "Rename Dilution refrigerator" }),
    );
    const input = screen.getByRole("textbox", {
      name: "Name of Dilution refrigerator",
    });
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(await screen.findByText("Name is required")).toBeInTheDocument();
    expect(updateProject).not.toHaveBeenCalled();
  });

  it("does not offer rename on General", async () => {
    renderPage();
    expect(await screen.findByText("General")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Rename General" }),
    ).not.toBeInTheDocument();
  });
});
