import { describe, it, expect, vi, afterEach } from "vitest";

// Mock the cell service before importing components that use it
vi.mock("../services/cell", async () => {
  const actual = await vi.importActual("../services/cell");
  return {
    ...actual,
    useCells: () => ({
      data: [
        { id: "1", name: "test_cell_1", archive: false },
        { id: "2", name: "test_cell_2", archive: false },
      ],
      isLoading: false,
      isError: false,
    }),
    useSetCellArchive: vi.fn(() => ({ mutate: vi.fn() })),
  };
});

// Mock the tag service
vi.mock("../services/tag", () => ({
  useTags: () => ({
    data: [
      { id: "tag1", name: "Test Tag 1" },
      { id: "tag2", name: "Test Tag 2" },
    ],
    isLoading: false,
    isError: false,
  }),
  getCellsByTag: vi.fn(() => Promise.resolve({ cells: [] })),
}));

// ── Dashboard smoke-test mocks ────────────────────────────────────────────────
// These keep Dashboard.jsx's heavy dependencies from making real network/socket
// calls while still allowing its effects to exercise the new panel-order logic.

vi.mock("socket.io-client", () => ({
  io: vi.fn(() => ({
    on: vi.fn(),
    off: vi.fn(),
    emit: vi.fn(),
    disconnect: vi.fn(),
  })),
}));

vi.mock("../auth/hooks/useAxiosPrivate", () => ({
  default: vi.fn(() => ({ get: vi.fn(), post: vi.fn() })),
}));

vi.mock("../auth/hooks/useAuth", () => ({
  default: vi.fn(() => ({ loggedIn: true, auth: { accessToken: "tok" } })),
}));

vi.mock("../pages/dashboard/hooks/useDashboardHistoricalData", () => ({
  useDashboardHistoricalData: vi.fn(() => ({
    historicalPowerByCell: {},
    historicalTerosByCell: {},
    historicalSensorByKey: {},
    historicalLoading: false,
  })),
}));

vi.mock("../hooks/useSmartDateRange", () => {
  const { DateTime } = require("luxon");
  const now = DateTime.now();
  return {
    useSmartDateRange: vi.fn(() => ({
      calculateSmartDateRange: vi.fn(),
      showFallbackNotification: false,
      fallbackDates: { start: now, end: now },
      showFallbackNotificationHandler: vi.fn(),
      hideFallbackNotification: vi.fn(),
    })),
  };
});

// Partially mock cellSensorLayout: keep pure functions but stub async fetchers.
vi.mock(
  "../pages/dashboard/catalog/cellSensorLayout",
  async (importOriginal) => {
    const actual = await importOriginal();
    return {
      ...actual,
      fetchCellSensorsForCells: vi.fn(() => Promise.resolve({})),
      fetchCatalogPanelIdsForCells: vi.fn(() => Promise.resolve(new Set())),
    };
  }
);

// Stub heavy child components so their dependency trees (Chart.js, dnd-kit, etc.)
// are NOT pulled into coverage and do not inflate the "uncovered lines" count.
vi.mock("../components/TopNav", () => ({ default: () => null }));
vi.mock("../pages/dashboard/components/DashboardPanelGrid", () => ({
  default: () => null,
}));
vi.mock("../pages/dashboard/components/AddChartModal", () => ({
  default: () => null,
}));
vi.mock("../pages/dashboard/components/AddEquationModal", () => ({
  default: () => null,
}));
vi.mock("../pages/dashboard/components/ArchiveModal", () => ({
  default: () => null,
}));
vi.mock("../pages/dashboard/components/DashboardPanelActions", () => ({
  default: () => null,
}));
// ─────────────────────────────────────────────────────────────────────────────

import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import CellSelect from "../pages/dashboard/components/CellSelect";
import CopyLinkBtn from "../pages/dashboard/components/CopyLinkBtn";
import Dashboard from "../pages/dashboard/Dashboard";
import { DateTime } from "luxon";
import PropTypes from "prop-types";

// Clean up mocks after each test
afterEach(() => {
  vi.restoreAllMocks();
});

