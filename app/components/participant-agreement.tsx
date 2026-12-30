'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { getSupabaseBrowserClient } from '../../lib/supabase/client';

export function ParticipantAgreement({
  competitionId,
  competitionName,
  profileId,
  children,
  onAccept,
  onBack,
}: {
  competitionId: string;
  competitionName: string;
  profileId: string;
  children?: ReactNode;
  onAccept: (disclaimer: string) => Promise<void>;
  onBack: () => void;
}) {
  const [disclaimer, setDisclaimer] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const client = getSupabaseBrowserClient();
    let active = true;
    void client
      ?.rpc('get_competition_disclaimer', {
        p_competition_id: competitionId,
        p_profile_id: profileId || null,
      })
      .then(({ data, error }) => {
        if (!active) return;
        const result = data?.[0];
        if (error || !result?.disclaimer) {
          setError('The participant disclaimer could not be loaded. Go back and try again.');
          return;
        }
        setDisclaimer(result.disclaimer);
        setAccepted(result.accepted === true);
      });
    return () => {
      active = false;
    };
  }, [competitionId, profileId]);

  async function accept() {
    if ((!agreed && !accepted) || !disclaimer || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      await onAccept(disclaimer);
      setAccepted(true);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save your acceptance.');
    } finally {
      setSubmitting(false);
    }
  }

  if (accepted && children) return children;
  return (
    <div className="agreement-screen">
      <section className="agreement-card">
        <h1>Participant Disclaimer</h1>
        <p className="agreement-intro">{competitionName}</p>
        {disclaimer && !accepted && (
          <>
            <div className="agreement-terms competition-disclaimer-text" tabIndex={0}>
              {disclaimer}
            </div>
            <label className="agreement-check">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(event) => setAgreed(event.target.checked)}
              />
              <span>I have read and agree to this competition’s disclaimer.</span>
            </label>
          </>
        )}
        {!disclaimer && !error && <p role="status">Loading the participant disclaimer…</p>}
        {error && (
          <p role="alert" className="code-error">
            {error}
          </p>
        )}
        <button
          className="primary-button"
          disabled={!disclaimer || (!agreed && !accepted) || submitting}
          onClick={accept}
        >
          {submitting ? 'Saving…' : accepted ? 'Join competition' : 'Agree and continue'}
        </button>
        <button type="button" className="secondary-button" disabled={submitting} onClick={onBack}>
          Back
        </button>
      </section>
    </div>
  );
}
