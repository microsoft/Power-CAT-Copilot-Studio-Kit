/** Code-app Cat_agentinventoryactionauditsService API (getAll, create, update) on the generic Dataverse connector. */
import type { IOperationResult } from '@microsoft/cmr-apps/data';
import type { Cat_agentinventoryactionaudits, Cat_agentinventoryactionauditsBase } from '../models/Cat_agentinventoryactionauditsModel';
import { createRecord, listRecords, updateRecord, type IGetAllOptions, type PagedResult } from './dataverseTable';

const ENTITY_SET = 'cat_agentinventoryactionaudits';
// Callers may set the primary key, so the new row's ID is known before the call returns.
type NewRecord = Partial<Cat_agentinventoryactionauditsBase>;
type Fields = Partial<Omit<Cat_agentinventoryactionauditsBase, 'cat_agentinventoryactionauditid'>>;

export class Cat_agentinventoryactionauditsService {
  static getAll(options?: IGetAllOptions): Promise<PagedResult<Cat_agentinventoryactionaudits[]>> {
    return listRecords<Cat_agentinventoryactionaudits>(ENTITY_SET, options);
  }

  static create(record: NewRecord): Promise<IOperationResult<Cat_agentinventoryactionaudits>> {
    return createRecord<NewRecord, Cat_agentinventoryactionaudits>(ENTITY_SET, record);
  }

  static update(id: string, changedFields: Fields): Promise<IOperationResult<Cat_agentinventoryactionaudits>> {
    return updateRecord<Fields, Cat_agentinventoryactionaudits>(ENTITY_SET, id, changedFields);
  }
}
