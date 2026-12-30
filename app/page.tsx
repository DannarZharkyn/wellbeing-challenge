'use client';

import Image from 'next/image';
import {
  challengeStatArtwork,
  podiumArtwork,
  rankingTrophy,
  terrierRibbon,
} from '../lib/student-artwork';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type Dimension } from './prototype-data';
import './student-home.css';
import { DimensionIcon, Icon, Logo } from './ui';
import { getSupabaseBrowserClient } from '../lib/supabase/client';
import { calculateProfileTotals, calculateProgress } from '../lib/student-progress';
import { studentProfileKey } from '../lib/saved-session';
import {
  readStudentSignIn,
  studentSignInFields,
  validateStudentSignIn,
  type StudentSignIn,
  type StudentSignInErrors,
  type StudentSignInField,
} from '../lib/student-sign-in';
import {
  ActivityModal,
  readSavedJournal,
  journalStorageKey,
  type ActivityModalActivity,
  type TimedActivityAttempt,
} from './components/activity-modal';
import { FieldError, FormAlert } from './components/form-message';
import { useModalBehavior } from './components/use-modal-behavior';
import { ParticipantAgreement, participantTermsVersion } from './components/participant-agreement';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './components/select';
import { StudentSkeleton } from './components/skeleton';

type StudentTab = 'Home' | 'My Challenges' | 'Ranking' | 'Profile';
type StudentProfile = StudentSignIn & { id: string };
type Competition = {
  id: string;
  name: string;
  description: string;
  type: 'Group' | 'Individual';
  status: string;
  date: string;
  endAt: string;
  progress: number;
  activityCount: number;
  completedCount: number;
  points: number;
  teamName?: string;
  participantId?: string;
};
type RankingRow = {
  rank: number;
  id: string;
  name: string;
  points: number;
  completed: number;
  members?: number;
  current: boolean;
};
type JoinPreview = {
  competitionId: string;
  name: string;
  description: string;
  type: 'Group' | 'Individual';
  date: string;
  participants: number;
  activities: number;
};
type StudentActivity = ActivityModalActivity;
type StudentTeamMember = { id: string; name: string; points: number; current: boolean };
type CompletionProgress = { points: number; completedCount: number; activityCount: number };
type ActivityCache = Record<string, StudentActivity[]>;
type TeamCache = Record<string, StudentTeamMember[]>;
const studentTabKey = 'wellbeing-student-tab';
const studentCompetitionKey = 'wellbeing-student-competition';
const timedActivityKey = (profileId: string) => `wellbeing-timed-activity:${profileId}`;
const tabPaths: Record<StudentTab, string> = {
  Home: '/',
  'My Challenges': '/challenges',
  Ranking: '/ranking',
  Profile: '/profile',
};
const buSchools = [
  'Arvind & Chandan Nandlal Kilachand Honors College',
  'Chobanian & Avedisian School of Medicine',
  'College of Arts & Sciences',
  'College of Communication',
  'College of Engineering',
  'College of Fine Arts',
  'College of General Studies',
  'Faculty of Computing & Data Sciences',
  'Frederick S. Pardee School of Global Studies',
  'Graduate Medical Sciences',
  'Graduate School of Arts & Sciences',
  'Henry M. Goldman School of Dental Medicine',
  'Metropolitan College & Extended Education',
  'Questrom School of Business',
  'Sargent College of Health & Rehabilitation Sciences',
  'School of Hospitality Administration',
  'School of Law',
  'School of Public Health',
  'School of Social Work',
  'School of Theology',
  'Wheelock College of Education & Human Development',
];

function dates(start: string, end: string) {
  const format: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
  return `${new Date(start).toLocaleDateString('en-US', format)} – ${new Date(end).toLocaleDateString('en-US', format)}`;
}
function mapCompetition(row: Record<string, unknown>): Competition {
  const endAt = String(row.end_at);
  const ended =
    Number.isFinite(new Date(endAt).getTime()) && new Date(endAt).getTime() <= Date.now();
  return {
    id: String(row.competition_id ?? row.id),
    name: String(row.name),
    description: String(row.description ?? ''),
    type: row.competition_type === 'group' ? 'Group' : 'Individual',
    status: ended ? 'ended' : String(row.status),
    date: dates(String(row.start_at), endAt),
    endAt,
    progress: calculateProgress(Number(row.completed_count ?? 0), Number(row.activity_count ?? 0)),
    activityCount: Number(row.activity_count ?? 0),
    completedCount: Number(row.completed_count ?? 0),
    points: Number(row.points ?? 0),
    teamName: row.team_name ? String(row.team_name) : undefined,
    participantId: row.participant_id ? String(row.participant_id) : undefined,
  };
}
function fullDate(value: string) {
  return new Date(value).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}
