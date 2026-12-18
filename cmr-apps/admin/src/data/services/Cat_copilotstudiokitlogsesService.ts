/** Code-app Cat_copilotstudiokitlogsesService API (getAll, update) on the generic Dataverse connector. */
import type { IOperationResult } from '@microsoft/cmr-apps/data';
import type { Cat_copilotstudiokitlogses, Cat_copilotstudiokitlogsesBase } from '../models/Cat_copilotstudiokitlogsesModel';
import { listRecords, updateRecord, type IGetAllOptions, type PagedResult } from './dataverseTable';

const ENTITY_SET = 'cat_copilotstudiokitlogses';
type Fields = Partial<Omit<Cat_copilotstudiokitlogsesBase, 'cat_copilotstudiokitlogsid'>>;

export class Cat_copilotstudiokitlogsesService {
  static getAll(options?: IGetAllOptions): Promise<PagedResult<Cat_copilotstudiokitlogses[]>> {
    return listRecords<Cat_copilotstudiokitlogses>(ENTITY_SET, options);
  }

  static update(id: string, changedFields: Fields): Promise<IOperationResult<Cat_copilotstudiokitlogses>> {
    return updateRecord<Fields, Cat_copilotstudiokitlogses>(ENTITY_SET, id, changedFields);
  }
}
