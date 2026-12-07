export const studentProfileKey = 'wellbeing-student-profile';

/**
 * Sessions live in localStorage, which the server can't read, so every page arrives showing the
 * sign-in form. This runs in <head>, before the first paint, and marks <html> when this browser has
 * a saved session. The .session-check styles then show the loading screen instead of the form, so
 * people who are already signed in never see the form flash.
 */
export const markSavedSessionScript = `try {
  var marks = document.documentElement.dataset;
  if (localStorage.getItem('${studentProfileKey}')) marks.savedStudent = '';
  if (Object.keys(localStorage).some(function (key) { return /^sb-.+-auth-token$/.test(key); }))
    marks.savedAdmin = '';
} catch (error) {}`;
