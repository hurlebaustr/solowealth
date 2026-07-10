import { useSyncExternalStore } from 'react';
import { getAutosaveState, subscribeToAutosave } from '../services/autosaveService';

export const useAutosaveState = () => {
  return useSyncExternalStore(subscribeToAutosave, getAutosaveState);
};
