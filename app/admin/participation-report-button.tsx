'use client';

import { useState } from 'react';
import type { ParticipationReport } from '../../lib/participation-report';
import { getSupabaseBrowserClient } from '../../lib/supabase/client';

export function ParticipationReportButton({
  competitionId,
  sampleReport,
}: {
  competitionId: string;
  sampleReport?: ParticipationReport;
}) {
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');

  async function openReport() {
    if (opening) return;
    setError('');

    // Open during the click gesture so browsers allow the new tab.
    const tab = window.open('about:blank', '_blank');
    if (!tab) {
      setError('Allow pop-ups for this site, then try again.');
      return;
    }

    tab.opener = null;
    tab.document.title = 'Preparing participation report';
    tab.document.body.textContent = 'Preparing participation report…';
    setOpening(true);
    try {
      const reportPromise = sampleReport
        ? Promise.resolve(sampleReport)
        : loadReport(competitionId);
      const [report, { createParticipationReportPdf }] = await Promise.all([
        reportPromise,
        import('../../lib/download-participation-report'),
      ]);
      if (tab.closed) return;

      const url = URL.createObjectURL(createParticipationReportPdf(report));
      tab.location.replace(url);
      const poll = window.setInterval(() => {
        if (!tab.closed) return;
        URL.revokeObjectURL(url);
        window.clearInterval(poll);
      }, 1000);
    } catch {
      if (!tab.closed) tab.close();
      setError('Could not open the report. Try again.');
    } finally {
      setOpening(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="primary-button admin-report-button"
        disabled={opening}
        onClick={openReport}
      >
        {opening ? 'Opening report…' : 'View participation report'}
      </button>
      {error && (
        <span role="alert" className="admin-report-button-error">
          {error}
        </span>
      )}
    </>
  );
}

async function loadReport(competitionId: string): Promise<ParticipationReport> {
  const client = getSupabaseBrowserClient();
  if (!client) throw new Error('Supabase is unavailable.');
  const { data, error } = await client.rpc('get_admin_participation_report', {
    p_competition_id: competitionId,
  });
  if (error || !data) throw new Error('Could not load this participation report.');
  return data as ParticipationReport;
}
