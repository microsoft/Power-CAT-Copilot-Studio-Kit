import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Link, Toast, ToastBody, ToastFooter, ToastTitle, ToastTrigger, Toaster,
  useId, useToastController,
} from '@fluentui/react-components';
import { useConversationAnalysis } from '../../hooks/useConversationAnalysis';
import { claimAnalysisRunNotification, type AnalysisRunErrorDetails } from '../../utils/analysisRunNotification';
import { AnalysisRunErrorsDialog } from '../shared/AnalysisRunErrorsDialog';

const MAX_BODY_LENGTH = 120;

interface AnalysisRunNotificationsProps {
  /** Shorten long messages and offer a "View details" dialog with the full errors (for hosts without the logs table). */
  errorDetails?: boolean;
}

/** Feature-level result notifications stay mounted while analyzer screens and tabs change. */
export function AnalysisRunNotifications({ errorDetails = false }: AnalysisRunNotificationsProps = {}) {
  const toasterId = useId('analysis-run-toaster');
  const { dispatchToast } = useToastController(toasterId);
  const client = useQueryClient();
  const navigate = useNavigate();
  const { run } = useConversationAnalysis();
  const [openDetails, setOpenDetails] = useState<AnalysisRunErrorDetails>();

  useEffect(() => {
    const notification = claimAnalysisRunNotification(client);
    if (!notification) return;
    const { intent, title, body, resultsPath, errors } = notification;
    const showDetails = errorDetails && Boolean(errors);
    const text = showDetails && body.length > MAX_BODY_LENGTH ? `${body.slice(0, MAX_BODY_LENGTH - 1).trimEnd()}…` : body;
    dispatchToast(
      <Toast>
        <ToastTitle action={<ToastTrigger><Link>Dismiss</Link></ToastTrigger>}>{title}</ToastTitle>
        <ToastBody>{text}</ToastBody>
        {(resultsPath || showDetails) && (
          <ToastFooter>
            {showDetails && errors && (
              <ToastTrigger><Link onClick={() => setOpenDetails(errors)}>View details</Link></ToastTrigger>
            )}
            {resultsPath && (
              <ToastTrigger><Link onClick={() => navigate(resultsPath)}>View results</Link></ToastTrigger>
            )}
          </ToastFooter>
        )}
      </Toast>,
      { intent },
    );
  }, [run, client, dispatchToast, navigate, errorDetails]);

  return (
    <>
      <Toaster toasterId={toasterId} position="top-end" pauseOnHover />
      {errorDetails && <AnalysisRunErrorsDialog details={openDetails} onClose={() => setOpenDetails(undefined)} />}
    </>
  );
}
