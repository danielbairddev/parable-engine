# NPC scripts

Runs small scripts that decide what game residents do while nobody is fighting or talking. The scripts can be written by a
language model, so nothing in them is trusted.

- Every decision runs in a fresh QuickJS context (WebAssembly) inside a worker that can be killed: no network, files, clock,
  page or timers, and limits on memory, instructions, stack, source size and saved memory.
- A script only returns requests from a fixed list: `walk`, `wait`, `face`, `use`, `say`, `emote`, `follow`. Everything is
  checked again outside the sandbox. The game carries requests out by its own rules and may refuse them.
- Three failures in a row switch a resident to a plain built-in routine.

```ts
const runner = new ScriptRunner()                       // in a browser; use src/node.ts for Node
const routines = new Routines(runner, saved)            // `saved` comes from routines.save()
routines.install('tobin', 'tobin:1', source)
if (routines.pending('tobin')) routines.tick(now, view) // the view holds only what Tobin knows
routines.current('tobin')                               // carry this out, then actionDone() or actionFailed()
```

`writingGuide()` tells a model how to write a script, `extractCode()` finds it in the answer, `tryScript()` rehearses it for
several hours in a moment, and `repairRequest()` asks for a fix. `../game/src/life.ts` uses all of them.

`npm run check` runs the type check and every test, including hostile scripts, random input and 50 residents for a day.
