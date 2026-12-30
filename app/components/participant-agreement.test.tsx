import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { getSupabaseBrowserClient } from '../../lib/supabase/client';
import { ParticipantAgreement } from './participant-agreement';

jest.mock('../../lib/supabase/client', () => ({
  getSupabaseBrowserClient: jest.fn(),
}));

const disclaimer = 'Participation is voluntary.\n\nComplete activities honestly.';

describe('ParticipantAgreement', () => {
  it('requires agreement and submits the exact competition disclaimer', async () => {
    const user = userEvent.setup();
    const onAccept = jest.fn().mockResolvedValue(undefined);
    const rpc = jest.fn().mockResolvedValue({ data: [{ disclaimer, accepted: false }] });
    jest
      .mocked(getSupabaseBrowserClient)
      .mockReturnValue({ rpc } as unknown as ReturnType<typeof getSupabaseBrowserClient>);
    render(
      <ParticipantAgreement
        competitionId="competition-1"
        competitionName="Campus Challenge"
        profileId=""
        onAccept={onAccept}
        onBack={jest.fn()}
      />,
    );

    const checkbox = await screen.findByRole('checkbox');
    const continueButton = screen.getByRole('button', { name: 'Agree and continue' });
    expect(continueButton).toBeDisabled();
    expect(screen.getByText('Campus Challenge')).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith('get_competition_disclaimer', {
      p_competition_id: 'competition-1',
      p_profile_id: null,
    });

    await user.click(checkbox);
    await user.click(continueButton);

    expect(onAccept).toHaveBeenCalledTimes(1);
    expect(onAccept).toHaveBeenCalledWith(disclaimer);
  });
});
