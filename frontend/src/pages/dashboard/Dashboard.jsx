import { Box, Button, Divider, Stack, Typography, useMediaQuery, useTheme } from '@mui/material';
import { DateTime } from 'luxon';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import { React, useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import DateRangeNotification from '../../components/DateRangeNotification';
import LayoutMismatchNotification from '../../components/LayoutMismatchNotification';
import { useSmartDateRange } from '../../hooks/useSmartDateRange';
import { useDashboardHistoricalData } from './hooks/useDashboardHistoricalData';
import useAxiosPrivate from '../../auth/hooks/useAxiosPrivate';
import useAuth from '../../auth/hooks/useAuth';
import { useCells } from '../../services/cell';
import ArchiveModal from './components/ArchiveModal';
import BackBtn from './components/BackBtn';
import CellSelect from './components/CellSelect';
import DateRangeSel from './components/DateRangeSel';
import DownloadBtn from './components/DownloadBtn';
import FetchLatestBtn from './components/FetchLatestBtn';
import StreamToggle from './components/StreamToggle';
import DashboardPanelGrid from './components/DashboardPanelGrid';
import DashboardPanelActions from './components/DashboardPanelActions';
import AddChartModal from './components/AddChartModal';
import AddEquationModal from './components/AddEquationModal';
import {
  applyLayoutToParams,
  isKnownPanelId,
  isDerivedPanelEntry,
  isSensorPanelEntry,
  parseLayoutParam,
} from './catalog/dashboardCatalog';
import {
  availablePanelIdsForCells,
  chartIdentityForPanel,
  defaultPanelOrderFromFetched,
  dedupeEquivalentPanels,
  fetchCatalogPanelIdsForCells,
  fetchCellSensorsForCells,
  isCompleteCellSwap,
  isInteractiveCellAdd,
  mergePanelsForAddedCells,
  panelsMissingForCells,
} from './catalog/cellSensorLayout';
import { panelOrderNeedsPower, panelOrderNeedsTeros } from './catalog/historicalDataLoader';
import { io } from 'socket.io-client';
import TopNav from '../../components/TopNav';

function Dashboard() {
  const axiosPrivate = useAxiosPrivate();
  const { loggedIn } = useAuth();
  const [startDate, setStartDate] = useState(DateTime.now().minus({ days: 14 }));
  const [endDate, setEndDate] = useState(DateTime.now());
  const [selectedCells, setSelectedCells] = useState([]);
  const [stream, setStream] = useState(false);
  const [isInitialized, setIsInitialized] = useState(false);
  const [showNoDataMessage, setShowNoDataMessage] = useState(false);
  const [manualDateSelection, setManualDateSelection] = useState(false);
  const smartDateRangeAppliedRef = useRef(false);
  // Tracks which cell IDs were last loaded. null = never loaded (initial load).
  const prevLoadedCellIdsRef = useRef(null);
  const lastDashboardSearchRef = useRef(null);
  const isLayoutPendingRef = useRef(false);
  const cancelSmartDateRef = useRef(null);
  const [liveData, setLiveData] = useState([]);

  // Background streaming data - always collecting in background
  const backgroundStreamDataRef = useRef([]);

  // Timeout
  const clearTimeoutIdRef = useRef(null);

  const processingRef = useRef(false);
  const socketRef = useRef(null);

  // Streaming

  const [hourlyStartDate, setHourlyStartDate] = useState(DateTime.now().minus({ days: 14 }));
  const [hourlyEndDate, setHourlyEndDate] = useState(DateTime.now());
  // Shared downsample for charts + CSV export (#813). Default matches prior hourly caches.
  const [historicalResample, setHistoricalResample] = useState('hour');

  // Mobile responsive detection
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md')); // <768px = mobile

  const cells = useCells();
  const [searchParams, setSearchParams] = useSearchParams();
  const layoutParam = searchParams.get('layout');
  const [panelOrder, setPanelOrder] = useState([]);
  const [panelColumns, setPanelColumns] = useState(2);
  const [addChartOpen, setAddChartOpen] = useState(false);
  const [addEquationOpen, setAddEquationOpen] = useState(false);
  const [equationModalMode, setEquationModalMode] = useState('add');
  const [editingExpression, setEditingExpression] = useState('');
  const [cellSensorsById, setCellSensorsById] = useState({});
  const [layoutMismatchOpen, setLayoutMismatchOpen] = useState(false);
  const [layoutMismatchPanels, setLayoutMismatchPanels] = useState([]);
  const [historicalDatesReady, setHistoricalDatesReady] = useState(false);
  const [availablePanelIds, setAvailablePanelIds] = useState(null);

  // data processing
  const processLiveData = useCallback((measurements) => {
    if (!measurements || measurements.length === 0) return;

    const processed = {
      power: { byCell: {}, allMeasurements: [] },
      teros: { byCell: {}, allMeasurements: [] },
      sensors: { byType: {}, allMeasurements: [] },
    };

    // Process measurements
    measurements.forEach((measurement) => {
      const { type, cellId } = measurement;

      // Group by sensor type and cell
      if (type === 'power') {
        if (!processed.power.byCell[cellId]) {
          processed.power.byCell[cellId] = [];
        }
        processed.power.byCell[cellId].push(measurement);
        processed.power.allMeasurements.push(measurement);
      } else if (type === 'teros12') {
        if (!processed.teros.byCell[cellId]) {
          processed.teros.byCell[cellId] = [];
        }
        processed.teros.byCell[cellId].push(measurement);
        processed.teros.allMeasurements.push(measurement);
      } else {
        if (!processed.sensors.byType[type]) {
          processed.sensors.byType[type] = { byCell: {} };
        }
        if (!processed.sensors.byType[type].byCell[cellId]) {
          processed.sensors.byType[type].byCell[cellId] = [];
        }
        processed.sensors.byType[type].byCell[cellId].push(measurement);
        processed.sensors.allMeasurements.push(measurement);
      }
    });

    // Sort measurements by timestamp for each group
    Object.keys(processed.power.byCell).forEach((cellId) => {
      processed.power.byCell[cellId].sort((a, b) => a.timestamp - b.timestamp);
    });
    Object.keys(processed.teros.byCell).forEach((cellId) => {
      processed.teros.byCell[cellId].sort((a, b) => a.timestamp - b.timestamp);
    });
    Object.keys(processed.sensors.byType).forEach((type) => {
      Object.keys(processed.sensors.byType[type].byCell).forEach((cellId) => {
        processed.sensors.byType[type].byCell[cellId].sort((a, b) => a.timestamp - b.timestamp);
      });
    });

    return processed;
  }, []);

  // Initialize timeouts when streaming starts
  const initializeStreamingTimeouts = useCallback(() => {
    // Clear existing timeouts
    if (clearTimeoutIdRef.current) {
      clearTimeout(clearTimeoutIdRef.current);
    }

    // Set timeout to clear charts after 30 minutes of no data
    const clearTimeoutId = setTimeout(() => {
      setLiveData([]);
      backgroundStreamDataRef.current = [];
    }, 30 * 60 * 1000);
    clearTimeoutIdRef.current = clearTimeoutId;
  }, []);

  // Memoized processed data
  const processedLiveData = useMemo(() => {
    if (!liveData || liveData.length === 0) {
      return {
        power: { byCell: {}, allMeasurements: [] },
        teros: { byCell: {}, allMeasurements: [] },
        sensors: { byType: {}, allMeasurements: [] },
      };
    }
    return processLiveData(liveData);
  }, [liveData, processLiveData]);

  const panelOrderForFetch = useMemo(() => {
    if (!availablePanelIds) {
      return panelOrder;
    }
    return panelOrder.filter(
      (panelId) => isDerivedPanelEntry(panelId) || availablePanelIds.has(panelId),
    );
  }, [panelOrder, availablePanelIds]);

  const { historicalPowerByCell, historicalTerosByCell, historicalSensorByKey, historicalLoading } =
    useDashboardHistoricalData({
      cells: selectedCells,
      panelOrder: panelOrderForFetch,
      startDate: hourlyStartDate,
      endDate: hourlyEndDate,
      stream,
      cellSensorsById,
      resample: historicalResample,
      enabled: historicalDatesReady && selectedCells.length > 0,
    });

  const centralHistoricalActive = useMemo(
    () => ({
      power: !stream && panelOrderNeedsPower(panelOrderForFetch),
      teros: !stream && panelOrderNeedsTeros(panelOrderForFetch),
      sensors:
        !stream &&
        panelOrderForFetch.some((panelId) => panelId.startsWith('u:') || isSensorPanelEntry(panelId)),
      equations: !stream && panelOrderForFetch.some((panelId) => isDerivedPanelEntry(panelId)),
    }),
    [stream, panelOrderForFetch],
  );

  const panelChartProps = useMemo(
    () => ({
      cells: selectedCells,
      startDate: hourlyStartDate,
      endDate: hourlyEndDate,
      stream,
      liveData,
      processedPower: processedLiveData.power,
      processedTeros: processedLiveData.teros,
      processedSensors: processedLiveData.sensors,
      cellSensorsById,
      historicalPowerByCell,
      historicalTerosByCell,
      historicalSensorByKey,
      historicalLoading,
      centralHistoricalActive,
      resample: historicalResample,
      onResampleChange: setHistoricalResample,
    }),
    [
      selectedCells,
      hourlyStartDate,
      hourlyEndDate,
      stream,
      liveData,
      processedLiveData,
      cellSensorsById,
      historicalPowerByCell,
      historicalTerosByCell,
      historicalSensorByKey,
      historicalLoading,
      centralHistoricalActive,
      historicalResample,
    ],
  );

  const handleAddPanel = useCallback(
    (panelId) => {
      if (!isKnownPanelId(panelId)) return;
      setPanelOrder((prev) => {
        if (prev.includes(panelId)) return prev;
        const identity = chartIdentityForPanel(panelId, cellSensorsById);
        const alreadyShown = prev.some(
          (existing) => chartIdentityForPanel(existing, cellSensorsById) === identity,
        );
        if (alreadyShown) return prev;
        return [...prev, panelId];
      });
    },
    [cellSensorsById],
  );

  const handleEditEquation = useCallback((currentExpression) => {
    setEquationModalMode('edit');
    setEditingExpression(currentExpression);
    setAddEquationOpen(true);
  }, []);

  const handleSaveEquation = useCallback(
    (expression) => {
      if (!isDerivedPanelEntry(expression)) return;
      if (equationModalMode === 'edit' && editingExpression) {
        setPanelOrder((prev) =>
          prev.map((entry) => (entry === editingExpression ? expression : entry)),
        );
      } else {
        setPanelOrder((prev) => (prev.includes(expression) ? prev : [...prev, expression]));
      }
      setEditingExpression('');
      setEquationModalMode('add');
    },
    [equationModalMode, editingExpression],
  );

  const handleOpenAddEquation = useCallback(() => {
    setEquationModalMode('add');
    setEditingExpression('');
    setAddEquationOpen(true);
  }, []);

  const handleCloseEquationModal = useCallback(() => {
    setAddEquationOpen(false);
    setEditingExpression('');
    setEquationModalMode('add');
  }, []);

  const handleRemovePanel = useCallback((panelId) => {
    setPanelOrder((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((id) => id !== panelId);
    });
  }, []);

  // processing for WebSocket updates
  const processImmediateUpdate = useCallback(
    (data) => {
      if (processingRef.current) return;
      processingRef.current = true;

      try {
        // Always collect data in background
        backgroundStreamDataRef.current = [
          ...backgroundStreamDataRef.current,
          { ...data, receivedAt: new Date().toISOString() },
        ].slice(-200);

        // Update live data if streaming
        if (stream) {
          setLiveData((prevData) => {
            const newData = [
              ...prevData,
              {
                ...data,
                receivedAt: new Date().toISOString(),
              },
            ];
            return newData.slice(-100);
          });

          // Clear existing timeout
          if (clearTimeoutIdRef.current) {
            clearTimeout(clearTimeoutIdRef.current);
          }

          // Reset timeout when new data arrives
          initializeStreamingTimeouts();
        }
      } finally {
        processingRef.current = false;
      }
    },
    [stream, initializeStreamingTimeouts],
  );

  useEffect(() => {
    // Local Vite dev proxies /api but not /socket.io — connect to Flask directly.
    // Deployed builds (DirtViz, EC2 preview) proxy /socket.io/ on the same origin as the UI.
    const isLocalDev =
      window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    const socketUrl = isLocalDev ? 'http://localhost:8000' : window.location.origin;

    const socket = io(socketUrl, {
      transports: ['websocket'],
      upgrade: false,
      timeout: 20000,
      forceNew: true,
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      if (selectedCells.length > 0) {
        const cellIds = selectedCells.map((cell) => cell.id);
        socket.emit('subscribe_cells', { cellIds });
      }
    });

    socket.on('disconnect', () => {});
    socket.on('measurement_received', (data) => {
      processImmediateUpdate(data);
    });
    socket.on('connect_error', () => {});

    return () => {
      socket.disconnect();
      socketRef.current = null;
      if (clearTimeoutIdRef.current) {
        clearTimeout(clearTimeoutIdRef.current);
      }
    };
  }, [stream, processImmediateUpdate, selectedCells]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !socket.connected) return;

    if (selectedCells.length > 0) {
      const cellIds = selectedCells.map((cell) => cell.id);
      socket.emit('subscribe_cells', { cellIds });
    }
  }, [selectedCells]);

  // Smart date range functionality
  const {
    calculateSmartDateRange,
    showFallbackNotification,
    fallbackDates,
    showFallbackNotificationHandler,
    hideFallbackNotification,
  } = useSmartDateRange();

  // Restore panel layout from URL only when the layout param changes (not on cells refetch).
  useEffect(() => {
    const parsedLayout = parseLayoutParam(layoutParam);
    if (parsedLayout.length > 0) {
      setPanelOrder((prev) => {
        if (
          prev.length === parsedLayout.length &&
          prev.every((id, idx) => id === parsedLayout[idx])
        ) {
          isLayoutPendingRef.current = false;
          return prev;
        }
        return parsedLayout;
      });
    } else {
      isLayoutPendingRef.current = false;
    }
  }, [layoutParam]);

  const parsedUrlLayout = useMemo(() => parseLayoutParam(layoutParam), [layoutParam]);
  const hasUrlLayout = parsedUrlLayout.length > 0;
  // Depend on the selected IDs rather than the selectedCells array identity.
  // URL initialization can recreate the same cell objects after every query-param
  // update; treating that as a selection change cancels the active catalog fetch.
  const selectedCellIdsKey = useMemo(
    () => selectedCells.map((cell) => String(cell.id)).join(','),
    [selectedCells],
  );

  // Cell sensors + catalog (once); default panel order when no URL layout.
  useEffect(() => {
    if (!selectedCellIdsKey) {
      setCellSensorsById({});
      setAvailablePanelIds(null);
      prevLoadedCellIdsRef.current = null;
      return undefined;
    }

    const cellIds = selectedCellIdsKey.split(',');
    const currentCellIdSet = new Set(cellIds);

    const prev = prevLoadedCellIdsRef.current;
    const isAddingCells = isInteractiveCellAdd(prev, cellIds);
    const isSwappingCells = isCompleteCellSwap(prev, cellIds);

    let cancelled = false;

    Promise.all([fetchCellSensorsForCells(cellIds), fetchCatalogPanelIdsForCells(cellIds)]).then(
      ([sensors, catalogIds]) => {
        if (cancelled) return;
        // Publish the selection only after this request wins. URL synchronization
        // can restart the effect before the catalog request settles; updating the
        // ref earlier makes that restart forget an in-progress cell addition.
        prevLoadedCellIdsRef.current = currentCellIdSet;
        setCellSensorsById(sensors);
        setAvailablePanelIds(availablePanelIdsForCells(sensors, cellIds, catalogIds));

        if (!hasUrlLayout || isSwappingCells) {
          // No URL layout, or user replaced all cells with a completely different
          // set: compute the default panel order for the new selection so stale
          // panels from the previous cells don't linger.
          const defaultOrder = defaultPanelOrderFromFetched(sensors, cellIds, catalogIds);
          setPanelOrder(defaultOrder);
          setLayoutMismatchOpen(false);
          setLayoutMismatchPanels([]);
        } else if (isAddingCells) {
          // User added a new cell interactively. Append its new panels while
          // preserving the existing layout order, then dedupe equivalents.
          const newAvailable = availablePanelIdsForCells(sensors, cellIds, catalogIds);
          setPanelOrder((prevOrder) => mergePanelsForAddedCells(prevOrder, newAvailable, sensors));
        } else if (prev) {
          // Partial cell removal: prune panels that are no longer available for
          // the remaining cells, then dedupe equivalents.
          const newAvailable = availablePanelIdsForCells(sensors, cellIds, catalogIds);
          setPanelOrder((prevOrder) => {
            const pruned = prevOrder.filter(
              (panelId) => isDerivedPanelEntry(panelId) || newAvailable.has(panelId),
            );
            return dedupeEquivalentPanels(pruned, sensors);
          });
        } else {
          // Initial load with URL layout: respect existing layout and only dedupe equivalents.
          setPanelOrder((prevOrder) => dedupeEquivalentPanels(prevOrder, sensors));
        }
      },
    );

    return () => {
      cancelled = true;
    };
  }, [selectedCellIdsKey, hasUrlLayout]);

  // Warn when a URL layout includes panels unavailable for the selected cells.
  useEffect(() => {
    if (!hasUrlLayout || selectedCells.length === 0 || panelOrder.length === 0 || !availablePanelIds) {
      if (!hasUrlLayout) {
        setLayoutMismatchOpen(false);
        setLayoutMismatchPanels([]);
      }
      return undefined;
    }

    const missing = panelsMissingForCells(panelOrder, availablePanelIds);
    if (missing.length > 0) {
      setLayoutMismatchPanels(missing);
      setLayoutMismatchOpen(true);
    } else {
      setLayoutMismatchPanels([]);
      setLayoutMismatchOpen(false);
    }
  }, [selectedCells, hasUrlLayout, panelOrder, availablePanelIds]);

  // Initialize state from URL parameters
  useEffect(() => {
    if (!cells.data) return;

    const currentSearch = searchParams.toString();
    const isDashboardOriginated = isInitialized && currentSearch === lastDashboardSearchRef.current;

    if (isDashboardOriginated) {
      return;
    }

    lastDashboardSearchRef.current = currentSearch;

    const searchQueryCells = searchParams.get('cell_id');
    const searchQueryStartDate = searchParams.get('startDate');
    const searchQueryEndDate = searchParams.get('endDate');
    const searchQueryLayout = searchParams.get('layout');

    if (searchQueryLayout) {
      isLayoutPendingRef.current = true;
    } else {
      isLayoutPendingRef.current = false;
    }

    if (searchQueryCells && searchQueryCells.length > 0) {
      const selectedCellIds = searchQueryCells.split(',');
      const selectedCells = cells.data.filter((cell) => selectedCellIds.includes(cell.id.toString()));
      setSelectedCells(selectedCells);
    } else if (isInitialized) {
      setSelectedCells([]);
    }

    // Only treat URL dates as manual if they're different from the default dates
    if (searchQueryStartDate && searchQueryEndDate) {
      const parsedStartDate = DateTime.fromISO(searchQueryStartDate);
      const parsedEndDate = DateTime.fromISO(searchQueryEndDate);
      const defaultStart = DateTime.now().minus({ days: 14 });
      const defaultEnd = DateTime.now();

      // Check if URL dates are significantly different from defaults (more than 1 hour difference)
      const isManualSelection =
        Math.abs(parsedStartDate.diff(defaultStart, 'hours').hours) > 3 ||
        Math.abs(parsedEndDate.diff(defaultEnd, 'hours').hours) > 3;

      setStartDate(parsedStartDate);
      setEndDate(parsedEndDate);
      // Also set hourly dates so charts get the correct dates from URL
      setHourlyStartDate(parsedStartDate);
      setHourlyEndDate(parsedEndDate);

      // Only block smart date range if this appears to be a genuine manual selection
      if (isManualSelection && searchQueryCells) {
        setManualDateSelection(true);
        setHistoricalDatesReady(true);
      }
    } else if (isInitialized) {
      setManualDateSelection(false);
      setHistoricalDatesReady(false);
      smartDateRangeAppliedRef.current = false;
    }

    if (!isInitialized) {
      setIsInitialized(true);
    }
  }, [searchParams, cells.data, isInitialized]);

  // Apply smart date range when cells are selected (only if not manual selection and not already applied)
