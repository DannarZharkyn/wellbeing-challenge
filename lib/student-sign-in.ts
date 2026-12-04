export type StudentSignIn = {
  firstName: string;
  lastName: string;
  email: string;
  college: string;
};
export type StudentSignInField = keyof StudentSignIn;
export type StudentSignInErrors = Partial<Record<StudentSignInField, string>>;

/** In the order they appear on screen, so the first error is also the first one to focus. */
export const studentSignInFields: StudentSignInField[] = [
  'firstName',
  'lastName',
  'email',
  'college',
];

/** Accepts bu.edu and its subdomains, such as bumc.bu.edu for the Medical Campus. */
const buEmail = /^[^\s@]+@([a-z0-9-]+\.)*bu\.edu$/i;

export function readStudentSignIn(form: HTMLFormElement): StudentSignIn {
  const data = new FormData(form);
  const read = (field: StudentSignInField) => String(data.get(field) ?? '').trim();
  return {
    firstName: read('firstName'),
    lastName: read('lastName'),
    email: read('email'),
    college: read('college'),
  };
}

function nameError(value: string, label: string) {
  if (!value) return `Enter your ${label}.`;
  if (value.length < 2) return `Your ${label} needs at least 2 letters.`;
}

export function validateStudentSignIn(values: StudentSignIn): StudentSignInErrors {
  const errors: StudentSignInErrors = {};
  const firstName = nameError(values.firstName.trim(), 'first name');
  const lastName = nameError(values.lastName.trim(), 'last name');
  const email = values.email.trim();
  if (firstName) errors.firstName = firstName;
  if (lastName) errors.lastName = lastName;
  if (!email) errors.email = 'Enter your BU email address.';
  else if (!buEmail.test(email)) errors.email = 'Use your BU email address, such as name@bu.edu.';
  if (!values.college) errors.college = 'Select your school or college.';
  return errors;
}
