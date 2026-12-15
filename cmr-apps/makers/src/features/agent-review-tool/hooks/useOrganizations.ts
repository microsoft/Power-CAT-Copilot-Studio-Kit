import { useQuery } from '@tanstack/react-query';
import { PowerAppsforMakersService } from '../../../data/services/PowerAppsforMakersService';
import { toError } from '../../../data/services/errors';

/** Environment option used by the Agent Review Tool selector. */
export interface ReviewOrganizationOption {
  Url?: string;
  FriendlyName?: string;
  EnvironmentId?: string;
}

interface PowerPlatformEnvironmentResponse {
  value?: Array<{
    name?: string;
    properties?: {
      displayName?: string;
      linkedEnvironmentMetadata?: {
        instanceUrl?: string;
      };
    };
  }>;
}

/**
 * Fetches the Dataverse environments available to the current user, for the
 * environment selector in the ActionToolbar.
 *
 * CMR has no Dataverse GetOrganizations operation, so the list comes from
 * Power Apps for Makers alone. Environments without Dataverse are left out.
 * A failed call throws, so the selector can say the list didn't load.
 */
export function useOrganizations() {
  return useQuery({
    queryKey: ['organizations'],
    queryFn: async () => {
      const result = await PowerAppsforMakersService.Get_Environments('2022-11-01', 250);
      if (!result.success) throw toError(result.error ?? 'Could not load environments.');
      const environments = (result.data as PowerPlatformEnvironmentResponse | undefined)?.value ?? [];

      const options = environments.flatMap<ReviewOrganizationOption>((environment) => {
        const url = environment.properties?.linkedEnvironmentMetadata?.instanceUrl?.trim().replace(/\/+$/, '');
        if (!url) return [];
        return [{
          Url: url,
          FriendlyName: environment.properties?.displayName ?? url,
          EnvironmentId: environment.name,
        }];
      });
      return options.sort((a, b) => (a.FriendlyName ?? '').localeCompare(b.FriendlyName ?? ''));
    },
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
}