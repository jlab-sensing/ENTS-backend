import {
  Alert,
  Autocomplete,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
} from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import PropTypes from 'prop-types';
import { useState } from 'react';
import { alertErrorMessage, useAddAlert } from '../../../services/alert';
import { fetchSensorCatalog } from '../../../services/catalog';
import { useCells } from '../../../services/cell';
import { alertMeasurements } from './alertMeasurements';

const EMPTY_FORM = { cell: null, measurement: null, condition: 'above', threshold: '', url: '' };

function AddAlertModal({ axiosPrivate }) {
  const [isOpen, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const { data: cells = [] } = useCells();
  const {
    data: catalog = [],
    isFetching,
    isError: hasCatalogError,
    refetch: refetchCatalog,
  } = useQuery({
    queryKey: ['alert measurements', form.cell?.id],
    queryFn: () => fetchSensorCatalog(form.cell.id),
    enabled: Boolean(form.cell),
  });
  const addAlert = useAddAlert(axiosPrivate);

  const measurements = alertMeasurements(catalog);
  const hasNoData = Boolean(form.cell) && !isFetching && !hasCatalogError && measurements.length === 0;
  const isComplete = form.cell && form.measurement && form.threshold !== '' && form.url.trim();

  const change = (changes) => setForm((current) => ({ ...current, ...changes }));

  const handleOpen = () => {
    setForm(EMPTY_FORM);
    addAlert.reset();
    setOpen(true);
  };

  // Not while saving, since the request would then close the next form when done
  const handleClose = () => {
    if (!addAlert.isLoading) setOpen(false);
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    addAlert.mutate(
      {
        cell_id: form.cell.id,
        sensor: form.measurement.sensor,
        measurement: form.measurement.measurement,
        condition: form.condition,
        threshold: Number(form.threshold),
        url: form.url.trim(),
      },
      { onSuccess: () => setOpen(false) },
    );
  };

  return (
    <>
      <Button variant='contained' color='success' onClick={handleOpen}>
        Add alert
      </Button>
      <Dialog open={isOpen} onClose={handleClose} fullWidth maxWidth='sm'>
        <form onSubmit={handleSubmit}>
          <DialogTitle>Add alert</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              <Autocomplete
                options={cells}
                value={form.cell}
                getOptionLabel={(cell) => cell.name}
                getOptionKey={(cell) => cell.id}
                isOptionEqualToValue={(option, value) => option.id === value.id}
                onChange={(_, cell) => change({ cell, measurement: null })}
                renderInput={(params) => <TextField {...params} label='Cell' />}
              />
              <Autocomplete
                options={measurements}
                value={form.measurement}
                disabled={!form.cell}
                loading={isFetching}
                groupBy={(option) => option.sensor}
                getOptionLabel={(option) => option.measurement}
                getOptionKey={(option) => `${option.sensor}:${option.measurement}`}
                isOptionEqualToValue={(option, value) =>
                  option.sensor === value.sensor && option.measurement === value.measurement
                }
                onChange={(_, measurement) => change({ measurement })}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label='Measurement'
                    helperText={hasNoData ? 'This cell has no data yet.' : undefined}
                  />
                )}
              />
              {hasCatalogError && (
                <Alert
                  severity='error'
                  action={
                    <Button color='inherit' size='small' disabled={isFetching} onClick={() => refetchCatalog()}>
                      Retry
                    </Button>
                  }
                >
                  Could not load the measurements of this cell.
                </Alert>
              )}
              <Stack direction='row' spacing={2}>
                <TextField
                  select
                  label='Condition'
                  value={form.condition}
                  onChange={(event) => change({ condition: event.target.value })}
                  sx={{ minWidth: 130 }}
                >
                  <MenuItem value='above'>Above</MenuItem>
                  <MenuItem value='below'>Below</MenuItem>
                </TextField>
                <TextField
                  fullWidth
                  type='number'
                  inputProps={{ step: 'any' }}
                  label={form.measurement?.unit ? `Threshold (${form.measurement.unit})` : 'Threshold'}
                  value={form.threshold}
                  onChange={(event) => change({ threshold: event.target.value })}
                />
              </Stack>
              <TextField
                label='Webhook URL'
                value={form.url}
                onChange={(event) => change({ url: event.target.value })}
                helperText='Gets a POST request when the value crosses the threshold.'
              />
              {addAlert.isError && <Alert severity='error'>{alertErrorMessage(addAlert.error)}</Alert>}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={handleClose} disabled={addAlert.isLoading}>
              Cancel
            </Button>
            <Button type='submit' disabled={!isComplete || addAlert.isLoading}>
              Save
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </>
  );
}

AddAlertModal.propTypes = {
  axiosPrivate: PropTypes.func.isRequired,
};

export default AddAlertModal;
