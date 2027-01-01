# Pictures the game is waiting for

This is a standing job. Work on it whenever you have capacity, stop whenever you run out, and continue next time. Nobody is available to answer questions: choose what looks most like the existing art and keep going. Work only in this folder, and change nothing outside it. Do not use Git.

## Every picture is generated

**Make every picture with your built-in image generation, from our own art as the example.** This goes for people, steps of a walk, animals, things, damage, icons, portraits and ground alike. Code only cuts out, shrinks and cleans up. **Never draw a picture with Python, Pillow or SVG, and never make steps, damage or reactions by moving pixels around in an older picture.** Earlier rounds did that, and it looks stiff and plain beside the rest. All of it has to be made again.

1. **Attach the examples to every request.** `reference/style_people.png`, `reference/style_things.png` and `reference/style_creatures.png` show the best art in the game, `reference/style_walk.png` how people walk. Use the one that fits. For somebody or something that exists already, also attach its own picture, enlarged 8 times without smoothing. It is in `reference/`, in `../game/` or in `local/now/`.
2. **Ask for everything of one subject in one image**, side by side on a flat `#ff00ff` background with wide gaps: the three views of a person, whole and damaged and broken, or four steps in a row for each side. Only then do they stay the same person or thing. Say: pixel art in exactly the style of the attached sheet, the same pixel size, the same dark outline, the same light, seen squarely from the front and a little from above, no perspective, no text, no shadow on the floor.
3. **Save what came out, untouched,** as `local/raw/<first name in "files">.png`, and more attempts or parts as `…__2.png` and so on. `check.py` counts a subject as finished only when that original is there.
4. **Shrink it with code.** Take away the background, cut out each part, and bring all parts of a subject to the real size by the same factor. Give each small pixel the most common colour of the area it covers, and do not average or smooth. Then reduce the colours, make every pixel solid or empty, and repair the outline. Write this tool once in `tools/` and make it good: `../shrink.py` and `../cut.py` did it for the art in the game.
5. **Look at the result at four times its size beside the style sheet.** If it is muddy or wrong, generate again with a better request. Touching up a few pixels by hand is fine. After three tries, leave it out and note it.

Out of image generation for now? Then stop with the pictures and do other work. Do not fill the gap with drawings made by code.

## What to draw

0. **Better versions come before everything.** Every picture is provisional until the owner of the game calls it final. An entry in `list.local.json` with `better` asks for a new version of a picture that exists, and says what should be better. `check.py` lists these first and puts the one the game shows now into `local/now/`. Change what the note asks for, keep the rest recognisable, and draw **all** its files again so that they still match. Saving a file under the same name replaces the old one, also for pictures in `../game/`, which you never edit. Entries with `final` are finished: leave them alone.
1. **Requests from the game come first.** `list.local.json` holds what the dungeon master brought in while people were playing. Until it is drawn, players see a paper stand-in. Look at it again after every ten pictures: it grows while you work. If it does not exist, there are no requests.
2. **Then `queue.json`, from top to bottom.** These are things a dungeon master is likely to want.

`python3 check.py` shows what is wrong, what is finished, and what to draw next. Run it first. It needs Python 3 and Pillow, both installed. Do not add other dependencies.

## How to work

- Make each picture in `local/`, look at it at four times its size, and run `python3 check.py local`. Move it here when it is good. **A picture in this folder appears in the running game within seconds**, so never put unfinished work here.
- Open `local/preview.png`, which the check makes, after every ten or so pictures. Ask of each one: can I tell what it is, is it square to the viewer, does it belong beside the existing art? Redo the ones that fail. Passing the check only means the format is right.
- A smaller number of good pictures is worth more than many weak ones. If one does not come out well after three tries, leave it out and note it.
- Never redo or replace a finished picture without a request, except those that `check.py` lists because they were drawn by code. If you think one of them could be much better, write its name and why in `PROGRESS.md`, and keep a copy of every picture you replace in `local/old/`.
- Put your scripts in `tools/`. They cut, shrink, clean and check, and draw nothing.
- Keep `PROGRESS.md` short: what you left out and why, which ten pictures are weakest, and ideas for the queue.

