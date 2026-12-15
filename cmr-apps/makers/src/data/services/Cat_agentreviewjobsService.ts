import CmrCat_agentreviewjobsService from '../../../generated/services/Cat_agentreviewjobsService';
import type { Cat_agentreviewjobs, Cat_agentreviewjobsBase } from '../../../generated/models/Cat_agentreviewjobsModel';
import { createTableService, createUpload } from './tableCompat';

const table = createTableService<Cat_agentreviewjobs, Cat_agentreviewjobsBase, 'cat_agentreviewjobid'>('cat_agentreviewjobs', CmrCat_agentreviewjobsService);

/** ART's table API for cat_agentreviewjobs; see tableCompat.ts. */
export class Cat_agentreviewjobsService {
  static readonly getAll = table.getAll;
  static readonly get = table.get;
  static readonly create = table.create;
  static readonly update = table.update;
  static readonly delete = table.delete;
  static readonly upload = createUpload(CmrCat_agentreviewjobsService);
}