import React, { useState } from 'react';
import { Box, Button, Collapse, Typography } from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import CopyButton from './CopyButton';

const SAMPLE_BODY = `{
  "cellId": 1,
  "measurements": [
    {
      "type": "power",
      "cellId": 1,
      "loggerId": 3,
      "timestamp": 1797490000,
      "data": { "voltage": 0.41, "current": 0.0002 },
      "obj_count": 1
    }
  ]
}`;

const VERIFY_PYTHON = `import hashlib, hmac, time

def is_from_ents(secret, headers, body):
    sig = dict(p.split("=", 1) for p in
               headers["X-ENTS-Signature"].split(","))
    signed = (f"{sig['t']}.{headers['X-ENTS-Delivery']}."
              .encode() + body)
    expected = hmac.new(secret.encode(), signed,
                        hashlib.sha256).hexdigest()
    # drop old requests and delivery ids seen before
    return (abs(time.time() - int(sig["t"])) < 300
            and hmac.compare_digest(sig["v1"], expected))`;

const codeSx = {
  m: 0,
  p: 1.25,
  fontFamily: 'monospace',
  fontSize: '0.75rem',
  lineHeight: 1.5,
  color: 'text.primary',
  backgroundColor: '#f6f8f5',
  border: '1px solid #e2e8df',
  borderRadius: '6px',
  overflowX: 'auto',
  whiteSpace: 'pre',
};

function WebhookHelp() {
  const [isOpen, setOpen] = useState(false);

  return (
    <Box>
      <Button
        size='small'
        onClick={() => setOpen(!isOpen)}
        aria-expanded={isOpen}
        endIcon={<ExpandMoreIcon sx={{ transform: isOpen ? 'rotate(180deg)' : 'none', transition: '0.2s' }} />}
        sx={{ color: '#3a5a40', px: 0.5, textTransform: 'none', fontWeight: 600 }}
      >
        How to receive webhooks
      </Button>
      <Collapse in={isOpen} unmountOnExit>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, mt: 1 }}>
          <Typography component='div' variant='body2' color='text.secondary'>
            Each upload sends one POST with every measurement saved for this cell. A test sends the same shape with an
            empty list and the header X-ENTS-Event: test.
          </Typography>
          <Box component='pre' sx={codeSx}>
            {SAMPLE_BODY}
          </Box>
          <Typography component='div' variant='body2' color='text.secondary'>
            Check each request with your secret before using it:
          </Typography>
          <Box sx={{ position: 'relative' }}>
            <Box component='pre' sx={codeSx}>
              {VERIFY_PYTHON}
            </Box>
            <CopyButton text={VERIFY_PYTHON} sx={{ position: 'absolute', top: 6, right: 6 }} />
          </Box>
        </Box>
      </Collapse>
    </Box>
  );
}

export default WebhookHelp;
