/** Code-app WorkflowsService API (getAll, update) on the generic Dataverse connector. */
import type { IOperationResult } from '@microsoft/cmr-apps/data';
import type { Workflows, WorkflowsBase } from '../models/WorkflowsModel';
import { listRecords, updateRecord, type IGetAllOptions, type PagedResult } from './dataverseTable';

const ENTITY_SET = 'workflows';
type Fields = Partial<Omit<WorkflowsBase, 'workflowid'>>;

export class WorkflowsService {
  static getAll(options?: IGetAllOptions): Promise<PagedResult<Workflows[]>> {
    return listRecords<Workflows>(ENTITY_SET, options);
  }

  static update(id: string, changedFields: Fields): Promise<IOperationResult<Workflows>> {
    return updateRecord<Fields, Workflows>(ENTITY_SET, id, changedFields);
  }
}