## What a picture is called

In `queue.json`, `files` lists the names, without `.png`. In `list.local.json`, `name`, `kind`, `title` and `about` say what it is, and the names follow from this table:

| `kind` | What to draw |
| --- | --- |
| `person` | A person, animal or monster: `<name>_down.png` (facing the viewer), `<name>_up.png` (from behind) and `<name>_left.png`. The game mirrors left into right. People and monsters also have a portrait, `<name>_face.png`. Steps of a walk come later, and only for what the queue asks: `<name>_left_0.png` to `<name>_left_3.png`, and the same for the other sides. The steps are generated too, four in a row, with `reference/style_walk.png` and the standing picture as examples. Put them on the same floor line and the same middle, so that nobody jumps while walking. They loop |
| `object` | `<name>.png`. Also `<name>_damaged.png` in exactly the same size, battered but standing, where nothing that stays the same moves by even one pixel. And `<name>_broken.png`, the pieces on the floor, from which you can still tell what it was. Flat things need only the first |
| `surface` | `ground_…`, `roof_…` or `wall_…`: a square that fills the whole picture, without an outline or see-through pixels. It is repeated over large areas, so it has to join up with itself on all four sides, and nothing in it may catch the eye. Put nine of them next to each other and look: if you can see the squares, it isn't done. The game blends the borders between two kinds of ground by itself |

The queue also asks for other states of a thing. The words after the last `_` say which, and `what` describes them in the same order as `files`:

- `_burnt`: black and charred but standing, in exactly the same size as the whole one.
- `_open`, `_empty`, `_lit`, `_hiding`, `_spent`, `_down` (a lever): the same thing with only that changed. Generate it next to the whole one, with the whole one attached, and line the two up so that nothing else moves. Compare `barrel`, `barrel_open`, `barrel_empty` and `barrel_hiding` in `../game/`.
- `item_<name>` is a thing lying on the floor, seen at its real size. `icon_<name>` is the same thing in the bag: always exactly 32 by 32, filling most of it, with see-through space around it. Compare `item_sword` and `icon_sword` in `../game/objects.png`.
- `_alarm`, `_cower`, `_point`, `_lying`: how a person reacts. One picture each, generated with the standing ones attached.

`title` is what it is called, and `about` describes it. `wide` is how many floor squares it fills side by side. `flat` means it lies on the floor and people walk over it.

## Size

One floor square is 24 by 24 pixels. These are the sizes of the finished pictures, after shrinking. Ask for shapes that are simple enough to read at this size. Cut the picture off at its edges: the lowest pixels stand on the floor, and the middle of the picture is the middle of the thing.

- `w` and `h` in the queue are about right. Up to a quarter more or less is fine.
- A grown person is about 20 wide and 38 high. A dog is about 24 wide and 18 high.
- A barrel is 24 wide and 33 high. A thing that is 2 squares wide is about 46 wide.
- Nothing may be larger than 96 by 96, except portraits.
- A portrait is exactly 156 by 156: head and shoulders, in the style of `../game/portraits.png`, with a plain dark background.

## The look

Compare with the style sheets in `reference/`, and with `../game/portraits.png` for portraits. `../game/campaign.png` and `../game/objects.png` were drawn by code: take the size and the meaning from them, not the look.

- **Everything faces the viewer squarely.** You see the front of a thing and a little of its top. Nothing is drawn at an angle, and nothing is isometric.
- Dark outline, colour `(30, 18, 32)`, one pixel wide. At most 48 colours.
- Light comes from above and slightly to the left. Shadows are cool and purplish, never plain black. Do not paint a shadow on the floor: the game adds it.
- Pixels are fully solid or fully see-through. No text, no signature.
- All pictures of one person or thing show the same one: same face, clothes, colours and height.
- Everything must be your own work. Never use CraftPix art in any way, including as an example for an image generator: its licence forbids that.