function completionDate(value: string) {
  return new Date(value).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
async function loadStudentTeam(profileId: string, competitionId: string) {
  const { data, error } = await getSupabaseBrowserClient()!.rpc('get_student_team_details', {
    p_profile_id: profileId,
    p_competition_id: competitionId,
  });
  if (error) return { code: '', members: [] as StudentTeamMember[] };
  const rows = (data ?? []) as Array<Record<string, unknown>>;
  return {
    code: String(rows[0]?.team_code ?? ''),
    members: rows.map((row) => ({
      id: String(row.participant_id),
      name: String(row.display_name),
      points: Number(row.points),
      current: Boolean(row.is_current_student),
    })),
  };
}

/* DESIGN DECISION: Supabase competition and enrollment records are the student source of truth. Activities are returned only after a participation row exists. Group competition codes enroll an unassigned participant; team codes also attach the participant to that team. */
/* PROTOTYPE: A profile UUID remains in localStorage so this browser can act like a returning student without full authentication. */
/* TODO(PRODUCTION): Replace the local UUID with authenticated BU identity and enforce enrollment ownership, email verification, rate limits, and audit logs server-side. */
export default function StudentPlatform() {
  const client = getSupabaseBrowserClient();
  const [ready, setReady] = useState(false);
  const [competitionsReady, setCompetitionsReady] = useState(false);
  const [competitionsFailed, setCompetitionsFailed] = useState(false);
  const [competitionsLoading, setCompetitionsLoading] = useState(false);
  const competitionLoadId = useRef(0);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [signInDraft, setSignInDraft] = useState<StudentSignIn | null>(null);
  const [reviewingTerms, setReviewingTerms] = useState(false);
  const [termsReady, setTermsReady] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [available, setAvailable] = useState<Competition[]>([]);
  const [joined, setJoined] = useState<Competition[]>([]);
  const [activityCache, setActivityCache] = useState<ActivityCache>({});
  const [teamCache, setTeamCache] = useState<TeamCache>({});
  const [tab, setTab] = useState<StudentTab>('Home');
  const [rankingVisited, setRankingVisited] = useState(false);
  const [selected, setSelected] = useState<Competition | null>(null);
  const [routeCompetitionId, setRouteCompetitionId] = useState<string | null>(null);
  const [joinPreview, setJoinPreview] = useState<Competition | null>(null);
  const [codeOpen, setCodeOpen] = useState(false);
  const [message, setMessage] = useState('');
  // Each tab (and each open challenge) keeps its own scroll position, like a native tab bar.
  const scrollPositions = useRef<Record<string, number>>({});
  const viewKey = selected ? `detail:${selected.id}` : tab;
  const shownViewKey = useRef(viewKey);
  const rememberScroll = useCallback(() => {
    scrollPositions.current[shownViewKey.current] = window.scrollY;
  }, []);
  useLayoutEffect(() => {
    shownViewKey.current = viewKey;
    window.scrollTo(0, scrollPositions.current[viewKey] ?? 0);
  }, [viewKey]);
  const syncRoute = useCallback(() => {
    rememberScroll();
    const path = window.location.pathname;
    const detailId = path.match(/^\/challenges\/([^/]+)$/)?.[1] ?? null;
    const routeTab: StudentTab = path.startsWith('/challenges')
      ? 'My Challenges'
      : path === '/ranking'
        ? 'Ranking'
        : path === '/profile'
          ? 'Profile'
          : 'Home';
    setTab(routeTab);
    if (routeTab === 'Ranking') setRankingVisited(true);
    setRouteCompetitionId(detailId);
    if (detailId) localStorage.setItem(studentCompetitionKey, detailId);
    else setSelected(null);
  }, [rememberScroll]);
  useEffect(() => {
    window.history.scrollRestoration = 'manual';
    const timer = window.setTimeout(() => {
      const stored = localStorage.getItem(studentProfileKey);
      if (stored) {
        const parsed = JSON.parse(stored) as Partial<StudentProfile>;
        if (parsed.id) setProfile(parsed as StudentProfile);
        else localStorage.removeItem(studentProfileKey);
      }
      syncRoute();
      setReady(true);
    }, 0);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('popstate', syncRoute);
    };
  }, [syncRoute]);
  useEffect(() => {
    if (!ready) return;
    if (!profile || !client) return;
    let active = true;
    void client
      .rpc('has_current_participant_terms_acceptance', { p_profile_id: profile.id })
      .then(({ data, error }) => {
        if (!active) return;
        setTermsAccepted(!error && Boolean(data));
        setTermsReady(true);
        if (error) setMessage(error.message);
      });
    return () => {
      active = false;
    };
  }, [client, profile, ready]);
  const loadCompetitions = useCallback(
    async (profileId?: string) => {
      const loadId = ++competitionLoadId.current;
      setCompetitionsLoading(true);
      try {
        if (!client) throw new Error('Challenge data is unavailable.');
        const [publicResult, joinedResult] = await Promise.all([
          client.rpc('list_public_individual_competitions'),
          profileId
            ? client.rpc('list_student_enrollments', { p_profile_id: profileId })
            : Promise.resolve({ data: [], error: null }),
        ]);
        if (publicResult.error || joinedResult.error)
          throw publicResult.error ?? joinedResult.error;
        const enrollments: Competition[] = (joinedResult.data ?? []).map(
          (row: Record<string, unknown>) => mapCompetition(row),
        );
        const prepared = await Promise.all(
          enrollments.map(async (competition) => {
            if (competition.type === 'Group' && !competition.teamName)
              return {
                id: competition.id,
                activities: [] as StudentActivity[],
                members: [] as StudentTeamMember[],
              };
            const [{ data: activityRows }, team] = await Promise.all([
              client.rpc('list_enrolled_activities', {
                p_profile_id: profileId,
                p_competition_id: competition.id,
              }),
              competition.teamName && profileId
                ? loadStudentTeam(profileId, competition.id)
                : Promise.resolve({ code: '', members: [] as StudentTeamMember[] }),
            ]);
            return {
              id: competition.id,
              activities: (activityRows ?? []).map((row: Record<string, unknown>) =>
                mapActivity(row),
              ),
              members: team.members,
            };
          }),
        );
        if (loadId !== competitionLoadId.current) return;
        setActivityCache(Object.fromEntries(prepared.map((item) => [item.id, item.activities])));
        setTeamCache(Object.fromEntries(prepared.map((item) => [item.id, item.members])));
        setJoined(enrollments);
        setAvailable(
          (publicResult.data ?? [])
            .map((row: Record<string, unknown>) => mapCompetition(row))
            .filter(
              (item: Competition) =>
                !enrollments.some((joinedItem: Competition) => joinedItem.id === item.id),
            ),
        );
        setCompetitionsFailed(false);
      } catch {
        if (loadId === competitionLoadId.current) setCompetitionsFailed(true);
      } finally {
        if (loadId === competitionLoadId.current) {
          setCompetitionsLoading(false);
          setCompetitionsReady(true);
        }
      }
    },
    [client],
  );
  useEffect(() => {
    if (!ready || !termsReady || !profile || !termsAccepted) return;
    const timer = window.setTimeout(() => void loadCompetitions(profile.id), 0);
    return () => window.clearTimeout(timer);
  }, [ready, profile, termsAccepted, termsReady, loadCompetitions]);
  // Route changes intentionally synchronize the selected competition after enrollment data is available.
  useEffect(() => {
    if (!competitionsReady) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelected(
      routeCompetitionId ? (joined.find((item) => item.id === routeCompetitionId) ?? null) : null,
    );
  }, [competitionsReady, joined, routeCompetitionId]);
  useEffect(() => {
    if (ready) localStorage.setItem(studentTabKey, tab);
  }, [ready, tab]);
  useEffect(() => {
    if (ready && selected) localStorage.setItem(studentCompetitionKey, selected.id);
  }, [ready, selected]);
  useEffect(() => {
    // Only the signed-in app shows messages as toasts; a sign-in error stays until the next try.
    if (!message || !profile) return;
    const timer = window.setTimeout(() => setMessage(''), 4500);
    return () => window.clearTimeout(timer);
  }, [message, profile]);
  async function register(input: StudentSignIn) {
    if (!client) return;
    setMessage('');
    setSignInDraft(input);
    const { data, error } = await client.rpc('find_accepted_student_profile', {
      p_first_name: input.firstName,
      p_last_name: input.lastName,
      p_email: input.email,
    });
    if (error) {
      setMessage(error.message);
      return;
    }
    if (!data) {
      setReviewingTerms(true);
      return;
    }
    await finishSignIn(input, String(data));
  }
  async function finishSignIn(input: StudentSignIn, profileId: string) {
    if (!client) return;
    const { data: storedRows } = await client.rpc('get_student_profile', {
      p_profile_id: profileId,
    });
    const stored = storedRows?.[0];
    const next = stored
      ? {
          id: profileId,
          firstName: String(stored.first_name),
          lastName: String(stored.last_name),
          email: String(stored.email),
          college: String(stored.college),
        }
      : {
          ...input,
          id: profileId,
          firstName: capital(input.firstName),
          lastName: capital(input.lastName),
        };
    localStorage.setItem(studentProfileKey, JSON.stringify(next));
    localStorage.removeItem(studentCompetitionKey);
    window.history.replaceState({}, '', tabPaths.Home);
    setTab('Home');
    setRouteCompetitionId(null);
    setSelected(null);
    scrollPositions.current = {};
    window.scrollTo(0, 0);
    setCompetitionsReady(false);
    setTermsReady(false);
    setTermsAccepted(false);
    setMessage('');
    setReviewingTerms(false);
    setSignInDraft(null);
    setProfile(next);
  }
  async function registerWithAgreement() {
    if (!client || !signInDraft) return;
    setMessage('');
    const { data, error } = await client.rpc('register_student_with_agreement', {
      p_first_name: signInDraft.firstName,
      p_last_name: signInDraft.lastName,
      p_email: signInDraft.email,
      p_college: signInDraft.college,
      p_terms_version: participantTermsVersion,
      p_user_agent: navigator.userAgent,
    });
    if (error || !data) {
      setMessage(error?.message ?? 'Could not save your agreement. Please try again.');
      return;
    }
    await finishSignIn(signInDraft, String(data));
  }
  async function acceptParticipantTerms() {
    if (!client || !profile) return;
    setMessage('');
    const { error } = await client.rpc('accept_current_participant_terms', {
      p_profile_id: profile.id,
      p_user_agent: navigator.userAgent,
    });
    if (error) {
      setMessage(error.message);
      return;
    }
    setTermsAccepted(true);
    setCompetitionsReady(false);
  }
  async function joinIndividual(id: string) {
    if (!client || !profile) return;
    const { error } = await client.rpc('join_individual_competition', {
      p_profile_id: profile.id,
      p_competition_id: id,
    });
    if (error) {
      setMessage(error.message);
      return;
    }
    await loadCompetitions(profile.id);
    setMessage('Challenge joined');
  }
  async function leaveCompetition(id: string) {
    if (!client || !profile) return;
    const { error } = await client.rpc('leave_competition', {
      p_profile_id: profile.id,
      p_competition_id: id,
    });
    if (error) {
      setMessage(error.message);
      return;
    }
    localStorage.removeItem(studentCompetitionKey);
    setSelected(null);
    await loadCompetitions(profile.id);
    setMessage('You left the challenge');
  }
  function applyCompletion(
    competitionId: string,
    activityId: string,
    progress: CompletionProgress,
    completedAt?: string,
  ) {
    const update = (item: Competition) =>
      item.id === competitionId
        ? {
            ...item,
            points: progress.points,
            completedCount: progress.completedCount,
            activityCount: progress.activityCount,
            progress: calculateProgress(progress.completedCount, progress.activityCount),
          }
        : item;
    setJoined((current) => current.map(update));
    setSelected((current) => (current ? update(current) : current));
    setActivityCache((current) => ({
      ...current,
      [competitionId]: (current[competitionId] ?? []).map((item) =>
        item.id === activityId ? { ...item, completed: Boolean(completedAt), completedAt } : item,
      ),
    }));
  }
  /* Switching tabs replaces the history entry, as a native tab bar does: "back" leaves an open
     challenge but does not walk through previously visited tabs. */
  function navigate(value: StudentTab, restoreCompetition = true) {
    const savedId = localStorage.getItem(studentCompetitionKey);
    const savedCompetition =
      value === 'My Challenges' && restoreCompetition && savedId
        ? joined.find((item) => item.id === savedId)
        : undefined;
    rememberScroll();
    window.history.replaceState(
      {},
      '',
      savedCompetition ? `/challenges/${savedCompetition.id}` : tabPaths[value],
    );
    setTab(value);
    if (value === 'Ranking') setRankingVisited(true);
    setRouteCompetitionId(savedCompetition?.id ?? null);
    setSelected(savedCompetition ?? null);
  }
  // Tapping the tab that is already active returns to its root, then scrolls it to the top.
  function selectTab(value: StudentTab) {
    if (value !== tab) {
      navigate(value);
      return;
    }
    if (selected) {
      closeCompetition();
      return;
    }
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  }
  function openCompetition(item: Competition) {
    rememberScroll();
    delete scrollPositions.current[`detail:${item.id}`];
    window.history.pushState({ detail: true }, '', `/challenges/${item.id}`);
    setTab('My Challenges');
    setRouteCompetitionId(item.id);
    setSelected(item);
    localStorage.setItem(studentCompetitionKey, item.id);
  }
  function closeCompetition() {
    localStorage.removeItem(studentCompetitionKey);
    // A challenge opened from the list sits on top of it in history: go back to that entry.
    if ((window.history.state as { detail?: boolean } | null)?.detail) {
      window.history.back();
      return;
    }
    rememberScroll();
    window.history.replaceState({}, '', tabPaths['My Challenges']);
    setRouteCompetitionId(null);
    setSelected(null);
  }
  function logOut() {
    competitionLoadId.current++;
    setCompetitionsFailed(false);
    setCompetitionsLoading(false);
    setRankingVisited(false);
    localStorage.removeItem(studentProfileKey);
    localStorage.removeItem(studentTabKey);
    localStorage.removeItem(studentCompetitionKey);
    setMessage('');
    setProfile(null);
    setTermsAccepted(false);
    setTermsReady(true);
    setJoined([]);
    setAvailable([]);
    setActivityCache({});
    setTeamCache({});
    setSelected(null);
    setCompetitionsReady(false);
    setTab('Home');
    scrollPositions.current = {};
    window.history.replaceState({}, '', tabPaths.Home);
  }
  if (profile && (!termsReady || (termsAccepted && !competitionsReady))) return <StudentSkeleton />;
  if (!profile && reviewingTerms && signInDraft)
    return (
      <ParticipantAgreement
        participantName={signInDraft.firstName}
        email={signInDraft.email}
        error={message}
        onAccept={registerWithAgreement}
        onBack={() => {
          setReviewingTerms(false);
          setMessage('');
        }}
      />
    );
  if (!profile)
    return (
      <>
        {!ready && (
          <div className="session-check student-session-check">
            <StudentSkeleton />
          </div>
        )}
        <RegistrationScreen
          ready={ready}
          onRegister={register}
          error={message}
          draft={signInDraft}
        />
      </>
    );
  if (!termsAccepted)
    return (
      <ParticipantAgreement
        participantName={profile.firstName}
        email={profile.email}
        error={message}
        onAccept={acceptParticipantTerms}
        onBack={logOut}
      />
    );
  const initials = `${profile.firstName[0]}${profile.lastName[0]}`.toUpperCase();
  return (
    <main
      className={
        tab === 'Home' || tab === 'Profile' || tab === 'Ranking' || tab === 'My Challenges'
          ? 'student-app student-home-shell'
          : 'student-app'
      }
    >
      <header className="student-header">
        <Logo />
        <button
          className="avatar-button"
          aria-label="Open profile"
          onClick={() => navigate('Profile')}
        >
          {initials}
        </button>
      </header>
      <div className="student-layout">
        <nav className="student-nav">
          <Navigation tab={tab} onChange={selectTab} />
        </nav>
        <section className="student-content">
          <div hidden={tab !== 'Home' || Boolean(selected)}>
            <Home profile={profile} onDiscover={() => navigate('My Challenges', false)} />
          </div>
          <div hidden={tab !== 'Profile' || Boolean(selected)}>
            <Profile profile={profile} joined={joined} onLogOut={logOut} />
          </div>
          <div hidden={tab !== 'My Challenges' || Boolean(selected)}>
            <Challenges
              joined={joined}
              available={available}
              loadFailed={competitionsFailed}
              loading={competitionsLoading}
              onRetry={() => void loadCompetitions(profile.id)}
              onOpen={openCompetition}
              onJoin={setJoinPreview}
              onCode={() => setCodeOpen(true)}
            />
          </div>
          {rankingVisited && (
            <div hidden={tab !== 'Ranking' || Boolean(selected)}>
              <Ranking profile={profile} joined={joined} />
            </div>
          )}
          {selected && (
            <CompetitionDetail
              competition={selected}
              profile={profile}
              initialItems={activityCache[selected.id] ?? []}
              initialMembers={teamCache[selected.id] ?? []}
              onBack={closeCompetition}
              onLeave={async () => {
                await leaveCompetition(selected.id);
                navigate('My Challenges');
              }}
              onTeamChanged={async () => {
                setCompetitionsReady(false);
                await loadCompetitions(profile.id);
              }}
              onProgressChanged={(activityId, progress, completedAt) =>
                applyCompletion(selected.id, activityId, progress, completedAt)
              }
            />
          )}
        </section>
      </div>
      <nav className="mobile-nav">
        <Navigation tab={tab} mobile onChange={selectTab} />
      </nav>
      {joinPreview && (
        <JoinPreviewModal
          competition={joinPreview}
          onClose={() => setJoinPreview(null)}
          onConfirm={async () => {
            await joinIndividual(joinPreview.id);
            setJoinPreview(null);
            navigate('My Challenges');
          }}
        />
      )}
      {codeOpen && (
        <CodeModal
          profile={profile}
          joined={joined}
          onClose={() => setCodeOpen(false)}
          onJoined={async () => {
            setCodeOpen(false);
            await loadCompetitions(profile.id);
            navigate('My Challenges');
          }}
        />
      )}
      {message && (
        <div className="toast" role="status">
          <Icon name="check" />
          <span>{message}</span>
          <button aria-label="Dismiss notification" onClick={() => setMessage('')}>
            ×
          </button>
        </div>
      )}
    </main>
  );
}

