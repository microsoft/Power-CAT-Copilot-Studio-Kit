/**
 * Gives the Agent Debugger the read API it used in the Power Apps code app
 * (get, getAll) for cat_agentdetails. Reads go through the generic Dataverse
 * connector, so the app doesn't need a separate table data source.
 */
import type { IOperationResult } from '@microsoft/cmr-apps/data';
import type { Cat_agentdetailses } from '../models/Cat_agentdetailsesModel';
import { skipTokenFrom } from '../../features/agent-debugger/agent-analysis/lib/pagination';
import { MicrosoftDataverseService } from './MicrosoftDataverseService';
import { toError } from './errors';

const HOME_ORGANIZATION = 'current';
const ENTITY_SET = 'cat_agentdetailses';
const ACCEPT_JSON = 'application/json';

export interface IGetOptions {
  select?: string[];
}

export interface IGetAllOptions extends IGetOptions {
  filter?: string;
  orderBy?: string[];
  top?: number;
  maxPageSize?: number;
  skipToken?: string;
}

type PagedResult<T> = IOperationResult<T> & { skipToken?: string };

function normalize<T>(result: IOperationResult<T>): IOperationResult<T> {
  return result.success || !result.error ? result : { ...result, error: toError(result.error) };
}

export class Cat_agentdetailsesService {
  static async getAll(options?: IGetAllOptions): Promise<PagedResult<Cat_agentdetailses[]>> {
    const result = normalize(await MicrosoftDataverseService.ListRecordsWithOrganization(
      HOME_ORGANIZATION,
      ENTITY_SET,
      options?.maxPageSize ? `odata.maxpagesize=${options.maxPageSize}` : undefined,
      ACCEPT_JSON,
      undefined,
      undefined,
      options?.select?.join(','),
      options?.filter,
      options?.orderBy?.join(','),
      undefined,
      undefined,
      options?.top,
      options?.skipToken,
    ));
    const body = result.data as { value?: Cat_agentdetailses[]; '@odata.nextLink'?: string } | undefined;
    return { ...result, data: body?.value ?? [], skipToken: skipTokenFrom(body?.['@odata.nextLink']) };
  }

  static async get(id: string, options?: IGetOptions): Promise<IOperationResult<Cat_agentdetailses>> {
    const result = normalize(await MicrosoftDataverseService.GetItemWithOrganization(
      'return=representation',
      ACCEPT_JSON,
      HOME_ORGANIZATION,
      ENTITY_SET,
      id,
      undefined,
      undefined,
      options?.select?.join(','),
    ));
    return result as unknown as IOperationResult<Cat_agentdetailses>;
  }
}
