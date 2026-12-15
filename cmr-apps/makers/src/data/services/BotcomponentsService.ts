import CmrBotcomponentsService from '../../../generated/services/BotcomponentsService';
import type { Botcomponents, BotcomponentsBase } from '../../../generated/models/BotcomponentsModel';
import { createTableService } from './tableCompat';

const table = createTableService<Botcomponents, BotcomponentsBase, 'botcomponentid'>('botcomponents', CmrBotcomponentsService);

/** ART's table API for botcomponents; see tableCompat.ts. */
export class BotcomponentsService {
  static readonly getAll = table.getAll;
  static readonly get = table.get;
  static readonly create = table.create;
  static readonly update = table.update;
  static readonly delete = table.delete;
}