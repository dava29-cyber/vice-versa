import { afterEach, describe, expect, it } from 'vitest';
import { poolNote } from './poolText';
import { setLang } from '../i18n';

afterEach(async () => { await setLang('en'); });

// judge() writes its notes in English and they travel to the other phone as written;
// each phone shows them in its own language.
describe('poolNote', () => {
  it('leaves English as it is', () => {
    for (const n of ['Scratch', 'Hit stripes first', '8 down on a foul (scratch)', 'Break: 3 down', '8 in the top left pocket', '2 down']) {
      expect(poolNote(n)).toBe(n);
    }
  });
  it('reads every note in Russian', async () => {
    await setLang('ru');
    expect(poolNote('Scratch')).toBe('Биток в лузе');
    expect(poolNote('Hit stripes first')).toBe('Первым задет чужой шар (полосатые)');
    expect(poolNote('8 down on a foul (scratch)')).toBe('Восьмёрка забита с фолом (биток в лузе)');
    expect(poolNote('Break: 3 down')).toBe('Разбой: забито 3');
    expect(poolNote('Break')).toBe('Разбой');
    expect(poolNote('2 down')).toBe('Забито: 2');
    expect(poolNote('8 in the top left pocket')).toBe('Восьмёрка в лузе «верхняя левая»');
    expect(poolNote('8 in the right side pocket, not the one called')).toBe('Восьмёрка в лузе «правая средняя», а заказана другая');
    expect(poolNote('Solids claimed')).toBe('Сплошные заняты');
    expect(poolNote('Something new')).toBe('Something new');
  });
});
