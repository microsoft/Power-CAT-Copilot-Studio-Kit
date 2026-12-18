/** Code-app Cat_environmentgroupsesService API (getAll, create, update, delete) on the generic Dataverse connector. */
import type { IOperationResult } from '@microsoft/cmr-apps/data';
import type { Cat_environmentgroupses, Cat_environmentgroupsesBase } from '../models/Cat_environmentgroupsesModel';
import { createRecord, deleteRecord, listRecords, updateRecord, type IGetAllOptions, type PagedResult } from './dataverseTable';

const ENTITY_SET = 'cat_environmentgroupses';
type NewRecord = Omit<Cat_environmentgroupsesBase, 'cat_environmentgroupsid'>;
type Fields = Partial<Omit<Cat_environmentgroupsesBase, 'cat_environmentgroupsid'>>;

export class Cat_environmentgroupsesService {
  static getAll(options?: IGetAllOptions): Promise<PagedResult<Cat_environmentgroupses[]>> {
    return listRecords<Cat_environmentgroupses>(ENTITY_SET, options);
  }

  static create(record: NewRecord): Promise<IOperationResult<Cat_environmentgroupses>> {
    return createRecord<NewRecord, Cat_environmentgroupses>(ENTITY_SET, record);
  }

  static update(id: string, changedFields: Fields): Promise<IOperationResult<Cat_environmentgroupses>> {
    return updateRecord<Fields, Cat_environmentgroupses>(ENTITY_SET, id, changedFields);
  }

  static delete(id: string): Promise<IOperationResult<void>> {
    return deleteRecord(ENTITY_SET, id);
  }
}
