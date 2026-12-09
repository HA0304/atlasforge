'use client';
import { createContext, useContext } from 'react';
import type { Controller } from './useWorkspaceController';

export const WorkspaceContext = createContext<Controller | null>(null);
export function useWorkspace(): Controller {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error('useWorkspace requires a WorkspaceContext provider.');
  return value;
}
