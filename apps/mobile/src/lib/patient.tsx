import type { PatientDto } from '@hospital/shared';
import { useQuery } from '@tanstack/react-query';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { api, keys } from './api';

interface PatientContextValue {
  patients: PatientDto[];
  isLoading: boolean;
  error: unknown;
  selected: PatientDto | null;
  select: (id: string) => void;
}

const PatientContext = createContext<PatientContextValue | null>(null);

/** The account manages several patients (self + family); one is selected at a time. */
export function PatientProvider({ children }: { children: ReactNode }) {
  const { data = [], isLoading, error } = useQuery({ queryKey: keys.patients, queryFn: api.patients });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = data.find((p) => p.id === selectedId) ?? data.find((p) => p.relationship === 'SELF') ?? data[0] ?? null;
  return <PatientContext.Provider value={{ patients: data, isLoading, error, selected, select: setSelectedId }}>{children}</PatientContext.Provider>;
}

export function usePatient(): PatientContextValue {
  const ctx = useContext(PatientContext);
  if (!ctx) throw new Error('usePatient must be used inside PatientProvider');
  return ctx;
}

/** The selected patient's id; screens under (app) only render once a profile exists. */
export function usePatientId(): string {
  const { selected } = usePatient();
  return selected?.id ?? '';
}
