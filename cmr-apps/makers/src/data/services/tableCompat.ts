/**
 * Gives ART the table API it used in the Power Apps code app (get, getAll,
 * create, update, delete, upload) on top of the CMR generated services.
 *
 * Reads go through the generic Dataverse connector so they can ask for
 * formatted values (ART shows the owner's display name from them). Writes go
 * through the CMR table services.
 */
import type { IOperationResult } from '@microsoft/cmr-apps/data';
import { MicrosoftDataverseService } from '../../../generated/services/MicrosoftDataverseService';
import { toError } from './errors';

export { DataverseRequestError, toError } from './errors';

export interface IGetOptions {
  select?: string[];
}

export interface IGetAllOptions {
  select?: string[];
  filter?: string;
  orderBy?: string[];
  top?: number;
}

function normalize<T>(result: IOperationResult<T>): IOperationResult<T> {
  return result.success || !result.error ? result : { ...result, error: toError(result.error) };
}

async function run<T>(call: () => Promise<IOperationResult<T>>): Promise<IOperationResult<T>> {
  try {
    return normalize(await call());
  } catch (error) {
    throw toError(error);
  }
}

// 'current' targets the environment the app runs in (capability C5).
const HOME_ORGANIZATION = 'current';
const PREFER_FORMATTED_VALUES = 'odata.include-annotations="OData.Community.Display.V1.FormattedValue"';
const ACCEPT_JSON = 'application/json';

/** The CMR table service methods the adapter needs. */
interface CmrTableService<TBase> {
  CreateRecord(item: never): Promise<IOperationResult<unknown>>;
  UpdateRecord(recordId: string, item: Partial<TBase>): Promise<IOperationResult<unknown>>;
  DeleteRecord(recordId: string): Promise<IOperationResult<void>>;
}

interface CmrUploadService<TColumn extends string> {
  UpdateEntityFileImageFieldContent(
    recordId: string,
    fileImageFieldName: TColumn,
    item: Uint8Array,
    fileName: string,
  ): Promise<IOperationResult<void>>;
}

export interface TableServiceOptions {
  /** Number columns ART writes as text; the old connector converted them, the Web API won't. */
  numericColumns?: readonly string[];
}

/** Turns numeric text into numbers for the listed columns. Empty text clears the column. */
export function coerceNumericColumns<T>(record: T, numericColumns: readonly string[] | undefined): T {
  if (!numericColumns?.length || !record || typeof record !== 'object') return record;
  const copy = { ...record } as Record<string, unknown>;
  for (const column of numericColumns) {
    const value = copy[column];
    if (typeof value !== 'string') continue;
    const text = value.trim();
    const parsed = Number(text);
    copy[column] = text === '' ? null : Number.isFinite(parsed) ? parsed : value;
  }
  return copy as T;
}

export function createTableService<TRecord, TBase, TKey extends keyof TBase, TWrite = Omit<TBase, TKey>>(
  entitySetName: string,
  table: CmrTableService<TBase>,
  options?: TableServiceOptions,
) {
  const numericColumns = options?.numericColumns;
  return {
    async getAll(options?: IGetAllOptions): Promise<IOperationResult<TRecord[]>> {
      const result = await run(() =>
        MicrosoftDataverseService.ListRecordsWithOrganization(
          HOME_ORGANIZATION,
          entitySetName,
          PREFER_FORMATTED_VALUES,
          ACCEPT_JSON,
          undefined,
          undefined,
          options?.select?.join(','),
          options?.filter,
          options?.orderBy?.join(','),
          undefined,
          undefined,
          options?.top,
        ));
      const rows = (result.data as { value?: TRecord[] } | undefined)?.value ?? [];
      return { ...result, data: rows } as IOperationResult<TRecord[]>;
    },

    async get(id: string, options?: IGetOptions): Promise<IOperationResult<TRecord>> {
      const result = await run(() =>
        MicrosoftDataverseService.GetItemWithOrganization(
          PREFER_FORMATTED_VALUES,
          ACCEPT_JSON,
          HOME_ORGANIZATION,
          entitySetName,
          id,
          undefined,
          undefined,
          options?.select?.join(','),
        ));
      return result as unknown as IOperationResult<TRecord>;
    },

    async create(record: TWrite): Promise<IOperationResult<TRecord>> {
      const body = coerceNumericColumns(record, numericColumns);
      return run(() => table.CreateRecord(body as never)) as Promise<IOperationResult<TRecord>>;
    },

    async update(id: string, changedFields: Partial<TWrite>): Promise<IOperationResult<TRecord>> {
      const body = coerceNumericColumns(changedFields, numericColumns);
      return run(() => table.UpdateRecord(id, body as unknown as Partial<TBase>)) as Promise<
        IOperationResult<TRecord>
      >;
    },

    /** Throws when the delete fails, so callers never assume a row is gone when it isn't. */
    async delete(id: string): Promise<void> {
      const result = await run(() => table.DeleteRecord(id));
      if (!result.success) throw result.error ?? new Error(`Could not delete row ${id}.`);
    },
  };
}

/** File upload: CMR needs bytes, not a browser File (capability C8). */
export function createUpload<TColumn extends string>(service: CmrUploadService<TColumn>) {
  return async (
    id: string,
    columnName: TColumn,
    file: File,
    fileDisplayName?: string,
  ): Promise<IOperationResult<void>> => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    return run(() =>
      service.UpdateEntityFileImageFieldContent(id, columnName, bytes, fileDisplayName || file.name));
  };
}
