/** Code-app Cat_agentusagehistoriesService API (getAll) on the generic Dataverse connector. */
import type { Cat_agentusagehistories } from '../models/Cat_agentusagehistoriesModel';
import { listRecords, type IGetAllOptions, type PagedResult } from './dataverseTable';

const ENTITY_SET = 'cat_agentusagehistories';

export class Cat_agentusagehistoriesService {
  static getAll(options?: IGetAllOptions): Promise<PagedResult<Cat_agentusagehistories[]>> {
    return listRecords<Cat_agentusagehistories>(ENTITY_SET, options);
  }
}
