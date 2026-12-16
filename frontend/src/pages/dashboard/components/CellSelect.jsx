import {
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Box,
  Typography,
  Chip,
  Autocomplete,
  TextField,
  Divider,
} from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import ClearIcon from '@mui/icons-material/Clear';
import PropTypes from 'prop-types';
import { React, useMemo, useState, useEffect } from 'react';
import { useCells } from '../../../services/cell';
import { getDataAvailability } from '../../../services/dataAvailability';
import { useTags, getCellsByTag } from '../../../services/tag';
import { CELL_HEALTH_COLORS, computeCellHealthStatus } from './cellHealthUtils';


function CellSelect({ selectedCells, setSelectedCells }) {
  const cells = useCells();
  const { data: tags = [] } = useTags();

  const [selectedTags, setSelectedTags] = useState([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [taggedCellIds, setTaggedCellIds] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [cellHealthMap, setCellHealthMap] = useState({});
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthError, setHealthError] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Create a master lookup map for all cells by ID
  const cellsById = useMemo(() => {
    const map = new Map();
    if (cells.data && Array.isArray(cells.data)) {
      cells.data.forEach((cell) => {
        if (cell && cell.id) {
          map.set(cell.id, cell);
        }
      });
    }
    return map;
  }, [cells.data]);

  // Fetch cells for selected tags
  useEffect(() => {
    if (selectedTags.length === 0) {
      setTaggedCellIds([]);
      return;
    }

    const fetchTaggedCells = async () => {
      try {
        const allTaggedCells = new Set();

        for (const tag of selectedTags) {
          if (tag && tag.id) {
            const response = await getCellsByTag(tag.id);
            if (response.cells && Array.isArray(response.cells)) {
              response.cells.forEach((cell) => {
                if (cell && cell.id) {
                  allTaggedCells.add(cell.id);
                }
              });
            }
          }
        }

        setTaggedCellIds(Array.from(allTaggedCells));
      } catch (error) {
        console.error('Error fetching tagged cells:', error);
        setTaggedCellIds([]);
      }
    };

    fetchTaggedCells();
  }, [selectedTags]);

  // Filter cells by selected tags
  const filteredCells = useMemo(() => {
    if (!cells.data || !Array.isArray(cells.data)) return [];
    if (selectedTags.length === 0) return cells.data;

    return cells.data.filter((cell) => {
      return cell && cell.id && taggedCellIds.includes(cell.id);
    });
  }, [cells.data, selectedTags, taggedCellIds]);

  // Normalize selectedCells
  const safeSelectedCells = useMemo(() => {
    if (!Array.isArray(selectedCells)) return [];
    const normalized = [];
    const seenIds = new Set();
    
    selectedCells.forEach((cell) => {
      if (cell && cell.id && !seenIds.has(cell.id)) {
        const masterCell = cellsById.get(cell.id);
        if (masterCell) {
          normalized.push(masterCell);
          seenIds.add(cell.id);
        }
      }
    });
    
    return normalized;
  }, [selectedCells, cellsById]);

  // Create a Set of selected cell IDs for quick lookup
  const selectedCellIds = useMemo(() => {
    return new Set(safeSelectedCells.map((cell) => cell.id));
  }, [safeSelectedCells]);

  // Further filter by search query
  const searchableCells = useMemo(() => {
    if (!Array.isArray(filteredCells)) return [];
    
    let result = filteredCells.filter((cell) => cell && cell.id && !cell.archive);
    
    // Apply search filter
    if (searchQuery && searchQuery.trim()) {
      const query = searchQuery.toLowerCase().trim();
      result = result.filter((cell) => {
        const name = (cell.name || '').toLowerCase();
        const idStr = String(cell.id || '');
        return name.includes(query) || idStr.includes(query);
      });
    }
    
    return result.sort((a, b) => {
      const selectedOrder = Number(selectedCellIds.has(b.id)) - Number(selectedCellIds.has(a.id));
      return selectedOrder || (a?.name || '').localeCompare(b?.name || '');
    });
  }, [filteredCells, searchQuery, selectedCellIds]);

  const activeCellIdsKey = useMemo(() => {
    if (!Array.isArray(filteredCells)) return '';
    return filteredCells
      .filter((cell) => cell && cell.id && !cell.archive)
      .map((cell) => cell.id)
      .join(',');
  }, [filteredCells]);

  // Fetch per-cell server receipt health only when the cell selection drawer is open
  useEffect(() => {
    if (!dropdownOpen || !activeCellIdsKey) {
      return undefined;
    }

    let cancelled = false;
    const ids = activeCellIdsKey.split(',').map(Number).filter(Boolean);
    if (ids.length === 0) {
      return undefined;
    }

    setNowMs(Date.now());
    setHealthLoading(true);
    setHealthError(false);
    getDataAvailability(ids)
      .then((res) => {
        if (!cancelled) {
          if (res && res.cells) {
            setCellHealthMap((prev) => ({ ...prev, ...res.cells }));
          }
          setHealthLoading(false);
          setHealthError(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHealthLoading(false);
          setHealthError(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [dropdownOpen, activeCellIdsKey]);

  // Keep relative "Last uplink X ago" labels fresh while the drawer stays open (no API polling)
  useEffect(() => {
    if (!dropdownOpen) {
      return undefined;
    }

    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 30000);

    return () => clearInterval(timer);
  }, [dropdownOpen]);

  // MOVED: Early returns now come AFTER all hooks
  if (cells.isLoading) {
    return <span>Loading...</span>;
  }

  if (cells.isError) {
    return <span>Error: {cells.error?.message || 'Failed to load cells'}</span>;
  }

  return (
    <FormControl sx={{ width: 1, maxWidth: 600 }}>
      <InputLabel id="cell-select">Cell</InputLabel>
      <Select
        labelId="cell-select-label"
        id="cell-select"
        value={safeSelectedCells}
        multiple
        label="Cell"
        open={dropdownOpen}
        onOpen={() => setDropdownOpen(true)}
        onClose={() => {
          setDropdownOpen(false);
          setSearchQuery('');
        }}
        onChange={(e) => {
          const newValue = Array.isArray(e.target.value)
            ? e.target.value.filter((cell) => cell && cell.id)
            : [];
          
          const uniqueMap = new Map();
          newValue.forEach((cell) => {
            if (cell && cell.id) {
              uniqueMap.set(cell.id, cell);
            }
          });
          setSelectedCells(Array.from(uniqueMap.values()));
        }}
        renderValue={(selected) => {
          if (!selected || selected.length === 0) return '';
          return selected.map((cell) => cell.name || 'Unnamed').join(', ');
        }}
        MenuProps={{
          PaperProps: {
            sx: { maxHeight: 450, width: 400 },
          },
          autoFocus: false,
        }}
      >
        {/* Selection Summary + Clear All */}
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 2, py: 1 }}>
          <Typography variant="caption" sx={{ color: '#999', fontStyle: 'italic' }}>
            {safeSelectedCells.length > 0
              ? `${safeSelectedCells.length} cell${safeSelectedCells.length !== 1 ? 's' : ''} selected`
              : 'Select cells from the list below'}
          </Typography>
          {safeSelectedCells.length > 0 && (
            <Chip
              label="Clear All"
              size="small"
              icon={<ClearIcon sx={{ fontSize: 14 }} />}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedCells([]);
                setSelectedTags([]);
                setSearchQuery('');
              }}
              sx={{
                cursor: 'pointer',
                backgroundColor: '#fce4ec',
                color: '#c62828',
                '& .MuiChip-icon': { color: '#c62828' },
                '&:hover': { backgroundColor: '#ef9a9a' },
              }}
            />
          )}
        </Box>

        <Divider />

        {/* Tag Filter Section */}
        <Box sx={{ p: 2, borderBottom: '1px solid #e0e0e0' }}>
          <Typography variant="subtitle2" sx={{ mb: 1, color: '#666' }}>
            Filter by Tags
          </Typography>
          <Autocomplete
            multiple
            size="small"
            options={Array.isArray(tags) ? tags.filter((tag) => tag && tag.id) : []}
            getOptionLabel={(option) => option?.name || 'Unknown'}
            value={selectedTags}
            onChange={(event, newValue) => {
              setSelectedTags(newValue);
            }}
            renderTags={(value, getTagProps) =>
              value.map((option, index) => (
                <Chip
                  key={option.id}
                  label={option.name || 'Unknown'}
                  {...getTagProps({ index })}
                  size="small"
                  sx={{
                    backgroundColor: '#e8f5e8',
                    color: '#2e7d32',
                    '& .MuiChip-deleteIcon': {
                      color: '#2e7d32',
                    },
                  }}
                />
              ))
            }
            renderInput={(params) => (
              <TextField
                {...params}
                placeholder={
                  selectedTags.length === 0 ? 'Select tags to filter' : ''
                }
                variant="outlined"
                size="small"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
              />
            )}
            isOptionEqualToValue={(option, value) => option?.id === value?.id}
            sx={{ width: '100%' }}
          />
          {selectedTags.length > 0 && (
            <Typography
              variant="caption"
              sx={{ mt: 1, display: 'block', color: '#666' }}
            >
              Showing {filteredCells.filter((cell) => cell && !cell.archive).length} cells with selected tags
            </Typography>
          )}
        </Box>

        <Divider />

        {/* Search Box */}
        <Box sx={{ p: 2, borderBottom: '1px solid #e0e0e0' }}>
          <Typography variant="subtitle2" sx={{ mb: 1, color: '#666' }}>
            Search by Cell
          </Typography>
          <TextField
            fullWidth
            placeholder="Type to search by name or ID..."
            variant="outlined"
            size="small"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          />
        </Box>

        <Divider />

        {/* Cell List */}
        {Array.isArray(searchableCells) && searchableCells.length > 0
          ? searchableCells.map((cell) => {
              const isSelected = selectedCellIds.has(cell.id);
              const label = cell.name || 'Unnamed Cell';
              const parts = searchQuery
                ? label.split(new RegExp(`(${searchQuery})`, 'gi'))
                : [label];
              const cachedHealth = cellHealthMap[String(cell.id)];
              let health;
              if (cachedHealth) {
                health = computeCellHealthStatus(cachedHealth, nowMs);
              } else if (healthLoading) {
                health = {
                  status: 'loading',
                  color: CELL_HEALTH_COLORS.no_data,
                  label: 'Loading health…',
                };
              } else if (healthError) {
                health = {
                  status: 'error',
                  color: CELL_HEALTH_COLORS.no_data,
                  label: 'Health unavailable',
                };
              } else {
                health = computeCellHealthStatus(null, nowMs);
              }

              return (
                <MenuItem
                  value={cell}
                  key={cell.id}
                  sx={{
                    py: 1,
                    backgroundColor: isSelected ? 'rgba(25, 118, 210, 0.08)' : 'transparent',
                    '&:hover': {
                      backgroundColor: isSelected
                        ? 'rgba(25, 118, 210, 0.12)'
                        : 'rgba(0, 0, 0, 0.04)',
                    },
                  }}
                >
                  <Box sx={{ display: 'flex', flexDirection: 'column', width: '100%', gap: 0.25 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', width: '100%', gap: 1 }}>
                      {isSelected && (
                        <CheckIcon sx={{ fontSize: 18, color: 'primary.main' }} />
                      )}
                      <Box
                        component="span"
                        data-testid={`cell-health-dot-${cell.id}`}
                        aria-label={health.label}
                        sx={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          backgroundColor: health.color,
                          flexShrink: 0,
                        }}
                      />
                      <Typography
                        variant="body2"
                        sx={{
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          fontWeight: isSelected ? 600 : 400,
                        }}
                      >
                        {parts.map((part, index) => (
                          <span
                            key={index}
                            style={{
                              fontWeight:
                                searchQuery &&
                                part.toLowerCase() === searchQuery.toLowerCase()
                                  ? 700
                                  : 'inherit',
                            }}
                          >
                            {part}
                          </span>
                        ))}
                      </Typography>
                    </Box>
                    <Typography
                      variant="caption"
                      data-testid={`cell-health-label-${cell.id}`}
                      sx={{ color: 'text.secondary', pl: isSelected ? 3.25 : 2 }}
                    >
                      {health.label}
                    </Typography>
                  </Box>
                </MenuItem>
              );
            })
          : (
            <MenuItem disabled>
              <Typography variant="body2" sx={{ color: '#999', fontStyle: 'italic' }}>
                {searchQuery ? 'No cells match your search' : 'No cells available'}
              </Typography>
            </MenuItem>
          )}

      </Select>
    </FormControl>
  );
}

CellSelect.propTypes = {
  selectedCells: PropTypes.array,
  setSelectedCells: PropTypes.func.isRequired,
};

export default CellSelect;
