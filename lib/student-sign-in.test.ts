import { validateStudentSignIn } from './student-sign-in';

const valid = {
  firstName: 'Avery',
  lastName: 'Tester',
  email: 'avery.tester@bu.edu',
  college: 'College of Arts & Sciences',
};

test('accepts complete details', () => {
  expect(validateStudentSignIn(valid)).toEqual({});
});

test('explains every missing field', () => {
  expect(validateStudentSignIn({ firstName: ' ', lastName: '', email: '', college: '' })).toEqual({
    firstName: 'Enter your first name.',
    lastName: 'Enter your last name.',
    email: 'Enter your BU email address.',
    college: 'Select your school or college.',
  });
});

test('asks for at least two letters in a name', () => {
  expect(validateStudentSignIn({ ...valid, firstName: 'A' })).toEqual({
    firstName: 'Your first name needs at least 2 letters.',
  });
});

test.each(['avery@bu.edu', 'AVERY@BU.EDU', ' avery@bu.edu ', 'avery@bumc.bu.edu', 'a+b@bu.edu'])(
  'accepts the BU address "%s"',
  (email) => {
    expect(validateStudentSignIn({ ...valid, email })).toEqual({});
  },
);

test.each([
  'avery@gmail.com',
  'avery@fakebu.edu',
  'avery@bu.edu.com',
  'avery@bu.edu@gmail.com',
  'avery@.bu.edu',
  'avery@bu',
  '@bu.edu',
  'a very@bu.edu',
  'bu.edu',
])('rejects "%s"', (email) => {
  expect(validateStudentSignIn({ ...valid, email })).toEqual({
    email: 'Use your BU email address, such as name@bu.edu.',
  });
});
