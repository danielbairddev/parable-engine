#!/usr/bin/env bash
# Sets everything up and starts it: the game, and the dungeon master on your own model.
#
#   ./setup.sh                 install what is missing, start the game and the DM, open the page
#   ./setup.sh --no-dm         only the game
#   ./setup.sh --check         install what is missing, say what works, and start nothing
#   ./setup.sh --model URL     use the model at this address from now on, such as http://my-desktop:8080
#   ./setup.sh --no-open       do not open the page in a browser
#   ./setup.sh --campaign NAME play the adventure in game/src/campaigns/NAME. Each one keeps its own save
#   ./setup.sh --fresh         play from the very beginning: stops the game and the DM if they are running, and puts
#                              the old save away in game/local/before/. Goes together with --campaign
#
# Run it again whenever you like. It skips what is done, joins a game that is already running, and never deletes a save.
# Ctrl+C stops what it started. Settings, saves and logs stay in game/local/, which Git ignores.
set -u
cd "$(dirname "$0")" || exit 1
root=$PWD; here=$root/game/local; config=$here/dm-config/opencode/opencode.jsonc; web=${PARABLE_WEB:-5199}; port=${PARABLE_PORT:-5200}
dm=1; start=1; show=1; fresh=''; address=''; game=''; stopping=''
usage() { sed -n '2,14s/^# \{0,1\}//p' "$0"; }
while [ $# -gt 0 ]; do case $1 in
  --fresh) fresh=1;; --no-dm) dm='';; --check) start='';; --no-open) show='';; --model) address=${2:-}; [ -n "$address" ] || { echo 'Say where the model is: --model http://my-desktop:8080'; exit 2; }; shift;;
  --campaign) export PARABLE_CAMPAIGN=${2:-}; [ -n "$PARABLE_CAMPAIGN" ] || { echo 'Say which one: --campaign NAME, a folder in game/src/campaigns'; exit 2; }; shift;;
  -h|--help) usage; exit 0;; *) echo "I don't know \"$1\"."; usage; exit 2;; esac; shift; done
say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
note() { printf '  %s\n' "$*"; }
fail() { printf '\n\033[31m%s\033[0m\n' "$*" >&2; exit 1; }

# ---- Node ----
modern() { command -v node >/dev/null && command -v npm >/dev/null && node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>20||a===20&&b>=12?0:1)'; }
say 'Node'
if ! modern; then
  for f in "${NVM_DIR:-$HOME/.nvm}/nvm.sh" /opt/homebrew/opt/nvm/nvm.sh; do if [ -s "$f" ]; then set +u; . "$f"; nvm install 22; set -u; break; fi; done
  modern || { command -v brew >/dev/null && brew install node; }; hash -r
  modern || fail 'Node 20.12 or later is needed. Install it from https://nodejs.org and run this again.'
fi
note "$(node -v)"

# ---- From the beginning ----
here_only() { local p; for p in $(pgrep -f "$1" 2>/dev/null); do lsof -a -p "$p" -d cwd -Fn 2>/dev/null | grep -qxF "n$2" && printf '%s ' "$p"; done; }
running() { here_only 'tools/(dev|dm)\.mjs' "$root/game"; here_only 'opencode.* run .*--agent dungeon-master' "$root"; }
if [ -n "$fresh" ] && [ -n "$start" ]; then
  say 'From the beginning'
  # Check the name first, so that a typing mistake does not end a game.
  wish=${PARABLE_CAMPAIGN:-}; [ -z "$wish" ] || [ "$wish" = campaign ] || [ "$wish" = sample ] || [ -f "game/src/campaigns/$wish/story.ts" ] || fail "There is no campaign \"$wish\"."
  old=$(running)
  if [ -n "$old" ]; then
    note 'Stopping the game and the DM that are running'
    kill -TERM $old 2>/dev/null; n=0
    while [ -n "$(running)" ]; do [ $n -lt 20 ] || fail "They do not stop. Press Ctrl+C where you started them, and run this again."; n=$((n+1)); sleep 1; done
  fi
  case $wish in ''|campaign) if [ -f game/src/campaign/story.ts ]; then wish=campaign; else wish=sample; fi;; esac
  case $wish in campaign) save=campaign agent=agent;; sample) save=sample agent=agent;; *) save=campaign-$wish agent=agent-$wish;; esac
  away=$here/before/$wish-$(date +%Y%m%d-%H%M%S); kept=''
  for f in "$save.json" "$save.json.events" "$agent.json"; do
    [ -e "$here/$f" ] || continue
    mkdir -p "$away" && chmod 700 "$here/before" "$away" && mv "$here/$f" "$away/" || fail "$f could not be put away. Nothing was deleted."; kept=1
  done
  if [ -n "$kept" ]; then note "Your old game is kept in ${away#"$root"/}. To go back, move those files to game/local/"; else note 'There was no old game'; fi
  for p in $(pgrep -x opencode 2>/dev/null); do note "Another OpenCode is running (process $p). If it uses the same model, the DM has to wait for it."; done
