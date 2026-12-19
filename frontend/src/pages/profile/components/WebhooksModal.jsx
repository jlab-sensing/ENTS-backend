import React, { useState } from 'react';
import PropTypes from 'prop-types';
import { useOutletContext } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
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
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import WebhookIcon from '@mui/icons-material/Webhook';
import {
  createCellWebhook,
  deleteCellWebhook,
  sendCellWebhookTest,
  setCellWebhookEnabled,
  useCellWebhookMutation,
  useCellWebhooks,
} from '../../../services/webhook';
import CopyButton from './CopyButton';
import WebhookHelp from './WebhookHelp';

const GREEN = '#588157';
const GREEN_DARK = '#3a5a40';

const errorMessage = (error) => error?.response?.data?.message || 'Something went wrong. Try again.';

// catches a missing http(s):// before asking the server
const isHttpUrl = (value) => {
  try {
    const parsed = new URL(value);
    return ['http:', 'https:'].includes(parsed.protocol) && Boolean(parsed.hostname);
  } catch {
    return false;
  }
};

// a next step for the common ways a test fails
const testHint = (status) => {
  if (status === null) return 'Check that your server is online and reachable from the internet.';
  if (status >= 300 && status < 400) return 'Your URL redirects. Use the address it redirects to.';
  if (status === 404) return 'Check the path in the URL.';
  if (status === 405) return 'Make sure the URL accepts POST requests.';
  if (status === 401 || status === 403) return 'Your server refused it. Check its login or signature check.';
  if (status >= 500) return 'Your server had an error. Check its logs.';
  return 'Check that your server accepts this JSON body.';
};

