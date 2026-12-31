import type { Npc } from '../talk'

// Public fixture for the dialogue tests. The private campaign uses the same interface.
export const glowkindle: Npc = {
  id: 'glowkindle', name: 'Mica',
  story: { job: 'open', pay: 25, asked: [], tried: {} },
  prompt: 'Play Mica, a lamp maker hiring an escort to relight the signal tower. The game owns the outcomes and payment.',
  facts: s => 'Pay: ' + s.pay + ' gold each. Job: ' + s.job + '. ' +
    (s.tried.read_him ? 'Mica ordered the replacement lens too late.' : ''),
  greeting: 'Have you seen the light above the bridge? Neither have I. I need a hand.',
  goals: {
    raise_pay: {
      dc: 13, closed: s => s.job === 'accepted', apply: s => { s.pay = 35 },
      win: 'Thirty-five apiece, then.', lose: 'The guild purse is almost empty.',
      told: ok => ok ? 'The fee is now 35 each.' : 'Keep the original fee.'
    },
    read_him: {
      dc: 12, win: 'I ordered the replacement lens too late.', lose: 'I keep looking up at that tower.',
      told: ok => ok ? 'Mica ordered the replacement lens too late.' : 'Mica glances away.'
    }
  },
  options: [
    { id: 'problem', text: 'What happened?', reply: 'The signal lamp went out. A boat with no light to steer by could hit the rocks.' },
    { id: 'terms', text: 'What can you offer?', reply: s => s.pay + ' gold each to escort me up the hill.' },
    { id: 'haggle', text: 'Can the guild spare more?', needs: 'terms', check: { goal: 'raise_pay', skill: 'persuasion' } },
    { id: 'insight', text: 'What worries you?', needs: 'problem', check: { goal: 'read_him', skill: 'insight' } },
    { id: 'accept', text: 'We’ll escort you.', needs: 'terms', when: s => s.job === 'open', effect: 'accept_job', reply: 'I’ll get my tools.' },
    { id: 'bye', text: 'Farewell.', keep: true, effect: 'end', reply: 'Travel safely.' }
  ]
}
