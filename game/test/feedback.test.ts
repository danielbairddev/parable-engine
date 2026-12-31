import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { save } from '../tools/feedback';

const report = (o: object = {}) => ({ kind: 'problem', note: 'The door sticks\nIt never opens.', facts: '- Place: hall', log: '12:00  info A thing', screenshot: 'data:image/png;base64,iVBORw0KGgo=', moment: { v: 2 }, details: { errors: [] }, ...o });
test('a report gets its own folder with everything in it, and a line in the list', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'feedback-')) + '/', now = new Date(2026, 0, 2, 3, 4, 5);
  try {
    const a = await save(report(), dir, now), b = await save(report({ screenshot: null }), dir, now), c = await save(report({ kind: '../../x', note: '../../../etc/passwd' }), dir, now);
    expect(a).toBe('2026-01-02-030405-problem-the-door-sticks'); expect(b).toBe(`${a}-2`); expect(c).toBe('2026-01-02-030405-problem-etc-passwd');
    expect((await readdir(dir + a)).sort()).toEqual(['details.json', 'moment.json', 'report.md', 'screenshot.png']); expect(await readdir(dir + b)).not.toContain('screenshot.png');
    expect(await readFile(`${dir}${a}/report.md`, 'utf8')).toContain('It never opens.'); expect((await readFile(`${dir}list.md`, 'utf8')).trim().split('\n')).toHaveLength(3);
    await expect(save(report({ note: '  ' }), dir, now)).rejects.toThrow();
  } finally { await rm(dir, { recursive: true }); }
});
