import { React, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  IconButton,
  MenuItem,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import CheckIcon from '@mui/icons-material/Check';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import TopNav from '../../components/TopNav.jsx';
import LandingFooter from '../../components/LandingFooter.jsx';
import { decodeProtobufPayload } from '../../services/proto';

const MESSAGE_TYPES = [
  { value: 'auto', label: 'Auto (v1 / v2)' },
  { value: 'measurement_v2', label: 'Generic Sensor (v2)' },
  { value: 'measurement_v1', label: 'Legacy Measurement (v1)' },
];

function getMeasurementValue(m) {
  if (m.decimal !== undefined) return m.decimal;
  if (m.unsignedInt !== undefined) return m.unsignedInt;
  if (m.signedInt !== undefined) return m.signedInt;
  return '—';
}

function formatTimestamp(ts) {
  if (!ts && ts !== 0) return '—';
  const d = new Date(Number(ts) * 1000);
  if (Number.isNaN(d.getTime())) return String(ts);
  return `${ts} (${d.toISOString().replace('T', ' ').slice(0, 19)}Z)`;
}

function estimateHexBytes(text) {
  const match = text.match(/payload=([0-9a-fA-F]+)/);
  const clean = match ? match[1] : text.replace(/0x/gi, '').replace(/[\s:_-]+/g, '');
  if (!clean || !/^[0-9a-fA-F]+$/.test(clean) || clean.length % 2 !== 0) {
    return null;
  }
  return clean.length / 2;
}

function ProtobufDecoder() {
  const [payload, setPayload] = useState('');
  const [encoding, setEncoding] = useState('hex');
  const [messageType, setMessageType] = useState('auto');
  const [outputTab, setOutputTab] = useState('json');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef(null);
  const requestGenRef = useRef(0);

  const formattedJson = useMemo(() => {
    if (!result) return '';
    return JSON.stringify(result.decoded, null, 2);
  }, [result]);

  const inputBytes = useMemo(() => {
    if (!payload.trim() || encoding !== 'hex') return null;
    return estimateHexBytes(payload);
  }, [payload, encoding]);

  const handleDecode = async (e) => {
    if (e) e.preventDefault();
    setError('');
    setCopied(false);
    if (!payload.trim()) {
      setError('Please paste a hex/base64 payload or upload a binary file.');
      return;
    }

    const gen = ++requestGenRef.current;
    setLoading(true);
    try {
      const data = await decodeProtobufPayload({
        payload,
        encoding,
        messageType,
      });
      if (gen !== requestGenRef.current) return;
      setResult(data);
      if (data.messageType === 'measurement_v2' && Array.isArray(data.decoded?.measurements)) {
        setOutputTab('table');
      } else {
        setOutputTab('json');
      }
    } catch (err) {
      if (gen !== requestGenRef.current) return;
      setResult(null);
      setError(err.message || 'Failed to decode protobuf payload.');
    } finally {
      if (gen === requestGenRef.current) {
        setLoading(false);
      }
    }
  };

  const handleKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      handleDecode();
    }
  };

  const handleCopyJson = async () => {
    if (!formattedJson || !navigator.clipboard) return;
    await navigator.clipboard.writeText(formattedJson);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    setEncoding('hex');
    setPayload(hex);
    setError('');
    e.target.value = '';
  };

  const handleClear = () => {
    requestGenRef.current += 1;
    setPayload('');
    setResult(null);
    setError('');
    setCopied(false);
    setLoading(false);
  };

  const v2Measurements =
    result?.messageType === 'measurement_v2' && Array.isArray(result.decoded?.measurements)
      ? result.decoded.measurements
      : null;

  return (
    <Box sx={{ width: '100%', minHeight: '100vh', background: '#FFFFFF', display: 'flex', flexDirection: 'column' }}>
      <TopNav />

      <Box sx={{ maxWidth: 1360, width: '100%', mx: 'auto', px: { xs: 2, md: 4 }, py: { xs: 2.5, md: 3 }, flex: 1 }}>
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          alignItems={{ xs: 'flex-start', md: 'center' }}
          justifyContent='space-between'
          spacing={2}
          sx={{ mb: 2 }}
        >
          <Typography variant='h5' component='h1' sx={{ fontWeight: 800, color: '#0F172A', letterSpacing: '-0.02em' }}>
            Protobuf Decoder
          </Typography>

          <Stack direction='row' spacing={1.5} alignItems='center' flexWrap='wrap' useFlexGap>
            <ToggleButtonGroup
              size='small'
              exclusive
              value={encoding}
              onChange={(_, val) => val && setEncoding(val)}
              aria-label='Input encoding'
            >
              <ToggleButton value='hex' sx={{ textTransform: 'none', fontWeight: 600, px: 1.75 }}>
                Hex
              </ToggleButton>
              <ToggleButton value='base64' sx={{ textTransform: 'none', fontWeight: 600, px: 1.75 }}>
                Base64
              </ToggleButton>
            </ToggleButtonGroup>

            <Select
              size='small'
              value={messageType}
              onChange={(e) => setMessageType(e.target.value)}
              aria-label='Message Type'
              sx={{ minWidth: 200, fontSize: '0.85rem', bgcolor: '#FFFFFF' }}
            >
              {MESSAGE_TYPES.map((mt) => (
                <MenuItem key={mt.value} value={mt.value} sx={{ fontSize: '0.85rem' }}>
                  {mt.label}
                </MenuItem>
              ))}
            </Select>

            <Button
              type='button'
              variant='contained'
              disabled={loading}
              onClick={handleDecode}
              sx={{
                backgroundColor: '#3A5A40',
                color: '#FFFFFF',
                textTransform: 'none',
                fontWeight: 700,
                px: 2.5,
                boxShadow: 'none',
                '&:hover': { backgroundColor: '#2F4F3E', boxShadow: 'none' },
              }}
            >
              {loading ? 'Decoding...' : 'Decode'}
            </Button>
          </Stack>
        </Stack>

        {error && (
          <Alert severity='error' sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
            border: '1px solid #CBD5E1',
            borderRadius: '6px',
            overflow: 'hidden',
            minHeight: { xs: 'auto', md: 520 },
            bgcolor: '#FFFFFF',
          }}
        >
          {/* Left Pane: Raw Input */}
          <Box
            sx={{
              display: 'flex',
              flexDirection: 'column',
              borderRight: { xs: 'none', md: '1px solid #CBD5E1' },
              borderBottom: { xs: '1px solid #CBD5E1', md: 'none' },
            }}
          >
            <Stack
              direction='row'
              alignItems='center'
              justifyContent='space-between'
              sx={{ px: 2, py: 0.75, bgcolor: '#F8FAFC', borderBottom: '1px solid #E2E8F0', minHeight: 40 }}
            >
              <Stack direction='row' spacing={1.5} alignItems='center'>
                <Typography variant='caption' sx={{ fontWeight: 700, color: '#475569', letterSpacing: '0.06em' }}>
                  INPUT ({encoding.toUpperCase()})
                </Typography>
                {inputBytes !== null && (
                  <Typography variant='caption' sx={{ fontFamily: 'monospace', color: '#64748B' }}>
                    {inputBytes} B
                  </Typography>
                )}
              </Stack>

              <Stack direction='row' spacing={0.5} alignItems='center'>
                <Tooltip title='Load .bin'>
                  <IconButton size='small' onClick={() => fileInputRef.current?.click()} aria-label='Load binary file'>
                    <UploadFileIcon fontSize='small' sx={{ color: '#475569' }} />
                  </IconButton>
                </Tooltip>
                <input
                  ref={fileInputRef}
                  type='file'
                  accept='.bin,.pb,.dat,application/octet-stream'
                  hidden
                  onChange={handleFileUpload}
                />
                <Tooltip title='Clear'>
                  <IconButton size='small' onClick={handleClear} aria-label='Clear'>
                    <DeleteOutlineIcon fontSize='small' sx={{ color: '#64748B' }} />
                  </IconButton>
                </Tooltip>
              </Stack>
            </Stack>

            <Box
              component='textarea'
              aria-label='Encoded Protobuf Payload'
              value={payload}
              onChange={(e) => setPayload(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={encoding === 'hex' ? 'Hex or payload=...' : 'Base64'}
              spellCheck={false}
              sx={{
                flex: 1,
                width: '100%',
                minHeight: { xs: 240, md: 480 },
                p: 2,
                border: 'none',
                outline: 'none',
                resize: 'none',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                fontSize: '0.875rem',
                lineHeight: 1.6,
                color: '#0F172A',
                bgcolor: '#FFFFFF',
                '&::placeholder': { color: '#94A3B8' },
              }}
            />
          </Box>

          {/* Right Pane: Decoded Output */}
          <Box sx={{ display: 'flex', flexDirection: 'column', bgcolor: '#0F172A', color: '#E2E8F0' }}>
            <Stack
              direction='row'
              alignItems='center'
              justifyContent='space-between'
              sx={{ px: 2, py: 0.75, bgcolor: '#1E293B', borderBottom: '1px solid #334155', minHeight: 40 }}
            >
              <Stack direction='row' spacing={1} alignItems='center'>
                <Typography variant='caption' sx={{ fontWeight: 700, color: '#94A3B8', letterSpacing: '0.06em' }}>
                  OUTPUT
                </Typography>
                {result && (
                  <>
                    <Chip
                      label={result.messageType}
                      size='small'
                      sx={{
                        height: 20,
                        fontSize: '0.7rem',
                        fontFamily: 'monospace',
                        bgcolor: 'rgba(134, 184, 138, 0.18)',
                        color: '#86B88A',
                      }}
                    />
                    <Typography variant='caption' sx={{ fontFamily: 'monospace', color: '#94A3B8' }}>
                      {result.byteLength} B
                    </Typography>
                  </>
                )}
              </Stack>

              <Stack direction='row' spacing={1} alignItems='center'>
                {v2Measurements && (
                  <ToggleButtonGroup
                    size='small'
                    exclusive
                    value={outputTab}
                    onChange={(_, val) => val && setOutputTab(val)}
                    sx={{
                      '& .MuiToggleButton-root': {
                        py: 0.25,
                        px: 1,
                        fontSize: '0.72rem',
                        textTransform: 'none',
                        color: '#94A3B8',
                        borderColor: '#334155',
                        '&.Mui-selected': { color: '#FFFFFF', bgcolor: '#334155' },
                      },
                    }}
                  >
                    <ToggleButton value='table'>Table</ToggleButton>
                    <ToggleButton value='json'>JSON</ToggleButton>
                  </ToggleButtonGroup>
                )}

                {result && (
                  <IconButton
                    size='small'
                    onClick={handleCopyJson}
                    aria-label='Copy JSON'
                    sx={{ color: copied ? '#86B88A' : '#94A3B8' }}
                  >
                    {copied ? <CheckIcon fontSize='small' /> : <ContentCopyIcon fontSize='small' />}
                  </IconButton>
                )}
              </Stack>
            </Stack>

            {result && v2Measurements && outputTab === 'table' && (
              <TableContainer sx={{ flex: 1, maxHeight: 520, bgcolor: '#0F172A' }}>
                <Table size='small' stickyHeader>
                  <TableHead>
                    <TableRow>
                      {['Name', 'Value', 'Unit', 'Cell', 'Logger', 'Timestamp'].map((col) => (
                        <TableCell
                          key={col}
                          sx={{
                            bgcolor: '#1E293B',
                            color: '#94A3B8',
                            borderColor: '#334155',
                            fontWeight: 700,
                            fontSize: '0.75rem',
                          }}
                        >
                          {col}
                        </TableCell>
                      ))}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {v2Measurements.map((m, idx) => (
                      <TableRow key={`${m.type}-${idx}`}>
                        <TableCell sx={{ color: '#F8FAFC', borderColor: '#1E293B' }}>{m.name || '—'}</TableCell>
                        <TableCell sx={{ color: '#86B88A', fontFamily: 'monospace', borderColor: '#1E293B' }}>
                          {getMeasurementValue(m)}
                        </TableCell>
                        <TableCell sx={{ color: '#CBD5E1', borderColor: '#1E293B' }}>{m.unit || '—'}</TableCell>
                        <TableCell sx={{ color: '#CBD5E1', borderColor: '#1E293B' }}>{m.meta?.cellId ?? '—'}</TableCell>
                        <TableCell sx={{ color: '#CBD5E1', borderColor: '#1E293B' }}>{m.meta?.loggerId ?? '—'}</TableCell>
                        <TableCell sx={{ color: '#94A3B8', fontFamily: 'monospace', fontSize: '0.75rem', borderColor: '#1E293B' }}>
                          {formatTimestamp(m.meta?.ts)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}

            {result && (!v2Measurements || outputTab === 'json') && (
              <Box
                component='pre'
                aria-label='Decoded JSON'
                sx={{
                  m: 0,
                  p: 2,
                  flex: 1,
                  minHeight: { xs: 240, md: 480 },
                  maxHeight: 560,
                  overflow: 'auto',
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                  fontSize: '0.85rem',
                  lineHeight: 1.55,
                  color: '#E2E8F0',
                }}
              >
                {formattedJson}
              </Box>
            )}
          </Box>
        </Box>
      </Box>

      <LandingFooter />
    </Box>
  );
}

export default ProtobufDecoder;
