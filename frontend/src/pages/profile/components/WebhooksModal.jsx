import React, { useState } from 'react';
import PropTypes from 'prop-types';
import { useOutletContext } from 'react-router-dom';
import {
  Box,
  Button,
  CircularProgress,
  IconButton,
  Modal,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import WebhookIcon from '@mui/icons-material/Webhook';
import {
  createCellWebhook,
  deleteCellWebhook,
  setCellWebhookEnabled,
  useCellWebhookMutation,
  useCellWebhooks,
} from '../../../services/webhook';

const GREEN = '#588157';
const GREEN_DARK = '#3a5a40';

const errorMessage = (error) => error?.response?.data?.message || 'Something went wrong. Try again.';

const addedOn = (createdAt) =>
  createdAt ? ` · added ${new Date(createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : '';

function WebhooksModal({ cell }) {
  const axiosPrivate = useOutletContext()[10];
  const [isOpen, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  // the secret is only returned on create, so it is kept until the modal closes
  const [created, setCreated] = useState(null);
  const [copied, setCopied] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const webhooks = useCellWebhooks(axiosPrivate, cell.id, isOpen);
  const addWebhook = useCellWebhookMutation(cell.id, (newUrl) => createCellWebhook(axiosPrivate, cell.id, newUrl));
  const toggleWebhook = useCellWebhookMutation(cell.id, ({ id, enabled }) =>
    setCellWebhookEnabled(axiosPrivate, cell.id, id, enabled),
  );
  const removeWebhook = useCellWebhookMutation(cell.id, (id) => deleteCellWebhook(axiosPrivate, cell.id, id));
  const actionError = toggleWebhook.error || removeWebhook.error;

  const handleClose = () => {
    setOpen(false);
    setUrl('');
    setCreated(null);
    setCopied(false);
    setConfirmDeleteId(null);
    addWebhook.reset();
    toggleWebhook.reset();
    removeWebhook.reset();
  };

  const handleAdd = (e) => {
    e.preventDefault();
    addWebhook.mutate(url.trim(), {
      onSuccess: (webhook) => {
        setCreated(webhook);
        setCopied(false);
        setUrl('');
      },
    });
  };

  const handleCopy = () => navigator.clipboard.writeText(created.secret).then(() => setCopied(true));

  const handleDelete = (id) =>
    removeWebhook.mutate(id, {
      onSuccess: () => {
        setConfirmDeleteId(null);
        // the secret of a deleted webhook is no longer useful
        if (created?.id === id) setCreated(null);
      },
    });

  const renderRow = (webhook) => {
    if (confirmDeleteId === webhook.id) {
      return (
        <Box
          key={webhook.id}
          sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.5, py: 1, backgroundColor: '#fdecea' }}
        >
          <Typography variant='body2' sx={{ flex: 1, color: '#b3261e' }}>
            Delete this webhook?
          </Typography>
          <Button size='small' onClick={() => setConfirmDeleteId(null)} sx={{ color: '#666' }}>
            Cancel
          </Button>
          <Button
            size='small'
            variant='contained'
            color='error'
            disabled={removeWebhook.isLoading}
            onClick={() => handleDelete(webhook.id)}
          >
            {removeWebhook.isLoading ? 'Deleting…' : 'Delete'}
          </Button>
        </Box>
      );
    }
    const isToggling = toggleWebhook.isLoading && toggleWebhook.variables.id === webhook.id;
    return (
      <Box key={webhook.id} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 1.5, py: 1 }}>
        <WebhookIcon sx={{ color: webhook.enabled ? GREEN : '#aaa' }} fontSize='small' />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Tooltip title={webhook.url} placement='top-start'>
            <Typography
              component='div'
              variant='body2'
              noWrap
              sx={{ color: webhook.enabled ? 'text.primary' : 'text.secondary' }}
            >
              {webhook.url}
            </Typography>
          </Tooltip>
          <Typography component='div' variant='caption' color='text.secondary'>
            {webhook.enabled ? 'On' : 'Off'}
            {addedOn(webhook.created_at)}
          </Typography>
        </Box>
        <Switch
          size='small'
          checked={webhook.enabled}
          disabled={isToggling}
          onChange={(e) => toggleWebhook.mutate({ id: webhook.id, enabled: e.target.checked })}
          inputProps={{ 'aria-label': `Send uploads to ${webhook.url}` }}
          sx={{
            '& .MuiSwitch-switchBase.Mui-checked': { color: GREEN },
            '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { backgroundColor: GREEN },
          }}
        />
        <IconButton size='small' aria-label={`Delete ${webhook.url}`} onClick={() => setConfirmDeleteId(webhook.id)}>
          <DeleteOutlineIcon fontSize='small' />
        </IconButton>
      </Box>
    );
  };

  const renderList = () => {
    if (webhooks.isLoading) {
      return (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 3 }}>
          <CircularProgress size={24} sx={{ color: GREEN }} aria-label='Loading webhooks' />
        </Box>
      );
    }
    if (webhooks.data.length === 0) {
      return (
        <Box sx={{ textAlign: 'center', py: 3, px: 2, border: '1px dashed #ddd', borderRadius: '8px' }}>
          <WebhookIcon sx={{ color: '#bbb', fontSize: 32 }} />
          <Typography component='div' variant='body2' sx={{ fontWeight: 500, mt: 0.5 }}>
            No webhooks yet
          </Typography>
          <Typography component='div' variant='body2' color='text.secondary'>
            Add a URL and every upload from this cell is sent to it.
          </Typography>
        </Box>
      );
    }
    return (
      <Box sx={{ border: '1px solid #e5e5e5', borderRadius: '8px', '& > * + *': { borderTop: '1px solid #e5e5e5' } }}>
        {webhooks.data.map(renderRow)}
      </Box>
    );
  };

  return (
    <>
      <Button
        variant='outlined'
        onClick={(e) => {
          // keep the click from also selecting the table row
          e.stopPropagation();
          setOpen(true);
        }}
        sx={{
          backgroundColor: 'white',
          borderColor: GREEN,
          color: GREEN,
          '&:hover': { backgroundColor: '#eef5ea', borderColor: GREEN_DARK, color: GREEN_DARK },
        }}
      >
        Webhooks
      </Button>

      <Modal open={isOpen} onClose={handleClose} aria-labelledby={`webhooks-title-${cell.id}`}>
        <Box
          sx={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            width: 520,
            maxWidth: '92vw',
            maxHeight: '90vh',
            display: 'flex',
            flexDirection: 'column',
            bgcolor: 'white',
            borderRadius: '12px',
            boxShadow: '0 8px 32px rgba(0, 0, 0, 0.12)',
            overflow: 'hidden',
          }}
        >
          <Box sx={{ backgroundColor: GREEN, padding: '1.5rem 2rem', position: 'relative' }}>
            <IconButton
              aria-label='close'
              size='small'
              onClick={handleClose}
              sx={{ position: 'absolute', top: '0.75rem', right: '0.75rem', color: 'white' }}
            >
              <CloseIcon fontSize='small' />
            </IconButton>
            <Typography
              id={`webhooks-title-${cell.id}`}
              variant='h5'
              component='h2'
              sx={{ color: 'white', fontWeight: 600, fontSize: '1.5rem' }}
            >
              Webhooks
            </Typography>
            <Typography variant='body2' sx={{ color: 'rgba(255, 255, 255, 0.8)', mt: 0.5 }}>
              {cell.name}: each upload is sent as a signed POST to these URLs
            </Typography>
          </Box>

          <Box sx={{ padding: '1.5rem 2rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 2 }}>
            {webhooks.error ? (
              <Typography variant='body2' color='error'>
                {errorMessage(webhooks.error)}
              </Typography>
            ) : (
              <>
                {created && (
                  <Box sx={{ backgroundColor: '#eef5ea', border: '1px solid #c5dbbd', borderRadius: '8px', p: 1.5 }}>
                    <Typography component='div' variant='body2' sx={{ fontWeight: 600, color: GREEN_DARK }}>
                      Copy this secret now. It won&apos;t be shown again.
                    </Typography>
                    <Typography component='div' variant='caption' color='text.secondary'>
                      Use it to check the X-ENTS-Signature header on requests to {created.url}
                    </Typography>
                    <Box sx={{ display: 'flex', gap: 1, mt: 1 }}>
                      <Box
                        component='code'
                        sx={{
                          flex: 1,
                          minWidth: 0,
                          fontFamily: 'monospace',
                          color: 'text.primary',
                          fontSize: '0.8rem',
                          backgroundColor: 'white',
                          border: '1px solid #ddd',
                          borderRadius: '6px',
                          px: 1,
                          py: 0.75,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {created.secret}
                      </Box>
                      <Button
                        variant='contained'
                        size='small'
                        startIcon={<ContentCopyIcon />}
                        onClick={handleCopy}
                        sx={{ backgroundColor: GREEN, '&:hover': { backgroundColor: GREEN_DARK }, flexShrink: 0 }}
                      >
                        {copied ? 'Copied' : 'Copy'}
                      </Button>
                    </Box>
                  </Box>
                )}

                {actionError && (
                  <Typography variant='body2' color='error'>
                    {errorMessage(actionError)}
                  </Typography>
                )}

                {renderList()}

                <Box component='form' onSubmit={handleAdd} sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
                  <TextField
                    label='Webhook URL'
                    placeholder='https://example.com/ents-webhook'
                    size='small'
                    fullWidth
                    value={url}
                    onChange={(e) => {
                      setUrl(e.target.value);
                      addWebhook.reset();
                    }}
                    error={Boolean(addWebhook.error)}
                    helperText={addWebhook.error ? errorMessage(addWebhook.error) : 'A public http or https URL'}
                    InputLabelProps={{ shrink: true }}
                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: '8px' } }}
                  />
                  <Button
                    type='submit'
                    variant='contained'
                    disabled={!url.trim() || addWebhook.isLoading}
                    sx={{
                      backgroundColor: GREEN,
                      '&:hover': { backgroundColor: GREEN_DARK },
                      borderRadius: '8px',
                      height: 40,
                      px: 2.5,
                    }}
                  >
                    {addWebhook.isLoading ? 'Adding…' : 'Add'}
                  </Button>
                </Box>
              </>
            )}
          </Box>
        </Box>
      </Modal>
    </>
  );
}

export default WebhooksModal;

WebhooksModal.propTypes = {
  cell: PropTypes.shape({
    id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
    name: PropTypes.string.isRequired,
  }).isRequired,
};
