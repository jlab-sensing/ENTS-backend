import PropTypes from 'prop-types';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { IMPERIAL, METRIC } from './units';
import { UnitSystemContext } from './useUnitSystem';

export const UNIT_SYSTEM_STORAGE_KEY = 'unitSystem';

const parseUnitSystem = (value) => (value === IMPERIAL ? IMPERIAL : METRIC);

function readStoredUnitSystem() {
  try {
    return parseUnitSystem(localStorage.getItem(UNIT_SYSTEM_STORAGE_KEY));
  } catch (error) {
    console.error('Error loading unit system from localStorage:', error);
    return METRIC;
  }
}

function UnitSystemProvider({ children }) {
  const [unitSystem, setUnitSystemState] = useState(readStoredUnitSystem);

  const setUnitSystem = useCallback((value) => {
    const next = parseUnitSystem(value);
    setUnitSystemState(next);
    try {
      localStorage.setItem(UNIT_SYSTEM_STORAGE_KEY, next);
    } catch (error) {
      console.error('Error saving unit system to localStorage:', error);
    }
  }, []);

  // Follow changes made in other tabs; the key is null when storage is cleared
  useEffect(() => {
    const handleStorage = ({ key, newValue }) => {
      if (key === UNIT_SYSTEM_STORAGE_KEY || key === null) setUnitSystemState(parseUnitSystem(newValue));
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const value = useMemo(() => ({ unitSystem, setUnitSystem }), [unitSystem, setUnitSystem]);

  return <UnitSystemContext.Provider value={value}>{children}</UnitSystemContext.Provider>;
}

UnitSystemProvider.propTypes = {
  children: PropTypes.node,
};

export default UnitSystemProvider;
