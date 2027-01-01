import { Game } from '../../src/game'
import { taproom } from '../../host/taproom'
import atlas from '../../../art/game/atlas.json'
import { sprites } from '../../src/art'

export const locations = ['The Copper Bell', 'Harvest Market', 'The Undercroft', 'Damage studies', 'The Orchard', 'The Village Green', 'The Toll Gate']
const hearth = [1, .58, .26]
const skylight = [.44, .58, .83]

export function stage(index) {
  const orchard = index === 4
  const village = index === 5
  const gate = index === 6
  const outdoor = index === 1 || orchard || village || gate
  const cellar = index === 2
  const width = 26, height = 19
  const game = new Game(g => {
    const story = taproom(g)
    const map = story.map
    const rooms = [], floors = [], edges = {}, tiles = {}
    const floor = (x,y) => {
      if (outdoor) {
        if (!orchard && (x === 12 || x === 13 || y === 10 || y === 11)) return 'floor_cobble'
        if (sprites.ground_grass) return 'grassPatch' + (x % 4 + 4 * (y % 4))
        return 'grass:floor'
      }
      if (cellar) return (x + 3*y) % 5 ? 'floor_cracked' : 'floor'
      if (index === 3) return 'floor_pale'
      if (x > 18) return 'floor_straw'
      return y < 7 ? 'floor_cobble' : 'floor'
    }
    for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
      const inside = x>0 && x<width-1 && y>=3 && y<height-1
      rooms.push(inside ? 'bar' : null)
      const surface = floor(x,y)
      floors.push(inside ? (sprites[surface] || atlas.tiles[surface] || surface==='grass:floor' ? surface : 'floor') : '')
      if (!inside) tiles[x+','+y] = {wall:true}
      if (inside && !outdoor && y===3) edges['h:'+x+',3'] = {kind:'wall'}
    }
    Object.assign(map, {w:width,h:height,rooms,floors,bright:cellar?[]:['bar'],
      board:{width,height,tiles,edges,light:'bright'}})
    const put = (sprite,x,y,extra={}) => {
      if (sprites[sprite]) map.props.push({sprite,x,y,key:sprite+'@'+map.props.length,...extra})
    }
    const group = entries => entries.forEach(([key,x,y]) => put(key,x,y))
    const lamp = (x,y,radius,color=hearth,steady=false) => {
      map.lights.push({x,y,radius,color,steady,...(steady?{}:{flame:[x,y-.62]})})
    }
    const folk = []
    const guest = (sprite,x,y,dir='down',pace=0) => folk.push({sprite,x,y,dir,pace})
    const party = outdoor ? [[10,12.6],[12.2,13.4],[13.9,12.4],[15.3,11.4]] : [[10.1,10.6],[11.6,11.7],[13,10.4],[14.6,11.6]]
    if (!outdoor && index!==3) {
      for (const x of [3.5,8.5,13.5,18.5,23]) {
        put('torch',x,3.1,{wall:true})
        lamp(x,3.1,5)
      }
      for (const x of [2,24]) for (const y of [9,16]) {
        put('brazier',x,y)
        lamp(x,y,5)
      }
    }

    if (index === 0) {
      for (const x of [6,16,21]) put('window',x,3.05,{wall:true})
      for (const x of [11,12]) put('banner',x,3.05,{wall:true})
      for (const x of [4,10,16,21]) lamp(x,11,8,[.48,.34,.24],true)
      group([['kegs',2.5,5],['barrel',4,5],['shelf_junk',6,5],['bottles',7.8,5],
        ['shelf_junk',10.5,5],['shelf_junk',13,5],['barrel_side',15,5],
        ['barrel_small',16.6,5],['keg_copper',18,5],['sacks',20,5],['crate',21.5,5],['kegs',23.5,5]])
      for (let i=0;i<11;i++) put(i===0?'counter_0':i===10?'counter_2':'counter_1',5.5+i,7)
      for (const x of [6,8,10.5,13,15]) put('stool',x,7.8)
      group([['bottles',6,6.5],['item_mug',8,6.4],['item_mug',9,6.5],['bottle_blue',12,6.6],
        ['item_cheese',14,6.5],['table_bare',21,7.6],['barrel',23,7.4],['hatch_open',19,6]])
      for (const [x,y] of [[5,10.8],[18,11],[8,15.2],[15,15.2],[21.5,15]]) {
        put('rug',x,y+.4,{flat:true})
        put('bench',x,y-.95)
        put(x===8?'table_bare':'table_plates',x,y)
        put('stool',x-1.4,y+.2)
        put('stool',x+1.4,y+.2)
        put('bench',x,y+.83)
      }
      group([['crates',2,14],['barrel_side',3,15],['sack',2,16],['barrel',4,16],
        ['wood_pile',23,11],['pot',22,11],['bucket_water',22,12],['chair',11.2,15]])
      guest('worker_a',7,5.8,'left',6)
      guest('worker_b',16,8.6,'down',4.1)
      guest('farmer',3.5,10,'right')
      guest('pedlar',19.3,10,'down')
      guest('carter',6.2,14.6,'right')
      guest('warden',13.5,7.9,'up')
      guest('worker_c',20.7,9.1,'down',3.6)
    } else if (gate) {
      for (const x of [3,13,23]) for (const y of [6,15]) lamp(x,y,11,[.42,.44,.5],true)
      group([['pine_tree',2.6,6.2],['pine_tree',23.5,6.2],['stone_door',13,5.7],
        ['standing_stone',10.7,5.6],['standing_stone',15.3,5.6],
        ['brazier',11.5,6.3],['brazier',14.5,6.3],['notice_board',6,8.8],
        ['bell',8,8.8],['sheep',4,9.7],['bush',2.3,9.1],['sheep_damaged',6.1,12.9],
        ['sheep_broken',4.2,13.1],['horse_trough',3.7,15.3],['bush',2.1,15.5],
        ['mossy_rock',7.1,16.7],['fallen_wall_broken',9.4,16.4],
        ['birch_tree',23.3,16.5],['mossy_rock',21.3,16.5],['stone_door_damaged',17.5,15.6],
        ['stone_door_broken',19.7,15.5],['standing_stone_broken',16.5,17.3],
        ['table_papers',20.6,8.4],['chair',21.9,8.5],['tent',17.5,8.4],
        ['campfire',23.4,9.1],['bucket_water',19.7,9.5],['goat',22.2,12.9]])
      for (const x of [4.6,6.6,8.6,17.4,19.4,21.4]) {
        put(x===8.6||x===17.4?'fallen_wall_damaged':'fallen_wall',x,5)
      }
      for (const x of [11.5,14.5]) lamp(x,6,5)
      lamp(23.4,9,5)
      guest('stone_troll',14.6,9,'left')
      guest('worker_c',6.4,11.4,'left',12)
      guest('worker_c',12.3,12.9,'up',3.9)
      guest('warden',10,7.8,'right')
      guest('farmer',7.7,13.7,'left')
    } else if (village) {
      for (const x of [4,13,22]) for (const y of [6,14]) lamp(x,y,12,[.57,.58,.55],true)
      const span = (sprites.brick_wall?.size[0] ?? 32) / atlas.tile
      for (const side of [-1,1]) for (let i=0;i<8;i++) {
        put(i===3?'brick_wall_damaged':'brick_wall',13+side*(1+span*(i+.5)),4.4)
      }
      group([['pine_tree',2.5,6],['oak_tree',23,6],['birch_tree',10,5.5],
        ['notice_board',5.7,6.7],['bell',8,6.7],['bush',4.2,6.5],['grindstone',17.5,6.4],
        ['crates',21.3,6.5],['barrel',19.8,6.4],['wood_pile',22.8,7.3],
        ['horse_trough',6,9],['bucket_water',7.5,9],['goat',4.5,9.5],
        ['fire_basket',15.3,6.8],['fire_basket_damaged',19.7,8.6],['crate',22,9],
        ['notice_board_burnt',3.3,14.8],['brick_wall_broken',5.5,14.5],
        ['fire_basket_broken',7.7,14.6],['grindstone_damaged',4.7,16.6],
        ['horse_trough_damaged',9.7,16],['goat_broken',7.1,16.7],
        ['apple_tree',16.1,15.8],['standing_stone',19.1,14.7],['standing_stone_damaged',21.1,14.7],
        ['standing_stone_broken',23.3,14.7],['mossy_rock',18.4,16.2],['bush',21.8,16.5],
        ['notice_board_damaged',2.4,17.3],['horse_trough_broken',10,13.8],
        ['grindstone_broken',9.8,17.3],['goat_damaged',16,17.5],['notice_board_broken',14.7,15.6]])
      guest('worker_a',7.8,10.9,'left',10.2)
      guest('worker_b',14.6,12.8,'left',6.1)
      guest('farmer',9.7,8.6,'left')
      guest('warden',13.7,6,'down')
      guest('carter',17.2,8.3,'left')
      guest('pedlar',5.3,13.3,'down')
    } else if (orchard) {
      for (const x of [4,13,22]) for (const y of [5,14]) lamp(x,y,12,[.54,.6,.56],true)
      const rows = ['oak_tree','pine_tree','birch_tree','apple_tree','bush','mossy_rock']
      for (const [i,name] of rows.entries()) {
        for (const [j,state] of ['', '_damaged', '_broken'].entries()) {
          const x = 3.1 + i*3.95, y = 6.5+j*5
          put(name+state,x,y)
        }
      }
      for (const [i,state] of ['', '_damaged', '_broken'].entries()) {
        put('dirt'+state,12.7+i*2.2,9.1,{flat:true})
      }
      guest('worker_b',3.5,8.6,'left',7)
      guest('worker_a',15.5,13.5,'left',7)
      guest('farmer',21,7,'left')
    } else if (outdoor) {
      group([['barn',5,6.5],['wood_pile',2.7,7.5],['barrel',7.1,7.4],['scarecrow',9,6],
        ['stall',15.5,6.5],['stall',19,6.5],['stall_damaged',22.5,6.5],['bell',11,6],
        ['sacks',16.5,8],['crate',21,8],['crates_open',23.5,8.5],['well',6,10],
        ['bucket_water',7.4,10],['tent',4,14],['tent',7.6,14.5],['tent_damaged',3,17],
        ['campfire',9.5,15.6],['wood_pile',10.9,15.6],['barrel_side',6,16],['sacks',5,16.5],
        ['scarecrow_damaged',16,16],['scarecrow',19,16],['scarecrow_broken',22,16],
        ['table_plates',17,13.6],['sack',19,13.4],['stall_broken',22,13.4]])
      for (const x of [3,6,9,16,19,22]) put('dirt',x,8.7,{flat:true})
      for (const x of [4,13,22]) for (const y of [6,14]) lamp(x,y,12,[.51,.56,.52],true)
      lamp(9.5,15.5,4)
      guest('worker_a',8,10.8,'left',10)
      guest('worker_b',12.4,4.6,'down',4.4)
      guest('pedlar',15.7,8,'down')
      guest('farmer',8,6.4,'left')
      guest('carter',8,16.8,'right')
      guest('warden',21,10,'left')
    } else if (cellar) {
      for (const x of [2.5,5,7,9,15,17,19,22,23.5]) {
        put(x<10?'barrel':'crates',x,5)
        put('cobweb',x,3.2,{wall:true})
      }
      group([['stairs_collapsed',12,4.6],['chains',2.8,6.7],['barrel_end',5,6.7],
        ['crate_open',7,7],['keg_copper',10,7],['brazier',12,7.6],['rubble_big',14,6.5],
        ['shelf_junk',21,7],['table_lab',17.5,7],['web',18,9],['web',20,11],
        ['sacks',4,10],['barrel_hiding',5.6,10],['barrel_side',7.4,10],['brazier',8,12],
        ['brazier',17,12],['table_broken',22,12.4],['web',21,14],['chest_open',22,15],
        ['crates_burnt',19,15],['barrel_burnt',18,16],['ash_heap',15,16],
        ['weapon_rack',5,15],['chains',6,16],['crate_damaged',8,15],['pot_open',11.5,16.5]])
      for (const [x,y] of [[8,12],[17,12],[12,7]]) lamp(x,y,6)
      for (const x of [5,13,21]) lamp(x,11,9,skylight,true)
      guest('giant_rat',7,8.5,'right')
      guest('fire_spider',19,10,'left')
      guest('giant_centipede',18.2,12.7,'up')
      guest('giant_rat',10,14,'up')
    } else {
      // Each column shows intact, damaged, then broken at the same scale.
      const names = ['barrel','crate','stall','bell','tent','campfire','hatch_open','scarecrow','table','chair']
      for (const [i,name] of names.entries()) {
        const x = 3.3+(i%5)*4.85, y = 5+Math.floor(i/5)*7.6
        for (const [j,state] of ['', '_damaged', '_broken'].entries()) put(name+state,x,y+j*2.3)
      }
      for (const x of [4,13,22]) for (const y of [6,14]) lamp(x,y,11,[.55,.55,.55],true)
    }
    story.begin = () => {
      g.move(party.map(([x,y])=>({x,y})), 'right')
      g.party.forEach((hero,i)=>{ hero.gone = index>=3; hero.dir = ['left','down','up','right'][i] })
      for (const [i,person] of folk.entries()) {
        const {sprite,x,y,dir,pace} = person
        g.world.npcs.push({id:'guest'+i,name:sprite,sprite,x,y,dir,walked:0,moving:!!pace,pace,home:{x,y},path:[]})
      }
    }
    return story
  },123)
  game.flags.everything = true
  return game
}
