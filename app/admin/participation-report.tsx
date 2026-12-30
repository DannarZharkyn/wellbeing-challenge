'use client';

import { useEffect, useState } from 'react';
import {
  activityReportCells,
  participationRate,
  reportCount,
  reportDateRange,
  reportMetrics,
  reportNotes,
  type ParticipationReport,
} from '../../lib/participation-report';
import { getSupabaseBrowserClient } from '../../lib/supabase/client';

export function AdminParticipationReport({
  competitionId,
  initialReport,
  onBack,
}: {
  competitionId: string;
  initialReport?: ParticipationReport;
  onBack: () => void;
}) {
  const [report, setReport] = useState<ParticipationReport | null>(initialReport ?? null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');

  useEffect(() => {
    if (initialReport) return;
    const client = getSupabaseBrowserClient();
    if (!client) return;
    let active = true;
    void client
      .rpc('get_admin_participation_report', { p_competition_id: competitionId })
      .then(({ data, error }) => {
        if (!active) return;
        if (error || !data) {
          setError('Could not load this participation report.');
          return;
        }
        setReport(data as ParticipationReport);
      });
    return () => {
      active = false;
    };
  }, [competitionId, initialReport, retry]);

  async function download() {
    if (!report || downloading) return;
    setDownloading(true);
    setDownloadError('');
    try {
      const { downloadParticipationReport } = await import(
        '../../lib/download-participation-report'
      );
      await downloadParticipationReport(report);
    } catch {
      setDownloadError('Could not download the PDF. Try again.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <>
      <button className="admin-back" onClick={onBack}>
        ← Back to competition
      </button>
      <div className="admin-detail-heading">
        <div>
          <span className="large-status ended">Ended</span>
          <h1>Participation report</h1>
          {report && (
            <p>
              {report.name} · {reportDateRange(report)}
            </p>
          )}
        </div>
        <button className="primary-button" disabled={!report || downloading} onClick={download}>
          {downloading ? 'Preparing PDF…' : 'Download PDF'}
        </button>
      </div>
      {downloadError && (
        <p role="alert" className="library-error">
          {downloadError}
        </p>
      )}
      {error ? (
        <div className="library-error" role="alert">
          <p>{error}</p>
          <button
            className="secondary-button"
            onClick={() => {
              setError('');
              setRetry((value) => value + 1);
            }}
          >
            Try again
          </button>
        </div>
      ) : !report ? (
        <p className="competition-loading" role="status">
          Loading participation report…
        </p>
      ) : (
        <ReportDetails report={report} />
      )}
    </>
  );
}

function ReportDetails({ report }: { report: ParticipationReport }) {
  const format = reportCount.format;
  const team = report.type === 'group';
  return (
    <div className="participation-report">
      <section className="report-section">
        <h2>Participation overview</h2>
        <dl className="report-metrics">
          {reportMetrics(report).map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{format(value)}</dd>
            </div>
          ))}
        </dl>
        <p className="report-participation-rate">
          {participationRate(report)}% of registered students completed at least one activity.
        </p>
        <div className="report-notes">
          {reportNotes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
      </section>
      <section className="report-section">
        <h2>Assigned activities</h2>
        {report.activities.length ? (
          <div className="report-table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Activity</th>
                  <th scope="col">Type</th>
                  <th scope="col">Timer</th>
                  <th scope="col">Journaling</th>
                  <th scope="col">Completions</th>
                </tr>
              </thead>
              <tbody>
                {report.activities.map((activity) => {
                  const [name, type, timer, journal, completions] = activityReportCells(activity);
                  return (
                    <tr key={activity.id}>
                      <th scope="row">{name}</th>
                      <td>{type}</td>
                      <td>{timer}</td>
                      <td>{journal}</td>
                      <td>{completions}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p>No activities were assigned.</p>
        )}
      </section>
      <section className="report-section">
        <h2>{team ? 'Final team leaderboard' : 'Final individual leaderboard'}</h2>
        {report.leaderboard.length ? (
          <div className="report-table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Rank</th>
                  <th scope="col">{team ? 'Team' : 'Participant'}</th>
                  <th scope="col">Completions</th>
                  <th scope="col">Points</th>
                </tr>
              </thead>
              <tbody>
                {report.leaderboard.map((row) => (
                  <tr key={row.id}>
                    <td>{row.rank}</td>
                    <th scope="row">{row.name}</th>
                    <td>{format(row.completions)}</td>
                    <td>{format(row.points)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>No points were recorded.</p>
        )}
      </section>
    </div>
  );
}
