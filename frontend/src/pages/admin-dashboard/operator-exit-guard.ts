import { createContext, type RefObject } from 'react';

export type OperatorExitGuard = (leave: () => void) => boolean;

export const OperatorExitGuardContext = createContext<RefObject<OperatorExitGuard | null> | null>(null);
