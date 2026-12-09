import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { usePatient } from '@/lib/patient';

/** Link target (e.g. from a WhatsApp reminder): pick that family member, then open Medicines. */
export default function MedicinesFor() {
  const { patientId } = useLocalSearchParams<{ patientId: string }>();
  const { patients, select } = usePatient();
  const known = patients.some((p) => p.id === patientId);
  useEffect(() => {
    if (known) select(patientId);
  }, [known, patientId, select]);
  return <Redirect href="/medicines" />;
}
