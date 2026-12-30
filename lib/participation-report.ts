export type ParticipationReport = {
  name: string;
  type: 'individual' | 'group';
  startAt: string;
  endAt: string;
  registered: number;
  linkedProfiles: number;
  participated: number;
  completions: number;
  activities: Array<{
    id: string;
    title: string;
    type: 'timed' | 'daily_check_in';
    duration: number | null;
    journaling: boolean;
    assigned: boolean;
    completions: number;
  }>;
  leaderboard: Array<{
    id: string;
    rank: number;
    name: string;
    completions: number;
    points: number;
  }>;
};

const dates = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'America/New_York',
});

export const reportCount = new Intl.NumberFormat('en-US');
export const reportNotes = [
  'Registered includes spreadsheet imports and students who joined on their own.',
  'Signed in counts registered students linked to a platform profile. It does not measure sign-ins during the competition.',
  'Participation requires at least one completed activity. Completion counts are aggregated by activity.',
];

export function reportDateRange(report: ParticipationReport) {
  return `${dates.format(new Date(report.startAt))} to ${dates.format(new Date(report.endAt))} (Boston time)`;
}

export function reportMetrics(report: ParticipationReport) {
  return [
    { label: 'Registered', value: report.registered },
    { label: 'Signed in', value: report.linkedProfiles },
    { label: 'Participated', value: report.participated },
    { label: 'Completions', value: report.completions },
  ];
}

export function participationRate(report: ParticipationReport) {
  return report.registered ? Math.round((report.participated / report.registered) * 100) : 0;
}

export function activityReportCells(activity: ParticipationReport['activities'][number]) {
  return [
    activity.assigned ? activity.title : `${activity.title} (removed)`,
    activity.type === 'timed' ? 'Timed' : 'Daily check-in',
    activity.type === 'timed' && activity.duration != null ? `${activity.duration} min` : 'None',
    activity.journaling ? 'Optional' : 'Off',
    reportCount.format(activity.completions),
  ];
}
