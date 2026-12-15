'use client';

import { useState } from 'react';
import { ActivityModal, type TimedActivityAttempt } from '../components/activity-modal';

const attemptKey = 'timer-preview-attempt';
const activity = {
  id: 'journal',
  title: 'Journal for five minutes',
  detail: 'Complete this well-being activity: Journal for five minutes.',
  dimension: 'Emotional',
  type: 'Timed',
  duration: 5,
  points: 30,
  completed: false,
  journalingEnabled: true,
} as const;

function save(attempt: TimedActivityAttempt) {
  sessionStorage.setItem(attemptKey, JSON.stringify(attempt));
  return attempt;
}

function read(token: string): TimedActivityAttempt | null {
  const stored = sessionStorage.getItem(attemptKey);
  if (!stored) return null;
  const attempt = JSON.parse(stored) as TimedActivityAttempt;
  return attempt.token === token ? attempt : null;
}

const controls = {
  storageKey: 'timer-preview-modal',
  competitionId: 'preview',
  async start() {
    const now = Date.now();
    return save({
      token: crypto.randomUUID(),
      startedAt: new Date(now).toISOString(),
      readyAt: new Date(now + 300_000).toISOString(),
    });
  },
  async resume(token: string) {
    return read(token);
  },
  async setPaused(token: string, paused: boolean) {
    const attempt = read(token);
    if (!attempt) return null;
    const now = Date.now();
    if (paused && !attempt.pausedAt && now < Date.parse(attempt.readyAt)) {
      return save({ ...attempt, pausedAt: new Date(now).toISOString() });
    }
    if (!paused && attempt.pausedAt) {
      const pausedFor = now - Date.parse(attempt.pausedAt);
      return save({
        ...attempt,
        pausedAt: null,
        startedAt: new Date(Date.parse(attempt.startedAt) + pausedFor).toISOString(),
        readyAt: new Date(Date.parse(attempt.readyAt) + pausedFor).toISOString(),
      });
    }
    return attempt;
  },
  async cancel() {
    sessionStorage.removeItem(attemptKey);
  },
};

const checkInActivity = {
  ...activity,
  id: 'check-in-preview',
  title: 'Practice gratitude',
  detail: 'Write down something you’re grateful for today.',
  dimension: 'Spiritual',
  type: 'Daily check-in',
  duration: 0,
  points: 35,
} as const;

export function TimerPreview({ checkIn = false }: { checkIn?: boolean }) {
  const [open, setOpen] = useState(true);
  const [completed, setCompleted] = useState(false);
  const [viewingCompleted, setViewingCompleted] = useState(false);
  const selected = checkIn ? checkInActivity : activity;
  return open ? (
    <ActivityModal
      activity={{ ...selected, completed: viewingCompleted }}
      journalScope="timer-preview"
      timedControls={checkIn ? undefined : controls}
      onClose={() => setOpen(false)}
      onComplete={async () => {
        if (!checkIn) await controls.cancel();
        if (checkIn) setCompleted(true);
      }}
    />
  ) : (
    <button
      className="primary-button"
      onClick={() => {
        setViewingCompleted(completed);
        setOpen(true);
      }}
    >
      {completed
        ? 'Open completed activity'
        : checkIn
          ? 'Open check-in preview'
          : 'Open timer preview'}
    </button>
  );
}
