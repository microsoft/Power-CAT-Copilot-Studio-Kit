/**
 * Shared plumbing for the per-table wrappers. Each wrapper keeps the API of the
 * code app's generated table service, but every call goes through the generic
 * Dataverse connector in the user's home organization.
 */
import type { IOperationResult } from '@microsoft/cmr-apps/data';
import { skipTokenFrom } from '../../features/agent-debugger/agent-analysis/lib/pagination';
import { MicrosoftDataverseService } from './MicrosoftDataverseService';
import { toError } from './errors';

const HOME_ORGANIZATION = 'current';
const ACCEPT_JSON = 'application/json';
const RETURN_REPRESENTATION = 'return=representation';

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

export type PagedResult<T> = IOperationResult<T> & { skipToken?: string };

/** Turns the plain error objects the SDK can return into real Errors. */
export function normalize<T>(result: IOperationResult<T>): IOperationResult<T> {
  return result.success || !result.error ? result : { ...result, error: toError(result.error) };
}

export async function listRecords<T>(entitySet: string, options?: IGetAllOptions): Promise<PagedResult<T[]>> {
  const result = normalize(await MicrosoftDataverseService.ListRecordsWithOrganization(
    HOME_ORGANIZATION,
    entitySet,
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
  const body = result.data as { value?: T[]; '@odata.nextLink'?: string } | undefined;
  return { ...result, data: body?.value ?? [], skipToken: skipTokenFrom(body?.['@odata.nextLink']) };
}

export async function getRecord<T>(entitySet: string, id: string, options?: IGetOptions): Promise<IOperationResult<T>> {
  const result = normalize(await MicrosoftDataverseService.GetItemWithOrganization(
    RETURN_REPRESENTATION,
    ACCEPT_JSON,
    HOME_ORGANIZATION,
    entitySet,
    id,
    undefined,
    undefined,
    options?.select?.join(','),
  ));
  return result as unknown as IOperationResult<T>;
}

export async function createRecord<TRecord extends object, T>(entitySet: string, record: TRecord): Promise<IOperationResult<T>> {
  const result = normalize(await MicrosoftDataverseService.CreateRecordWithOrganization(
    RETURN_REPRESENTATION,
    ACCEPT_JSON,
    HOME_ORGANIZATION,
    entitySet,
    record as Record<string, unknown>,
  ));
  return result as unknown as IOperationResult<T>;
}

/** Update only: fails when the row doesn't exist, instead of creating it. */
export async function updateRecord<TRecord extends object, T>(
  entitySet: string,
  id: string,
  changedFields: TRecord,
): Promise<IOperationResult<T>> {
  const result = normalize(await MicrosoftDataverseService.UpdateOnlyRecordWithOrganization(
    RETURN_REPRESENTATION,
    ACCEPT_JSON,
    '*',
    HOME_ORGANIZATION,
    entitySet,
    id,
    changedFields as Record<string, unknown>,
  ));
  return result as unknown as IOperationResult<T>;
}

export async function deleteRecord(entitySet: string, id: string): Promise<IOperationResult<void>> {
  return normalize(await MicrosoftDataverseService.DeleteRecordWithOrganization(HOME_ORGANIZATION, entitySet, id));
}
