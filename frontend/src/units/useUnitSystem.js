import { createContext, useContext } from 'react';
import { METRIC } from './units';

export const UnitSystemContext = createContext({ unitSystem: METRIC, setUnitSystem: () => {} });

const useUnitSystem = () => useContext(UnitSystemContext);

export default useUnitSystem;
