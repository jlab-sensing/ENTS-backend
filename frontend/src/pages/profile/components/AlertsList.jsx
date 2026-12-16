import DeleteIcon from '@mui/icons-material/Delete';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  Switch,
  Typography,
} from '@mui/material';
import { DataGrid } from '@mui/x-data-grid';
import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { alertErrorMessage, useAlerts, useDeleteAlert, useUpdateAlert } from '../../../services/alert';
import AddAlertModal from './AddAlertModal';

const describe = (alert) => `${alert.sensor} ${alert.measurement} ${alert.condition} ${alert.threshold}`;

function AlertsList() {
  const context = useOutletContext();
  const user = context[4];
  const axiosPrivate = context[10];
  const { data: alerts = [], isLoading, isError } = useAlerts(axiosPrivate);
  const updateAlert = useUpdateAlert(axiosPrivate);
  const deleteAlert = useDeleteAlert(axiosPrivate);
  const [alertToDelete, setAlertToDelete] = useState(null);

  if (!user) {
    return <></>;
  }
  if (isLoading) {
    return <Typography>Loading...</Typography>;
  }
  if (isError) {
    return <Typography>Error loading alerts.</Typography>;
  }

  const failed = [updateAlert, deleteAlert].find((mutation) => mutation.isError);

  const handleToggle = (alert) => {
    deleteAlert.reset();
    updateAlert.mutate({ id: alert.id, changes: { enabled: !alert.enabled } });
  };

  const handleDelete = () => {
    updateAlert.reset();
    deleteAlert.mutate(alertToDelete.id);
    setAlertToDelete(null);
  };

  const columns = [
    { field: 'cell_name', headerName: 'Cell', width: 140 },
    { field: 'rule', headerName: 'Alert when', width: 210, valueGetter: (_, row) => describe(row) },
    { field: 'url', headerName: 'Webhook URL', flex: 1, minWidth: 140 },
    {
      field: 'last_triggered_ts',
      headerName: 'Last sent for',
      width: 175,
      valueFormatter: (value) => (value ? new Date(value * 1000).toLocaleString() : 'Never'),
    },
    {
      field: 'enabled',
      headerName: 'Enabled',
      width: 105,
      disableColumnMenu: true,
      renderCell: ({ row }) => (
        <Switch
          checked={row.enabled}
          disabled={updateAlert.isLoading}
          onChange={() => handleToggle(row)}
          inputProps={{ 'aria-label': `Enable alert on ${row.cell_name}` }}
        />
      ),
    },
    {
      field: 'delete',
      headerName: '',
      width: 60,
      sortable: false,
      filterable: false,
      disableColumnMenu: true,
      renderCell: ({ row }) => (
        <IconButton aria-label={`Delete alert on ${row.cell_name}`} onClick={() => setAlertToDelete(row)}>
          <DeleteIcon />
        </IconButton>
      ),
    },
  ];

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        bgcolor: '#A0A0A0',
        width: '90%',
        minHeight: '100vh',
        p: 2,
        borderRadius: '10px',
        flexGrow: 1,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', p: 1 }}>
        <Typography variant='h5' sx={{ textAlign: 'center', color: '#588157', fontWeight: 'bold', flex: 1 }}>
          Your Alerts
        </Typography>
        <AddAlertModal axiosPrivate={axiosPrivate} />
      </Box>
      {failed && (
        <Alert severity='error' sx={{ mb: 1 }}>
          {alertErrorMessage(failed.error)}
        </Alert>
      )}
      <DataGrid
        rows={alerts}
        columns={columns}
        autoHeight
        disableRowSelectionOnClick
        localeText={{ noRowsLabel: 'No alerts yet' }}
        sx={{ bgcolor: 'white' }}
      />
      <Dialog open={alertToDelete !== null} onClose={() => setAlertToDelete(null)}>
        <DialogTitle>Delete alert?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {alertToDelete && `${alertToDelete.cell_name}: ${describe(alertToDelete)}`}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAlertToDelete(null)}>Cancel</Button>
          <Button color='error' onClick={handleDelete}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

export default AlertsList;
