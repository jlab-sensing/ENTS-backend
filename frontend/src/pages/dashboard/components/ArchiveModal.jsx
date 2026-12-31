import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  closestCorners,
  defaultDropAnimation,
  pointerWithin,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { arrayMove } from '@dnd-kit/sortable';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import { Box, Button, Fade, Modal, Stack, Tooltip, Typography } from '@mui/material';
import { PropTypes } from 'prop-types';
import { React, useRef, useState } from 'react';
import archive from '../../../assets/archive.svg';
import { useSetCellArchive } from '../../../services/cell';
import { DragItemView } from './DragItem/DragItem';
import { DropList } from './DropList/DropList';

export default function ArchiveModal({ cells }) {
  const [cellsList, setCellsList] = useState(
    cells.data.map((cell) => ({
      key: cell.id,
      id: cell.id,
      title: cell.name,
      isArchived: cell.archive,
    })),
  );
  const [open, setOpen] = useState(false);
  const handleOpen = () => setOpen(true);
  const handleClose = () => setOpen(false);
  const { mutateAsync: setCellArchive } = useSetCellArchive();
  const [activeId, setActiveId] = useState(null);
  // List as it was before the current drag, for change detection and cancel
  const snapshot = useRef([]);
  const latestList = useRef(cellsList);
  const pendingRequests = useRef(new Map());
  const nextRequestId = useRef(0);
  const savedStates = useRef(new Map());
  const cellQueues = useRef(new Map());
  const draggedItem = cellsList.find((cell) => cell.id === activeId);

  const sensors = useSensors(
    useSensor(MouseSensor),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
  );

  // Position modifiers to adjust drag overlay position
  const modifiers = [];

  // Configure drop animation
  const dropAnimation = {
    ...defaultDropAnimation,
    dragSourceOpacity: 0.5,
    duration: 200,
    easing: 'cubic-bezier(0.18, 0.67, 0.6, 1.22)',
  };

  const isColumn = (id) => id === 'unarchive' || id === 'archive';

  const reconcileCell = (cellId, isArchived) => {
    const update = (list) => list.map((cell) => (cell.id === cellId ? { ...cell, isArchived } : cell));
    snapshot.current = update(snapshot.current);
    latestList.current = update(latestList.current);
    setCellsList(latestList.current);
  };

  const collisionDetection = (args) => {
    const columnHits = pointerWithin(args).filter(({ id }) => isColumn(id));
    if (columnHits.length === 0) return [];
    const columnId = columnHits[0].id;
    const containers = args.droppableContainers.filter(
      (container) => container.id === columnId || container.data.current?.columnID === columnId,
    );
    return closestCorners({ ...args, droppableContainers: containers });
  };

  const handleDragStart = ({ active }) => {
    snapshot.current = latestList.current;
    setActiveId(active.id);
  };

  const handleDragOver = ({ active, over }) => {
    if (!over || over.id === active.id) return;

    const list = latestList.current;
    const from = list.findIndex((cell) => cell.id === active.id);
    const to = isColumn(over.id) ? from : list.findIndex((cell) => cell.id === over.id);
    if (from === -1 || to === -1) return;

    const isArchived = isColumn(over.id) ? over.id === 'archive' : list[to].isArchived;
    if (from === to && list[from].isArchived === isArchived) return;

    const next = list.map((cell, i) => (i === from ? { ...cell, isArchived } : cell));
    const nextList = arrayMove(next, from, to);
    latestList.current = nextList;
    setCellsList(nextList);
  };

  const handleDragCancel = () => {
    latestList.current = snapshot.current;
    setCellsList(snapshot.current);
    setActiveId(null);
  };

  const handleDragEnd = ({ active, over }) => {
    if (!over) {
      handleDragCancel();
      return;
    }
    setActiveId(null);

    const before = snapshot.current.find((cell) => cell.id === active.id);
    const target = latestList.current.find((cell) => cell.id === over.id);
    const archived = isColumn(over.id) ? over.id === 'archive' : target?.isArchived;

    if (before && archived !== undefined && archived !== before.isArchived) {
      const cellId = active.id;
      if (!savedStates.current.has(cellId)) {
        savedStates.current.set(cellId, before.isArchived);
      }

      nextRequestId.current += 1;
      const requestId = nextRequestId.current;
      pendingRequests.current.set(cellId, requestId);

      const prev = cellQueues.current.get(cellId) ?? Promise.resolve();
      const next = prev.then(async () => {
        let failed = false;
        try {
          await setCellArchive({ cellId, archive: archived });
          savedStates.current.set(cellId, archived);
        } catch {
          failed = true;
        }

        if (pendingRequests.current.get(cellId) === requestId) {
          const lastSettled = savedStates.current.get(cellId);
          pendingRequests.current.delete(cellId);
          savedStates.current.delete(cellId);
          cellQueues.current.delete(cellId);
          if (failed) {
            reconcileCell(cellId, lastSettled);
          }
        }
      });

      cellQueues.current.set(cellId, next);
    }
  };

  return (
    <>
      <Tooltip title='Archive' placement='bottom' disableInteractive>
        <Button
          variant='outlined'
          onClick={handleOpen}
          sx={{
            minWidth: '40px',
            width: '40px',
            height: '40px',
            padding: '8px',
            borderRadius: '8px',
            '&:hover': {
              backgroundColor: 'rgba(0, 0, 0, 0.04)',
            },
          }}
        >
          <Box
            component='img'
            src={archive}
            sx={{
              width: '20px',
              height: '20px',
              opacity: 0.8,
            }}
          />
        </Button>
      </Tooltip>
      <Modal
        open={open}
        onClose={handleClose}
        closeAfterTransition
        disableEscapeKeyDown={activeId !== null}
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Fade in={open}>
          <Box
            sx={{
              width: { xs: 'calc(100% - 24px)', sm: '90%', lg: '80%' },
              maxWidth: '1000px',
              height: { xs: '90vh', lg: '80vh' },
              display: 'flex',
              flexDirection: 'column',
              bgcolor: 'background.paper',
              borderRadius: '16px',
              boxShadow: '0px 8px 24px rgba(0, 0, 0, 0.15)',
              p: { xs: 2, sm: 3, lg: 4 },
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            <Typography
              variant='h5'
              component='h2'
              sx={{
                mb: 1,
                textAlign: 'center',
                fontWeight: 500,
                color: 'text.primary',
              }}
            >
              Manage Archives
            </Typography>
            <Typography
              variant='body2'
              sx={{
                mb: { xs: 1.5, lg: 3 },
                textAlign: 'center',
                color: 'text.secondary',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 0.5,
              }}
            >
              <DragIndicatorIcon fontSize='small' /> Drag and drop items to move them between sections
            </Typography>
            <DndContext
              sensors={sensors}
              onDragStart={handleDragStart}
              onDragOver={handleDragOver}
              onDragEnd={handleDragEnd}
              onDragCancel={handleDragCancel}
              collisionDetection={collisionDetection}
            >
              <Stack
                direction={{ xs: 'column', lg: 'row' }}
                spacing={{ xs: 2, lg: 4 }}
                justifyContent='space-between'
                sx={{
                  flex: 1,
                  minHeight: 0,
                  overflowY: { xs: 'auto', lg: 'hidden' },
                }}
              >
                <DropList
                  id='unarchive'
                  dragItems={cellsList.filter((item) => item.isArchived === false)}
                  columnID='unarchive'
                />
                <DropList
                  id='archive'
                  dragItems={cellsList.filter((item) => item.isArchived === true)}
                  columnID='archive'
                />
              </Stack>
              <DragOverlay dropAnimation={dropAnimation} modifiers={modifiers} zIndex={1400}>
                {draggedItem ? <DragItemView title={draggedItem.title} isOverlay /> : null}
              </DragOverlay>
            </DndContext>
          </Box>
        </Fade>
      </Modal>
    </>
  );
}

ArchiveModal.propTypes = {
  cells: PropTypes.shape({
    data: PropTypes.arrayOf(PropTypes.object),
  }).isRequired,
};
