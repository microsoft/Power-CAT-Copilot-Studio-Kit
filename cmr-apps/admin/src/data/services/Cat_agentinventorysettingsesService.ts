/** Code-app Cat_agentinventorysettingsesService API (getAll, create, update) on the generic Dataverse connector. */
import type { IOperationResult } from '@microsoft/cmr-apps/data';
import type { Cat_agentinventorysettingses, Cat_agentinventorysettingsesBase } from '../models/Cat_agentinventorysettingsesModel';
import { createRecord, listRecords, updateRecord, type IGetAllOptions, type PagedResult } from './dataverseTable';

const ENTITY_SET = 'cat_agentinventorysettingses';
type NewRecord = Omit<Cat_agentinventorysettingsesBase, 'cat_agentinventorysettingsid'>;
type Fields = Partial<Omit<Cat_agentinventorysettingsesBase, 'cat_agentinventorysettingsid'>>;

export class Cat_agentinventorysettingsesService {
  static getAll(options?: IGetAllOptions): Promise<PagedResult<Cat_agentinventorysettingses[]>> {
    return listRecords<Cat_agentinventorysettingses>(ENTITY_SET, options);
  }

  static create(record: NewRecord): Promise<IOperationResult<Cat_agentinventorysettingses>> {
    return createRecord<NewRecord, Cat_agentinventorysettingses>(ENTITY_SET, record);
  }

  static update(id: string, changedFields: Fields): Promise<IOperationResult<Cat_agentinventorysettingses>> {
    return updateRecord<Fields, Cat_agentinventorysettingses>(ENTITY_SET, id, changedFields);
  }
}
