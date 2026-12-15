import CmrBotsService from '../../../generated/services/BotsService';
import type { Bots, BotsBase } from '../../../generated/models/BotsModel';
import { createTableService } from './tableCompat';

const table = createTableService<Bots, BotsBase, 'botid'>('bots', CmrBotsService);

/** ART's table API for bots; see tableCompat.ts. */
export class BotsService {
  static readonly getAll = table.getAll;
  static readonly get = table.get;
  static readonly create = table.create;
  static readonly update = table.update;
  static readonly delete = table.delete;
}