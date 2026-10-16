import { useQuery } from '@tanstack/react-query';
import { qk } from '@/app/query-keys';
import { useServices } from '@/app/services-context';
import { getAllSettings } from '@/core/settings/settings';
import { loadCatalogSnapshot } from './snapshot';

export function useCatalogos() {
  const { db } = useServices();
  return useQuery({ queryKey: [...qk.catalogos, 'snapshot'], queryFn: () => loadCatalogSnapshot(db) });
}

export function useSettings() {
  const { db } = useServices();
  return useQuery({ queryKey: qk.settings, queryFn: () => getAllSettings(db) });
}