fi

# ---- Packages ----
say 'Packages'
# Ready means: everything the lock file names is there, in that version. What only other systems need may be missing.
ready() { [ -L "$1/node_modules" ] || node -e 'const r=f=>JSON.parse(require("fs").readFileSync(process.argv[1]+"/"+f,"utf8")).packages;try{const want=r("package-lock.json"),have=r("node_modules/.package-lock.json");process.exit(Object.entries(want).every(([k,p])=>!k||(have[k]?have[k].version===p.version:p.optional))?0:1)}catch{process.exit(1)}' "$1"; }
for p in rules-engine npc-scripts game; do
  if ready "$p"; then note "$p is ready"; continue; fi
  # Installing clears the folder first, which would pull the floor from under a running game.
  if [ -d "$p/node_modules" ] && curl -fsS --max-time 3 -o /dev/null "http://127.0.0.1:$web/" 2>/dev/null; then fail "$p needs newer packages. Stop the game first, and run this again."; fi
  note "$p: installing"; (cd "$p" && npm ci --no-audit --no-fund --loglevel=error) || fail "The packages of $p could not be installed."
done
if [ -n "$dm" ]; then (cd game && ./node_modules/.bin/opencode --version >/dev/null 2>&1) || (cd game && npm rebuild opencode-ai --loglevel=error && ./node_modules/.bin/opencode --version >/dev/null) || fail 'OpenCode, which runs the DM, does not start. Delete game/node_modules and run this again.'; fi
mkdir -p "$here" && chmod 700 "$here"
wish=${PARABLE_CAMPAIGN:-}
if [ -n "$wish" ] && [ "$wish" != campaign ] && [ "$wish" != sample ]; then
  [ -f "game/src/campaigns/$wish/story.ts" ] || fail "There is no campaign \"$wish\". In game/src/campaigns there is: $(cd game/src/campaigns 2>/dev/null && ls -d -- */ 2>/dev/null | tr -d / | tr '\n' ' ')"
  note "Playing $wish"
elif [ -f game/src/campaign/story.ts ]; then note 'Your campaign is here'; else note 'No campaign in game/src/campaign, which is private and not in Git. You get the sample inn. Copy the folder here to play yours.'; fi

