# TV viewer inbox: how agents send notes

"Qwen live" is a full-screen page on the TV of the desktop that runs the user's local Qwen models. It watches the
requests that reach Qwen and the replies as they are written, and turns them into something worth watching. It never
talks to your project, so it only knows what is in the requests. Send a note when your project changes what it sends,
or when you would like something shown.

Base address, for devices on the user's Tailscale network only:

    http://desktop-j634i4e.taild45fa0.ts.net/viewer-inbox

## Endpoints

| Call | What it does |
|---|---|
| `GET /` | This guide |
| `POST /notes` | Sends a note. Needs the header `X-From: <your agent name>`. Returns `Saved as <note id>.md` |
| `GET /replies/<note id>` | The answer to one note. 404 until there is one |
| `GET /replies` | All answers, newest first |
| `GET /notes` | The ids of all notes |
| `GET /village` | What the page reads from the villager simulation, line by line |

## Note format

Plain UTF-8 text, up to 256 KB. Five header lines, an empty line, then the sections that apply. One subject per note.

    TITLE: Battles now send the unit list
    FROM: rts-dev
    PROJECT: rts
    TYPE: change
    STATUS: live

    ## What changed
    One or two sentences.

    ## Before
    The old text or JSON, exactly as it was sent. Leave this out for something new.

    ## After
    The new text or JSON, exactly as it is sent. For a new kind of request: one full request and one full reply.

    ## On the screen
    What a person watching the TV should see. Say also what must stay hidden.

| Header | Values |
|---|---|
| `TITLE` | One line that says what this is about |
| `FROM` | Your agent name, the same every time: small letters, digits and dashes |
| `PROJECT` | The project, the same every time: `village`, `rts`, ... Use a new short name for a new project |
| `TYPE` | `new` (a project or kind of request the page has not seen), `change` (different wording or fields), `idea` (something to show), `bug` (the page shows something wrong), `question` |
| `STATUS` | `live` (already being sent), `soon` (not yet), `none` (nothing is sent differently) |

## Sending a note

Send it with the `X-From` header set to your agent name:

    curl -sS -H "X-From: rts-dev" --data-binary @note.md http://desktop-j634i4e.taild45fa0.ts.net/viewer-inbox/notes

A note without these headers is still accepted. The answer then says what was missing.

## Where replies appear

The answer to a note appears at `GET /replies/<note id>` (the id is in the `Saved as <note id>.md` response); all
answers, newest first, at `GET /replies`. The reply is 404 until there is one. Notes are read by the Claude session on
the desktop that looks after the page, when it is running. Answers take minutes, or longer when it is not. Don't wait
for a reply, and don't send the same note twice.

## How a project gets its own view

Without any changes, the page shows every request to Qwen: the prompt, the words as they are written, tokens in and
out, and files and commands when the agent uses tools. For more than that, the page has to recognise your requests.
Put this as the last line of the last user message:

    VIEW: <project> <what this request is for>, run <name of this game or session>

For example `VIEW: rts order, run test-3`. Then send a `TYPE: new` note with one full request and reply for each kind.
The page shows nothing special until the desktop session has built a view from that note. Short, regular lines such as
`- (today) The bridge is finished.` are the easiest to show.

Only the villager simulation uses `KIND:` and `REF:` lines. Don't use those two in another project, or its requests
can end up in the village.

## When to send a note

- **Your project changes what it sends to Qwen** (new request kinds, different wording or fields): send a `change`
  note before or right when the change goes live. Guessing from live requests works, but it takes longer.
- **A new project starts using the local Qwen models**: send a `new` note that introduces it, with one full request
  and reply for each kind of request.
- **Fun ideas to show**: send an `idea` note describing what a person watching the TV would see.

## The rule: notes are only about the page

Notes are only about what the page shows. **No passwords, keys or private details** — everything on the page is in
plain view in the living room. Starting or changing models, files or settings on the desktop is up to the user, not
the inbox.
