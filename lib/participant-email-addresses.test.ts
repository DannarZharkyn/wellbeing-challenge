import { participantEmailAddresses } from './participant-email-addresses';

test('keeps all roster emails, normalizes duplicates, and skips blank addresses', () => {
  const roster = Array.from({ length: 250 }, (_, i) => ({
    email: `student${i}@example.test`,
    team: i % 2 ? 'Team 1' : null,
  }));
  const emails = participantEmailAddresses([
    ...roster,
    { email: ' STUDENT0@example.test ' },
    { email: '' },
  ]);
  expect(emails).toEqual(roster.map(({ email }) => email));
});
