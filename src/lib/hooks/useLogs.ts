import { useQuery } from '@tanstack/react-query';
import { getLogs, getLogsForStone } from '@/lib/store';

export function useLogs(limit = 200) {
  return useQuery({
    queryKey: ['logs', limit],
    queryFn: () => getLogs(limit),
    staleTime: 30_000,
  });
}

export function useStoneLogs(stoneId: string | null | undefined, limit = 100) {
  return useQuery({
    queryKey: ['logs', 'stone', stoneId, limit],
    queryFn: () => getLogsForStone(stoneId!, limit),
    enabled: !!stoneId,
    staleTime: 15_000,
  });
}
