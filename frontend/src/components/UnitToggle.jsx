import { ToggleButton, ToggleButtonGroup } from '@mui/material';
import { IMPERIAL, METRIC } from '../units/units';
import useUnitSystem from '../units/useUnitSystem';

const buttonSx = { px: 1.25, py: 0.4, textTransform: 'none' };

function UnitToggle() {
  const { unitSystem, setUnitSystem } = useUnitSystem();

  return (
    <ToggleButtonGroup
      exclusive
      size='small'
      color='primary'
      value={unitSystem}
      onChange={(_event, value) => value && setUnitSystem(value)}
      aria-label='Unit system'
    >
      <ToggleButton value={METRIC} sx={buttonSx}>
        Metric
      </ToggleButton>
      <ToggleButton value={IMPERIAL} sx={buttonSx}>
        Imperial
      </ToggleButton>
    </ToggleButtonGroup>
  );
}

export default UnitToggle;
