// Compatibility adapter: the query library owns cache, subscriptions and cancellation.
import { QueryClient, useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo } from 'react';

export const resourceClient = new QueryClient({
  defaultOptions: {
    queries: {
      gcTime: 5 * 60 * 1000,
      staleTime: 0,
      // Preserve existing traffic/error behavior; configure retries explicitly
      // if a particular endpoint can safely retry.
      retry: false,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      networkMode: 'always',
    },
  },
});

const keyOf = key => ['resource', key];
const filterOf = prefix => ({
  predicate: query => query.queryKey[0] === 'resource' &&
    typeof query.queryKey[1] === 'string' && query.queryKey[1].startsWith(prefix),
});

export function invalidateResource(prefix = '') {
  const filter = filterOf(prefix);
  resourceClient.removeQueries({ ...filter, type: 'inactive' });
  // Reset active data and cancel/refetch in-flight work, including initial loads.
  void resourceClient.resetQueries({ ...filter, type: 'active' });
}

export function __resetResourceStore() {
  resourceClient.clear();
}

export function useResource(key, fetcher, {
  enabled = true, revalidateOnMount = true, cache = true,
} = {}) {
  // Each key has its own fetcher cell. Old callbacks keep the old key's cell,
  // while renders of the same key update its fetcher without changing reload.
  const fetcherCell = useMemo(() => ({ current: fetcher }), [key]);
  useLayoutEffect(() => { fetcherCell.current = fetcher; }, [fetcherCell, fetcher]);
  const disabledId = useId();
  const queryKey = !enabled && !cache ? ['resource-disabled', disabledId] : keyOf(key);
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => fetcher(key, { signal }),
    enabled,
    refetchOnMount: revalidateOnMount === false ? false : 'always',
    gcTime: cache ? 5 * 60 * 1000 : 0,
  }, resourceClient);

  // A zero-retention search must not display results from an earlier mount,
  // even when it is reopened before the library's GC timer runs.
  useEffect(() => {
    if (cache || !enabled) return undefined;
    return () => {
      const filters = { queryKey: keyOf(key), exact: true, type: 'inactive' };
      // Observer option changes can be committed after this cleanup runs.
      // Check again after the entire effect flush; never evict an active peer.
      resourceClient.removeQueries(filters);
      queueMicrotask(() => resourceClient.removeQueries(filters));
    };
  }, [cache, enabled, key]);

  const reload = useCallback(() => {
    if (!enabled) return;
    const filters = { queryKey: keyOf(key), exact: true };
    // refetch alone deduplicates an initial fetch; explicit refresh replaces it.
    void resourceClient.cancelQueries(filters).then(() => resourceClient.fetchQuery({
      queryKey: keyOf(key), queryFn: ({ signal }) => fetcherCell.current(key, { signal }),
      staleTime: 0, gcTime: cache ? 5 * 60 * 1000 : 0,
    })).catch(() => { /* errors are exposed through the query state */ });
  }, [enabled, key, fetcherCell, cache]);
  return {
    data: enabled ? query.data : undefined,
    error: enabled ? query.error : null,
    loading: enabled && query.isPending,
    reload,
  };
}
