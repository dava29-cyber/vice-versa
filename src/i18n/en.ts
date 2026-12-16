// English: the source of every text in the app. Other languages are typed as `Dict`, so a missing or extra key fails
// the build. Placeholders are {name}; plurals are { one, other } here and { one, few, many, other } in uk/ru.
// User content (mission titles, plans, notes, places, names) never goes in here.
import type { Plural } from './index';

const p = (x: Plural): Plural => x;

export const en = {
  common: {
    cancel: 'Cancel',
    save: 'Save',
    delete: 'Delete',
    close: 'Close',
    back: 'Back',
    done: 'Done',
    edit: 'Edit',
    add: 'Add',
    ok: 'OK',
    yes: 'Yes',
    no: 'No',
    optional: 'Optional',
    partner: 'Your partner',
    you: 'You',
    days: p({ one: '{n} day', other: '{n} days' }),
  },
  settings: {
    title: 'Settings',
    language: 'Language',
    languageHint: 'Only the app’s words change. What you two write stays as written.',
  },
  errors: {
    generic: 'Something went wrong. Try again.',
    offline: 'No connection. Check your internet and try again.',
  },
};

export type Dict = typeof en;
