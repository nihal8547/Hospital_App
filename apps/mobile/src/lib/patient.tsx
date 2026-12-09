import type { PatientDto } from '@hospital/shared';
import { useQuery } from '@tanstack/react-query';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { api } from './api';

interface PatientContextValue {
  patients: PatientDto[];
  isLoading: boolean;
  selected: PatientDto | null;
  select: (id: string) => void;
}

const PatientContext = createContext<PatientContextValue | null>(null);

/** The account can manage several patients (self + family); one is "selected" at a time. */
export function PatientProvider({ children }: { children: ReactNode }) {
  const { data = [], isLoading } = useQuery({ queryKey: ['patients'], queryFn: api.patients });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = data.find((p) => p.id === selectedId) ?? data.find((p) => p.relationship === 'SELF') ?? data[0] ?? null;
  return (
    <PatientContext.Provider value={{ patients: data, isLoading, selected, select: setSelectedId }}>
      {children}
    </PatientContext.Provider>
  );
}

export function usePatient(): PatientContextValue {
  const ctx = useContext(PatientContext);
  if (!ctx) throw new Error('usePatient must be used inside PatientProvider');
  return ctx;
}
