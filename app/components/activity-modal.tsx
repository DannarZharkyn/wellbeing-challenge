'use client';

import Image from 'next/image';
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { type Dimension } from '../prototype-data';
import { DimensionIcon, Icon } from '../ui';
import { useModalBehavior } from './use-modal-behavior';

export type ActivityModalActivity = {
  id: string;
  title: string;
  detail: string;
  dimension: Dimension;
  type: 'Timed' | 'Daily check-in';
  duration: number;
  points: number;
  completed: boolean;
  journalingEnabled?: boolean;
  completedAt?: string;
};

export type TimedActivityAttempt = {
  token: string;
  startedAt: string;
  readyAt: string;
  pausedAt?: string | null;
};

export type TimedActivityControls = {
  storageKey: string;
  competitionId: string;
  start: () => Promise<TimedActivityAttempt>;
  resume: (token: string) => Promise<TimedActivityAttempt | null>;
  setPaused: (token: string, paused: boolean) => Promise<TimedActivityAttempt | null>;
  cancel: (token: string) => Promise<void>;
};

type StoredTimedAttempt = {
  competitionId: string;
  activityId: string;
  token: string;
};

export function journalStorageKey(scope: string, activityId: string) {
  return `wellbeing:journal:${scope}:${activityId}`;
}

export function readSavedJournal(scope: string, activityId: string) {
  try {
    return localStorage.getItem(journalStorageKey(scope, activityId)) ?? '';
  } catch {
    return '';
  }
}

function countdown(value: number) {
  const totalSeconds = Math.max(0, Math.ceil(value / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return hours
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function readAttempt(key: string) {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? '') as StoredTimedAttempt;
  } catch {
    return null;
  }
}

function removeAttempt(key: string) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Storage can be unavailable in privacy-restricted browser contexts.
  }
}

function saveAttempt(key: string, attempt: StoredTimedAttempt) {
  try {
    sessionStorage.setItem(key, JSON.stringify(attempt));
  } catch {
    // The server timer still works, but this tab cannot restore it after refresh.
  }
}