# ---- The model ----
models() { curl -fsS --max-time 8 "$1/models" 2>/dev/null; }
tidy() { local a=${1%/}; case $a in http://*|https://*) ;; *) a=http://$a;; esac; case $a in */v1) ;; *) a=$a/v1;; esac; printf %s "$a"; }
known() { [ -f "$config" ] && node -e 'const t=require("fs").readFileSync(process.argv[1],"utf8");process.stdout.write(t.match(/"baseURL"\s*:\s*"([^"]+)"/)?.[1]??"")' "$config"; }
url=''; own=''
settings() { # address, name of the model
  mkdir -p "$(dirname "$config")"; [ -f "$config" ] && cp "$config" "$config.before" && note 'Your old settings are kept next to the new ones as opencode.jsonc.before'
  node -e '
    const [file,baseURL,id]=process.argv.slice(1), model={id,name:id,tool_call:true,reasoning:true,limit:{context:131072,output:16384},options:{thinking_budget_tokens:1500},variants:{quick:{thinking_budget_tokens:300}}}
    require("fs").writeFileSync(file,JSON.stringify({$schema:"https://opencode.ai/config.json",share:"disabled",autoupdate:false,model:"desktop/"+id,small_model:"desktop/"+id,
      provider:{desktop:{name:"My desktop",npm:"@ai-sdk/openai-compatible",options:{baseURL,apiKey:"none"},models:{[id]:model}}}},null,2)+"\n",{mode:0o600})' "$config" "$1" "$2"
}
if [ -n "$dm" ]; then
  say 'The model'
  if [ -z "$address" ] && [ -f "$config" ]; then url=$(known); [ -n "$url" ] || own=1
  elif [ -z "$address" ] && [ -s "$here/dm-data/opencode/auth.json" ]; then own=1
  elif [ -z "$address" ]; then
    [ -t 0 ] || fail 'Where is the model? Run ./setup.sh --model http://my-desktop:8080'
    note 'Where is your model? Type its address, such as http://my-desktop:8080. It has to speak the OpenAI protocol.'
    note 'Press Enter with nothing typed to log in to a provider instead. That sends the adventure to them.'; printf '  > '; read -r address
    if [ -z "$address" ]; then (cd game && npm run --silent dm:login) || fail 'Logging in did not work.'; own=1; fi
  fi
  if [ -n "$address" ]; then
    url=$(tidy "$address"); while ! list=$(models "$url"); do [ -n "$start" ] || fail 'Nothing answers there. Turn the model on, and check that Tailscale is connected here and there.'; note 'Nothing answers there yet. Turn the model on, and check that Tailscale is connected. I keep trying. Ctrl+C stops.'; sleep 10; done
    name=$(printf %s "$list" | node -e 'let t="";process.stdin.on("data",d=>t+=d).on("end",()=>{try{process.stdout.write(JSON.parse(t).data[0].id)}catch{}})'); [ -n "$name" ] || fail 'Something answers there, but it does not list a model.'
    settings "$url" "$name"; note "Using $name"
  elif [ -n "$own" ]; then note 'Using your own OpenCode settings'
  elif models "$url" >/dev/null; then note 'It answers'
  else note 'It does not answer. Turn it on, and check that Tailscale is connected here and there.'; [ -z "$start" ] || note 'The game starts anyway. The DM joins as soon as the model answers.'; fi
fi
[ -n "$start" ] || { say 'Everything is installed. Start it with ./setup.sh'; exit 0; }

# ---- The game ----
up() { curl -fsS --max-time 3 -o /dev/null "http://127.0.0.1:$web/" 2>/dev/null && (cd game && node tools/table.mjs state seq >/dev/null 2>&1); }
busy() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }
finish() { [ -z "$stopping" ] || return 0; stopping=1; if [ -n "$game" ]; then say 'Saving and stopping the game'; kill -TERM "$game" 2>/dev/null; wait "$game" 2>/dev/null; fi; }
trap finish EXIT; trap 'exit 130' INT; trap 'exit 143' TERM HUP
say 'The game'
if up; then
  now=$(cat "$here/playing" 2>/dev/null); [ -z "$wish" ] || [ "$wish" = "$now" ] || fail "The game is running already, with another adventure (${now:-an older start}). Stop it with Ctrl+C where you started it, and run this again. Its save is kept."
  note 'It is running already'
else
  for p in "$web" "$port"; do busy "$p" && fail "Another program uses port $p. Stop it, or choose others: PARABLE_WEB=5299 PARABLE_PORT=5300 ./setup.sh"; done
  (cd game && exec node tools/dev.mjs) >"$here/game.log" 2>&1 & game=$!
  n=0; until up; do kill -0 "$game" 2>/dev/null && [ $n -lt 60 ] || { tail -20 "$here/game.log"; fail 'The game did not start. The lines above say why.'; }; n=$((n+1)); sleep 1; done; note 'Running. Its messages go to game/local/game.log'
fi
note "Play:          http://127.0.0.1:$web"; note "Watch the DM:  http://127.0.0.1:$web/watch.html"
if [ -n "$show" ]; then if command -v open >/dev/null; then open "http://127.0.0.1:$web"; elif command -v xdg-open >/dev/null; then xdg-open "http://127.0.0.1:$web" >/dev/null 2>&1; fi; fi
stay() { [ -n "$game" ] || exit 0; note 'Ctrl+C stops the game.'; wait "$game"; exit; }
[ -n "$dm" ] || stay

# ---- The dungeon master ----
say 'The dungeon master'
# Two of them would answer everything twice.
for p in $(pgrep -f 'tools/dm\.mjs' 2>/dev/null); do if lsof -a -p "$p" -d cwd -Fn 2>/dev/null | grep -qxF "n$root/game"; then note 'One is at the table already'; stay; fi; done
if [ -n "$url" ] && ! models "$url" >/dev/null; then note 'Waiting for the model. You can play in the meantime.'; until models "$url" >/dev/null; do sleep 10; done; fi
note 'At the table. The first answer takes longest, because the DM reads its manual first. Ctrl+C stops everything this started.'
(cd game && npm run --silent dm); code=$?
[ -n "$stopping" ] || { note "The DM left the table (code $code). Run ./setup.sh in another terminal to bring it back."; stay; }
