import { React } from 'react';
import PropTypes from 'prop-types';
import { IconButton, Tooltip } from '@mui/material';
import UpdateIcon from '@mui/icons-material/Update';

function FetchLatestBtn({ onClick, disabled }) {
  return (
    <Tooltip title='Fetch latest data'>
      {/* Tooltips need an element that still receives events when the button is disabled */}
      <span>
        <IconButton color='primary' aria-label='Fetch latest data' onClick={onClick} disabled={disabled}>
          <UpdateIcon />
        </IconButton>
      </span>
    </Tooltip>
  );
}

FetchLatestBtn.propTypes = {
  onClick: PropTypes.func.isRequired,
  disabled: PropTypes.bool,
};

export default FetchLatestBtn;
