import CmrCat_agentreviewjobitemsService from '../../../generated/services/Cat_agentreviewjobitemsService';
import type { Cat_agentreviewjobitems, Cat_agentreviewjobitemsBase } from '../../../generated/models/Cat_agentreviewjobitemsModel';
import { createTableService } from './tableCompat';

const table = createTableService<Cat_agentreviewjobitems, Cat_agentreviewjobitemsBase, 'cat_agentreviewjobitemid'>('cat_agentreviewjobitems', CmrCat_agentreviewjobitemsService);

/** ART's table API for cat_agentreviewjobitems; see tableCompat.ts. */
export class Cat_agentreviewjobitemsService {
  static readonly getAll = table.getAll;
  static readonly get = table.get;
  static readonly create = table.create;
  static readonly update = table.update;
  static readonly delete = table.delete;
}