<h1 align="center"><img src="docs/logo.svg" alt="Glint" width="300"></h1>

<p align="center">
  A small AI desk companion with an expressive face.<br>
  <b><a href="https://steffhe.github.io/glint/">Open Glint in your browser</a></b> on desktop or mobile. No installation or sign-in is needed, but you can [install it as an app](#glint-as-an-app).
</p>

<p align="center"><img src="docs/screens.png" alt="Glint laughing, its clock, the AI coding keys and a game of chess" width="840"></p>

Glint is inspired by the drones in [Capshots](https://github.com/steffhe/Capshots). It can:

- **Talk with you** in English and Norwegian, with a [real voice](#real-conversation) and a [memory](#memory)
- **[Look at what you show it](#show-glint-something)** through your phone's camera, and answer questions about it
- **Keep an eye on your day:** [calendars](#your-calendars), weather, trains, [reminders and notes](#widgets), and a [morning and an evening brief](#morning-brief)
- **Help you code:** your [builds and pull requests](#your-github), and your [Claude, Codex and Copilot sessions](#ai-coding-sessions)
- **[Speak up](#glint-speaks-up)** when a meeting starts soon, it is time to leave, a build fails or a coding session needs you
- **Be an app on your phone,** with [notifications when it is closed](#glint-as-an-app)
- **Keep you company** with [Spotify](#spotify), [YouTube](#youtube-search), a [keypad](#keys) and a game of [chess](#chess) or [Capshots](#capshots)

The face, clock, timer, keypad, chess, Capshots, reminders, notes, weather and departures work right away. Talking, calendars, GitHub, coding sessions and sharing between devices need [a small Cloudflare Worker of your own](#real-conversation), which is free. Without it, thinking and speaking are only shown on the face. What leaves your device is described under each feature.

## Browser controls

Tap the face to celebrate or wake Glint, or [stroke it](#touch). Drag to guide the eyes, and swipe sideways for [widgets](#widgets). Tap the [star](#the-star) at the bottom to choose one of ten faces, play the demo, try **Chase**, open the [settings](#settings), or switch the microphone or the motion on and off. **Face only** hides the controls and fills the window, and **Full screen** fills the whole screen where the browser supports it. On a phone they are the two icons at the top right. The W and F keys do the same. The number keys 1 to 9 and 0 choose the faces. Tap to reveal the exit button, double-tap or press Escape to return. Motion starts off when your device requests reduced motion.

Turn on **Mic** behind the star (or press V) and talk. Glint listens while you speak, the waves beside its eyes follow your volume, and speech wakes it from sleep. The page only measures loudness. Audio is never recorded and never leaves your device. The microphone starts off and turns off when you hide the tab. With motion off, Glint still switches to listening but the waves stay still.

If no sound at all comes from the microphone for five seconds, Glint says so and names it, here as well as in [Talk](#real-conversation) and with **Hey Glint**. It is often muted, or not the one you speak into. Pick another in the settings. `mic.js` opens the microphone for all three.

### Settings

Tap the star and then **Settings** (or press the comma key) to find everything you can set:

- **Passcode:** type it once here instead of in each view. Glint checks it before saving it. **Remove** makes this device forget it, along with what it opened, and turns off the notifications here. Your reminders, notes and to-dos stay.
- **Connections:** Spotify, your calendars, GitHub, YouTube and AI coding. Each one says how it is doing, with a button if something is missing or wrong. For YouTube, Glint only checks that the Worker has a key, because a real search would use up some of the day's.
- **Alerts and voice:** what Glint tells you by itself, also [when it is closed](#glint-as-an-app), **Hey Glint**, subtitles, reading answers aloud and which microphone to use. The microphones are listed once your browser may use one.
- **Pages and motion:** [your pages](#your-pages), and motion on or off.

Every device has its own settings. `settings.js` shows them, while each part keeps its own.

### Touch

- **Stroke** Glint by rubbing the face back and forth. It closes its eyes and leans into your hand, and soon it has hearts in its eyes.
- **Tap six times quickly**, and it gets dizzy. The star circles its head until it shakes it off.
- **Rest a finger** on the face, and Glint gets curious and looks at it.

A mouse does the same with its button held down. During a conversation, only stroking has an effect, and it goes straight to the hearts.

### Your day

- **In the morning**, between 05:00 and 11:00, Glint is still sleepy the first time it sees you. It yawns and says good morning.
- **When you come back** after three hours or more, it is happy to see you.
- **Late at night**, from 23:00, its eyes get heavy when you leave it alone.
- **When you tick off your last to-do**, it is proud, once a day.

This only uses the clock, on your device. `day.js` decides when.

### The star

One yellow star keeps Glint company, and it always has something to do:

- It stands on the dot of the open page and hops along when you swipe. Tap it for the faces and the switches, and tap it again, tap anywhere else or press Escape to put them away.
- It brings [alerts](#glint-speaks-up): it flies up and the alert stretches out of it. Glint watches it on its way.
- It turns and changes shape while you wait for a search, a view or an answer.
- It bursts into small stars when a timer ends, when you tick off a to-do, and when a build passes or a long coding session is done.
- In night mode it hangs above the sleeping face and blinks slowly.

With the motion off, it simply stands where it belongs.

### Widgets

Swipe left or right on the face to go around a clock, Today, reminders and notes, music, YouTube, keys, GitHub, Glint's memory, chess, and Capshots. The dots below it, where the star shows the open page, and the arrow keys do the same. With a mouse or a touchpad, scroll to swipe up or down. Choosing an expression or starting **Talk** brings the face back.

- **Clock** follows your device's time zone and language, and always shows 24-hour time. Swipe up for a calendar with today marked, and use its arrows to see other months. Below it are [your own events](#your-calendars). Tap a day to list what comes from then on, and press + to [add an event](#new-events).
- **Timer** is above the clock. Swipe down, set the minutes and tap the drop to start or pause it. It empties as time runs out, and then Glint looks surprised and rings. A phone may not ring from a closed page or with the screen off, but it can show [a notification](#glint-as-an-app) instead. If the timer runs out meanwhile, Glint tells you when it ended the next time you open the page. A paused timer waits for you, also after a reload.
- **Today** shows the weather now and hour by hour, your next event and a to-do list. A phone held upright or on its side, and a computer, show the next twelve hours, with how many millimetres of rain or snow to expect. A shorter window shows six. Tap a to-do to tick it off. There is room for three, and the button beside them shows all of them. There you can add several in a row, and the pencil changes or removes one. The list is saved in your browser and [shared with your other devices](#your-devices). Swipe up for departures from your stop in Norway, which you choose by tapping the weather. Swipe down for trains from another station. Tap the stop's name above either list to choose the lines and directions you take, and how many minutes you need to get there. What leaves sooner than that is not shown. Its list shows only trains, so buses that replace them are left out.
- **Reminders and notes** keeps what Glint should remember for you. Press + to add a reminder, which can repeat, or [ask Glint](#real-conversation). Tap the circle when it is done, or the text to change it. Swipe up for your notes. If you close a note with Escape or the phone's back button before saving it, your text is there when you open it again. For ten seconds after you delete a reminder, a note or a to-do, **Undo** brings it back. Both are saved in your browser and [shared with your other devices](#your-devices).
- **Music** controls [Spotify](#spotify), or plays audio files you choose from your device. The files are never uploaded, and you choose them again after a reload. Swipe down for volume, shuffle, repeat and a sleep timer, and swipe up for your lists or files. The up and down arrow keys work too, here and on the clock.
- **YouTube** has [new videos from the channels you follow, the ones you haven't finished, a queue and your saved videos](#youtube). YouTube's own player opens in a plain screen, because [its rules](https://developers.google.com/youtube/terms/required-minimum-functionality) don't allow anything to cover it, and it may show ads. Some owners don't allow their videos outside YouTube, so there is a link to open them there. Music pauses when a video starts.
- **Keys** is a [keypad](#keys) with nine keys on each layout. Swipe up for the next layout.
- **GitHub** shows [your contributions](#your-github). Swipe up for the latest builds and for open pull requests, and tap one to open it.
- **Memory** shows [what Glint remembers](#memory) about you. Swipe up for your earlier conversations. Tap a long note to read all of it, and tap its cross twice to delete it. The last page deletes everything.
- **Chess** has Glint by the board as your [opponent](#chess).
- **Capshots** is a [quick shooting game](#capshots) against Glint, against Glint, Zip and Chip in the Arena, or against waves of infected drones in Outbreak. It is last to begin with, so it is also one swipe right from the face.

### Your pages

Tap the star, then **Settings** and **Choose your pages** (or press P) to choose what you swipe through. Untick a page to hide it, and drag the handle to change the order, or use the up and down arrows on it. The face always comes first. Each device keeps its own choice.

A hidden page still does its work. Its reminders and alerts still come, and it opens when you ask Glint for it, tap an alert or use a key that leads there. It leaves again when you go to another page.

### Chess

Tap a piece and then a square, or drag the piece. Glint thinks about its answer, the star lands on the square it moved to, and its face shows how it feels about the game. **New game** lets you choose your colour and one of five levels, or **Match me**, which plays a little better every time you win and a little worse every time you lose. The arrow beside it takes your last move back. The game is saved in your browser, goes on after a reload and [follows you to your other devices](#your-devices).

Tap Glint for a hint, and the star hops between a good move's piece and its square. When the game is over, tap Glint to look back: every tap takes you to your next big mistake, with an arrow for the better move, and at last back to the end. If you won, you also see Glint's worst one. Swipe the board to go one move back or forward, or drag the line under it, which shows who was ahead all through the game. **New game** also shows how many games you have won and lost on each level, and turns the board's sounds on and off. The board is silent while Glint listens to you.

The chances you missed become puzzles. When a game is over, or you leave it for a new one, Glint looks for positions where only one move was good and you played another, and keeps up to three of them. You find them under **New game**, then **Puzzles**, and beside **New game** before your first move. Glint plays the move that gave you the chance, and you find what you missed, sometimes for two or three moves. Tap Glint once to hear which piece to look at, and again to see where it goes. A puzzle you needed help with, by the second hint or a wrong try, comes back later. Your game waits meanwhile.

**Puzzles** also has a place for your username on [Lichess](https://lichess.org) and Chess.com. Glint then asks for your games there, at most once an hour while you look at the board: the last ten the first time, and the new ones after that. It makes puzzles from them in your browser. Both sites give anyone's finished games to whoever asks, so there is no login, and only your username is sent. When you have solved your own, or whenever you choose **From Lichess**, Glint gets one of Lichess's puzzles, as hard as you want. Those are not kept. `sites.js` talks to the two sites.

**Play a person**, also under **New game**, plays real people on this board through Lichess. You log in on Lichess's own page, which lets Glint play games for you and nothing else, and the login stays in your browser until you log out. Then find an opponent, who may be anyone, or ask a friend by username. Lichess only pairs strangers for games of about ten minutes or more this way. While you look at the board you can also be asked for a game yourself. Both clocks stand by the board, and **Options** has the draw and giving up. If the connection breaks or you reload, Glint finds its way back to the game, and a move you made meanwhile is sent when it can be. Your game against Glint waits, as it does for puzzles.

Glint gives no hints and no opinion there, in **Talk** either, because [Lichess forbids all help](https://lichess.org/page/fair-play). When the game is over, you can look back at it as usual. `lichess.js` talks to Lichess, and `match.js` is the game on the board.

On every level but the highest, Glint overlooks things as a person would: a piece it could take, or an answer that spoils its plan. The lower the level, the more it misses.

Glint plays by itself on your device, without a chess service or an account, so that game also works offline once the page has loaded. The rules and its way of thinking are in `chess.js`, which runs in a worker (`thinker.js`), and the board is in `game.js`. `sound.js` makes the sounds.

In **Talk** you can play by voice, in English or Norwegian: "e4", "springer til f3", "bishop takes the knight" or "kort rokade". Glint plays your move, thinks, and says its own. If it isn't sure which piece you mean, it asks, and nothing moves. You can also ask for a hint, a new game, where the pieces are, or to take a move back, which helps if Glint heard you wrong. Puzzles work the same way. Games against people on Lichess are played by touch only. Gemini hears the move, and `spoken.js` finds it on the board, so only moves that are allowed can be made.

### Capshots

There are three games: the **Duel**, the **Arena** and **Outbreak**. Choose one with the buttons on the page. In the Arena and Outbreak, capshots of yours within four seconds of each other count up: a double, a triple and more. The scene on top of the menu shows who you will meet, and afterwards who won.

#### Duel

You and Glint are hover drones with caps, circling a round platform in space. A tap anywhere on it, Space or Enter does the only thing there is to do: you shoot straight across and turn around. Shots land at once. Watch the crosshair opposite your blue drone. It spreads out and turns cyan as Glint approaches, then closes and turns gold when a shot will hit.

Orange arrows beside your drone warn that Glint's charged shot is on course to hit you. Tap as the arrows turn red to reverse direction. If the shot misses because of that last-second turn, you get a **perfect dodge** and your gun reloads instantly.

A clean hit is a **capshot**: it knocks the cap off, and the cap flies to your side of the score. A graze only loosens the cap, and then the next hit takes it. A blue ring replaces the crosshair while you reload. Tapping then only turns you and slows the reload a little. A miss takes longer to reload than a hit. So aiming pays better than tapping wildly. The first to three caps wins, and the last capshot plays in slow motion. A phone that can vibrate gives a short buzz for every capshot.

Glint gets quicker for every round you win in a row, and starts over when you lose. The round pauses when you leave the page. After each round you can see your hits out of shots fired and your perfect dodges. Your streak and your best one are saved in your browser. The rules and Glint's way of playing are in `arena.js`, and `capshots.js` draws the game, with the look of [Capshots](https://github.com/steffhe/Capshots), the 3D shooter it is based on.

#### Arena

Meet Glint, Zip and Chip in a quick game of **Cap Grab**, with the rules of the big game. Three hits knock a drone out, but only a **capshot**, a last shot through its middle, sends the cap flying. After any other last shot it keeps its cap. The first to five rival caps wins, and anyone can steal the cap you shot off. It flies for a moment: catch it by being right under it, or pick it up where it lands. Gold marks a point. Blue marks your own cap, so recover it to deny someone else the point. A cap disappears after 15 seconds on the ground. Watch the ring count down the last three.

Dash into someone's **back** to snatch the cap and the point at once. The ring around your drone, and the dash button, turn gold when you can. Dash into a front, and you only push.

Choose a map and a bot level before you play or after a match. Glint remembers both on this device. Each map adapts an arena from [Capshots](https://github.com/steffhe/Capshots) for a compact, top-down view.

- **Orbital Yard** has solar panels and steel containers. Follow the deck markings to the middle and break the crates to open sight lines.
- **Downtown** has four shop fronts. Two shots shatter a window and open a shortcut across the street.
- **Test Site 07** has three lanes through a desert test town. Take the open road to the power-up or use the sheds to stay out of sight.

| | Keyboard and mouse | Touch |
|---|---|---|
| Move | WASD or the arrow keys | Left thumb |
| Aim | Mouse | Right thumb |
| Shoot | Hold the left button | Push the right thumb outward |
| Dash | Space | The button between or above your thumbs |
| Pause | Escape | The pause button |

A cap slides the last bit towards the closest drone with a clear path. The crosshair snaps together on a hit, in gold when it went through the middle, and the edge of the map lights up red where a hit on you came from. Look outside the arena for catches, steals and who needs only one more cap, and by Glint’s face for reactions to a stolen cap, a close finish or a run of losses.

The rings around your drone show your shots, ten with your usual gun, and your dash. An empty gun loads in a second. Cover stops shots. A crate breaks after four hits. Every 15 seconds the middle offers a shield, a repair or another form of your gun, for one cell: a **shotgun** that knocks out with one good shot up close, a fast **machine gun**, or a **sniper** that needs only one shot through the middle. If you are knocked out, you are back after little more than a second and protected for up to a second and a half, until you fire.

Glint keeps its distance and takes cover when hurt. Zip rushes you. Chip goes after drones busy with someone else and steals caps. **Easy** gives you more time to react. **Normal** keeps their usual pace. On **Hard** they aim more accurately, contest pickups and dash sideways when you rush them. Everyone has the same weapons, health and dash. Touch helps you aim at nearby targets.

The game fills the window during a match and pauses when you leave. Your wins, matches and fastest win across all maps and levels are saved in your browser, apart from the Duel’s. `battle.js` has the rules, layouts and three rivals and runs without a browser. `battle-maps.js` draws the maps and their previews, `battle-view.js` draws and steers the match, and `paint.js` has the drones and caps of all three games.

#### Outbreak

You alone against ten waves of infected drones, after the co-op mode of the same name in the big game. This time Glint cheers for you. The maps, the controls, your gun and the power-ups are those of the Arena.

The infected come in at the edges, where the floor turns dark a moment before, and find their way to you. A shot through the middle does double damage, and as the last one it is a **capshot** that sends the cap flying. Every cap you pick up heals you a little, and so does clearing a wave. You have three bars of health and no second try.

Each kind shows what it is about to hit with its colour on the floor. When the colour has filled the shape, it strikes, so get off it in time.

| | From wave | |
|---|---|---|
| **Infected** | 1 | Slashes up close |
| **Rusher** | 3 | Fast, and leaps at you in a straight line |
| **Brute** | 4 | Slow and tough, and pounds the floor around it |
| **Overloader** | 6 | Runs up to you and blows up. Shoot it first, and it takes the others with it but not you |
| **Sentinel** | 7 | Keeps away and shoots along a line you can see |
| **Patient Zero** | 5 and 10 | The boss. Below half its health it gets faster and also fires a fan of bolts |

They turn slowly, so you can get behind them. A dash into a back **snatches** the cap at once, from everyone but Patient Zero, and a push from the front stops an attack.

**Easy**, **Normal** and **Hard** change how many come, how fast and strong they are and how long you have to get away. Your best wave and your fastest win are saved for each of them in your browser. `outbreak.js` has the rules on top of those in `battle.js`, and `outbreak-view.js` draws it.

### Keys

The keypad has four layouts, and you swipe up or down between them:

- **Everyday:** the timer, Focus, night mode, your next train, the weather, your next event, and play, next song and a playlist for [Spotify](#spotify).
- **Developer:** your three newest builds, pull requests waiting for your review, your own pull requests, today's contributions, Focus, alerts and a link to GitHub. It uses [your GitHub](#your-github).
- **AI coding:** one key for each [Claude Code, Codex and Copilot session](#ai-coding-sessions), and one that counts those that need you.
- **Links:** websites. The shortcuts you had before the keypad are here.

Hold a key, or right-click it, to choose something else for it or to remove it. Tap an empty one to fill it. A build key can follow the newest builds or always the same repository. Your keys are saved in your browser. A key that needs a station, a calendar or GitHub helps you connect it when you tap it.

**Focus** starts the timer, 25 minutes unless you change the key, and turns on night mode, which shows how many minutes are left. Reminders, failed builds and AI sessions wait until it is over, but meetings and the departure you asked for still come through. The key can also have a Spotify playlist, which starts with Focus and pauses when the time is up. Tap the key again to end it early; the music then plays on. Your own timer length comes back afterwards.

A break of five minutes follows by itself, and fifteen after every fourth Focus in a row. Glint tells you when it is over. Tap the key to skip it. You choose another length with the key, or 0 for no break.

What the keys show is only kept up to date while you look at them. `keys.js` lists the layouts and everything a key can do, `keypad.js` draws them and `focus.js` keeps track of Focus.

### AI coding sessions

The **AI coding** layout shows your sessions with [Claude Code](https://code.claude.com/docs/en/hooks), [Codex](https://learn.chatgpt.com/docs/hooks) and [Copilot](https://docs.github.com/en/copilot/reference/hooks-reference). The dots mean that one is working, the tick that it is done, and a key that turns yellow with an exclamation mark needs you. When that lasts more than a few seconds, [Glint tells you](#glint-speaks-up). Tap a key to see how long it has been going on, or a finished one to put it away.

A small helper on your computer reports the sessions to the Worker you set up for [Talk](#real-conversation). It works on Windows, Mac and Linux and needs Node.js 22 or later:

1. In Glint, open the **AI coding** layout, press any key and copy the command. Run it in a terminal on the computer where you code, and type Glint's passcode there. Do the same on every computer you use.
2. Restart the tools. Codex then asks whether to trust the new hooks.

The helper adds itself to the hooks of the tools it finds, in `~/.claude/settings.json`, `~/.codex/hooks.json` and `~/.copilot/hooks/glint.json`, and keeps a copy of a file it changes. Run it again after installing another one of the tools. `node ~/.glint/helper.mjs remove` takes everything away. Only the tool, the name of the project's folder and the state are sent, never what you or the tools write. The passcode is not saved on the computer, only a key made from it that can report but not read anything.

Some things to know:

- A session shows up from your first message in it, and stays until you close it. One that is closed the hard way is forgotten after 3 hours if it was working, and otherwise after 12.
- After you approve a command, the key says **needs you** until that command has finished, because the tools don't tell when you answered.
- Copilot has no event for a turn you interrupt, so its key keeps working until your next message.
- The helper is made for the terminal versions. The editors share these hook files, but may leave out some of the events. Sessions in the cloud don't show up.

`glint-helper.mjs` holds the address of the Worker, `agents.js` asks it and `Server/agents.js` keeps the states.

### Your devices

Reminders, notes, to-dos, saved videos, followed channels, the chess game, your chess puzzles and your chess record are the same on every device where you have entered the passcode for [Talk](#real-conversation) or the Memory page. There is nothing to turn on:

- What you change shows up on the others within about half a minute, or as soon as you open Glint there. A game follows along once Glint has answered your move.
- The first time, what each device already had is put together, and the same thing is listed only once. There is one game, so one that is under way wins over a finished one, and then the longer one wins.
- Something you delete stays on the other devices until **Undo** is gone, about ten seconds later.
- Without a connection each device works as usual and catches up later. If you changed the same thing on two devices, the change that arrived first counts, but a note is kept in both versions.
- A reminder goes off on every device where Glint is open or [allowed to send notifications](#glint-as-an-app). Ticking it off on one takes it away on all of them, and closing the alert only counts for that device.

They are kept in the storage of your own Worker, like the [memory](#memory), and are deleted there when you delete them. Without the passcode nothing leaves your browser. Keys, the video queue, where you stopped in a video, your stops and the timer stay on each device. `sync.js` compares the browser's storage with what the devices last agreed on, and `Server/shared.js` keeps the shared copy.

### Glint as an app

On an Android phone, Glint can have its own icon and open without the browser's bar:

1. Open [Glint](https://steffhe.github.io/glint/) in Chrome, press the menu and choose **Add to Home screen**, then **Install**.
2. Open Glint from its new icon, choose what it may tell you, and press **Allow notifications**. This needs the Worker you set up for [Talk](#real-conversation) and its passcode.

Glint then sends [what it would have told you](#glint-speaks-up) as notifications when it is closed, and tapping one opens the view it is about. While you have Glint in front of you, it tells you itself instead.

- **Reminders** come at the time you chose.
- **Timers**, Focus and breaks come when they run out, on the device where you started them. The Worker is only told when that is.
- **Meetings** come ten minutes before. The Worker reads [your calendars](#your-calendars) every ten minutes, so one you add shortly before it starts may come later.
- **When to leave** follows the departure you tapped, also when it is delayed or cancelled.
- **Failed builds** come within about five minutes, from [your GitHub](#your-github). Builds that had failed before you turned this on don't count.
- **AI sessions** come when [Claude, Codex or Copilot](#ai-coding-sessions) has needed you for about eight seconds, also if you are at the computer. Night mode and Focus don't hold back notifications, but the phone's own Do Not Disturb does.

The bell at the top turns the notifications on and off along with the rest. To choose again what Glint may tell you, or if you answered **Not now**, turn it off and on or open the [settings](#settings). That also works in a browser without installing anything, for example on a computer. Notifications may come a little late when a phone saves power, and they need a connection. A reminder you add without one is sent to the Worker the next time Glint is open and online.

The Worker wakes up when something is due and sends it through the push service of your browser, which is Google's for Chrome. The text is encrypted, so only your device can read it. The service sees that a message comes from Glint's address, and when. The Worker keeps an address for each device, the departure you chose, your meetings for the next three hours and the keys for this in its storage, so there is nothing to set up. It only looks at your calendars and GitHub by itself while a device wants to know about them.

The app is the same web page. With a connection it is always the latest version. Browsers may hold on to some files for ten minutes, so if Glint can't start right after an update, it fetches all of them again. `manifest.webmanifest` describes the app, `push.js` asks for permission, `sw.js` shows the notifications, `Server/notify.js` decides when to send one and `Server/push.js` sends it.

### Without a connection

Some seconds after Glint has started, it saves a copy of itself in your browser, about 15 MB. When there is no connection, or the site hasn't answered within five seconds, Glint opens from that copy. The face, clock, timers, reminders, notes, to-dos, chess and Capshots then work as usual, and changes are shared with your other devices once the connection is back. The weather, departures, calendars, Talk and Spotify need a connection.

A copy only counts when every file in it is from the same version, so old and new never mix. After an update only the files that changed are fetched, and not at all if your phone is set to save data. `Browser/list-files.mjs` lists the files when the site is built, `offline.js` keeps the copy and `sw.js` opens it.

### Glint speaks up

Glint also tells you things by itself while the page is open:

- **Meetings:** ten minutes before an event in [your calendars](#your-calendars), Glint opens its eyes wide. Whole days don't count.
- **Builds:** Glint looks sad when one of [your builds](#your-github) fails. Builds that had failed before it first looked don't count.
- **AI sessions:** when [Claude, Codex or Copilot](#ai-coding-sessions) has needed you for a few seconds. In night mode this waits until morning.
- **When to leave:** tap a train or another departure and say how many minutes you need to get there. Glint tells you five minutes before you have to go, and again when it is time. It follows delays and tells you if the departure is cancelled. It keeps track of one departure at a time.
- **Reminders:** at the time you chose, and until you tap the alert or swipe it away. If the page was closed then, Glint tells you when you open it. The list keeps the reminder until you tick it off, with a button to hear it again in ten minutes.

The star brings a line at the top that says what it is about. Tap it to open that view and put the alert away, or swipe it up (or press Escape) to put it away and stay where you are. Meetings, departures and AI sessions also ring one soft bell and reminders ring two. Meetings, departures and reminders wake Glint from night mode, while a failed build waits quietly until morning. If you are talking, writing or using a view, Glint shows only the line. The bell button at the top, or the B key, turns all of this on and off.

When the page is closed, or the phone has stopped it because the screen is off, you need [notifications](#glint-as-an-app). After a reload, the browser may keep the bell silent until you touch the page.

### Spotify

The music widget shows what your Spotify account is playing, with its cover, and controls it on whichever device is playing. Glint makes no Spotify sound itself.

- **The song:** play, pause, skip, or tap or drag the line to jump. The plus saves the song to your Liked Songs, and the speaker moves the music to another device with Spotify open. Podcasts jump 15 seconds back or forward instead of skipping.
- **Swipe down** for volume, shuffle, repeat and the sleep timer. Some devices don't let Spotify change their volume.
- **Swipe up** for what is up next, what you heard recently and your first 20 playlists. Tap something further down the queue to skip to it, or a playlist to shuffle it.
- **Search** for songs, albums, artists, playlists and podcasts. Each result shows its picture. A song is followed by the rest of its album, and a podcast shows its newest episodes. The button beside a song or an episode adds it to the queue.

The **sleep timer**, the moon, pauses the music after 15, 30, 45 or 60 minutes. Each press gives you more time, and the last one turns it off. It works only while Glint is open, so on a phone the screen has to stay on, for example in night mode. There is also a key for it on the [keypad](#keys).

You need Spotify Premium and your own free app in Spotify's dashboard:

1. Swipe to **Music** and press **Connect Spotify**. It shows the steps and the Redirect URI to copy.
2. Create an app in [Spotify's dashboard](https://developer.spotify.com/dashboard) with **Web API** and that Redirect URI, which is `https://steffhe.github.io/glint/` on the public site. It must match to the letter, also in small and capital letters.
3. Paste the app's Client ID into Glint and approve the login.

To skip the pasting on your other devices, let the Worker you set up for [Talk](#real-conversation) keep the Client ID. In its **Settings**, under **Variables and Secrets**, add it as `SPOTIFY_CLIENT_ID`. Glint then finds it on every device where you have entered the passcode, and you only approve the login there. The Client ID is not a secret, but choose the type **Secret** anyway, because Cloudflare deletes other variables when the Worker is deployed again. Without a Worker, you can put the ID in the `glint-spotify` tag in `index.html` instead. Glint never needs the app's Client Secret.

The app is limited to you and up to five people you add in the dashboard. Spotify asks you to log in again after 180 days.

Your login is stored only in your browser and is sent only to Spotify. Glint asks what is playing only while the widget is in view, asks for your lists only while you look at them, and asks once before **Talk** so it can pause the music. Liked Songs and recent songs need permissions that Glint didn't ask for before, so an older login has to be approved once more. To disconnect, tap the song title and press **Disconnect Spotify**, which deletes the login. [Spotify's policy](https://developer.spotify.com/policy) doesn't allow voice control or AI assistants to control it, so **Talk** has no access to the music beyond pausing it.

**Desk view** is how Glint opens. When you have left it, press **Desk view** at the top, beside **Face only** and **Full screen**, or press K. The face fills the screen and stays awake above a big clock with the date. One line below shows what comes next, a few seconds each: when to leave, your next event or reminder, your to-dos and the weather. Less than half an hour before you leave or an event starts, it counts down and stays there, and so does a running timer. **Talk** stands in the corner, and the clock stays while you talk, with the subtitles below it. If something goes wrong, Glint says so there. Tap the line to open what it is about. That page closes again when you have left it alone for two minutes. Everything wanders a few pixels, so that nothing burns into the screen. From 23:00 to 06:00 it turns into night mode when you have left it alone for two minutes. You leave it like the face view, and it stays away while you reload that tab. A notification or a login takes you straight to its page instead. There is also a key for it on the [keypad](#keys). `desk.js` decides what shows.

**Night mode**, the moon at the top, shows a dim clock with Glint asleep. It keeps the screen on where the browser allows it. Tap anywhere to wake Glint.

Departures come from [Entur](https://developer.entur.no/) ([NLOD](https://data.norge.no/nlod/en/2.0)) and the weather from [MET Norway](https://api.met.no/) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Your browser asks both directly, only while you look at them. A departure you want to be reminded of is also checked in the background. The weather is for the stop's position rounded to about a kilometre.

### Your calendars

The calendar can show events from Google and Outlook, through the private link each of them offers. The links are kept as secrets in the Worker you set up for [Talk](#real-conversation), and the same passcode opens them:

1. **Google:** on a computer, open Google Calendar's settings, choose your calendar and copy the [Secret address in iCal format](https://support.google.com/calendar/answer/37648).
2. **Outlook:** open the calendar settings, then **Shared calendars**, publish your calendar and copy the ICS link. You choose how much detail it shows. A work account may [not allow this](https://learn.microsoft.com/en-us/troubleshoot/exchange/outlook-on-the-web-issues/publish-calendar-option-missing-from-calendar-settings).
3. In the Worker's **Settings**, under **Variables and Secrets**, add them as secrets named `GOOGLE_CALENDAR` and `OUTLOOK_CALENDAR`. One is enough.
4. In Glint, swipe up twice from the clock and press **Connect calendars**.

Anyone with such a link can read that calendar, so never put it in the code. Both services can replace a link that got out. The Worker passes the events to your browser and stores nothing, unless you want [notifications](#glint-as-an-app) about meetings. Glint reads them at most every ten minutes, to [tell you about meetings](#glint-speaks-up), while the calendar is open or when you ask **Talk** about your day. With alerts off, it doesn't read them in the background. Only when you ask do the events that the view lists go to Gemini. [ical.js](https://github.com/kewisch/ical.js) reads the files (MPL 2.0).

#### New events

Press + above your events, or ask Glint, such as "Put the dentist in my calendar on Friday at ten" or "Legg inn hyttetur fra fredag til søndag". Glint fills in a form with the title, day, times and place. Check it, then press **Google** or **Outlook**. That calendar opens in a new tab with the event filled in, and it is only added when you press **Save** there. You can also set guests, a repeat or another calendar there.

Glint can't change or delete events. This needs no new access and works without connecting the calendars. You have to be signed in to the calendar in that browser. **Outlook** opens the version for work and school accounts. Glint looks at your calendars again when you come back, but Google and Microsoft can take a while to update the private links.

#### Save from Glint

With a small script in your own Google account, Glint saves the event itself: with **Save** in the form, or when you say yes in **Talk** after it has read the event to you. It is free and works for your personal Google calendar. Outlook still opens with the event filled in. To set it up once, on a computer:

1. Open [script.google.com](https://script.google.com/home/projects/create) with the Google account that has your calendar. Replace what is there with [`Server/google-events.gs`](Server/google-events.gs), and save.
2. Choose **allow** in the list of functions, press **Run**, and let it use your calendar. Google warns that it hasn't verified the app, because you just made it. Continue under **Advanced**.
3. Press **Deploy**, **New deployment**, and choose the type **Web app**. Let it execute as **Me**, and give access to **Anyone**. Press **Deploy** and copy the web app's address, which ends in `/exec`.
4. In the Worker's **Settings**, under **Variables and Secrets**, add the address as a secret named `GOOGLE_EVENTS`.

Anyone with that address can add events to your calendar, but not read it, so treat it as a password. If it gets out, archive the deployment under **Manage deployments** and make a new one. The Worker sends the script only the title, place and times, and stores nothing. Google may show the event in the private link hours later, so Glint shows it by itself until then, or until you reload the page. If Google doesn't answer, Glint says that it doesn't know whether the event was saved, and lets you open it in Google Calendar instead.

### Your GitHub

The Worker you set up for [Talk](#real-conversation) can also keep a read-only GitHub token, which the same passcode opens:

1. Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new) for all your repositories or the ones you want. Under the repository permissions, add **Actions** and **Pull requests**, both read-only.
2. In the Worker's **Settings**, under **Variables and Secrets**, add it as a secret named `GITHUB_TOKEN`.
3. In Glint, open the **GitHub** page and press **Connect GitHub**.

A build is the newest commit with GitHub Actions runs in each of the six repositories you pushed to last. Requests for your review come before your own pull requests. A fine-grained token covers one account or organization, and a company may have to approve it. Glint asks every two minutes while the page is visible, or every minute while something builds. With [alerts](#glint-speaks-up) off, it asks only while you look at the GitHub view. The Worker can't change anything on GitHub with this token, and stores nothing except the addresses of failed builds it has [told you about](#glint-as-an-app).

### YouTube

Paste a link to save a video or a playlist. That works without any setup. With a free key you can also search and follow channels:

- **New** shows the latest videos from the channels you follow. **Channels** there adds one by its link or its @name, and lets you unfollow. You don't log in to Google, so your subscriptions on YouTube itself are not used.
- **Continue** has the videos you stopped in the middle of. Tap one, here or anywhere else, to go on from there. Glint remembers the last 20 for 30 days.
- **Queue** plays one video after another. A video leaves it when it starts, and **Next in queue** skips to the next. If you can't see Glint when a video ends, the next one waits until you can.
- **Saved** has the links you pasted and the videos you saved.

Hold a video, or right-click it, to queue it, save it, follow its channel or start it from the beginning.

To add the key, let the Worker you set up for [Talk](#real-conversation) keep it. The same passcode opens it:

1. In Google Cloud, enable the [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com).
2. Create an [API key](https://console.cloud.google.com/apis/credentials) in the same project, and restrict it to that API.
3. In the Worker's **Settings**, under **Variables and Secrets**, add it as a secret named `YOUTUBE_API_KEY`.
4. In Glint, type in the search bar on the YouTube page and press Enter. The first time, it asks for the passcode.

Google allows [100 searches a day](https://developers.google.com/youtube/data/determine_quota_cost), and 10,000 points for everything else. New videos cost two points and one for each channel, and Glint asks at most every 15 minutes while you look at the page. You can follow 30 channels. The Worker sends Google your search and your country, or the channels and videos it needs to know about, and stores nothing except the shared lists. What YouTube tells about a video is kept in your browser for at most 30 days, as [its policies](https://developers.google.com/youtube/terms/developer-policies) ask. [YouTube's terms](https://www.youtube.com/t/terms) and [Google's privacy policy](https://policies.google.com/privacy) apply.

The page loads [YouTube's own script](https://developers.google.com/youtube/iframe_api_reference) when you play the first video, to know how far you are and when it ends. `youtube.js` is the page and `Server/youtube.js` asks Google.

The text is set in [Barlow](https://github.com/jpt/barlow) (SIL Open Font License): Condensed Bold for headings, SemiBold for values and times, Medium for the interface and Regular for descriptions. It is part of the site in `Browser/wwwroot/fonts`. The clock's digits are drawn as lines, so they can bend into each other.

To add a widget, put a `section` in `#widgets` and a dot in `#pages` in `index.html`, then add it to the list of pages and to `views` in `main.js`. `pager.js` handles the swiping, and `pages.js` which pages you see. `star.js` moves the star and `main.js` decides where it is needed, while `liquid.js` lets lists and dialogs grow out of what you tapped. The desktop app has no widgets yet.

The browser project shares the desktop renderer, expressions and behavior. GitHub Actions tests the published site on a desktop and two phone layouts, side by side, before deploying pushes to `main`. Pull requests only run the checks. Pages uses GitHub Actions as its source.

To test the WebAssembly build locally with the .NET 10 SDK and Python 3, run

```sh
Browser/get-ear.sh
dotnet workload install wasm-tools
dotnet publish Browser/Glint.Browser.csproj -c Release
python3 -m http.server 8028 --bind 127.0.0.1 --directory Browser/bin/Release/net10.0-browser/publish/wwwroot
```

Open http://127.0.0.1:8028/ in a browser. Anything shipped to the browser is public. Keep API keys out of the build.

## Real conversation

**Talk** connects the browser to [Gemini Live](https://aistudio.google.com/docs/models/gemini-4-live). Glint listens, thinks and answers out loud, and its mouth follows the real voice. You can interrupt it by talking over it, a little louder than its own voice sounds in your microphone. While it speaks, `echo.js` holds back what is only its own voice from the speakers, so that it doesn't stop to listen to itself. Gemini also picks a feeling when a reply has one, so Glint looks happy, amused, surprised, loving, sad or curious as it talks. Your voice is sent to Google while you talk. The conversation ends when you say goodbye, such as "goodbye Glint" or "ha det, Glint", press **End talk**, hide the tab, start music or a video, or stay quiet for three minutes.

To start without a tap, turn on **Hey Glint** behind the star, or press H, and say "Hey Glint" or "Hei Glint". You can go on in the same breath, such as "Hey Glint, when is my next train?". It starts turned off, and your browser remembers the choice. The microphone stays on while Glint is on the screen, but a small speech model inside the page does the listening, so no sound leaves your device until you say the words. From then on it is a normal conversation. The screen stays on too, because a phone stops the page when it sleeps, so keep it charging. Glint doesn't listen while the tab is hidden or a video plays, and after a reload the browser may want one tap first. A similar name, such as "Hey Glenn", can start it too. The first time, it fetches about 10 to 20 MB. `Browser/get-ear.sh` puts [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx), as built for browsers by [sherpaw](https://github.com/sumimakito/sherpaw), and its English keyword model into the site (both Apache 2.0). Without them, only this switch stops working.

**Subtitles** show what Glint says in step with its voice, under the face or the view, also with **Face only**. Switch them off with the button beside **End talk**, or with the S key. Your browser remembers the choice.

Swipe up or down on the face, or press **Write** (or /), to type instead. Glint moves to the left and the conversation fills the rest of the screen. On a phone held upright, Glint moves to the top. This works with **Face only** and **Full screen** too, and another swipe on the face closes it. Scrolling over the face does the same. Glint answers in text and doesn't use the microphone. The speaker button beside the text field reads the answers aloud as well, and your browser remembers the choice. You can type while you talk as well, or press **Talk** to go on by voice. A new conversation continues the last one if it ended less than ten minutes ago. What you write is sent to Google, and the text on the page is gone after a reload, apart from [what Glint remembers](#memory). Gemini's voice model only answers with speech, so the written answer is Google's own transcript of it and may now and then misspell a name.

Speak or write English or Norwegian, and Glint is told to answer in the language of your last sentence. You can switch at any time.

Glint can also open its views and answer from them. For example:

- "When is my next train?" or "Når går neste trikk?"
- "What's on today?", "Hva skal jeg på fredag?" or "Will it rain tomorrow?"
- "Good morning" or "God morgen" for a [morning brief](#morning-brief)
- "Good night" or "God natt" for an [evening brief](#evening-brief), and then night mode
- "Set a timer for ten minutes", then "add two minutes", "pause it" or "stop it"
- "Add milk to my list" or "Kryss av melk"
- "Remind me to call mum at four", "Minn meg på å ta ut søpla hver mandag klokka åtte" or "Remind me again in ten minutes"
- "Put the dentist in my calendar on Friday at ten" or "Legg inn hyttetur fra fredag til søndag", which [you confirm before it is saved](#new-events)
- "Note that the key is under the mat" or "Hva har jeg notert?"
- "Did my build pass?" or "Find videos about lava lamps"
- "Remember that I like strong coffee", "Hva husker du om meg?" or "Glem at jeg liker kaffe"
- "Show me your face" to go back

### Search the web

Ask about something recent, or anything Glint may not know, such as "Who won the match yesterday?", "When does IKEA close today?" or "Søk opp hva en varmepumpe koster". Gemini decides when to search, and answers from what it finds. Links to the pages are shown with the answer: under it while you write, and above the subtitles while you talk. They open in a new tab. Real questions get a fuller answer, and small talk stays short.

The search is [Tavily's](https://www.tavily.com/), because Google's own search in Gemini Live is [reported](https://discuss.ai.google.dev/t/gemini-live-google/186904) not to work with a free key. Let the Worker keep the key:

1. Sign up at [app.tavily.com](https://app.tavily.com/) and copy your API key. The free plan has [1,000 searches a month](https://www.tavily.com/pricing) and needs no card. When they are used up, Glint says so.
2. In the Worker's **Settings**, under **Variables and Secrets**, add it as a secret named `TAVILY_API_KEY`.
3. Start a new conversation. Without the key, Glint says that it can't search.

The Worker sends Tavily the words that Gemini searches for, and your country when the question is about where you live. It stores nothing. Tavily's [terms](https://www.tavily.com/terms) let it use searches to improve its services and train AI, so Glint is told to leave out anything private. `Server/search.js` asks Tavily, and `found.js` shows the links.

### What is sent

When you ask, what that view shows is sent to Gemini so that it can answer. This can include event titles, to-dos, reminders, notes, the names of your stops, and repository and pull request titles. While you play chess by voice, the moves are sent too. Nothing is sent from views you don't ask about. Music and videos are started by touch, and nothing about Spotify is sent.

A small Cloudflare Worker in `Server/` holds the API key. It checks your passcode and gives the page a token that can only open this one kind of voice session. Audio goes straight to Google and does not pass through the Worker.

To set it up once:

1. Create a key in [Google AI Studio](https://aistudio.google.com/apikey). Leave billing off to stay on the free tier.
2. In the [Cloudflare dashboard](https://dash.cloudflare.com/), open **Workers & Pages**, create an application from this GitHub repository, name it `glint-voice` and set the root directory to `Server`.
3. In the Worker's **Settings**, under **Variables and Secrets**, add two entries of type **Secret**: `GEMINI_API_KEY` and `PASSCODE`. Choose a long passcode.
4. Put the Worker's `workers.dev` address in the `glint-voice` tag in `Browser/wwwroot/index.html`. The address is not a secret. **Talk** stays hidden while the tag is empty.

Google's [terms](https://ai.google.dev/gemini-api/terms) require the paid tier for apps offered to other people in the EEA, Switzerland or the UK, so keep the passcode to yourself on the free tier.

### Show Glint something

Press **Camera** (or L), point at something and ask about it out loud: "What plant is this?", "What does this letter want from me?" or "Hva kan jeg lage av dette?". This starts **Talk** if it isn't on already. During a conversation you can also say "take a look at this" or "close the camera". The round arrows switch to the other camera.

Glint moves aside and the picture takes the rest of the screen. What you see there is exactly what Gemini gets. The page sends single pictures and no video: one when you begin to speak, one a second later, and then one every four seconds for as long as you speak. When Glint opens the camera because you asked, it also sends one right away. The picture gives a small nudge each time. Nothing is sent while you are quiet, and the camera closes with the conversation.

The pictures go straight to Google and are stored neither by the page nor by your Worker, but what you say about them can end up in Glint's [memory](#memory). On the free tier, Google's [terms](https://ai.google.dev/gemini-api/terms) ask you not to send sensitive or personal information, so think twice before you show it private letters.

### Morning brief

Say or write "good morning" or "god morgen", and Glint opens **Today** and tells you about the weather, the rest of today's events, your reminders for today, the next train and your to-dos. Without a train station, it uses the departures from your stop. It leaves out what you haven't set up, and it doesn't wait more than five seconds for a service that is slow. You get the brief once in a conversation, unless you ask for it again. All of this is sent to Gemini when you say good morning.

### Evening brief

Say "good night" or "god natt", and Glint tells you about tomorrow: the first event and how many more there are, the weather, and your reminders. Then it says good night, the conversation ends and night mode starts. After midnight, the brief is about the day that has just begun. Talk while Glint is telling you, and the conversation goes on instead. Say good night once more to end it.

To hear it without going to sleep, ask for your evening brief. If you write good night instead of saying it, you get the brief but no night mode, so that you can read it. All of this is sent to Gemini when you ask.

### The free limit

Google [limits](https://aistudio.google.com/docs/rate-limits) `gemini-4-live` to 65,000 tokens a minute on the free tier and sets no limit per day. Every answer counts the whole conversation again, so long talks use the most. A picture from the [camera](#show-glint-something) counts about as much as twenty seconds of speech. Glint drops the oldest part of a conversation as it grows. If the limit is reached anyway, Glint goes on with `gemini-live-1`, which has free limits of its own: 5 requests a minute and 20 a day. That model gets the last part of the conversation as text, through your Worker, which doesn't store it. Glint goes back to `gemini-4-live` the next time it connects after a minute. If both have reached their limits, Glint takes a break of 20 to 65 seconds. Conversations are kept shorter for the next ten minutes. The [memory](#memory) notes use another model with limits of its own, and a second one when those run out. Limits can change. [AI Studio](https://aistudio.google.com/rate-limit) shows yours.

### Memory

Glint remembers your name, what you like and what you have talked about, on every device where you use the passcode. Ask it to remember or forget something, or let it pick things up by itself: when a conversation ends, or you leave the tab while writing, its text goes through your Worker to Google's `gemini-3.5-flash-lite`, or `gemini-3.1-flash-lite` when that has no free requests left, which answers with new facts and one line about the conversation. Only those notes are kept, in your own Worker's storage, up to 45 facts and the 12 latest conversations. The conversation itself is not stored there. Every new conversation sends the notes to Gemini, so Glint knows you from the start.

Glint is told never to save passwords or codes, and to save things such as health only if you ask. It can misjudge that, so look through the **Memory** page now and then. What you delete is gone from the notes at once, but a conversation that is still open may mention it until it ends. [Google's terms](https://ai.google.dev/gemini-api/terms) let it use what is sent on the free tier to improve its products, but not from people in the EEA, Switzerland or the UK.

The storage, also for what [your devices](#your-devices) share, is a [Durable Object](https://developers.cloudflare.com/durable-objects/platform/pricing/), which Cloudflare's free plan includes. Deploying the Worker creates it, so there is nothing to set up.

Gemini learns what it can do from `Server/worker.js`, and `Browser/wwwroot/voice.js` carries it out. Change both together.

`npm test --prefix Server` checks the Worker and the voice actions. The browser check uses a stand-in for both services and needs no key.

## Desktop

Install the [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0), then run these commands from the repository root.

```sh
dotnet run --project Glint.Simulator.csproj
```

Try **Play demo** to see a 9.5-second conversation. Move the pointer over the face to guide the eyes. Tap to celebrate, or select **Sleep** and tap to wake Glint. While idle, Glint follows a wandering sparkle and winks. Moving the pointer takes priority. After two minutes without input in Classic, Glint falls asleep.

| Action | Shortcut |
| --- | --- |
| Classic, listen, think, speak, happy or sleep | 1–6 |
| Start or interrupt the demo | D |
| Replay the sparkle chase and wink (motion on) | C |
| Toggle motion | M |
| Open Desk view | K |
| Show only the face, full screen | F or F11 |
| Leave full screen | Esc or double-tap |
| Return to Classic in windowed mode | Esc |

## Design

[Capshots Classic](https://github.com/steffhe/Capshots/blob/main/Assets/Scripts/Core/FaceDesigns.cs) has two solid oval eyes and no resting mouth. Glint keeps their 2:3 proportions, separation, and fills a dark screen without an outline. A win turns the eyes into soft arches with a grin and four-point glints. A surprised wake-up shows wide eyes with pupils. Listening tilts the head and sends sound waves out beside the eyes, thinking narrows one eye under a rising thought, speaking opens a mouth in syllables, and sleep closes the lids with drifting z's.

Most of the time the gaze is limited too, so Glint seems to look at you, also while you talk together. In bigger moments the eyes move further: a thought makes Glint look away to one side, a surprise makes it hop, and an alert makes it look up. Only your finger or pointer takes them all the way to the edge of the screen, where they flatten and slip a little out of view. In feelings, the two eyes differ a little in size, most of all when Glint is curious.

Every movement runs on springs. Eyes and mouth are each one soft outline that morphs between expressions, stretches along fast glances and wobbles as it settles. The eye behind the glance and the mouth catch up a moment later.

## Development

The simulator uses C# and Avalonia. `Companion.cs` owns the state and timing, `Expression.cs` runs the gaze and pose springs, `Face.cs` renders the face and `Program.cs` wires up the desktop controls. The deterministic checks in `Checks.cs` run without opening a window. A nonzero exit code indicates failure.

```sh
dotnet build -c Release
dotnet run --no-build -c Release -- --self-test
```

Keep provider keys outside source control.

## Preview motion

Run `dotnet run -- --preview-frames` on a desktop display to render a repeatable 18-second sequence at 30 fps. This writes 540 numbered PNGs in `previews/motion/` and replaces frames with matching names. The sequence shows Classic, the chase, a simulated conversation, a celebration, sleep and a tap to wake. It uses a fixed random seed and the same face renderer as the interactive simulator.
