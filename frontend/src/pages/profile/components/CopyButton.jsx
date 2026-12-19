import React, { useState } from 'react';
import PropTypes from 'prop-types';
import { Button } from '@mui/material';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';

function CopyButton({ text, onCopied, sx }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () =>
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      onCopied?.();
    });

  return (
    <Button
      variant='contained'
      size='small'
      startIcon={<ContentCopyIcon />}
      onClick={handleCopy}
      sx={{ backgroundColor: '#588157', '&:hover': { backgroundColor: '#3a5a40' }, flexShrink: 0, ...sx }}
    >
      {copied ? 'Copied' : 'Copy'}
    </Button>
  );
}

export default CopyButton;

CopyButton.propTypes = {
  text: PropTypes.string.isRequired,
  onCopied: PropTypes.func,
  sx: PropTypes.object,
};
