// Strings are authored code for the guest. The host never interprets them.
export const examples={
  innkeeper:`function next(me) {
  if (me.reason === 'noticed') {
    if (me.notice.kind !== 'party') return null
    return [face({x:me.notice.x,y:me.notice.y}), emote('wave'), say('The kettle is still hot.')]
  }
  if (me.reason === 'failed') return wait(60)
  if (me.hour >= 22 || me.hour < 6) return [walk(me.home), wait(600)]
  const stops = ['bar','window','table','hearth','table']
  const n = me.memory.n ?? 0
  me.memory.n = (n + 1) % stops.length
  const place = stops[n]
  return [walk(place,'stroll'), face(place), use(place,150),
    emote(n === 3 ? 'sigh' : 'nod'), wait(120)]
}`,
  brewer:`function next(me) {
  if (me.reason === 'noticed') return null
  if (me.reason === 'failed') { me.memory.loaded = false; return wait(90) }
  if (me.hour >= 20 || me.hour < 6) return [walk(me.home), wait(600)]
  if (me.memory.loaded) {
    me.memory.loaded = false
    return [walk('warehouse','stroll'), use('warehouse',100), emote('sigh'), wait(60)]
  }
  me.memory.loaded = true
  return [walk('brewery'), face('brewery'), use('brewery',140), emote('nod'), wait(30)]
}`,
  guard:`function next(me) {
  if (me.reason === 'noticed') {
    if (me.notice.kind !== 'noise' && me.notice.kind !== 'fight') return null
    return [face({x:me.notice.x,y:me.notice.y}),emote('startle'),wait(4)]
  }
  if (me.reason === 'failed') return [emote('shrug'),wait(100)]
  if (me.hour >= 22 || me.hour < 6) return [walk(me.home),wait(600)]
  const posts = ['gate','wall','tower','wall']
  const i = me.memory.i ?? 0
  me.memory.i = (i+1) % posts.length
  return [walk(posts[i]), face(i === 0 ? 'south' : 'north'), wait(150),
    face(i === 2 ? 'east' : 'west'), wait(150)]
}`,
  gossip:`function next(me) {
  if (me.reason === 'noticed') return null
  if (me.reason === 'failed') return [emote('shrug'),wait(60)]
  if (me.hour < 8 || me.hour >= 20) return [walk(me.home),wait(600)]
  const friend = me.people.find(p => p.kind === 'gossip' && p.id !== me.id)
  const outing = (me.memory.outing ?? 0) + 1
  me.memory.outing = outing
  const actions = [walk(outing % 2 ? 'well' : 'bench','stroll'),wait(90)]
  if (friend) {
    actions.push(face(friend.id),emote(outing % 3 ? 'nod' : 'laugh'))
    if (me.memory.day !== me.day) {
      me.memory.day = me.day
      actions.push(say('Have you heard about the bells?'))
    }
  } else actions.push(face('market'),emote('sigh'))
  return [...actions, wait(240)]
}`,
  child:`function next(me) {
  if (me.reason === 'noticed') {
    if (me.notice.kind === 'party') return [emote('wave'),say('Race you to the bridge!')]
    return null
  }
  if (me.reason === 'failed') return [emote('shrug'), wait(30)]
  if (me.hour < 7 || me.hour >= 19) return [walk(me.home),wait(600)]
  const n = me.memory.hop ?? 0
  me.memory.hop = (n + 1) % 3
  const track = ['tree','bridge','fountain']
  return [walk(track[n],'run'), emote('laugh'), face(track[(n+1)%3]),
    wait(90), walk('bench'),wait(140)]
}`,
  cat:`function next(me) {
  if (me.reason === 'noticed') return me.notice.kind === 'noise' ? emote('startle') : null
  if (me.reason === 'failed') return [emote('yawn'), wait(120)]
  if (me.hour < 5 || me.hour >= 21) return [walk(me.home),wait(600)]
  const naps = ['window','hearth','bench','tree']
  const spot = naps[Math.floor(Math.random() * naps.length)]
  return [walk(spot,'stroll'), face('south'), emote('yawn'), wait(500),
    face('east'), wait(60)]
}`,
  seller:`function next(me) {
  if (me.reason === 'noticed') {
    return me.notice.kind === 'party' ? [emote('wave'),say('A pear for the road?')] : null
  }
  if (me.reason === 'failed') return wait(60)
  if (me.hour < 7 || me.hour >= 18) return [walk(me.home),wait(600)]
  const plan = [walk('market'),use('market',200)]
  if (me.memory.pitch !== me.day * 24 + me.hour && me.hour % 3 === 1) {
    me.memory.pitch = me.day * 24 + me.hour
    plan.push(say(me.hour < 12 ? 'Crisp apples, picked at dawn!' : 'Pears as sweet as honey!'))
  }
  return [...plan,face('south'),emote('point'),wait(90),walk('cart'),use('cart',180)]
}`,
  drunk:`function next(me) {
  if (me.reason === 'noticed') return me.notice.kind === 'party' ? emote('wave') : null
  if (me.reason === 'failed') return [emote('sigh'), wait(120)]
  if (me.hour >= 1 && me.hour < 11) {
    if (me.memory.late) {
      me.memory.late = false
      return [emote('yawn'),say('Just resting my eyes.'), walk(me.home,'stroll'),wait(600)]
    }
    return [walk(me.home),wait(600)]
  }
  if (me.hour < 18 && me.hour >= 11)
    return [walk('bench','stroll'),wait(420),walk('well'),face('north'),wait(300)]
  me.memory.late = true
  return [walk('bar','stroll'),use('bar',390),emote('laugh'),
    walk('hearth','stroll'),emote('shrug'),wait(400)]
}`
} as const
export type Example=keyof typeof examples
