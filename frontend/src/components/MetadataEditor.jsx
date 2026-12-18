import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import {
  Box,
  Button,
  IconButton,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import PropTypes from 'prop-types';
import React, { useState } from 'react';
import { createRowId, metadataToRows, parseMetadataJson, rowsToMetadata } from './metadataUtils';

/**
 * Key-value pair and JSON text editor for arbitrary cell JSONB metadata.
 */
function MetadataEditor({ rows, rowErrors, onRowsChange, onErrorChange }) {
  const [mode, setMode] = useState('kv');
  const [jsonText, setJsonText] = useState('');
  const [jsonError, setJsonError] = useState(null);

  const hasRowErrors = Object.keys(rowErrors).length > 0;

  const handleModeChange = (event, nextMode) => {
    if (!nextMode || nextMode === mode) {
      return;
    }
    if (nextMode === 'json') {
      if (hasRowErrors) {
        return;
      }
      const { metadata } = rowsToMetadata(rows);
      setJsonText(Object.keys(metadata).length > 0 ? JSON.stringify(metadata, null, 2) : '');
      setJsonError(null);
      onErrorChange(false);
      setMode('json');
      return;
    }
    if (jsonError) {
      return;
    }
    setJsonError(null);
    onErrorChange(false);
    setMode('kv');
  };

  const applyJsonText = (value) => {
    setJsonText(value);
    const { metadata, error } = parseMetadataJson(value);
    if (error) {
      setJsonError(error);
      onErrorChange(true);
      return;
    }
    setJsonError(null);
    onErrorChange(false);
    onRowsChange(metadataToRows(metadata));
  };

  const handleJsonChange = (event) => {
    applyJsonText(event.target.value);
  };

  const handleJsonKeyDown = (event) => {
    if (event.key !== 'Tab' || event.shiftKey) {
      return;
    }
    event.preventDefault();
    const target = event.target;
    const start = target.selectionStart ?? jsonText.length;
    const end = target.selectionEnd ?? jsonText.length;
    const nextValue = `${jsonText.slice(0, start)}  ${jsonText.slice(end)}`;
    applyJsonText(nextValue);
    window.requestAnimationFrame(() => {
      target.selectionStart = start + 2;
      target.selectionEnd = start + 2;
    });
  };

  const handleAddRow = () => {
    onRowsChange([...rows, { id: createRowId(), key: '', value: '' }]);
  };

  const handleFieldChange = (rowId, field) => (event) => {
    const { value } = event.target;
    onRowsChange(
      rows.map((row) => {
        if (row.id !== rowId) {
          return row;
        }
        const updated = { ...row, [field]: value };
        if (field === 'key') {
          delete updated.isLoaded;
        }
        if (field === 'value') {
          delete updated.hasOriginalValue;
        }
        return updated;
      }),
    );
  };

  const handleRemoveRow = (rowId) => {
    onRowsChange(rows.filter((row) => row.id !== rowId));
  };

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1, gap: 1 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Typography variant='body2' sx={{ fontWeight: 600, color: '#374151' }}>
            Metadata
          </Typography>
          <ToggleButtonGroup
            size='small'
            exclusive
            value={mode}
            onChange={handleModeChange}
            aria-label='Metadata editor mode'
            sx={{
              '& .MuiToggleButton-root': {
                textTransform: 'none',
                py: 0.25,
                px: 1,
                fontSize: '0.75rem',
                fontWeight: 600,
                color: '#6b7280',
                '&.Mui-selected': {
                  color: '#588157',
                  backgroundColor: 'rgba(88, 129, 87, 0.12)',
                  '&:hover': {
                    backgroundColor: 'rgba(88, 129, 87, 0.18)',
                  },
                },
              },
            }}
          >
            <ToggleButton value='kv' disabled={Boolean(jsonError)}>
              Key / Value
            </ToggleButton>
            <ToggleButton value='json' disabled={hasRowErrors}>
              JSON
            </ToggleButton>
          </ToggleButtonGroup>
        </Box>
        {mode === 'kv' && (
          <Button
            size='small'
            startIcon={<AddIcon />}
            onClick={handleAddRow}
            sx={{
              textTransform: 'none',
              color: '#588157',
              fontWeight: 600,
              '&:hover': { backgroundColor: 'rgba(88, 129, 87, 0.08)' },
            }}
          >
            Add field
          </Button>
        )}
      </Box>

      {mode === 'json' && (
        <TextField
          label='Metadata JSON'
          multiline
          minRows={4}
          maxRows={10}
          fullWidth
          value={jsonText}
          onChange={handleJsonChange}
          onKeyDown={handleJsonKeyDown}
          placeholder='{"sand": 0.4, "silt": 0.2}'
          InputLabelProps={{ shrink: true }}
          error={Boolean(jsonError)}
          helperText={
            jsonError || 'Enter a JSON object or leave blank for empty metadata. Press Shift+Tab to leave field.'
          }
          sx={{
            '& .MuiOutlinedInput-root': {
              borderRadius: '8px',
              fontFamily: 'monospace',
              fontSize: '0.85rem',
            },
          }}
        />
      )}

      {mode === 'kv' && rows.length === 0 && (
        <Typography variant='caption' sx={{ color: '#6b7280', display: 'block' }}>
          Optional key-value properties (e.g., sand: 0.4, silt: 0.2).
        </Typography>
      )}

      {mode === 'kv' && rows.length > 0 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          {rows.map((row, index) => {
            const keyError = rowErrors[row.id];
            return (
              <Box key={row.id} sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
                <TextField
                  label={`Key ${index + 1}`}
                  size='small'
                  value={row.key}
                  onChange={handleFieldChange(row.id, 'key')}
                  placeholder='e.g., sand'
                  InputLabelProps={{ shrink: true }}
                  error={Boolean(keyError)}
                  helperText={keyError || ''}
                  sx={{
                    flex: 1,
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '8px',
                    },
                  }}
                />
                <TextField
                  label={`Value ${index + 1}`}
                  size='small'
                  value={row.value}
                  onChange={handleFieldChange(row.id, 'value')}
                  placeholder='e.g., 0.4'
                  InputLabelProps={{ shrink: true }}
                  sx={{
                    flex: 1,
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '8px',
                    },
                  }}
                />
                <IconButton
                  size='small'
                  aria-label={`Remove metadata field ${index + 1}`}
                  onClick={() => handleRemoveRow(row.id)}
                  sx={{
                    mt: 0.5,
                    color: '#6b7280',
                    '&:hover': { color: '#d32f2f', backgroundColor: 'rgba(211, 47, 47, 0.08)' },
                  }}
                >
                  <DeleteOutlineIcon fontSize='small' />
                </IconButton>
              </Box>
            );
          })}
        </Box>
      )}
    </Box>
  );
}

MetadataEditor.propTypes = {
  rows: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      key: PropTypes.string.isRequired,
      value: PropTypes.string.isRequired,
    }),
  ).isRequired,
  rowErrors: PropTypes.objectOf(PropTypes.string),
  onRowsChange: PropTypes.func.isRequired,
  onErrorChange: PropTypes.func,
};

MetadataEditor.defaultProps = {
  rowErrors: {},
  onErrorChange: () => {},
};

export default MetadataEditor;