const addedOn = (createdAt) =>
  createdAt ? ` · added ${new Date(createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : '';

function WebhooksModal({ cell }) {
  const axiosPrivate = useOutletContext()[10];
  const [isOpen, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [urlError, setUrlError] = useState('');
  // the secret is only returned on create, so it is kept until the modal closes
  const [created, setCreated] = useState(null);
  const [secretCopied, setSecretCopied] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const webhooks = useCellWebhooks(axiosPrivate, cell.id, isOpen);
  const addWebhook = useCellWebhookMutation(cell.id, (newUrl) => createCellWebhook(axiosPrivate, cell.id, newUrl));
  const toggleWebhook = useCellWebhookMutation(cell.id, ({ id, enabled }) =>
    setCellWebhookEnabled(axiosPrivate, cell.id, id, enabled),
  );
  const removeWebhook = useCellWebhookMutation(cell.id, (id) => deleteCellWebhook(axiosPrivate, cell.id, id));
  // the last result stays in the mutation, so no extra state is needed
  const testWebhook = useMutation({ mutationFn: (id) => sendCellWebhookTest(axiosPrivate, cell.id, id) });
  const actionError = toggleWebhook.error || removeWebhook.error || testWebhook.error;

  const handleClose = () => {
    setOpen(false);
    setUrl('');
    setUrlError('');
    setCreated(null);
    setSecretCopied(false);
    setConfirmClose(false);
    setConfirmDeleteId(null);
    addWebhook.reset();
    toggleWebhook.reset();
    removeWebhook.reset();
    testWebhook.reset();
  };

  // a secret that was never copied is lost on close, so ask first
  const requestClose = () => (created && !secretCopied ? setConfirmClose(true) : handleClose());

  const handleAdd = (e) => {
    e.preventDefault();
    if (!isHttpUrl(url.trim())) {
      setUrlError('Enter a full URL that starts with https://');
      return;
    }
    addWebhook.mutate(url.trim(), {
      onSuccess: (webhook) => {
        setCreated(webhook);
        setSecretCopied(false);
        setConfirmClose(false);
        setUrl('');
      },
    });
  };

  const handleDelete = (id) =>
    removeWebhook.mutate(id, {
      onSuccess: () => {
        setConfirmDeleteId(null);
        // the secret of a deleted webhook is no longer useful
        if (created?.id === id) {
          setCreated(null);
          setConfirmClose(false);
        }
      },
    });

  const renderRow = (webhook) => {
    if (confirmDeleteId === webhook.id) {
      return (
        <Box
          key={webhook.id}
          sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.5, py: 1, backgroundColor: '#fdecea' }}
        >
          <Typography variant='body2' sx={{ flex: 1, minWidth: 0, color: '#b3261e', overflowWrap: 'anywhere' }}>
            Delete {webhook.url}?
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
    const isTesting = testWebhook.isLoading && testWebhook.variables === webhook.id;
    const testResult = testWebhook.variables === webhook.id ? testWebhook.data : undefined;
    return (
      <Box
        key={webhook.id}
        sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 1.5, px: 1.5, py: 1 }}
      >
        <WebhookIcon sx={{ color: webhook.enabled ? GREEN : '#aaa' }} fontSize='small' />
        {/* on phones the text takes the whole line and the controls wrap below it */}
        <Box sx={{ flex: { xs: '1 1 calc(100% - 32px)', sm: '1 1 0' }, minWidth: 0 }}>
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
          {testResult ? (
            <Box role='status'>
              <Typography
                component='div'
                variant='caption'
                sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: testResult.ok ? '#2e7d32' : '#b3261e' }}
              >
                {testResult.ok ? <CheckCircleIcon sx={{ fontSize: 14 }} /> : <ErrorOutlineIcon sx={{ fontSize: 14 }} />}
                {testResult.message}
              </Typography>
              {!testResult.ok && (
                <Typography component='div' variant='caption' color='text.secondary'>
                  {testHint(testResult.status)}
                </Typography>
              )}
            </Box>
          ) : (
            <Typography component='div' variant='caption' color='text.secondary'>
              {webhook.enabled ? 'On' : 'Off'}
              {addedOn(webhook.created_at)}
            </Typography>
          )}
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, ml: 'auto' }}>
          <Button
            size='small'
            disabled={testWebhook.isLoading}
            onClick={() => testWebhook.mutate(webhook.id)}
            aria-label={`Send a test to ${webhook.url}`}
            sx={{ color: GREEN_DARK, minWidth: 0, px: 1, textTransform: 'none', flexShrink: 0 }}
          >
            {isTesting ? 'Sending…' : 'Test'}
          </Button>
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

      <Modal open={isOpen} onClose={requestClose} aria-labelledby={`webhooks-title-${cell.id}`}>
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
          <Box
            sx={{ backgroundColor: GREEN, padding: { xs: '1.25rem 1rem', sm: '1.5rem 2rem' }, position: 'relative' }}
          >
            <IconButton
              aria-label='close'
              size='small'
              onClick={requestClose}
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

          <Box
            sx={{
              padding: { xs: '1.25rem 1rem', sm: '1.5rem 2rem' },
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
            }}
          >
            {webhooks.error ? (
              <Typography variant='body2' color='error'>
                {errorMessage(webhooks.error)}
              </Typography>
            ) : (
              <>
                {confirmClose && (
                  <Box
                    role='alert'
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1,
                      backgroundColor: '#fff4e5',
                      border: '1px solid #f3d19e',
                      borderRadius: '8px',
                      px: 1.5,
                      py: 1,
                    }}
                  >
                    <Typography variant='body2' sx={{ flex: 1, color: '#7a4a00' }}>
                      You haven&apos;t copied the secret. You can&apos;t see it again after closing.
                    </Typography>
                    <Button size='small' onClick={() => setConfirmClose(false)} sx={{ color: '#666', flexShrink: 0 }}>
                      Keep open
                    </Button>
                    <Button
                      size='small'
                      variant='contained'
                      onClick={handleClose}
                      sx={{ backgroundColor: '#b26a00', '&:hover': { backgroundColor: '#8a5200' }, flexShrink: 0 }}
                    >
                      Close anyway
                    </Button>
                  </Box>
                )}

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
                      <CopyButton
                        text={created.secret}
                        onCopied={() => {
                          setSecretCopied(true);
                          setConfirmClose(false);
                        }}
                      />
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
                      setUrlError('');
                      addWebhook.reset();
                    }}
                    error={Boolean(urlError || addWebhook.error)}
                    helperText={
                      urlError || (addWebhook.error ? errorMessage(addWebhook.error) : 'A public http or https URL')
                    }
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

                <WebhookHelp />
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
