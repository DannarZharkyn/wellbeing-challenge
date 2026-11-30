export function participantEmailAddresses(people: { email: string }[]) {
  return [...new Set(people.map(({ email }) => email.trim().toLowerCase()).filter(Boolean))];
}
