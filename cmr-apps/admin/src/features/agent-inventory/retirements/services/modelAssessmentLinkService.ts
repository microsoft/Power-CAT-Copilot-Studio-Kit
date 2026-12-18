/**
 * Finds the Model Assessment base link at runtime, so no environment, app or tenant id is hardcoded.
 *
 *  - environment id: the environment the Admin app runs in (Dataverse current organization)
 *  - app id + play URL: the Kit app that hosts Model Assessment, found by display name in that environment
 *  - tenant id: the signed-in user's tenant (CMR user)
 */
import { getContext } from '@microsoft/cmr-apps/app';
import { getUser } from '@microsoft/cmr-apps/auth';
import { PowerAppsforMakersService } from '../../../../data/services/PowerAppsforMakersService';
import { getEnvironmentId } from '../../../../shared/services/featureSetupService';
import { MODEL_ASSESSMENT_APP_NAMES, MODEL_ASSESSMENT_ROUTE } from '../retirementConfig';
import { buildAssessmentBase, pickAssessmentApp } from './retirementLogic';

const LOG = '[ModelRetirements] Model Assessment link:';

export async function resolveModelAssessmentBase(): Promise<string> {
  const environmentId = await getEnvironmentId();
  if (!environmentId) {
    console.warn(LOG, 'the current environment id is not available from Dataverse.');
    return '';
  }
  const [context, user] = await Promise.all([getContext(), getUser()]);

  const result = await PowerAppsforMakersService.Get_Apps('2016-11-01', `environment eq '${environmentId}'`, 500);
  if (!result.success) {
    console.warn(LOG, 'Get Apps failed.', result.error);
    return '';
  }
  const apps = (result.data?.value ?? []).map((app) => ({
    id: app.name ?? '',
    displayName: app.properties?.displayName ?? '',
    openUri: app.properties?.appOpenUri ?? '',
  }));

  const app = pickAssessmentApp(apps, MODEL_ASSESSMENT_APP_NAMES, context.app.appId);
  if (!app) {
    console.warn(LOG, `no app named ${MODEL_ASSESSMENT_APP_NAMES.join(' / ')} in the current environment.`,
      'Apps found:', apps.map((a) => `${a.displayName}${a.openUri ? '' : ' (no play URL)'}${a.id === context.app.appId ? ' (this app)' : ''}`));
    return '';
  }
  console.info(LOG, `using "${app.displayName}".`);
  return buildAssessmentBase(app.openUri, user.tenantId, MODEL_ASSESSMENT_ROUTE);
}