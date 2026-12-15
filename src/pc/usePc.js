import { useSyncExternalStore } from 'react';
import { subscribePc, getPcState } from './store';
export default function usePc() { return useSyncExternalStore(subscribePc, getPcState); }