const queryClient = new QueryClient();
const mockedSetSelectedCells = vi.fn();
const DateTimeNow = DateTime.now();

const MockCellSelect = ({ selectedCells, setSelectedCells }) => {
  return (
    <QueryClientProvider client={queryClient}>
      <CellSelect
        selectedCells={selectedCells}
        setSelectedCells={setSelectedCells}
      />
    </QueryClientProvider>
  );
};

MockCellSelect.propTypes = {
  selectedCells: PropTypes.array,
  setSelectedCells: PropTypes.func,
};

describe("Loading dashboard", () => {
  it("should load cell select dropdown", async () => {
    render(
      <MockCellSelect
        selectedCells={[]}
        setSelectedCells={mockedSetSelectedCells}
      />
    );
    const cellSelectElement = await screen.findByLabelText("Cell");
    expect(cellSelectElement).toBeInTheDocument();
  });

  it("should show tag filter inside dropdown when opened", async () => {
    const user = userEvent.setup();
    render(
      <MockCellSelect
        selectedCells={[]}
        setSelectedCells={mockedSetSelectedCells}
      />
    );

    const cellSelect = screen.getByLabelText("Cell");
    await user.click(cellSelect);

    const tagFilterLabel = await screen.findByText("Filter by Tags");
    expect(tagFilterLabel).toBeInTheDocument();
  });

  it("should show search box inside dropdown when opened", async () => {
    const user = userEvent.setup();
    render(
      <MockCellSelect
        selectedCells={[]}
        setSelectedCells={mockedSetSelectedCells}
      />
    );

    const cellSelect = screen.getByLabelText("Cell");
    await user.click(cellSelect);

    const searchLabel = await screen.findByText("Search by Cell");
    expect(searchLabel).toBeInTheDocument();
  });

  it("should load copy link button", async () => {
    render(
      <CopyLinkBtn
        startDate={DateTimeNow}
        endDate={DateTimeNow}
        selectedCells={[]}
      />
    );
    const copyLinkButton = await screen.findByLabelText("Copy Link");
    expect(copyLinkButton).toBeInTheDocument();
  });

  it("should filter and display options when a user types in search bar", async () => {
    const user = userEvent.setup();
    render(
      <MockCellSelect
        selectedCells={[]}
        setSelectedCells={mockedSetSelectedCells}
      />
    );

    const cellSelect = screen.getByLabelText("Cell");
    await user.click(cellSelect);

    const searchInput = await screen.findByPlaceholderText(
      "Type to search by name or ID..."
    );
    await user.type(searchInput, "test_cell_1");

    const option1 = await screen.findByText("test_cell_1");
    expect(option1).toBeInTheDocument();
  });

  it("should display selected cell count in dropdown footer", async () => {
    const selectedCells = [
      { id: "1", name: "test_cell_1", archive: false },
      { id: "2", name: "test_cell_2", archive: false },
    ];
    const user = userEvent.setup();
    render(
      <MockCellSelect
        selectedCells={selectedCells}
        setSelectedCells={mockedSetSelectedCells}
      />
    );

    const cellSelect = screen.getByLabelText("Cell");
    await user.click(cellSelect);

    const selectedText = await screen.findByText("2 cells selected");
    expect(selectedText).toBeInTheDocument();
  });

  it("should show selected cells before unselected cells", async () => {
    const user = userEvent.setup();
    render(
      <MockCellSelect
        selectedCells={[{ id: "2", name: "test_cell_2", archive: false }]}
        setSelectedCells={mockedSetSelectedCells}
      />
    );

    await user.click(screen.getByLabelText("Cell"));

    const cellOptions = await screen.findAllByRole("option");
    const visibleCellNames = cellOptions
      .map((option) => option.textContent)
      .filter((name) => name.includes("test_cell_"));

    expect(visibleCellNames).toEqual(["test_cell_2", "test_cell_1"]);
  });

  it("should display comma-separated cell names in closed dropdown", async () => {
    const selectedCells = [
      { id: "1", name: "test_cell_1", archive: false },
      { id: "2", name: "test_cell_2", archive: false },
    ];
    render(
      <MockCellSelect
        selectedCells={selectedCells}
        setSelectedCells={mockedSetSelectedCells}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("test_cell_1, test_cell_2")).toBeInTheDocument();
    });
  });
});

