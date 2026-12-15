import CmrCat_agentreviewfresService from '../../../generated/services/Cat_agentreviewfresService';
import type { Cat_agentreviewfres, Cat_agentreviewfresBase } from '../../../generated/models/Cat_agentreviewfresModel';
import { createTableService } from './tableCompat';

const table = createTableService<Cat_agentreviewfres, Cat_agentreviewfresBase, 'cat_agentreviewfreid'>('cat_agentreviewfres', CmrCat_agentreviewfresService);

/** ART's table API for cat_agentreviewfres; see tableCompat.ts. */
export class Cat_agentreviewfresService {
  static readonly getAll = table.getAll;
  static readonly get = table.get;
  static readonly create = table.create;
  static readonly update = table.update;
  static readonly delete = table.delete;
}