'use client';

import { useState } from 'react';
import { AdminParticipationReport } from '../admin/participation-report';
import type { ParticipationReport } from '../../lib/participation-report';

const sample: ParticipationReport = {
  name: 'Fall Wellbeing Challenge',
  type: 'group',
  startAt: '2026-10-05T13:00:00Z',
  endAt: '2026-10-18T21:00:00Z',
  registered: 120,
  linkedProfiles: 102,
  participated: 84,
  completions: 444,
  activities: [
    {
      id: '1',
      title: 'Mindful campus walk',
      type: 'timed',
      duration: 10,
      journaling: false,
      assigned: true,
      completions: 72,
    },
    {
      id: '2',
      title: 'Check in with a friend',
      type: 'daily_check_in',
      duration: null,
      journaling: false,
      assigned: true,
      completions: 66,
    },
    {
      id: '3',
      title: 'Practice gratitude',
      type: 'daily_check_in',
      duration: null,
      journaling: true,
      assigned: true,
      completions: 61,
    },
    {
      id: '4',
      title: 'Take a hydration break',
      type: 'daily_check_in',
      duration: null,
      journaling: false,
      assigned: true,
      completions: 58,
    },
    {
      id: '5',
      title: 'Journal for five minutes',
      type: 'timed',
      duration: 5,
      journaling: true,
      assigned: true,
      completions: 54,
    },
    {
      id: '6',
      title: 'Move for ten minutes',
      type: 'timed',
      duration: 10,
      journaling: false,
      assigned: true,
      completions: 49,
    },
    {
      id: '7',
      title: 'Quiet reflection',
      type: 'timed',
      duration: 10,
      journaling: true,
      assigned: true,
      completions: 45,
    },
    {
      id: '8',
      title: 'Visit office hours',
      type: 'daily_check_in',
      duration: null,
      journaling: false,
      assigned: true,
      completions: 39,
    },
  ],
  leaderboard: [
    { id: '1', rank: 1, name: 'Charles River Crew', completions: 73, points: 3300 },
    { id: '2', rank: 2, name: 'Common Ground', completions: 68, points: 3030 },
    { id: '3', rank: 3, name: 'Terrier Together', completions: 61, points: 2790 },
    { id: '4', rank: 4, name: 'Campus Compass', completions: 57, points: 2515 },
    { id: '5', rank: 5, name: 'Good Company', completions: 54, points: 2325 },
    { id: '6', rank: 6, name: 'Green Line Group', completions: 51, points: 2150 },
    { id: '7', rank: 7, name: 'Better Together', completions: 43, points: 1830 },
    { id: '8', rank: 8, name: 'Beacon Walkers', completions: 37, points: 1560 },
  ],
};

export function ReportPreview() {
  const [showReport, setShowReport] = useState(false);
  return (
    <main className="admin-main">
      <div className="admin-content">
        <p>Local preview · Fictional data</p>
        {showReport ? (
          <AdminParticipationReport
            competitionId="report-preview"
            initialReport={sample}
            onBack={() => setShowReport(false)}
          />
        ) : (
          <>
            <div className="admin-detail-heading">
              <div>
                <span className="large-status ended">Ended</span>
                <h1>{sample.name}</h1>
                <p>Group competition · Oct 5 to Oct 18, 2026</p>
              </div>
            </div>
            <button className="primary-button admin-report-cta" onClick={() => setShowReport(true)}>
              View participation report
            </button>
          </>
        )}
      </div>
    </main>
  );
}
