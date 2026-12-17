// Open the calendar on a day from anywhere (the Phone's Next up line, a plan card in the chat): the Jobs screen
// opens on the calendar and the calendar reads the day once.
export const CAL_FOCUS = 'vv-cal-focus';

export function focusCalendar(day: string) {
  localStorage.setItem('vv-jobs-view', 'calendar');
  sessionStorage.setItem(CAL_FOCUS, day);
}
