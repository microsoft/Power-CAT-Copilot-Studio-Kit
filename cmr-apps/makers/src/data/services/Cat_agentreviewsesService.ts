import CmrCat_agentreviewsesService from '../../../generated/services/Cat_agentreviewsesService';
import type { Cat_agentreviewses, Cat_agentreviewsesBase } from '../../../generated/models/Cat_agentreviewsesModel';
import { createTableService } from './tableCompat';

const NUMERIC_COLUMNS = [
  'cat_overallscore',
  'cat_patternscore',
  'cat_instructionscore',
  'cat_totalissues',
  'cat_highseverityissues',
  'cat_totalpatterns',
  'cat_passedpatterns',
  'cat_failedpatterns',
] as const;

type NumericColumn = (typeof NUMERIC_COLUMNS)[number];

/** ART writes these columns as text, as the old generated model typed them. */
export type Cat_agentreviewsesWrite = Omit<Cat_agentreviewsesBase, 'cat_agentreviewsid' | NumericColumn> & {
  [K in NumericColumn]?: number | string | null;
};

const table = createTableService<Cat_agentreviewses, Cat_agentreviewsesBase, 'cat_agentreviewsid', Cat_agentreviewsesWrite>(
  'cat_agentreviewses',
  CmrCat_agentreviewsesService,
  { numericColumns: NUMERIC_COLUMNS },
);

/** ART's table API for cat_agentreviewses; see tableCompat.ts. */
export class Cat_agentreviewsesService {
  static readonly getAll = table.getAll;
  static readonly get = table.get;
  static readonly create = table.create;
  static readonly update = table.update;
  static readonly delete = table.delete;
}