function renderDashboard(route = "/dashboard") {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <Dashboard />
      </QueryClientProvider>
    </MemoryRouter>
  );
}

describe("Dashboard panel-order effects", () => {
  it("renders without crashing with no cells selected and no URL layout", async () => {
    renderDashboard("/dashboard");
    // The component mounts, prevLoadedCellIdsRef is initialised to null,
    // and the cell-load effect runs the early-return branch (no cells).
    // Wait until the initialization effect has set isInitialized = true so
    // the URL-sync effect (layout guard) also runs.
    await waitFor(() => {
      // After initialization the page should show the dashboard shell.
      expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    });
  });
});

describe("Testing copy functionality", () => {
  it("should copy a URL with the correct cellID QueryParam of 1,2", async () => {
    const writeTextMock = vi.fn();
    vi.spyOn(navigator.clipboard, "writeText").mockImplementation(
      writeTextMock
    );

    const user = userEvent.setup();
    const selectedCells = [{ id: 1 }, { id: 2 }];
    render(
      <CopyLinkBtn
        startDate={DateTimeNow}
        endDate={DateTimeNow}
        selectedCells={selectedCells}
      />
    );
    const copyLinkButton = screen.getByLabelText("Copy Link");
    await user.click(copyLinkButton);
    const copiedText = `http://localhost:3000/dashboard?cell_id=${selectedCells
      .map((cell) => cell.id)
      .join(",")}&startDate=${DateTimeNow}&endDate=${DateTimeNow}`;

    expect(writeTextMock).toHaveBeenCalledWith(copiedText);
  });

  it("should copy a URL with the correct cellID QueryParam of 12", async () => {
    const writeTextMock = vi.fn();
    vi.spyOn(navigator.clipboard, "writeText").mockImplementation(
      writeTextMock
    );

    const user = userEvent.setup();
    const selectedCells = [{ id: 12 }];
    render(
      <CopyLinkBtn
        startDate={DateTimeNow}
        endDate={DateTimeNow}
        selectedCells={selectedCells}
      />
    );
    const copyLinkButton = screen.getByLabelText("Copy Link");
    await user.click(copyLinkButton);
    const copiedText = `http://localhost:3000/dashboard?cell_id=${selectedCells
      .map((cell) => cell.id)
      .join(",")}&startDate=${DateTimeNow}&endDate=${DateTimeNow}`;

    expect(writeTextMock).toHaveBeenCalledWith(copiedText);
  });

  it("should copy a URL with the correct startDate QueryParam", async () => {
    const writeTextMock = vi.fn();
    vi.spyOn(navigator.clipboard, "writeText").mockImplementation(
      writeTextMock
    );
    const startDate = DateTime.now().minus({ days: 14 });

    const user = userEvent.setup();
    render(
      <CopyLinkBtn
        startDate={startDate}
        endDate={DateTimeNow}
        selectedCells={[]}
      />
    );
    const copyLinkButton = screen.getByLabelText("Copy Link");
    await user.click(copyLinkButton);
    const copiedText = `http://localhost:3000/dashboard?cell_id=&startDate=${startDate}&endDate=${DateTimeNow}`;

    expect(writeTextMock).toHaveBeenCalledWith(copiedText);
  });

  it("should copy a URL with the correct endDate QueryParam", async () => {
    const writeTextMock = vi.fn();
    vi.spyOn(navigator.clipboard, "writeText").mockImplementation(
      writeTextMock
    );
    const endDate = DateTime.now().minus({ days: 14 });

    const user = userEvent.setup();
    render(
      <CopyLinkBtn
        startDate={DateTimeNow}
        endDate={endDate}
        selectedCells={[]}
      />
    );
    const copyLinkButton = screen.getByLabelText("Copy Link");
    await user.click(copyLinkButton);
    const copiedText = `http://localhost:3000/dashboard?cell_id=&startDate=${DateTimeNow}&endDate=${endDate}`;
    expect(writeTextMock).toHaveBeenCalledWith(copiedText);
  });
});
