// Українська. Typed as Dict: every key from en.ts must be here.
import type { Dict } from './en';

export const uk: Dict = {
  common: {
    cancel: 'Скасувати',
    save: 'Зберегти',
    delete: 'Видалити',
    close: 'Закрити',
    back: 'Назад',
    done: 'Готово',
    edit: 'Змінити',
    add: 'Додати',
    ok: 'OK',
    yes: 'Так',
    no: 'Ні',
    optional: 'Необовʼязково',
    partner: 'Твій партнер',
    you: 'Ти',
    days: { one: '{n} день', few: '{n} дні', many: '{n} днів', other: '{n} дня' },
  },
  settings: {
    title: 'Налаштування',
    language: 'Мова',
    languageHint: 'Змінюються лише слова застосунку. Те, що пишете ви двоє, лишається як є.',
  },
  errors: {
    generic: 'Щось пішло не так. Спробуй ще раз.',
    offline: 'Немає звʼязку. Перевір інтернет і спробуй ще раз.',
  },
};
