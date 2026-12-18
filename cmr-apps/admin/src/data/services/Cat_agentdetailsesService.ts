/**
 * Gives the Agent Debugger and Agent Inventory the API they used in the Power
 * Apps code app (get, getAll, update) for cat_agentdetails. Calls go through
 * the generic Dataverse connector, so the app doesn't need a table data source.
 */
import type { IOperationResult } from '@microsoft/cmr-apps/data';
import type { Cat_agentdetailses, Cat_agentdetailsesBase } from '../models/Cat_agentdetailsesModel';
import { getRecord, listRecords, updateRecord, type IGetAllOptions, type IGetOptions, type PagedResult } from './dataverseTable';

export type { IGetAllOptions, IGetOptions } from './dataverseTable';

const ENTITY_SET = 'cat_agentdetailses';
type Fields = Partial<Omit<Cat_agentdetailsesBase, 'cat_agentdetailsid'>>;

export class Cat_agentdetailsesService {
  static getAll(options?: IGetAllOptions): Promise<PagedResult<Cat_agentdetailses[]>> {
    return listRecords<Cat_agentdetailses>(ENTITY_SET, options);
  }

  static get(id: string, options?: IGetOptions): Promise<IOperationResult<Cat_agentdetailses>> {
    return getRecord<Cat_agentdetailses>(ENTITY_SET, id, options);
  }

  static update(id: string, changedFields: Fields): Promise<IOperationResult<Cat_agentdetailses>> {
    return updateRecord<Fields, Cat_agentdetailses>(ENTITY_SET, id, changedFields);
  }
}