export function ActivityModal({
  activity,
  onClose,
  onComplete,
  timedControls,
  journalScope,
}: {
  activity: ActivityModalActivity;
  onClose: () => void;
  onComplete: (attemptToken?: string) => Promise<void>;
  timedControls?: TimedActivityControls;
  journalScope?: string;
}) {
  const [attempt, setAttempt] = useState<TimedActivityAttempt | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  useModalBehavior(() => void requestClose());
  const journalId = useId();
  const journalKey =
    journalScope && (activity.journalingEnabled || activity.completed)
      ? journalStorageKey(journalScope, activity.id)
      : null;
  const [savedJournal] = useState(() =>
    journalScope && journalKey ? readSavedJournal(journalScope, activity.id) : '',
  );
  const [journalDraft, setJournalDraft] = useState('');
  const [retryJournalSave, setRetryJournalSave] = useState(false);
  const [journalOpen, setJournalOpen] = useState(false);
  const timed = activity.type === 'Timed' && !activity.completed;
  const journalEditorOpen = !activity.completed && journalOpen;
  const hasTimedDraft = timed && Boolean(journalDraft.trim());
  const leaveTimerMessage = hasTimedDraft
    ? 'Cancel this activity and discard your draft?'
    : 'Leaving will reset your activity timer. Leave this activity?';
  const journalButtonRef = useRef<HTMLButtonElement>(null);
  const journalEditorRef = useRef<HTMLTextAreaElement>(null);
  const restoreJournalFocus = useRef(false);

  useEffect(() => {
    if (journalEditorOpen) {
      journalEditorRef.current?.focus();
      restoreJournalFocus.current = true;
    } else if (restoreJournalFocus.current) {
      journalButtonRef.current?.focus();
      restoreJournalFocus.current = false;
    }
  }, [journalEditorOpen]);

  const paused = Boolean(attempt?.pausedAt);
  const timerNow = attempt?.pausedAt ? new Date(attempt.pausedAt).getTime() : now;
  const remaining = attempt ? Math.max(0, new Date(attempt.readyAt).getTime() - timerNow) : 0;
  const total = attempt
    ? new Date(attempt.readyAt).getTime() - new Date(attempt.startedAt).getTime()
    : activity.duration * 60_000;
  const progress = attempt && total > 0 ? Math.min(100, ((total - remaining) / total) * 100) : 0;

  useEffect(() => {
    if (!timed || !timedControls) return;
    const stored = readAttempt(timedControls.storageKey);
    if (
      !stored ||
      stored.competitionId !== timedControls.competitionId ||
      stored.activityId !== activity.id
    )
      return;
    let active = true;
    void timedControls
      .resume(stored.token)
      .then((restored) => {
        if (!active) return;
        if (restored) {
          setAttempt(restored);
          setNow(Date.now());
        } else removeAttempt(timedControls.storageKey);
      })
      .catch((resumeError: Error) => {
        if (active) setError(resumeError.message);
      });
    return () => {
      active = false;
    };
  }, [activity.id, timed, timedControls]);

  useEffect(() => {
    if (!attempt || paused) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [attempt, paused]);

  useEffect(() => {
    if (!attempt) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [attempt]);

  const abandon = useCallback(async () => {
    if (!attempt || !timedControls) return;
    removeAttempt(timedControls.storageKey);
    setAttempt(null);
    setJournalDraft('');
    try {
      await timedControls.cancel(attempt.token);
    } catch {
      // Starting another attempt invalidates an abandoned server session.
    }
  }, [attempt, timedControls]);

  useEffect(() => {
    if (!attempt || journalEditorOpen) return;
    const handleBack = () => {
      if (window.confirm(leaveTimerMessage)) {
        void abandon();
        onClose();
      } else {
        window.history.forward();
      }
    };
    window.addEventListener('popstate', handleBack);
    return () => window.removeEventListener('popstate', handleBack);
  }, [abandon, attempt, onClose, journalEditorOpen, leaveTimerMessage]);

  async function requestClose() {
    if (working) return;
    if (journalEditorOpen) {
      setJournalOpen(false);
      return;
    }
    if (attempt && !window.confirm(leaveTimerMessage)) return;
    if (attempt) await abandon();
    onClose();
  }

  async function start() {
    if (!timedControls) return;
    setWorking(true);
    setError('');
    try {
      const started = await timedControls.start();
      saveAttempt(timedControls.storageKey, {
        competitionId: timedControls.competitionId,
        activityId: activity.id,
        token: started.token,
      });
      setAttempt(started);
      setNow(Date.now());
    } catch (startError) {
      setError(
        startError instanceof Error ? startError.message : 'The timer could not be started.',
      );
    } finally {
      setWorking(false);
    }
  }

  async function togglePause() {
    if (!attempt || !timedControls || working) return;
    setWorking(true);
    setError('');
    try {
      const updated = await timedControls.setPaused(attempt.token, !paused);
      if (!updated) {
        removeAttempt(timedControls.storageKey);
        setAttempt(null);
        setJournalDraft('');
        setError('This timer is no longer active. Start a new timer to continue.');
        return;
      }
      setAttempt(updated);
      setNow(Date.now());
    } catch (pauseError) {
      setError(
        pauseError instanceof Error ? pauseError.message : 'The timer could not be updated.',
      );
    } finally {
      setWorking(false);
    }
  }

  async function complete(entry = hasTimedDraft ? journalDraft : '') {
    if (working || (timed && !retryJournalSave && (!attempt || paused || remaining > 0))) return;
    setWorking(true);
    setError('');
    try {
      if (!retryJournalSave) {
        await onComplete(attempt?.token);
        if (timedControls) removeAttempt(timedControls.storageKey);
        setAttempt(null);
      }
      if (journalKey && entry) {
        try {
          localStorage.setItem(journalKey, entry);
        } catch {
          setRetryJournalSave(true);
          setError(
            'Activity completed. Your entry couldn’t be saved on this device. Try again before closing.',
          );
          return;
        }
      }
      onClose();
    } catch (completionError) {
      setError(
        completionError instanceof Error
          ? completionError.message
          : 'The activity could not be completed.',
      );
    } finally {
      setWorking(false);
    }
  }

  async function saveJournal() {
    if (!journalKey || !journalDraft.trim() || working) return;
    if (timed) {
      setJournalOpen(false);
      return;
    }
    await complete(journalDraft);
  }

  function toggleJournal() {
    setError('');
    setJournalOpen(!journalOpen);
  }

  const journalAvailable = journalKey && (!timed || attempt);

  if (activity.completed && savedJournal.trim()) {
    return (
      <div className="modal-backdrop" onMouseDown={onClose}>
        <section
          className="activity-modal activity-journal-modal activity-journal-reader"
          role="dialog"
          aria-modal="true"
          aria-label={`Journal for ${activity.title}`}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <button className="modal-close" aria-label="Close journal" onClick={onClose}>
            <Icon name="close" />
          </button>
          <h2>{activity.title}</h2>
          <button
            type="button"
            className="secondary-button activity-journal-read"
            aria-expanded={journalOpen}
            aria-controls={journalOpen ? journalId : undefined}
            onClick={toggleJournal}
          >
            {journalOpen ? 'Hide journal entry' : 'Read your journal entry'}
          </button>
          {journalOpen && (
            <div id={journalId} className="activity-journal-entry">
              {savedJournal}
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="modal-backdrop" onMouseDown={() => void requestClose()}>
      <section
        className="activity-modal"
        hidden={journalEditorOpen}
        role="dialog"
        aria-modal="true"
        aria-label={activity.title}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button
          className="modal-close"
          aria-label="Close activity"
          onClick={() => void requestClose()}
        >
          <Icon name="close" />
        </button>
        <DimensionIcon dimension={activity.dimension} size="lg" />
        <span className="modal-dimension">{activity.dimension}</span>
        <h2>{activity.title}</h2>
        <p>{activity.detail}</p>
        <div className="modal-meta">
          <span>
            <Icon name="clock" />
            {activity.type === 'Timed'
              ? `${activity.duration} ${activity.duration === 1 ? 'minute' : 'minutes'}`
              : 'Daily check-in'}
          </span>
          <span>
            <Icon name="spark" />
            {activity.points} points
          </span>
        </div>
        {attempt && (
          <div className="activity-timer">
            <div
              className="activity-clock"
              style={{ '--elapsed': `${progress}%` } as CSSProperties}
            >
              <div className="activity-clock-face">
                <Icon name={remaining > 0 ? 'clock' : 'check'} size={19} />
                <strong role="timer" aria-label="Time remaining">
                  {countdown(remaining)}
                </strong>
                <small>{remaining > 0 ? 'remaining' : 'ready to finish'}</small>
              </div>
              <Image
                className="activity-clock-terrier"
                src="/terrier-mascot-v2.png"
                alt=""
                width={86}
                height={86}
              />
            </div>
            {(remaining > 0 || journalKey) && (
              <div className="activity-timer-controls" data-has-journal={Boolean(journalKey)}>
                {remaining > 0 && (
                  <>
                    <button
                      type="button"
                      className="activity-restart"
                      aria-label="Restart timer"
                      disabled={working}
                      onClick={() => {
                        if (window.confirm('Restart this activity timer?')) void start();
                      }}
                    >
                      <span aria-hidden="true">↺</span>
                    </button>
                    <button
                      type="button"
                      className="activity-pause"
                      disabled={working}
                      onClick={() => void togglePause()}
                    >
                      <span aria-hidden="true">{paused ? '▶' : '❚❚'}</span>
                      {paused ? 'Resume' : 'Pause'}
                    </button>
                  </>
                )}
                {journalKey && (
                  <button
                    ref={journalButtonRef}
                    type="button"
                    className="activity-pause"
                    aria-haspopup="dialog"
                    disabled={working}
                    onClick={toggleJournal}
                  >
                    Journal in the app
                  </button>
                )}
              </div>
            )}
            <div className="activity-timer-status">
              <strong role="status">
                {paused
                  ? 'Activity paused'
                  : remaining > 0
                    ? 'Activity in progress'
                    : 'Activity time complete'}
              </strong>
              <p>
                {paused
                  ? 'Your time stays paused until you resume. Keep this tab open to return to it.'
                  : remaining > 0
                    ? 'Keep this tab open. Refreshing or locking your screen will not stop the timer.'
                    : 'Finish the activity to record your points.'}
              </p>
            </div>
            {remaining > 0 && (
              <button
                className="activity-cancel"
                disabled={working}
                onClick={() => void requestClose()}
              >
                Cancel activity
              </button>
            )}
          </div>
        )}
        {attempt && hasTimedDraft && (
          <small role="status">
            Your entry will save on this device when you finish the activity.
          </small>
        )}
        {error && <p className="code-error">{error}</p>}
        {!activity.completed && !timed && journalAvailable && !retryJournalSave ? (
          <div className="activity-check-in-actions">
            <button
              ref={journalButtonRef}
              type="button"
              className="activity-pause"
              aria-haspopup="dialog"
              disabled={working}
              onClick={toggleJournal}
            >
              Journal in the app
            </button>
            <button className="primary-button" disabled={working} onClick={() => void complete()}>
              Complete activity
            </button>
          </div>
        ) : (
          (!attempt || remaining === 0) && (
            <button
              className="primary-button"
              disabled={activity.completed || working || journalOpen}
              onClick={() =>
                void (timed && !attempt && !retryJournalSave
                  ? start()
                  : complete(retryJournalSave && !timed ? journalDraft : undefined))
              }
            >
              {activity.completed
                ? 'Completed'
                : working
                  ? 'Please wait…'
                  : retryJournalSave
                    ? 'Retry saving entry'
                    : timed && !attempt
                      ? 'Start activity'
                      : attempt
                        ? 'Finish activity'
                        : 'Complete activity'}
            </button>
          )
        )}
      </section>
      {journalEditorOpen && (
        <section
          className="activity-modal activity-journal-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby={journalId}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            className="modal-close"
            aria-label="Close journal"
            disabled={working}
            onClick={() => void requestClose()}
          >
            <Icon name="close" />
          </button>
          <h2 id={journalId}>Journal in the app</h2>
          {timed && (
            <p>
              {paused
                ? 'Your timer is paused.'
                : remaining > 0
                  ? 'Your timer is still running.'
                  : 'Your timer has finished.'}
            </p>
          )}
          <div className="activity-journal-editor">
            <label htmlFor={`${journalId}-entry`}>Your journal entry</label>
            <textarea
              ref={journalEditorRef}
              id={`${journalId}-entry`}
              rows={6}
              readOnly={working || retryJournalSave}
              value={journalDraft}
              onChange={(event) => setJournalDraft(event.target.value)}
            />
            <small>
              {timed
                ? 'Your draft stays here while the page is open. Finish the activity to save it in this browser. Refreshing or closing the tab clears the draft.'
                : 'Your entry saves in this browser when you complete the activity.'}
            </small>
            {error && (
              <p className="code-error" role="alert">
                {error}
              </p>
            )}
            <button
              type="button"
              className="secondary-button"
              disabled={working || !journalDraft.trim()}
              onClick={() => void saveJournal()}
            >
              {timed
                ? 'Keep draft'
                : retryJournalSave
                  ? 'Retry saving entry'
                  : 'Save and complete activity'}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
