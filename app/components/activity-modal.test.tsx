import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  ActivityModal,
  type ActivityModalActivity,
  type TimedActivityControls,
} from './activity-modal';

const activity: ActivityModalActivity = {
  id: 'activity-1',
  title: 'Take a mindful campus walk',
  detail: 'Walk outside without using your phone.',
  dimension: 'Environmental',
  type: 'Timed',
  duration: 10,
  points: 50,
  completed: false,
};

const controls = (readyAt: string): TimedActivityControls => ({
  storageKey: 'test-timed-activity',
  competitionId: 'competition-1',
  start: jest.fn().mockResolvedValue({
    token: 'attempt-1',
    startedAt: '2026-11-18T15:00:00Z',
    readyAt,
  }),
  resume: jest.fn().mockResolvedValue(null),
  setPaused: jest.fn(),
  cancel: jest.fn().mockResolvedValue(undefined),
});

describe('ActivityModal', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it('saves gratitude locally, completes the check-in, and lets the student read it later', async () => {
    const user = userEvent.setup();
    const onComplete = jest.fn().mockResolvedValue(undefined);
    const gratitude = {
      ...activity,
      title: 'Reflect on today',
      type: 'Daily check-in',
      journalingEnabled: true,
    } as const;
    const props = { onClose: jest.fn(), onComplete, journalScope: 'student:competition' };
    const view = render(<ActivityModal {...props} activity={gratitude} />);

    expect(screen.getByRole('button', { name: 'Complete activity' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Journal in the app' }));
    expect(screen.getByRole('dialog', { name: 'Journal in the app' })).toBeVisible();
    await user.type(screen.getByLabelText('Your journal entry'), 'A quiet afternoon');
    await user.click(screen.getByRole('button', { name: 'Save and complete activity' }));
    expect(onComplete).toHaveBeenCalledWith(undefined);

    view.unmount();
    render(<ActivityModal {...props} activity={{ ...gratitude, completed: true }} />);
    await user.click(screen.getByRole('button', { name: 'Read your journal entry' }));
    expect(screen.getByText('A quiet afternoon')).toBeVisible();
  });

  it.each(['cancel', 'finish'])('keeps a timed journal in memory until %s', async (action) => {
    const user = userEvent.setup();
    const onComplete = jest.fn().mockResolvedValue(undefined);
    const clock = jest.spyOn(Date, 'now');
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
    const readyAt = Date.now() + 60_000;
    const journalKey = 'wellbeing:journal:student:competition:activity-1';
    try {
      const view = render(
        <ActivityModal
          activity={{ ...activity, title: 'Timed reflection', journalingEnabled: true }}
          onClose={jest.fn()}
          onComplete={onComplete}
          journalScope="student:competition"
          timedControls={controls(new Date(readyAt).toISOString())}
        />,
      );

      expect(screen.queryByRole('button', { name: 'Journal in the app' })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Start activity' }));
      await user.click(screen.getByRole('button', { name: 'Journal in the app' }));
      await user.type(screen.getByLabelText('Your journal entry'), 'A thought for today');
      await user.click(screen.getByRole('button', { name: 'Close journal' }));
      await user.click(screen.getByRole('button', { name: 'Journal in the app' }));
      expect(screen.getByLabelText('Your journal entry')).toHaveValue('A thought for today');
      await user.click(screen.getByRole('button', { name: 'Close journal' }));

      expect(localStorage.getItem(journalKey)).toBeNull();
      expect(screen.getByText('Activity in progress')).toBeVisible();
      expect(onComplete).not.toHaveBeenCalled();

      if (action === 'cancel') {
        confirm.mockReturnValueOnce(false);
        await user.click(screen.getByRole('button', { name: 'Cancel activity' }));
        expect(confirm).toHaveBeenLastCalledWith('Cancel this activity and discard your draft?');
        expect(screen.getByText('Activity in progress')).toBeVisible();
        await user.click(screen.getByRole('button', { name: 'Cancel activity' }));
        await user.click(screen.getByRole('button', { name: 'Start activity' }));
        await user.click(screen.getByRole('button', { name: 'Journal in the app' }));
        expect(screen.getByLabelText('Your journal entry')).toHaveValue('');
        expect(localStorage.getItem(journalKey)).toBeNull();
      } else {
        clock.mockReturnValue(readyAt);
        const finish = await screen.findByRole('button', { name: 'Finish activity' });
        expect(localStorage.getItem(journalKey)).toBeNull();
        await user.click(finish);
        expect(onComplete).toHaveBeenCalledWith('attempt-1');
        expect(localStorage.getItem(journalKey)).toBe('A thought for today');

        view.unmount();
        render(
          <ActivityModal
            activity={{ ...activity, completed: true }}
            onClose={jest.fn()}
            onComplete={onComplete}
            journalScope="student:competition"
          />,
        );
        await user.click(screen.getByRole('button', { name: 'Read your journal entry' }));
        expect(screen.getByText('A thought for today')).toBeVisible();
      }
    } finally {
      clock.mockRestore();
      confirm.mockRestore();
    }
  });

  it('shows the activity instructions, duration, and points', () => {
    render(
      <ActivityModal
        activity={activity}
        onClose={jest.fn()}
        onComplete={jest.fn().mockResolvedValue(undefined)}
        timedControls={controls('2026-11-18T15:10:00Z')}
      />,
    );

    expect(screen.getByRole('heading', { name: activity.title })).toBeInTheDocument();
    expect(screen.getByText(activity.detail)).toBeInTheDocument();
    expect(screen.getByText('10 minutes')).toBeInTheDocument();
    expect(screen.getByText('50 points')).toBeInTheDocument();
  });

  it('starts a timed activity without completing it immediately', async () => {
    const user = userEvent.setup();
    const onComplete = jest.fn().mockResolvedValue(undefined);
    const onClose = jest.fn();
    const timedControls = controls(new Date(Date.now() + 10 * 60_000).toISOString());
    render(
      <ActivityModal
        activity={activity}
        onClose={onClose}
        onComplete={onComplete}
        timedControls={timedControls}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Start activity' }));

    expect(timedControls.start).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('status')).toHaveTextContent('Activity in progress');
    expect(screen.queryByRole('button', { name: 'Finish activity' })).not.toBeInTheDocument();
    expect(onComplete).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('restores a paused countdown in the same tab and resumes from the frozen time', async () => {
    const user = userEvent.setup();
    const now = Date.now();
    const readyAt = new Date(now + 60_000).toISOString();
    const pausedAttempt = {
      token: 'attempt-1',
      startedAt: new Date(now - 540_000).toISOString(),
      readyAt,
      pausedAt: new Date(now + 15_000).toISOString(),
    };
    const resumedAttempt = {
      ...pausedAttempt,
      startedAt: new Date(now - 555_000).toISOString(),
      readyAt: new Date(now + 45_000).toISOString(),
      pausedAt: null,
    };
    const timedControls = {
      ...controls(readyAt),
      resume: jest.fn().mockResolvedValue(pausedAttempt),
      setPaused: jest
        .fn()
        .mockResolvedValueOnce(pausedAttempt)
        .mockResolvedValueOnce(resumedAttempt),
    };
    const modal = (
      <ActivityModal
        activity={activity}
        onClose={jest.fn()}
        onComplete={jest.fn()}
        timedControls={timedControls}
      />
    );

    const view = render(modal);
    await user.click(screen.getByRole('button', { name: 'Start activity' }));
    await user.click(screen.getByRole('button', { name: 'Pause' }));
    expect(timedControls.setPaused).toHaveBeenCalledWith('attempt-1', true);
    expect(screen.getByRole('timer')).toHaveTextContent('0:45');
    expect(screen.queryByRole('button', { name: 'Finish activity' })).not.toBeInTheDocument();

    view.unmount();
    render(modal);
    await screen.findByText('Activity paused');
    expect(timedControls.resume).toHaveBeenCalledWith('attempt-1');
    expect(screen.getByRole('timer')).toHaveTextContent('0:45');

    await user.click(screen.getByRole('button', { name: 'Resume' }));
    expect(timedControls.setPaused).toHaveBeenLastCalledWith('attempt-1', false);
    expect(screen.getByRole('status')).toHaveTextContent('Activity in progress');
  });

  it('finishes a timed activity only after the server says it is ready', async () => {
    const user = userEvent.setup();
    const onComplete = jest.fn().mockResolvedValue(undefined);
    const onClose = jest.fn();
    render(
      <ActivityModal
        activity={activity}
        onClose={onClose}
        onComplete={onComplete}
        timedControls={controls('2026-11-18T15:00:01Z')}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Start activity' }));
    await user.click(await screen.findByRole('button', { name: 'Finish activity' }));

    expect(onComplete).toHaveBeenCalledWith('attempt-1');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps daily check-ins as immediate completions', async () => {
    const user = userEvent.setup();
    const onComplete = jest.fn().mockResolvedValue(undefined);
    render(
      <ActivityModal
        activity={{ ...activity, type: 'Daily check-in', duration: 0 }}
        onClose={jest.fn()}
        onComplete={onComplete}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Complete activity' }));

    expect(onComplete).toHaveBeenCalledWith(undefined);
  });

  it('does not allow an already completed activity to be submitted again', () => {
    render(
      <ActivityModal
        activity={{ ...activity, completed: true, completedAt: '2026-11-18T15:30:00Z' }}
        onClose={jest.fn()}
        onComplete={jest.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.getByRole('button', { name: 'Completed' })).toBeDisabled();
  });
});
