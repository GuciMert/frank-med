import { QueryClient } from '@tanstack/react-query';

// Shared so that signing out can wipe everything the last person looked at.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60, // 1 minute
      retry: 1,
      refetchOnWindowFocus: true,
    },
  },
});