function capital(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/(^|[\s'-])\p{L}/gu, (letter) => letter.toUpperCase());
}
function Navigation({
  tab,
  onChange,
  mobile = false,
}: {
  tab: StudentTab;
  onChange: (tab: StudentTab) => void;
  mobile?: boolean;
}) {
  return (
    <>
      {(
        [
          ['Home', 'home'],
          ['My Challenges', 'target'],
          ['Ranking', 'trophy'],
          ['Profile', 'user'],
        ] as const
      ).map(([label, icon]) => (
        <button
          key={label}
          className={tab === label ? 'active' : ''}
          aria-current={tab === label ? 'page' : undefined}
          onClick={() => onChange(label)}
        >
          <Icon name={icon} />
          {mobile ? (
            <small>{label === 'My Challenges' ? 'Challenges' : label}</small>
          ) : (
            <span>{label}</span>
          )}
        </button>
      ))}
    </>
  );
}

/* The form is visible before React loads, so the browser keeps the values and they are read on submit. */
function RegistrationScreen({
  ready,
  onRegister,
  error,
  draft,
}: {
  ready: boolean;
  onRegister: (profile: StudentSignIn) => Promise<void>;
  error: string;
  draft: StudentSignIn | null;
}) {
  const [errors, setErrors] = useState<StudentSignInErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const fieldProps = (field: StudentSignInField) => ({
    id: `student-${field}`,
    'aria-invalid': Boolean(errors[field]),
    'aria-describedby': errors[field] ? `student-${field}-error` : undefined,
  });
  const inputProps = (field: StudentSignInField) => ({
    ...fieldProps(field),
    name: field,
    defaultValue: draft?.[field],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
      recheck(field, event.currentTarget.value),
  });
  /* Once a field shows an error, keep it up to date until the student fixes it. */
  function recheck(field: StudentSignInField, value: string) {
    setErrors((current) => {
      if (!current[field]) return current;
      const blank = { firstName: '', lastName: '', email: '', college: '' };
      return { ...current, [field]: validateStudentSignIn({ ...blank, [field]: value })[field] };
    });
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const values = readStudentSignIn(event.currentTarget);
    const found = validateStudentSignIn(values);
    setErrors(found);
    const firstInvalid = studentSignInFields.find((field) => found[field]);
    if (firstInvalid) {
      document.getElementById(`student-${firstInvalid}`)?.focus();
      return;
    }
    setSubmitting(true);
    try {
      await onRegister(values);
    } finally {
      setSubmitting(false);
    }
  }
  return (
    <main className="student-app registration-screen student-sign-in">
      <section>
        <Logo />
        <div className="registration-welcome">
          <h1>Start your wellbeing journey</h1>
          <p>Enter your details to continue.</p>
          <Image {...terrierRibbon} alt="" loading="eager" />
        </div>
        <form className="registration-form" noValidate onSubmit={submit}>
          <div className="registration-name-row">
            <div>
              <label htmlFor="student-firstName">First name</label>
              <input autoComplete="given-name" {...inputProps('firstName')} />
              <FieldError id="student-firstName-error">{errors.firstName}</FieldError>
            </div>
            <div>
              <label htmlFor="student-lastName">Last name</label>
              <input autoComplete="family-name" {...inputProps('lastName')} />
              <FieldError id="student-lastName-error">{errors.lastName}</FieldError>
            </div>
          </div>
          <div>
            <label htmlFor="student-email">Email address</label>
            <input
              type="email"
              autoComplete="email"
              placeholder="name@bu.edu"
              {...inputProps('email')}
            />
            <FieldError id="student-email-error">{errors.email}</FieldError>
          </div>
          <div>
            <label htmlFor="student-college">College</label>
            <Select
              name="college"
              defaultValue={draft?.college}
              onValueChange={(value) => recheck('college', value)}
            >
              <SelectTrigger {...fieldProps('college')}>
                <SelectValue placeholder="Select your school or college" />
              </SelectTrigger>
              <SelectContent>
                {buSchools.map((school) => (
                  <SelectItem key={school} value={school}>
                    {school}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError id="student-college-error">{errors.college}</FieldError>
          </div>
          {error && <FormAlert>{error}</FormAlert>}
          <button
            className="primary-button"
            type="submit"
            disabled={!ready || submitting}
            aria-busy={submitting}
          >
            {submitting ? 'Continuing…' : 'Get Started'} <Icon name="arrow" size={17} />
          </button>
        </form>
      </section>
    </main>
  );
}

const homeDimensions: Dimension[] = [
  'Emotional',
  'Physical',
  'Social',
  'Environmental',
  'Financial',
  'Intellectual',
  'Spiritual',
];

const homePhotos = [
  ['friends', 'Two students together on campus'],
  ['crafts', 'Students painting stones at a wellbeing event'],
  ['event', 'Three participants at a campus event'],
  ['volunteers', 'A group volunteering together'],
];

function Home({ profile, onDiscover }: { profile: StudentProfile; onDiscover: () => void }) {
  return (
    <div className="student-page student-home">
      <section className="home-hero">
        <div className="home-intro">
          <p>Welcome, {profile.firstName}!</p>
          <h1>
            How you feel <em>matters.</em>
          </h1>
        </div>
        <div className="home-collage">
          {homePhotos.map(([name, alt]) => (
            <div key={name} className={`home-photo home-photo-${name}`}>
              <Image
                src={`/home/${name}.jpg`}
                alt={alt}
                fill
                sizes="180px"
                loading="eager"
                unoptimized
              />
            </div>
          ))}
        </div>
        <Image className="home-mascot-ribbon" {...terrierRibbon} alt="" loading="eager" />
      </section>
      <div className="home-modes">
        <section>
          <Icon name="users" />
          <h2>Team challenges</h2>
          <p>Team up with friends, your department, or a club and earn points together.</p>
        </section>
        <section>
          <Icon name="user" />
          <h2>Individual challenges</h2>
          <p>Complete wellbeing activities at your own pace and build healthy habits.</p>
        </section>
      </div>
      <button type="button" className="home-discover" onClick={onDiscover}>
        <span>
          <strong>Discover challenges</strong>
          <small>Explore current challenges and track your progress.</small>
        </span>
        <Image className="home-discover-mark" {...rankingTrophy} alt="" loading="eager" />
      </button>
      <section className="home-dimensions">
        <h2>7 Dimensions of Wellbeing</h2>
        <ul>
          {homeDimensions.map((dimension) => (
            <li key={dimension}>
              <DimensionIcon dimension={dimension} />
              <span>{dimension === 'Spiritual' ? 'Purpose' : dimension}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function AvailableList({
  items,
  onJoin,
}: {
  items: Competition[];
  onJoin: (item: Competition) => void;
}) {
  return (
    <div className="available-challenges">
      {items.length ? (
        items.map((item) => (
          <article className="public-competition-card" key={item.id}>
            <div>
              <span className="type-pill">
                <Icon name="user" size={14} />
                Individual
              </span>
              <h3>{item.name}</h3>
              <small>
                <Icon name="clock" size={14} />
                {item.date}
              </small>
            </div>
            <button className="primary-button" onClick={() => onJoin(item)}>
              View & Join
            </button>
            {item.description && <ChallengeCardDescription description={item.description} />}
          </article>
        ))
      ) : (
        <div className="all-joined">
          <Icon name="check" />
          <span>There are no new individual challenges to join right now.</span>
        </div>
      )}
    </div>
  );
}

function ChallengeCardDescription({ description }: { description: string }) {
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const paragraphRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    const paragraph = paragraphRef.current;
    if (!wrapper || !paragraph) return;
    let active = true;

    function measure() {
      if (!active || !wrapper || !paragraph || !wrapper.clientWidth) return;
      const wasCollapsed = paragraph.classList.contains('discover-description-preview');
      paragraph.classList.add('discover-description-preview');
      const needsMore = paragraph.scrollWidth > wrapper.clientWidth;
      paragraph.classList.toggle('discover-description-preview', wasCollapsed);
      setOverflows(needsMore);
      if (!needsMore) setExpanded(false);
    }

    const observer = new ResizeObserver(measure);
    observer.observe(wrapper);
    void document.fonts.ready.then(measure);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [description]);

  return (
    <div ref={wrapperRef} className="discover-description" data-expanded={expanded}>
      <p ref={paragraphRef} className={expanded ? undefined : 'discover-description-preview'}>
        {description}
      </p>
      {overflows && (
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Show less' : 'More'}
        </button>
      )}
    </div>
  );
}

function Challenges({
  joined,
  available,
  loadFailed,
  loading,
  onRetry,
  onOpen,
  onJoin,
  onCode,
}: {
  joined: Competition[];
  available: Competition[];
  loadFailed: boolean;
  loading: boolean;
  onRetry: () => void;
  onOpen: (item: Competition) => void;
  onJoin: (item: Competition) => void;
  onCode: () => void;
}) {
  const current = joined.filter((item) => item.status.toLowerCase() !== 'ended');
  const past = joined.filter((item) => item.status.toLowerCase() === 'ended');
  return (
    <div className="student-page student-challenges-refresh">
      <PageIntro title="My challenges" />
      {current.length ? (
        <>
          <SectionHeading title="In progress" />
          <div className="competition-list">
            {current.map((item) => (
              <CompetitionCard key={item.id} competition={item} onClick={() => onOpen(item)} />
            ))}
          </div>
        </>
      ) : (
        !past.length &&
        !loadFailed && (
          <section className="challenges-empty">
            <Icon name="target" size={34} />
            <h2>You&apos;re not part of any challenges yet!</h2>
            <p>Explore an individual challenge or enter an invitation code.</p>
            <div>
              <a className="primary-button" href="#available-challenges">
                Explore Challenges
              </a>
              <button className="secondary-button" onClick={onCode}>
                <CodeTicket />
                Enter Code
              </button>
            </div>
          </section>
        )
      )}
      {(current.length > 0 || past.length > 0 || loadFailed) && (
        <div className="challenge-actions">
          <button onClick={onCode}>
            <CodeTicket />
            Enter Code
          </button>
        </div>
      )}
      {past.length > 0 && (
        <section className="past-challenges">
          <SectionHeading title="Past challenges" subtitle="Your completed challenge history" />
          <div className="past-challenge-list">
            {past.map((item) => (
              <PastCompetitionCard key={item.id} competition={item} onClick={() => onOpen(item)} />
            ))}
          </div>
        </section>
      )}
      <section id="available-challenges">
        <SectionHeading title="Explore challenges" subtitle="Available individual competitions" />
        {loadFailed && (
          <div className="all-joined">
            <span role="status">We couldn’t load challenges. Please try again.</span>
            <button type="button" className="secondary-button" disabled={loading} onClick={onRetry}>
              {loading ? 'Retrying…' : 'Retry'}
            </button>
          </div>
        )}
        {(!loadFailed || available.length > 0) && (
          <AvailableList items={available} onJoin={onJoin} />
        )}
      </section>
    </div>
  );
}
function CompetitionCard({
  competition,
  onClick,
}: {
  competition: Competition;
  onClick: () => void;
}) {
  return (
    <button
      className="competition-card circular-card"
      onClick={onClick}
      style={
        {
          '--accent': '#397760',
          '--progress': `${competition.progress * 3.6}deg`,
        } as React.CSSProperties
      }
    >
      <div className="competition-card-copy">
        <div className="competition-card-top">
          <span className="type-pill">
            <Icon name={competition.type === 'Group' ? 'users' : 'user'} size={14} />
            {competition.type}
          </span>
          <Icon name="chevron" />
        </div>
        <h3>{competition.name}</h3>
        {competition.teamName && <p className="team-name">Team · {competition.teamName}</p>}
        <div className="competition-date">
          <Icon name="clock" size={14} />
          {competition.date}
        </div>
      </div>
      <div className="progress-ring">
        <span>
          <strong>{competition.progress}%</strong>
          <small>complete</small>
        </span>
      </div>
    </button>
  );
}
function PastCompetitionCard({
  competition,
  onClick,
}: {
  competition: Competition;
  onClick: () => void;
}) {
  return (
    <button className="past-challenge-card" onClick={onClick}>
      <span className="past-challenge-icon">
        <Icon name="trophy" />
      </span>
      <div>
        <span className="past-status">FINISHED</span>
        <h3>{competition.name}</h3>
        <p>
          {competition.type}
          {competition.teamName ? ` · ${competition.teamName}` : ''}
        </p>
        <small>Ended {fullDate(competition.endAt)}</small>
      </div>
      <div className="past-challenge-result">
        <strong>{competition.points.toLocaleString()}</strong>
        <span>points</span>
        <small>{competition.progress}% complete</small>
      </div>
      <Icon name="chevron" size={17} />
    </button>
  );
}

function mapJoinPreview(row: Record<string, unknown>): JoinPreview {
  return {
    competitionId: String(row.competition_id),
    name: String(row.name),
    description: String(row.description ?? ''),
    type: row.competition_type === 'group' ? 'Group' : 'Individual',
    date: dates(String(row.start_at), String(row.end_at)),
    participants: Number(row.participant_count ?? 0),
    activities: Number(row.activity_count ?? 0),
  };
}
function useClippedDescription(description: string, expandedClass: string) {
  const descriptionRef = useRef<HTMLParagraphElement>(null);
  const [descriptionOverflows, setDescriptionOverflows] = useState(false);

  useEffect(() => {
    const paragraph = descriptionRef.current;
    if (!paragraph) return;
    let active = true;

    function measure() {
      if (!active || !paragraph || !paragraph.getBoundingClientRect().width) return;

      // Compare the real heights in both states, using the current width and font.
      const wasExpanded = paragraph.classList.contains(expandedClass);
      paragraph.classList.add(expandedClass);
      const fullHeight = paragraph.getBoundingClientRect().height;
      paragraph.classList.remove(expandedClass);
      const collapsedHeight = paragraph.getBoundingClientRect().height;
      paragraph.classList.toggle(expandedClass, wasExpanded);

      setDescriptionOverflows(fullHeight > collapsedHeight);
    }

    const observer = new ResizeObserver(measure);
    observer.observe(paragraph);
    void document.fonts.ready.then(measure);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [description, expandedClass]);

  return { descriptionRef, descriptionOverflows };
}

function PreviewDetails({ preview }: { preview: JoinPreview }) {
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const description = preview.description || 'No additional description has been provided.';
  const { descriptionRef, descriptionOverflows } = useClippedDescription(
    description,
    'is-expanded',
  );

  return (
    <>
      <div className="join-description-wrap">
        <p
          ref={descriptionRef}
          className={`join-description${descriptionExpanded ? ' is-expanded' : ''}`}
        >
          {description}
        </p>
        {descriptionOverflows && (
          <button
            className="join-description-toggle"
            type="button"
            aria-expanded={descriptionExpanded}
            onClick={() => setDescriptionExpanded((expanded) => !expanded)}
          >
            {descriptionExpanded ? 'Show less' : 'More'}
          </button>
        )}
      </div>
      <div className="join-preview-stats">
        <article>
          <Icon name="users" />
          <strong>{preview.participants}</strong>
          <span>Participants</span>
        </article>
        <article>
          <Icon name="target" />
          <strong>{preview.activities}</strong>
          <span>Activities</span>
        </article>
        <article>
          <Icon name="clock" />
          <strong>{preview.date}</strong>
          <span>Duration</span>
        </article>
      </div>
    </>
  );
}
function JoinPreviewModal({
  competition,
  onClose,
  onConfirm,
}: {
  competition: Competition;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const [preview, setPreview] = useState<JoinPreview | null>(null);
  useModalBehavior(onClose);
  useEffect(() => {
    getSupabaseBrowserClient()
      ?.rpc('get_competition_join_preview', { p_competition_id: competition.id })
      .then(({ data }) => {
        if (data?.[0]) setPreview(mapJoinPreview(data[0] as Record<string, unknown>));
      });
  }, [competition.id]);
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <section
        className="join-preview-modal"
        role="dialog"
        aria-modal="true"
        aria-label={competition.name}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button className="modal-close" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
        <span className="type-pill">
          <Icon name="user" size={14} />
          Individual challenge
        </span>
        <h2>{competition.name}</h2>
        {preview ? (
          <PreviewDetails preview={preview} />
        ) : (
          <div className="competition-loading">Loading challenge details…</div>
        )}
        <div className="join-preview-actions">
          <button className="secondary-button" onClick={onClose}>
            Not now
          </button>
          <button className="primary-button" disabled={!preview} onClick={onConfirm}>
            Join challenge
          </button>
        </div>
      </section>
    </div>
  );
}

function CodeTicket() {
  return (
    <Image className="code-ticket" src="/home/code-ticket.png" alt="" width={40} height={32} />
  );
}

function CodeModal({
  profile,
  joined,
  onClose,
  onJoined,
}: {
  profile: StudentProfile;
  joined: Competition[];
  onClose: () => void;
  onJoined: () => void;
}) {
  const client = getSupabaseBrowserClient();
  const [code, setCode] = useState('');
  const [match, setMatch] = useState<{
    competition_id: string;
    competition_name: string;
    competition_type: 'individual' | 'group';
    team_name: string | null;
  } | null>(null);
  const [preview, setPreview] = useState<JoinPreview | null>(null);
  const [error, setError] = useState('');
  useModalBehavior(onClose);
  async function find() {
    const { data, error: findError } = await client!.rpc('find_competition_by_code', {
      p_code: code,
    });
    const found = data?.[0];
    if (findError || !found) {
      setError('That code is not valid.');
      setMatch(null);
      return;
    }
    if (joined.some((item) => item.id === found.competition_id)) {
      setError('You already joined this competition.');
      return;
    }
    const { data: previewRows } = await client!.rpc('get_competition_join_preview', {
      p_competition_id: found.competition_id,
    });
    setPreview(previewRows?.[0] ? mapJoinPreview(previewRows[0] as Record<string, unknown>) : null);
    setError('');
    setMatch(found);
  }
  async function join() {
    const { error: joinError } = await client!.rpc('join_competition_by_code', {
      p_profile_id: profile.id,
      p_code: code,
    });
    if (joinError) {
      setError(joinError.message);
      return;
    }
    onJoined();
  }
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <section
        className="group-code-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Enter code"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button className="modal-close" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
        <CodeTicket />
        <h2>Enter code</h2>
        <p>
          Enter an individual or group competition code, or use a team-specific code to join that
          team directly. Ask a teammate or the organizer for the right code.
        </p>
        {!match ? (
          <>
            <label>
              Code
              <input
                value={code}
                onChange={(event) => {
                  setCode(event.target.value.toUpperCase());
                  setError('');
                }}
              />
            </label>
            {error && <p className="code-error">{error}</p>}
            <button className="primary-button" disabled={!code.trim()} onClick={find}>
              Continue
            </button>
          </>
        ) : (
          <div className="code-confirm">
            <span>{match.competition_type.toUpperCase()} COMPETITION FOUND</span>
            <h3>{match.competition_name}</h3>
            <p>
              {match.competition_type === 'individual'
                ? 'You will join as an individual participant.'
                : match.team_name
                  ? `Team · ${match.team_name}`
                  : 'You will join as an unassigned participant until the organizer assigns a team.'}
            </p>
            {preview && <PreviewDetails preview={preview} />}
            <button className="primary-button" onClick={join}>
              Join competition
            </button>
            <button
              className="secondary-button"
              onClick={() => {
                setMatch(null);
                setPreview(null);
              }}
            >
              Use another code
            </button>
            {error && <p className="code-error">{error}</p>}
          </div>
        )}
      </section>
    </div>
  );
}

function CompetitionDetail({
  competition,
  profile,
  initialItems,
  initialMembers,
  onBack,
  onLeave,
  onTeamChanged,
  onProgressChanged,
}: {
  competition: Competition;
  profile: StudentProfile;
  initialItems: StudentActivity[];
  initialMembers: StudentTeamMember[];
  onBack: () => void;
  onLeave: () => void;
  onTeamChanged: () => Promise<void>;
  onProgressChanged: (
    activityId: string,
    progress: CompletionProgress,
    completedAt?: string,
  ) => void;
}) {
  const client = getSupabaseBrowserClient();
  const ended = competition.status.toLowerCase() === 'ended';
  const waitingForTeam = !ended && competition.type === 'Group' && !competition.teamName;
  const [items, setItems] = useState<StudentActivity[]>(initialItems);
  const [undoing, setUndoing] = useState(false);
  const [undoError, setUndoError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [finalError, setFinalError] = useState('');
  const [active, setActive] = useState<StudentActivity | null>(null);
  const [descriptionOpen, setDescriptionOpen] = useState(false);
  const { descriptionRef, descriptionOverflows } = useClippedDescription(
    competition.description,
    'description-open',
  );
  const [finalResult, setFinalResult] = useState<{
    winnerName: string;
    winnerPoints: number;
    rank: number | null;
    name: string;
    points: number;
    completed: number;
  } | null>(null);
  const timerStorageKey = timedActivityKey(profile.id);

  useEffect(() => {
    if (active || ended) return;
    try {
      const stored = JSON.parse(sessionStorage.getItem(timerStorageKey) ?? '') as {
        competitionId?: string;
        activityId?: string;
      };
      if (stored.competitionId !== competition.id) return;
      const restoredActivity = items.find(
        (item) => item.id === stored.activityId && item.type === 'Timed' && !item.completed,
      );
      if (!restoredActivity) return;
      // Route restoration happens after enrollment data loads; reopen the active timer afterward.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setActive({ ...restoredActivity, journalingEnabled: false });
    } catch {
      // Missing or invalid tab state means there is no resumable timer in this tab.
    }
  }, [active, competition.id, ended, items, timerStorageKey]);
  const activeActivityId = active && !active.completed ? active.id : null;
  useEffect(() => {
    if (!client || !activeActivityId) return;
    let cancelled = false;
    // Show journaling only after the current library setting is confirmed.
    void client
      .rpc('list_enrolled_activities', {
        p_profile_id: profile.id,
        p_competition_id: competition.id,
      })
      .select('id,journaling_enabled')
      .eq('id', activeActivityId)
      .then(({ data, error }) => {
        if (cancelled || error || !Array.isArray(data)) return;
        const row = data.find((item) => item.id === activeActivityId);
        if (!row) return;
        const journalingEnabled = row.journaling_enabled === true;
        setActive((current) =>
          current?.id === activeActivityId && current.journalingEnabled !== journalingEnabled
            ? { ...current, journalingEnabled }
            : current,
        );
      });
    return () => {
      cancelled = true;
    };
  }, [activeActivityId, client, competition.id, profile.id]);
  useEffect(() => {
    if (!ended) return;
    client
      ?.rpc('get_final_competition_result', {
        p_profile_id: profile.id,
        p_competition_id: competition.id,
      })
      .then(({ data, error }) => {
        const result = data?.[0] as Record<string, unknown> | undefined;
        if (error) {
          setFinalError('Final results could not be loaded.');
          return;
        }
        if (result)
          setFinalResult({
            winnerName: String(result.winner_name),
            winnerPoints: Number(result.winner_points),
            rank: result.current_rank == null ? null : Number(result.current_rank),
            name: String(result.current_name ?? ''),
            points: Number(result.current_points ?? competition.points),
            completed: Number(result.current_completed ?? competition.completedCount),
          });
      });
  }, [client, competition.completedCount, competition.id, competition.points, ended, profile.id]);
  async function complete(activity: StudentActivity, attemptToken?: string) {
    if (ended || activity.completed) return;
    setLoadError('');
    if (activity.type === 'Timed' && !attemptToken)
      throw new Error('Start the activity timer before completing this activity.');
    const rpc =
      activity.type === 'Timed'
        ? 'complete_timed_activity_with_progress'
        : 'complete_activity_with_progress';
    const { data, error } = await client!.rpc(rpc, {
      p_profile_id: profile.id,
      p_competition_id: competition.id,
      p_activity_id: activity.id,
      ...(attemptToken ? { p_attempt_token: attemptToken } : {}),
    });
    if (error) {
      setLoadError(error.message);
      throw new Error(error.message);
    }
    const now = new Date().toISOString();
    setItems((current) =>
      current.map((item) =>
        item.id === activity.id ? { ...item, completed: true, completedAt: now } : item,
      ),
    );
    const result = data?.[0];
    if (result)
      onProgressChanged(
        activity.id,
        {
          points: Number(result.participant_points),
          completedCount: Number(result.completed_count),
          activityCount: Number(result.activity_count),
        },
        now,
      );
  }

  const journalScope = `${profile.id}:${competition.id}`;

  async function undoCompletion(activity: StudentActivity) {
    if (!client || undoing || ended || !activity.completed) return;
    const journalNotice = readSavedJournal(journalScope, activity.id)
      ? ' Your saved journal entry will also be deleted from this browser.'
      : '';
    if (
      !window.confirm(
        `Undo this completion? The activity will move back to To do and its earned points will be removed.${journalNotice}`,
      )
    )
      return;

    setUndoing(true);
    setUndoError('');
    try {
      const { data, error } = await client.rpc('undo_activity_completion', {
        p_profile_id: profile.id,
        p_competition_id: competition.id,
        p_activity_id: activity.id,
      });
      const result = data?.[0];
      if (error || !result) throw new Error(error?.message ?? 'Please try again.');

      try {
        localStorage.removeItem(journalStorageKey(journalScope, activity.id));
      } catch {
        setUndoError('Completion was undone, but this browser could not delete the journal entry.');
      }

      setItems((current) =>
        current.map((item) =>
          item.id === activity.id ? { ...item, completed: false, completedAt: undefined } : item,
        ),
      );
      onProgressChanged(activity.id, {
        points: Number(result.participant_points),
        completedCount: Number(result.completed_count),
        activityCount: Number(result.activity_count),
      });
    } catch (error) {
      setUndoError(
        `Could not undo completion. ${error instanceof Error ? error.message : 'Please try again.'}`,
      );
    } finally {
      setUndoing(false);
    }
  }

  const startTimedActivity = useCallback(
    async (activityId: string): Promise<TimedActivityAttempt> => {
      const { data, error } = await client!.rpc('start_timed_activity', {
        p_profile_id: profile.id,
        p_competition_id: competition.id,
        p_activity_id: activityId,
      });
      const result = data?.[0];
      if (error || !result) throw new Error(error?.message ?? 'The timer could not be started.');
      return {
        token: String(result.attempt_token),
        startedAt: String(result.started_at),
        readyAt: String(result.ready_at),
      };
    },
    [client, competition.id, profile.id],
  );
  const resumeTimedActivity = useCallback(
    async (
      activityId: string,
      token: string,
      paused?: boolean,
    ): Promise<TimedActivityAttempt | null> => {
      const { data, error } = await client!.rpc('update_timed_activity_pause', {
        p_profile_id: profile.id,
        p_competition_id: competition.id,
        p_activity_id: activityId,
        p_attempt_token: token,
        p_paused: paused ?? null,
      });
      if (error) throw new Error(error.message);
      const result = data?.[0];
      return result
        ? {
            token: String(result.attempt_token),
            startedAt: String(result.started_at),
            readyAt: String(result.ready_at),
            pausedAt: result.paused_at ? String(result.paused_at) : null,
          }
        : null;
    },
    [client, competition.id, profile.id],
  );
  const cancelTimedActivity = useCallback(
    async (token: string) => {
      const { error } = await client!.rpc('cancel_timed_activity', {
        p_profile_id: profile.id,
        p_attempt_token: token,
      });
      if (error) throw new Error(error.message);
    },
    [client, profile.id],
  );
  const timedControls = useMemo(
    () =>
      active?.type === 'Timed'
        ? {
            storageKey: timerStorageKey,
            competitionId: competition.id,
            start: () => startTimedActivity(active.id),
            resume: (token: string) => resumeTimedActivity(active.id, token),
            setPaused: (token: string, paused: boolean) =>
              resumeTimedActivity(active.id, token, paused),
            cancel: cancelTimedActivity,
          }
        : undefined,
    [
      active,
      cancelTimedActivity,
      competition.id,
      resumeTimedActivity,
      startTimedActivity,
      timerStorageKey,
    ],
  );
  const completedItems = items.filter((item) => item.completed);
  const completed = completedItems.length;
  const progress = ended ? competition.progress : calculateProgress(completed, items.length);
  return (
    <div
      className="student-page competition-detail student-challenges-refresh"
      data-competition-type={competition.type}
    >
      <button className="back-link" onClick={onBack}>
        ← Back
      </button>
      <section className={`competition-detail-hero compact${ended ? ' past-hero' : ''}`}>
        <span className="competition-kind">{ended ? 'Finished challenge' : competition.type}</span>
        <h1>{competition.name}</h1>
        {competition.description && (
          <>
            <p
              ref={descriptionRef}
              className={
                descriptionOpen ? 'description-collapsed description-open' : 'description-collapsed'
              }
            >
              {competition.description}
            </p>
            {descriptionOverflows && (
              <button
                className="description-toggle"
                type="button"
                aria-expanded={descriptionOpen}
                onClick={() => setDescriptionOpen((value) => !value)}
              >
                {descriptionOpen ? 'Show less' : 'More'}
              </button>
            )}
          </>
        )}
        <div>
          <span>{ended ? `Ended ${fullDate(competition.endAt)}` : competition.date}</span>
          {competition.teamName && <span>Team · {competition.teamName}</span>}
        </div>
      </section>
      {ended && (
        <section className="final-results-card">
          <div>
            <span>YOUR FINAL RESULT</span>
            <strong>{finalResult?.rank ? `#${finalResult.rank}` : '—'}</strong>
            <small>
              {finalResult?.completed ?? competition.completedCount} activities ·{' '}
              {(finalResult?.points ?? competition.points).toLocaleString()} points
            </small>
          </div>
          <div className="final-winner">
            <Icon name="trophy" />
            <span>WINNER</span>
            <strong>{finalResult?.winnerName ?? '—'}</strong>
            <small>
              {finalError ||
                (finalResult
                  ? `${finalResult.winnerPoints.toLocaleString()} points`
                  : 'Loading final result…')}
            </small>
          </div>
        </section>
      )}
      {waitingForTeam ? (
        <TeamChoice
          profileId={profile.id}
          competitionId={competition.id}
          onChanged={onTeamChanged}
        />
      ) : (
        <>
          <div className="detail-stat-row">
            <article>
              <Image
                className="detail-stat-art"
                {...challengeStatArtwork.progress}
                alt=""
                loading="eager"
              />
              <span>Progress</span>
              <strong>{progress}%</strong>
            </article>
            <article>
              {ended ? (
                <span
                  className="profile-stat-art profile-stat-points detail-stat-art"
                  aria-hidden="true"
                />
              ) : (
                <Image
                  className="detail-stat-art"
                  {...challengeStatArtwork.todo}
                  alt=""
                  loading="eager"
                />
              )}
              <span>{ended ? 'Points' : 'To do'}</span>
              <strong>
                {ended ? competition.points : items.filter((item) => !item.completed).length}
              </strong>
            </article>
            <article>
              <Image
                className="detail-stat-art"
                {...challengeStatArtwork.completed}
                alt=""
                loading="eager"
              />
              <span>Completed</span>
              <strong>{completed}</strong>
            </article>
          </div>
          {competition.type === 'Group' && competition.teamName && (
            <StudentTeamDetails
              profileId={profile.id}
              competitionId={competition.id}
              teamName={competition.teamName}
              refreshKey={competition.points}
              initialMembers={initialMembers}
              onChanged={onTeamChanged}
            />
          )}
          <SectionHeading
            title={ended ? 'Completed activities' : 'Activities'}
            subtitle={
              ended ? 'Your activity history from this challenge' : 'Browse by wellbeing dimension'
            }
          />
          {undoError && (
            <div className="library-error" role="alert">
              {undoError}
            </div>
          )}
          {loadError ? (
            <div className="library-error">{loadError}</div>
          ) : ended ? (
            <ActivityList items={completedItems} onOpen={setActive} journalScope={journalScope} />
          ) : (
            <CategorizedActivityList
              items={items}
              journalScope={journalScope}
              onOpen={(item) =>
                setActive(item.completed ? item : { ...item, journalingEnabled: false })
              }
              onUndo={undoCompletion}
              undoing={undoing}
            />
          )}
        </>
      )}
      {!ended && (
        <button className="leave-challenge" onClick={onLeave}>
          Quit challenge
        </button>
      )}
      {active && (
        <ActivityModal
          key={active.id}
          activity={active}
          journalScope={journalScope}
          onClose={() => setActive(null)}
          onComplete={(attemptToken) => complete(active, attemptToken)}
          timedControls={timedControls}
        />
      )}
    </div>
  );
}

function TeamChoice({
  profileId,
  competitionId,
  onChanged,
}: {
  profileId: string;
  competitionId: string;
  onChanged: () => Promise<void>;
}) {
  const client = getSupabaseBrowserClient();
  const [mode, setMode] = useState<'choices' | 'create' | 'join'>('choices');
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  async function submit() {
    if (!value.trim() || !client) return;
    setWorking(true);
    setError('');
    const rpc = mode === 'create' ? 'create_student_team' : 'join_student_team';
    const args =
      mode === 'create'
        ? { p_profile_id: profileId, p_competition_id: competitionId, p_team_name: value }
        : { p_profile_id: profileId, p_competition_id: competitionId, p_team_code: value };
    const { error: actionError } = await client.rpc(rpc, args);
    if (actionError) {
      setError(actionError.message);
      setWorking(false);
      return;
    }
    await onChanged();
    setWorking(false);
  }
  return (
    <section className="team-choice">
      <header>
        <Icon name="users" size={30} />
        <div>
          <h2>Choose how to join a team</h2>
          <p>Activities unlock after you become part of a team.</p>
        </div>
      </header>
      {mode === 'choices' ? (
        <div className="team-choice-grid">
          <button
            onClick={() => {
              setMode('create');
              setValue('');
            }}
          >
            <Icon name="plus" />
            <strong>Create your own team</strong>
            <span>Choose a unique team name and receive a team code.</span>
          </button>
          <button
            onClick={() => {
              setMode('join');
              setValue('');
            }}
          >
            <Icon name="target" />
            <strong>Enter a team code</strong>
            <span>Join a team that already exists in this competition.</span>
          </button>
          <div className="team-choice-wait-note">
            <Icon name="clock" size={17} />
            <span>Or wait for the organizer to place you on a team.</span>
          </div>
        </div>
      ) : (
        <div className="team-choice-form">
          <button
            className="back-link"
            onClick={() => {
              setMode('choices');
              setError('');
            }}
          >
            ← Back
          </button>
          <label>
            {mode === 'create' ? 'Team name' : 'Team code'}
            <input
              autoFocus
              value={value}
              maxLength={80}
              onChange={(event) =>
                setValue(mode === 'join' ? event.target.value.toUpperCase() : event.target.value)
              }
              placeholder={mode === 'create' ? 'e.g. Charles River Crew' : 'Enter 6-character code'}
            />
          </label>
          {error && <p className="code-error">{error}</p>}
          <button
            className="primary-button"
            disabled={working || value.trim().length < 2}
            onClick={submit}
          >
            {working ? 'Saving…' : mode === 'create' ? 'Create team' : 'Join team'}
          </button>
        </div>
      )}
    </section>
  );
}

function StudentTeamDetails({
  profileId,
  competitionId,
  teamName,
  refreshKey,
  initialMembers,
  onChanged,
}: {
  profileId: string;
  competitionId: string;
  teamName: string;
  refreshKey: number;
  initialMembers: StudentTeamMember[];
  onChanged: () => Promise<void>;
}) {
  const client = getSupabaseBrowserClient();
  const [members, setMembers] = useState<StudentTeamMember[]>(initialMembers);
  const [code, setCode] = useState('');
  const [open, setOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    const team = await loadStudentTeam(profileId, competitionId);
    setMembers(team.members);
    setCode(team.code);
  }, [competitionId, profileId]);
  useEffect(() => {
    const timer = window.setTimeout(() => void reload(), 0);
    return () => window.clearTimeout(timer);
  }, [reload, refreshKey]);
  async function remove(member: StudentTeamMember) {
    if (!client || !window.confirm(`Remove ${member.name} from this team?`)) return;
    setWorking(true);
    setError('');
    const { error: removeError } = await client.rpc('remove_student_team_member', {
      p_profile_id: profileId,
      p_competition_id: competitionId,
      p_participant_id: member.id,
    });
    if (removeError) {
      setError(removeError.message);
      setWorking(false);
      return;
    }
    if (member.current) await onChanged();
    else await reload();
    setWorking(false);
  }
  return (
    <section className="student-team-card">
      <button onClick={() => setOpen((current) => !current)} aria-expanded={open}>
        <div>
          <span>MY TEAM</span>
          <h2>{teamName}</h2>
          <p>
            {members.length} {members.length === 1 ? 'member' : 'members'}
          </p>
        </div>
        <span className="student-team-count">
          <Icon name="users" size={18} />
          {members.length}
          <Icon name="chevron" size={16} />
        </span>
      </button>
      {open && (
        <div className="student-team-members">
          <div className="student-team-code">
            <span>TEAM CODE</span>
            <strong>{code || 'Loading…'}</strong>
            <button onClick={() => navigator.clipboard.writeText(code)}>Copy</button>
          </div>
          {error && <p className="code-error">{error}</p>}
          {members.map((member) => (
            <article key={member.id}>
              <span>
                {member.name
                  .split(/\s+/)
                  .map((part) => part[0])
                  .join('')
                  .slice(0, 2)}
              </span>
              <div>
                <strong>
                  {member.name}
                  {member.current ? ' (You)' : ''}
                </strong>
              </div>
              <b>{member.points} pts</b>
              <button
                className="student-member-remove"
                disabled={working}
                aria-label={`Remove ${member.name}`}
                onClick={() => remove(member)}
              >
                <Icon name="trash" size={15} />
              </button>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function mapActivity(row: Record<string, unknown>): StudentActivity {
  return {
    id: String(row.id),
    title: String(row.title),
    detail: String(row.description ?? ''),
    dimension: String(row.dimension) as Dimension,
    type: row.completion_type === 'timed' ? 'Timed' : 'Daily check-in',
    duration: Number(row.duration_minutes ?? 0),
    points: Number(row.points),
    completed: Boolean(row.completed),
    journalingEnabled: row.journaling_enabled === true,
    completedAt: row.completed_at ? String(row.completed_at) : undefined,
  };
}
function ActivityList({
  items,
  journalScope,
  onOpen,
  onUndo,
  undoing = false,
}: {
  items: StudentActivity[];
  journalScope: string;
  onOpen?: (item: StudentActivity) => void;
  onUndo?: (item: StudentActivity) => void;
  undoing?: boolean;
}) {
  return (
    <div className="quick-actions">
      {items.length ? (
        items.map((item) => {
          const hasJournal =
            item.completed && Boolean(readSavedJournal(journalScope, item.id).trim());
          const canOpen = onOpen && (!item.completed || hasJournal);
          const canUndo = item.completed && onUndo;
          return (
            <article key={item.id}>
              <DimensionIcon dimension={item.dimension} />
              <div>
                <span>{item.dimension}</span>
                <h3>{item.title}</h3>
                <small>
                  {item.completedAt
                    ? `Completed ${completionDate(item.completedAt)} · +${item.points} pts`
                    : item.completed
                      ? 'Completed'
                      : `${item.type === 'Timed' ? `${item.duration} min` : 'Daily check-in'} · +${item.points} pts`}
                </small>
              </div>
              {(canOpen || canUndo) && (
                <div className="activity-row-actions">
                  {canOpen && (
                    <button
                      type="button"
                      disabled={undoing}
                      aria-label={
                        hasJournal ? `View journal for ${item.title}` : `View ${item.title}`
                      }
                      onClick={() => onOpen(item)}
                    >
                      <Icon name={hasJournal ? 'eye' : 'chevron'} />
                    </button>
                  )}
                  {canUndo && (
                    <button
                      type="button"
                      disabled={undoing}
                      aria-label={`Undo completion for ${item.title}`}
                      onClick={() => canUndo(item)}
                    >
                      <Icon name="trash" />
                    </button>
                  )}
                </div>
              )}
            </article>
          );
        })
      ) : (
        <div className="all-joined">
          <span>No completed activities were recorded.</span>
        </div>
      )}
    </div>
  );
}
function CategorizedActivityList({
  items,
  journalScope,
  onOpen,
  onUndo,
  undoing,
}: {
  items: StudentActivity[];
  journalScope: string;
  onOpen: (item: StudentActivity) => void;
  onUndo: (item: StudentActivity) => void;
  undoing: boolean;
}) {
  const [view, setView] = useState<'todo' | 'completed'>('todo');
  /* DESIGN DECISION: Dimensions start collapsed so students can scan the list and open only the
     dimension they care about. Open state is kept per dimension across the To do/Completed tabs. */
  const [openDimensions, setOpenDimensions] = useState<Set<Dimension>>(() => new Set());
  function toggleDimension(dimension: Dimension) {
    setOpenDimensions((current) => {
      const next = new Set(current);
      if (next.has(dimension)) next.delete(dimension);
      else next.add(dimension);
      return next;
    });
  }
  const shown = items.filter((item) => (view === 'completed' ? item.completed : !item.completed));
  const groups = shown.reduce(
    (result, item) => {
      (result[item.dimension] ??= []).push(item);
      return result;
    },
    {} as Partial<Record<Dimension, StudentActivity[]>>,
  );
  return (
    <div className="categorized-activities">
      <div className="activity-view-tabs">
        <button className={view === 'todo' ? 'active' : ''} onClick={() => setView('todo')}>
          To do <span>{items.filter((item) => !item.completed).length}</span>
        </button>
        <button
          className={view === 'completed' ? 'active' : ''}
          onClick={() => setView('completed')}
        >
          Completed <span>{items.filter((item) => item.completed).length}</span>
        </button>
      </div>
      <div className="activity-scroll">
        {(Object.entries(groups) as [Dimension, StudentActivity[]][]).map(
          ([dimension, activities]) => {
            const open = openDimensions.has(dimension);
            const panelId = `dimension-${dimension.toLowerCase()}-activities`;
            return (
              <section className="dimension-activity-group" key={dimension}>
                <header>
                  <h3>
                    <button
                      type="button"
                      className="dimension-toggle"
                      aria-expanded={open}
                      aria-controls={panelId}
                      onClick={() => toggleDimension(dimension)}
                    >
                      <DimensionIcon dimension={dimension} />
                      <span className="dimension-toggle-text">
                        <strong>{dimension}</strong>
                        <span>
                          {activities.length} {activities.length === 1 ? 'activity' : 'activities'}
                        </span>
                      </span>
                      <span className="dimension-toggle-chevron">
                        <Icon name="chevron" size={18} />
                      </span>
                    </button>
                  </h3>
                </header>
                {open && (
                  <div id={panelId}>
                    <ActivityList
                      items={activities}
                      journalScope={journalScope}
                      onOpen={onOpen}
                      onUndo={onUndo}
                      undoing={undoing}
                    />
                  </div>
                )}
              </section>
            );
          },
        )}
        {!shown.length && (
          <div className="activity-empty-state">
            <Icon name={view === 'completed' ? 'target' : 'check'} size={30} />
            <strong>
              {view === 'completed' ? 'No completed activities yet' : 'Everything is completed!'}
            </strong>
            <span>
              {view === 'completed'
                ? 'Activities will move here after you finish them.'
                : 'Great work—you completed every activity.'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
function Ranking({ profile, joined }: { profile: StudentProfile; joined: Competition[] }) {
  const [mode, setMode] = useState<'Individual' | 'Group'>('Individual');
  const joinedInMode = joined.filter((item) => item.type === mode);
  const competitions = joinedInMode.filter(
    (item) => mode === 'Individual' || Boolean(item.teamName),
  );
  const waitingForTeam = mode === 'Group' && joinedInMode.length > 0 && !competitions.length;
  const [selectedId, setSelectedId] = useState('');
  const [standings, setStandings] = useState<Record<string, RankingRow[]>>({});
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const selected = competitions.find((item) => item.id === selectedId) ?? competitions[0];
  const key = selected ? `${mode}:${selected.id}` : '';
  const rows = standings[key];
  useEffect(() => {
    if (!selected) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setFailed((previous) => ({ ...previous, [key]: false }));
      const rpc =
        mode === 'Individual'
          ? 'get_individual_competition_leaderboard'
          : 'get_team_competition_leaderboard';
      getSupabaseBrowserClient()
        ?.rpc(rpc, { p_profile_id: profile.id, p_competition_id: selected.id })
        .then(({ data, error: loadError }) => {
          if (!active) return;
          if (loadError) {
            setFailed((previous) => ({ ...previous, [key]: true }));
          } else {
            const nextRows = (data ?? []).map((row: Record<string, unknown>) => ({
              rank: Number(row.rank),
              id: String(row.participant_id ?? row.team_id),
              name: String(row.display_name ?? row.team_name),
              points: Number(row.points ?? 0),
              completed: Number(row.completed_count ?? 0),
              members: row.member_count === undefined ? undefined : Number(row.member_count),
              current: Boolean(row.is_current_student ?? row.is_current_team),
            }));
            setStandings((previous) => ({ ...previous, [key]: nextRows }));
          }
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [key, mode, profile.id, selected]);
  return (
    <div className="student-page ranking-page styled-ranking">
      <PageIntro title="Ranking" />
      <div className="segmented">
        <button
          className={mode === 'Individual' ? 'active' : ''}
          onClick={() => {
            setMode('Individual');
            setSelectedId('');
          }}
        >
          Individuals
        </button>
        <button
          className={mode === 'Group' ? 'active' : ''}
          onClick={() => {
            setMode('Group');
            setSelectedId('');
          }}
        >
          Teams
        </button>
      </div>
      {!competitions.length ? (
        <section className="challenges-empty ranking-empty">
          <Image {...rankingTrophy} alt="" loading="eager" />
          <h2>
            {waitingForTeam
              ? 'You’re not part of a team yet'
              : mode === 'Group'
                ? 'You are not in a team challenge'
                : 'No individual rankings yet'}
          </h2>
          <p>
            {waitingForTeam
              ? 'Wait for the organizer to assign you to a team. Team rankings will appear after you are assigned.'
              : mode === 'Group'
                ? 'Join a group competition to see team rankings.'
                : 'Join an individual challenge to see its leaderboard.'}
          </p>
        </section>
      ) : (
        <>
          <div className="team-ranking-picker">
            <label htmlFor="ranking-challenge">{mode} challenges</label>
            <Select value={selected?.id ?? ''} onValueChange={setSelectedId}>
              <SelectTrigger id="ranking-challenge">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {competitions.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {selected && (
            <section className="ranking-summary">
              <div>
                <span>YOUR PROGRESS</span>
                <strong>{selected.progress}%</strong>
                <small>
                  {selected.completedCount} of {selected.activityCount} activities
                </small>
              </div>
              <div>
                <span>YOUR POINTS</span>
                <strong>{selected.points.toLocaleString()}</strong>
                <small>Updated after every completion</small>
              </div>
            </section>
          )}
          <Leaderboard
            rows={rows ?? []}
            mode={mode}
            loading={!rows && !failed[key]}
            error={!rows && Boolean(failed[key])}
          />
        </>
      )}
    </div>
  );
}
function Leaderboard({
  rows,
  mode,
  loading,
  error,
}: {
  rows: RankingRow[];
  mode: 'Individual' | 'Group';
  loading: boolean;
  error: boolean;
}) {
  if (loading && !rows.length)
    return <div className="competition-loading">Loading live rankings…</div>;
  if (error)
    return (
      <div className="library-error">
        Rankings are temporarily unavailable. Please try again shortly.
      </div>
    );
  const scoredRows = rows.filter((row) => row.points > 0);
  if (!scoredRows.length)
    return (
      <section className="challenges-empty compact-empty">
        <Icon name="trophy" size={30} />
        <h2>No points scored yet</h2>
        <p>
          {mode === 'Group'
            ? 'Teams appear in the rankings once they earn points.'
            : 'Participants appear in the rankings once they earn points.'}
        </p>
      </section>
    );
  const podium = scoredRows.slice(0, 3);
  return (
    <>
      <div className="team-podium">
        {podiumArtwork.map(({ place, cup, medal }) => {
          const row = podium.find((entry) => entry.rank === place);
          return (
            <article
              key={place}
              className={`team-podium-place team-place-${place}`}
              aria-label={`Place ${place}`}
            >
              <Image className="team-podium-cup" {...cup} alt="" loading="eager" />
              {row && (
                <span className="team-podium-avatar">{row.name.charAt(0).toUpperCase()}</span>
              )}
              <strong title={row?.name}>{row?.name ?? '—'}</strong>
              <small>{row?.points.toLocaleString() ?? '—'} pts</small>
              <Image className="team-podium-medal" {...medal} alt="" loading="eager" />
            </article>
          );
        })}
      </div>
      <div className="leader-table live-leaderboard">
        {scoredRows.map((row) => (
          <article key={row.id} className={row.current ? 'you' : ''}>
            <strong>{row.rank}</strong>
            <span className="row-avatar">
              {row.name
                .split(/\s+/)
                .map((part) => part[0])
                .join('')
                .slice(0, 2)}
            </span>
            <div>
              <h3>
                {row.name}
                {row.current && <em>You</em>}
              </h3>
              <p>
                {mode === 'Group' ? `${row.members ?? 0} members · ` : ''}
                {row.completed} activities completed
              </p>
            </div>
            <b>{row.points.toLocaleString()} pts</b>
          </article>
        ))}
      </div>
    </>
  );
}
function Profile({
  profile,
  joined,
  onLogOut,
}: {
  profile: StudentProfile;
  joined: Competition[];
  onLogOut: () => void;
}) {
  const { points, completed } = calculateProfileTotals(joined);
  return (
    <div className="student-page student-profile-refresh">
      <h1>Profile</h1>
      <section className="student-profile-identity">
        <Image
          src="/home/profile-terrier-green.png"
          alt="BU terrier on a green background"
          width={96}
          height={96}
          loading="eager"
        />
        <div>
          <h2>
            {profile.firstName} {profile.lastName}
          </h2>
          <p>{profile.email}</p>
          <p>{profile.college}</p>
        </div>
      </section>
      <div className="profile-stats student-profile-stats">
        <article>
          <span className="profile-stat-art profile-stat-joined" aria-hidden="true" />
          <strong>{joined.length}</strong>
          <span>Joined</span>
        </article>
        <article>
          <span className="profile-stat-art profile-stat-points" aria-hidden="true" />
          <strong>{points}</strong>
          <span>Points</span>
        </article>
        <article>
          <span className="profile-stat-art profile-stat-completed" aria-hidden="true" />
          <strong>{completed}</strong>
          <span>Completed</span>
        </article>
      </div>
      <button type="button" className="student-profile-logout" onClick={onLogOut}>
        <Icon name="arrow" />
        Log out
        <Icon name="chevron" />
      </button>
    </div>
  );
}
function PageIntro({ title }: { title: string }) {
  return (
    <header className="page-intro">
      <h1>{title}</h1>
    </header>
  );
}
function SectionHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="section-heading">
      <div>
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
    </div>
  );
}
