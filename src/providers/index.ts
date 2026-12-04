import { mockProvider } from './mock';
import { searchApiProvider } from './searchapi';
import { serpApiProvider } from './serpapi';
import type { FlightProvider } from './types';

export const PROVIDERS = ['auto', 'searchapi', 'serpapi', 'mock'] as const;

/**
 * Chooses the price source from --provider=..., else FLIGHT_PROVIDER.
 * "auto" (the default) uses whichever API key is set, SearchApi first.
 */
export function pickProvider(argv: string[], env: NodeJS.ProcessEnv): FlightProvider {
  const name =
    argv.find((a) => a.startsWith('--provider='))?.split('=')[1] || env.FLIGHT_PROVIDER || 'auto';

  switch (name) {
    case 'mock':
      return mockProvider();
    case 'searchapi':
      if (!env.SEARCHAPI_KEY) throw new Error('SEARCHAPI_KEY is not set.');
      return searchApiProvider(env.SEARCHAPI_KEY);
    case 'serpapi':
      if (!env.SERPAPI_KEY) throw new Error('SERPAPI_KEY is not set.');
      return serpApiProvider(env.SERPAPI_KEY);
    case 'auto':
      if (env.SEARCHAPI_KEY) return searchApiProvider(env.SEARCHAPI_KEY);
      if (env.SERPAPI_KEY) return serpApiProvider(env.SERPAPI_KEY);
      throw new Error(
        'No API key: set SEARCHAPI_KEY or SERPAPI_KEY, or use --provider=mock to try it without one.',
      );
    default:
      throw new Error(`Unknown provider "${name}". Use one of: ${PROVIDERS.join(', ')}.`);
  }
}
