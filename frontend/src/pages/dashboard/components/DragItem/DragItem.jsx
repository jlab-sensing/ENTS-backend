import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import { Box, Typography } from '@mui/material';
import PropTypes from 'prop-types';
import { forwardRef } from 'react';

export const DragItemView = forwardRef(function DragItemView(
  { title, style, dragProps, isDragging = false, isOverlay = false },
  ref,
) {
  return (
    <Box
      ref={ref}
      style={style}
      {...dragProps}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        p: { xs: 1.5, lg: 2 },
        mb: 1,
        bgcolor: 'background.paper',
        borderRadius: '8px',
        border: '1px solid',
        borderColor: 'divider',
        boxShadow: isDragging
          ? 'none'
          : isOverlay
          ? '0px 8px 16px rgba(0, 0, 0, 0.15)'
          : '0px 1px 3px rgba(0, 0, 0, 0.05)',
        cursor: isDragging || isOverlay ? 'grabbing' : 'grab',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
        '&:hover': { bgcolor: 'action.hover', borderColor: 'primary.main' },
      }}
    >
      <DragIndicatorIcon
        sx={{
          color: 'text.secondary',
          opacity: 0.5,
          flexShrink: 0,
          touchAction: 'none',
        }}
      />
      <Typography
        title={title}
        sx={{
          color: 'text.primary',
          flex: 1,
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {title}
      </Typography>
    </Box>
  );
});

DragItemView.propTypes = {
  title: PropTypes.string.isRequired,
  style: PropTypes.object,
  dragProps: PropTypes.object,
  isDragging: PropTypes.bool,
  isOverlay: PropTypes.bool,
};

export const DragItem = ({ id, title, columnID }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    data: { columnID },
  });

  return (
    <DragItemView
      ref={setNodeRef}
      dragProps={{ ...attributes, ...listeners }}
      title={title}
      isDragging={isDragging}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}
    />
  );
};

DragItem.propTypes = {
  id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
  title: PropTypes.string.isRequired,
  columnID: PropTypes.string.isRequired,
};
