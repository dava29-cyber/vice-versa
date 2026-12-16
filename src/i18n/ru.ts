// Русский. Typed as Dict: every key from en.ts must be here.
import type { Dict } from './en';

export const ru: Dict = {
  common: {
    cancel: 'Отмена',
    save: 'Сохранить',
    delete: 'Удалить',
    close: 'Закрыть',
    back: 'Назад',
    done: 'Готово',
    edit: 'Изменить',
    add: 'Добавить',
    ok: 'OK',
    yes: 'Да',
    no: 'Нет',
    optional: 'Необязательно',
    partner: 'Твой партнёр',
    you: 'Ты',
    days: { one: '{n} день', few: '{n} дня', many: '{n} дней', other: '{n} дня' },
  },
  settings: {
    title: 'Настройки',
    language: 'Язык',
    languageHint: 'Меняются только слова приложения. То, что пишете вы двое, остаётся как есть.',
  },
  errors: {
    generic: 'Что-то пошло не так. Попробуй ещё раз.',
    offline: 'Нет связи. Проверь интернет и попробуй ещё раз.',
  },
};
