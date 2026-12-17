// Writes docs/companion/library.md and docs/companion/system-prompt-text.md from the code, so the docs never
// drift from what V is actually given. Run: npx tsx scripts/v-library-doc.mjs   (`--check` fails if they are stale)
import { readFileSync, writeFileSync } from 'node:fs';
import { LIBRARY, TOPICS } from '../api/_lib/v/library.ts';
import { SYSTEM_CORE, PROMPT_VERSION } from '../api/_lib/v/prompt.ts';

const EV = { strong: 'сильные', moderate: 'умеренные', limited: 'ограниченные' };
const lines = [
  '# Библиотека V',
  '',
  '> Сгенерировано из `api/_lib/v/library.ts` командой `npx tsx scripts/v-library-doc.mjs`. Не редактировать вручную.',
  '',
  `${LIBRARY.length} принципов. Каждый написан своими словами по опубликованным работам. У каждого есть источник, идея, применение, ограничения и случаи, когда его применять нельзя. Библиотека целиком входит в кэшируемый системный промпт V.`,
  '',
  'Оценка доказательности (наша): **сильные** — повторённые исследования, мета-анализы или рандомизированные испытания; **умеренные** — несколько согласующихся исследований; **ограниченные** — одно исследование, наблюдения или практическая договорённость.',
  '',
  `Пометка ⚠ — детали ссылки (номер, страницы) записаны по памяти; проверить до включения V. Таких принципов: ${LIBRARY.filter((p) => p.verify).length}.`,
  '',
];
for (const [topic, name] of Object.entries(TOPICS)) {
  const ps = LIBRARY.filter((p) => p.topic === topic);
  if (!ps.length) continue;
  lines.push(`## ${name}`, '');
  for (const p of ps) {
    lines.push(`### ${p.title}${p.verify ? ' ⚠' : ''}`, '', `\`${p.id}\` · доказательность: ${EV[p.evidence] ?? '—'}`, '');
    lines.push(`- **Источник:** ${p.source}`, `- **Идея:** ${p.idea}`, `- **Применение:** ${p.apply}`);
    if (p.limits && p.limits !== '—') lines.push(`- **Ограничения:** ${p.limits}`);
    if (p.avoidWhen && p.avoidWhen !== '—') lines.push(`- **Когда не применять:** ${p.avoidWhen}`);
    lines.push('');
  }
}
const prompt = [
  '# Системный промпт V — полный текст',
  '',
  '> Сгенерировано из `api/_lib/v/prompt.ts` командой `npx tsx scripts/v-library-doc.mjs`. Не редактировать вручную. Пояснения — в `system-prompt.md`.',
  '',
  `Версия: \`${PROMPT_VERSION}\`. Длина: ${SYSTEM_CORE.length} знаков (≈ ${Math.round(SYSTEM_CORE.length / 4)} токенов).`,
  '',
  '````text',
  SYSTEM_CORE,
  '````',
  '',
];
const out = { 'docs/companion/library.md': lines.join('\n'), 'docs/companion/system-prompt-text.md': prompt.join('\n') };
let stale = 0;
for (const [f, text] of Object.entries(out)) {
  if (process.argv.includes('--check')) {
    let cur = ''; try { cur = readFileSync(f, 'utf8'); } catch { /* missing */ }
    if (cur !== text) { console.error('stale: ' + f); stale++; }
  } else writeFileSync(f, text);
}
if (stale) process.exit(1);
console.log(process.argv.includes('--check') ? 'docs up to date' : 'written: ' + Object.keys(out).join(', '));
