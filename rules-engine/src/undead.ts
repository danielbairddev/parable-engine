// SRD 5.1, monster statistics. Attribution and changes are in ../README.md.
import type {MonsterData} from './monsters'

export const undead:Record<string,MonsterData>={
  ghoul:{name:'Ghoul',type:'undead',cr:1,size:'medium',naturalAC:12,hp:22,xp:200,
    speed:30,darkvision:60,blindsight:0,scores:[13,15,10,7,10,6],
    immune:['poison'],features:['Poisoned Immunity','Charmed Immunity','Ghoul'],unsupported:['Exhaustion immunity'],
    attacks:{bite:{name:'Bite',hit:2,dice:{n:2,sides:6,bonus:2},damage:'piercing'},
      claws:{name:'Claws',hit:4,dice:{n:2,sides:4,bonus:2},damage:'slashing',paralysis:{dc:10,exceptElves:true}}}},
  ghast:{name:'Ghast',type:'undead',cr:2,size:'medium',naturalAC:13,hp:36,xp:450,
    speed:30,darkvision:60,blindsight:0,scores:[16,17,10,11,10,8],
    immune:['poison'],features:['Poisoned Immunity','Charmed Immunity','Stench','Turn Defiance'],unsupported:['Exhaustion immunity'],
    attacks:{bite:{name:'Bite',hit:3,dice:{n:2,sides:8,bonus:3},damage:'piercing'},
      claws:{name:'Claws',hit:5,dice:{n:2,sides:6,bonus:3},damage:'slashing',paralysis:{dc:10}}}},
  skeleton:{name:'Skeleton',type:'undead',cr:0.25,size:'medium',naturalAC:13,hp:13,xp:50,
    speed:30,darkvision:60,blindsight:0,scores:[10,14,15,6,8,5],
    immune:['poison'],vulnerable:['bludgeoning'],features:['Poisoned Immunity'],unsupported:['Exhaustion immunity'],
    attacks:{shortsword:{name:'Shortsword',hit:4,dice:{n:1,sides:6,bonus:2},damage:'piercing'},
      shortbow:{name:'Shortbow',hit:4,dice:{n:1,sides:6,bonus:2},damage:'piercing',range:[80,320]}}},
  warhorse_skeleton:{name:'Warhorse Skeleton',type:'undead',cr:0.5,size:'large',naturalAC:13,hp:22,xp:100,
    speed:60,darkvision:60,blindsight:0,scores:[18,12,15,2,8,5],
    immune:['poison'],vulnerable:['bludgeoning'],features:['Poisoned Immunity'],unsupported:['Exhaustion immunity'],
    attacks:{hooves:{name:'Hooves',hit:6,dice:{n:2,sides:6,bonus:4},damage:'bludgeoning'}}},
  zombie:{name:'Zombie',type:'undead',cr:0.25,size:'medium',naturalAC:8,hp:22,xp:50,
    speed:20,darkvision:60,blindsight:0,scores:[13,6,16,3,6,5],
    immune:['poison'],saves:['wis'],features:['Poisoned Immunity','Undead Fortitude'],
    attacks:{slam:{name:'Slam',hit:3,dice:{n:1,sides:6,bonus:1},damage:'bludgeoning'}}},
  ogre_zombie:{name:'Ogre Zombie',type:'undead',cr:2,size:'large',naturalAC:8,hp:85,xp:450,
    speed:30,darkvision:60,blindsight:0,scores:[19,6,18,3,6,5],
    immune:['poison'],saves:['wis'],features:['Poisoned Immunity','Undead Fortitude'],
    attacks:{morningstar:{name:'Morningstar',hit:6,dice:{n:2,sides:8,bonus:4},damage:'bludgeoning'}}}
}