useEffect(() => {
  if (!isInitialized || manualDateSelection) return;
  if (smartDateRangeAppliedRef.current) return;
  if (selectedCells.length === 0) return;

  // Cancel any previous in-flight async call
  if (cancelSmartDateRef.current) {
    cancelSmartDateRef.current.cancelled = true;
  }
  const cancelToken = { cancelled: false };
  cancelSmartDateRef.current = cancelToken;

  const applySmartDateRange = async () => {
    setHistoricalDatesReady(false);
    try {
      const {
        startDate: smartStartDate,
        endDate: smartEndDate,
        isFallback,
      } = await calculateSmartDateRange(selectedCells);

      // Discard stale response if cell changed before this resolved
      if (cancelToken.cancelled) return;

      setStartDate(smartStartDate);
      setEndDate(smartEndDate);
      setHourlyStartDate(smartStartDate);
      setHourlyEndDate(smartEndDate);
      smartDateRangeAppliedRef.current = true;
      setHistoricalDatesReady(true);

      if (isFallback) {
        showFallbackNotificationHandler();
      }
    } catch (error) {
      if (!cancelToken.cancelled) {
        console.error('Error applying smart date range:', error);
        setHistoricalDatesReady(true);
      }
    }
  };

  applySmartDateRange();

  return () => {
    cancelToken.cancelled = true;
  };
}, [selectedCells, isInitialized, manualDateSelection, calculateSmartDateRange, showFallbackNotificationHandler]);
// ↑ smartDateRangeApplied REMOVED — it's a ref now, refs don't trigger re-renders


  // Sync state changes to URL
  useEffect(() => {
    if (!isInitialized) return;

    if (isLayoutPendingRef.current) {
      const parsedUrl = parseLayoutParam(searchParams.get('layout'));
      const isMatching =
        panelOrder.length === parsedUrl.length &&
        panelOrder.every((id, idx) => id === parsedUrl[idx]);
      if (!isMatching) {
        return;
      }
      isLayoutPendingRef.current = false;
    }

    const newParams = new URLSearchParams();

    if (selectedCells.length > 0) {
      newParams.set('cell_id', selectedCells.map((cell) => cell.id).join(','));
    }

    // Only write dates to URL if user manually selected them
    // Prevents smart-range dates from poisoning URL on reload
    if (manualDateSelection) {
      newParams.set('startDate', hourlyStartDate.toISO());
      newParams.set('endDate', hourlyEndDate.toISO());
    }

    // Only persist layout when at least one cell is selected.
    // Deselecting all cells clears it so stale panels don't appear on reload.
    applyLayoutToParams(newParams, selectedCells, panelOrder);

    if (newParams.toString() !== searchParams.toString()) {
      lastDashboardSearchRef.current = newParams.toString();
      setSearchParams(newParams, { replace: true });
    }
  }, [
    hourlyStartDate,
    hourlyEndDate,
    selectedCells,
    panelOrder,
    isInitialized,
    manualDateSelection,
    searchParams,
    setSearchParams,
  ]);


  const handleStartDateChange = (newStartDate) => {
    if (stream) {
      setStartDate(newStartDate);
    } else {
      setHourlyStartDate(newStartDate);
    }
    setManualDateSelection(true);
    setHistoricalDatesReady(true);
    smartDateRangeAppliedRef.current = true;
  };

  const handleEndDateChange = (newEndDate) => {
    if (stream) {
      setEndDate(newEndDate);
    } else {
      setHourlyEndDate(newEndDate);
    }
    setManualDateSelection(true);
    setHistoricalDatesReady(true);
    smartDateRangeAppliedRef.current = true; // ✅ new
  };

  // Move the end of the range to the present, which refetches the charts
  const handleFetchLatest = () => handleEndDateChange(DateTime.now());

  // Handle switching between streaming and hourly modes
  const handleStreamToggle = (newStreamMode) => {
    // Prevent enabling streaming for unauthenticated users
    if (newStreamMode && loggedIn === false) {
      return;
    }

    setStream(newStreamMode);
    if (newStreamMode) {
      setLiveData([...backgroundStreamDataRef.current]);

      // Initialize timeouts when streaming starts
      initializeStreamingTimeouts();

      setStartDate(hourlyStartDate);
      setEndDate(hourlyEndDate);
    } else {
      setLiveData([]);

      if (clearTimeoutIdRef.current) {
        clearTimeout(clearTimeoutIdRef.current);
        clearTimeoutIdRef.current = null;
      }

      setStartDate(hourlyStartDate);
      setEndDate(hourlyEndDate);
    }
  };

  // Handle cell selection changes
  const handleCellSelectionChange = (newSelectedCells) => {
  setSelectedCells(newSelectedCells);
  if (!manualDateSelection) {
    smartDateRangeAppliedRef.current = false; // instant reset, no setTimeout race
    setHistoricalDatesReady(false);
  }
};

  // Reset dashboard layout and selection to default state
  const handleResetLayout = () => {
    isLayoutPendingRef.current = false;
    setSelectedCells([]);
    setPanelOrder([]);
    setManualDateSelection(false);
    smartDateRangeAppliedRef.current = false;
    setHistoricalDatesReady(false);

    // Clear cell, layout, and date parameters from the URL
    const newParams = new URLSearchParams(searchParams);
    newParams.delete('cell_id');
    newParams.delete('layout');
    newParams.delete('startDate');
    newParams.delete('endDate');
    lastDashboardSearchRef.current = newParams.toString();
    setSearchParams(newParams);
  };


  useEffect(() => {
    if (selectedCells.length === 0 || panelOrder.length > 0) {
      setShowNoDataMessage(false);
      return;
    }

    setShowNoDataMessage(false);

    const checkForCharts = () => {
      const chartContainers = document.querySelectorAll('canvas');
      const hasVisibleCharts = chartContainers.length > 0;
      setShowNoDataMessage(!hasVisibleCharts);
    };

    const timer1 = setTimeout(checkForCharts, 500);
    const timer2 = setTimeout(checkForCharts, 1500);
    const timer3 = setTimeout(checkForCharts, 3000);

    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
      clearTimeout(timer3);
    };
  }, [selectedCells, startDate, endDate, stream, panelOrder]);

  // Disable streaming when user logs out
  useEffect(() => {
    if (loggedIn === false && stream) {
      setStream(false);
      setLiveData([]);

      if (clearTimeoutIdRef.current) {
        clearTimeout(clearTimeoutIdRef.current);
        clearTimeoutIdRef.current = null;
      }
    }
  }, [loggedIn, stream]);

  const showPanelSection = selectedCells.length > 0;

  return (
    <Box sx={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
      <TopNav />
      <Box sx={{ flex: 1, overflowY: 'auto', background: '#FFFFFF' }}>
        <DateRangeNotification
          open={showFallbackNotification}
          onClose={hideFallbackNotification}
          fallbackStartDate={fallbackDates.start}
          fallbackEndDate={fallbackDates.end}
        />
        <LayoutMismatchNotification
          open={layoutMismatchOpen}
          onClose={() => setLayoutMismatchOpen(false)}
          missingPanelIds={layoutMismatchPanels}
        />
        <Stack
          direction='column'
          divider={<Divider orientation='horizontal' flexItem />}
          justifyContent='spaced-evently'
          sx={{ minHeight: '100vh', boxSizing: 'border-box' }}
        >
          {/* Responsive Header - Mobile vs Desktop Layout */}
          {isMobile ? (
            // Mobile layout - Two bars for better mobile UX
            <Box sx={{ px: 3, py: 2 }}>
              <Stack spacing={2}>
                {/* First bar: Navigation + Cell Selection */}
                <Stack direction='row' spacing={2} alignItems='center' sx={{ width: '100%', minWidth: 0 }}>
                  <BackBtn />
                  <Box sx={{ flexGrow: 1, flexBasis: 0, minWidth: 0 }}>
                    <CellSelect
                      selectedCells={selectedCells}
                      setSelectedCells={handleCellSelectionChange}
                      axiosPrivate={axiosPrivate}
                    />
                  </Box>
                  <Button
                    variant='outlined'
                    color='primary'
                    size='small'
                    startIcon={<RestartAltIcon />}
                    onClick={handleResetLayout}
                    disabled={selectedCells.length === 0}
                    sx={{ flexShrink: 0 }}
                  >
                    Reset
                  </Button>
                </Stack>
                {/* Second bar: Date Range + Controls */}
                <Stack
                  direction='row'
                  spacing={2}
                  alignItems='center'
                  justifyContent='space-between'
                  sx={{ flexWrap: 'wrap', gap: 1 }}
                >
                  {!stream && (
                    <>
                      <DateRangeSel
                        startDate={hourlyStartDate}
                        endDate={hourlyEndDate}
                        setStartDate={handleStartDateChange}
                        setEndDate={handleEndDateChange}
                      />
                      <FetchLatestBtn onClick={handleFetchLatest} disabled={selectedCells.length === 0} />
                    </>
                  )}
                  {stream && (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Box
                        sx={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          backgroundColor: 'success.main',
                        }}
                      />
                      <Typography variant='body2' color='text.secondary'>
                        Live
                      </Typography>
                    </Box>
                  )}
                  <Box sx={{ flexGrow: 1 }} /> {/* Spacer to push toggle to right */}
                  <Stack direction='row' spacing={1} alignItems='center'>
                    {!stream && !cells.isLoading && !cells.isError && <ArchiveModal cells={cells} />}
                    {!stream && (
                      <DownloadBtn
                        cells={selectedCells}
                        panelOrder={panelOrderForFetch}
                        historicalPowerByCell={historicalPowerByCell}
                        historicalTerosByCell={historicalTerosByCell}
                        historicalSensorByKey={historicalSensorByKey}
                        cellSensorsById={cellSensorsById}
                        historicalLoading={historicalLoading}
                      />
                    )}
                    <StreamToggle isStreaming={stream} onToggle={handleStreamToggle} />
                  </Stack>
                </Stack>
              </Stack>
            </Box>
          ) : (
            // Desktop layout - Single bar (original layout preserved)
            <Stack direction='row' alignItems='center' sx={{ p: 2 }} spacing={3}>
              <BackBtn />
              <Box sx={{ flexGrow: 1, maxWidth: '30%' }}>
                <CellSelect
                  selectedCells={selectedCells}
                  setSelectedCells={handleCellSelectionChange}
                  axiosPrivate={axiosPrivate}
                />
              </Box>
              <Button variant='outlined' color='primary' startIcon={<RestartAltIcon />} onClick={handleResetLayout} disabled={selectedCells.length === 0} sx={{ height: 40 }}>Reset Layout</Button>
              <Box display='flex' justifyContent='center' alignItems='center'>
                {!stream ? (
                  <>
                    <DateRangeSel
                      startDate={hourlyStartDate}
                      endDate={hourlyEndDate}
                      setStartDate={handleStartDateChange}
                      setEndDate={handleEndDateChange}
                    />
                    <FetchLatestBtn onClick={handleFetchLatest} disabled={selectedCells.length === 0} />
                  </>
                ) : (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Box
                      sx={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        backgroundColor: 'success.main',
                      }}
                    />
                    <Typography variant='body2' color='text.secondary'>
                      Live
                    </Typography>
                  </Box>
                )}
              </Box>
              <Box sx={{ flexGrow: 1 }} /> {/* Spacer to push controls to right */}
              <Stack direction='row' spacing={1} alignItems='center'>
                {!stream && (!cells.isLoading && !cells.isError ? <ArchiveModal cells={cells} /> : <span />)}
                {!stream && (
                  <DownloadBtn
                    cells={selectedCells}
                    panelOrder={panelOrderForFetch}
                    historicalPowerByCell={historicalPowerByCell}
                    historicalTerosByCell={historicalTerosByCell}
                    historicalSensorByKey={historicalSensorByKey}
                    cellSensorsById={cellSensorsById}
                    historicalLoading={historicalLoading}
                  />
                )}
                <StreamToggle isStreaming={stream} onToggle={handleStreamToggle} />
              </Stack>
            </Stack>
          )}
          {selectedCells.length === 0 ? (
            <Box display='flex' justifyContent='center' alignItems='center' sx={{ minHeight: 'calc(100vh - 120px)' }}>
              <Box textAlign='center'>
                <Typography variant='h4' color='primary' gutterBottom>
                  Welcome to ENTS Dashboard
                </Typography>
                <Typography variant='h6' color='text.secondary'>
                  Please select one or more cells above to view environmental sensor data
                </Typography>
              </Box>
            </Box>
          ) : showNoDataMessage && panelOrder.length === 0 ? (
            <Box display='flex' justifyContent='center' alignItems='center' sx={{ minHeight: 'calc(100vh - 120px)' }}>
              <Box textAlign='center'>
                <Typography variant='body1' color='text.secondary'>
                  No data available for the selected cells and date range
                </Typography>
              </Box>
            </Box>
          ) : (
            <>
              {/* Top charts: draggable panel grid + add/remove */}
              <Box
                sx={{
                  width: '100%',
                  p: showPanelSection ? 2 : 0,
                  minHeight: showPanelSection ? 'auto' : 0,
                }}
              >
                <DashboardPanelActions
                  onAddChart={() => setAddChartOpen(true)}
                  onAddEquation={handleOpenAddEquation}
                  panelColumns={panelColumns}
                  onPanelColumnsChange={setPanelColumns}
                />
                <DashboardPanelGrid
                  panelOrder={panelOrder}
                  onPanelOrderChange={setPanelOrder}
                  onRemovePanel={handleRemovePanel}
                  onEditEquation={handleEditEquation}
                  panelColumns={panelColumns}
                  chartProps={panelChartProps}
                />
                <AddChartModal
                  open={addChartOpen}
                  onClose={() => setAddChartOpen(false)}
                  selectedCells={selectedCells}
                  panelOrder={panelOrder}
                  cellSensorsById={cellSensorsById}
                  onAddPanel={handleAddPanel}
                />
                <AddEquationModal
                  open={addEquationOpen}
                  onClose={handleCloseEquationModal}
                  onSave={handleSaveEquation}
                  selectedCells={selectedCells}
                  initialExpression={editingExpression}
                  mode={equationModalMode}
                />
              </Box>
            </>
          )}
        </Stack>

        {/* 
        TODO: Alternative layout structure from main branch - currently commented out
        to preserve conditional rendering functionality. This structure has better spacing
        and responsive design but doesn't include conditional rendering callbacks.
        
        <Divider sx={{ backgroundColor: '#e0e0e0' }} />

        <Stack
          direction='column'
          divider={<Divider orientation='horizontal' flexItem />}
          justifyContent='space-evenly'
          spacing={4}
          sx={{
            width: '100%',
            boxSizing: 'border-box',
            py: 3,
            px: { xs: 2, sm: 3, md: 4 },
          }}
        >
          <Box sx={{ px: { xs: 2, sm: 3, md: 4 } }}>
            <Grid container spacing={3} columns={{ xs: 4, sm: 8, md: 12 }}>
              <PowerCharts 
                cells={selectedCells} 
                {...(!stream && { startDate, endDate })}
                stream={stream} 
                liveData={liveData} 
              />
              <TerosCharts 
                cells={selectedCells} 
                {...(!stream && { startDate, endDate })}
                stream={stream} 
                liveData={liveData} 
              />
            </Grid>
          </Box>
          <Box sx={{ py: 2, px: { xs: 2, sm: 3, md: 4 } }}>
            <UnifiedChart type="soilPot" cells={selectedCells} {...(!stream && { startDate, endDate })} stream={stream} liveData={liveData} />
          </Box>
          <Box sx={{ py: 2, px: { xs: 2, sm: 3, md: 4 } }}>
            <UnifiedChart type="presHum" cells={selectedCells} {...(!stream && { startDate, endDate })} stream={stream} liveData={liveData} />
          </Box>
          <Box sx={{ py: 2, px: { xs: 2, sm: 3, md: 4 } }}>
            <UnifiedChart type="sensor" cells={selectedCells} {...(!stream && { startDate, endDate })} stream={stream} liveData={liveData} />
          </Box>
          <Box sx={{ py: 2, px: { xs: 2, sm: 3, md: 4 } }}>
            <UnifiedChart type="co2" cells={selectedCells} {...(!stream && { startDate, endDate })} stream={stream} liveData={liveData} />
          </Box>
          <Box sx={{ py: 2, px: { xs: 2, sm: 3, md: 4 } }}>
            <UnifiedChart type="soilHum" cells={selectedCells} {...(!stream && { startDate, endDate })} stream={stream} liveData={liveData} />
          </Box>
          <Box sx={{ py: 2, px: { xs: 2, sm: 3, md: 4 } }}>
            <UnifiedChart type="waterPress" cells={selectedCells} {...(!stream && { startDate, endDate })} stream={stream} liveData={liveData} />
          </Box>
          <Box sx={{ py: 2, px: { xs: 2, sm: 3, md: 4 } }}>
            <UnifiedChart type="waterFlow" cells={selectedCells} {...(!stream && { startDate, endDate })} stream={stream} liveData={liveData} />
          </Box>
        </Stack>

        <Box sx={{ height: { xs: '60px', sm: '80px', md: '100px' } }} />
        */}
      </Box>
    </Box>
  );
}
export default Dashboard;
