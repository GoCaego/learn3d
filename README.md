<p align="center"><img src="assets/learn3d.gif" alt="The Learn3d logo in 3D: a book opens and a planet rises out of it, cut open to show its core" width="820"></p>

<h3 align="center">Type one command. Get a course you can turn, tap and take apart.</h3>

<p align="center"><a href="https://gocaego.github.io/learn3d/"><img src="assets/try-lesson.svg" alt="Try a lesson now" width="250"></a><br><sub>Opens in your browser. Nothing to install.</sub></p>

```text
/learn3d how volcanoes work
```

**Learn3d** is a free, open-source skill for [Claude Code](https://claude.com/claude-code). Name any topic and Claude researches it, builds interactive 3D lessons and teaches them to you, one at a time. **It remembers what you've learned**, in notes you can open in [Obsidian](https://obsidian.md). Use it for your own courses, training, presentations or any other project.

## Courses made with it

| Supercars | A star nursery | A sugar molecule |
|:---:|:---:|:---:|
| <img src="assets/course-supercar.gif" alt="A supercar's carbon tub, engine and subframes coming apart and going back together" width="225"> | <img src="assets/course-star-nursery.gif" alt="A 3D view of two newborn stars surrounded by gas and dust" width="225"> | <img src="assets/course-sugar-molecule.gif" alt="Two sugar molecules, then one being rebuilt atom by atom" width="225"> |
| *Monocoque*: how supercars are built | *Sweet Dust*: sugar in space | *Sweet Dust*: the chemistry |

**[Try a lesson in your browser](https://gocaego.github.io/learn3d/)**. It's a full lesson on how power gets from wind and solar farms to a data center.

## It remembers you

A normal chat starts from zero. Learn3d keeps a memory for every course, and Claude reads it back before it teaches you anything new. Type `/learn3d` a week later and it picks up where you stopped.

| It remembers | Where it's saved |
|---|---|
| Why you're learning this | `MISSION.md` |
| Where you are and what's next | `START HERE.md` |
| What hasn't stuck yet | `GAPS.md` |
| How you did, and what to review next | Your lesson notes and review schedule |
| Words and ideas you've covered | The glossary |

### See it all in Obsidian

That memory is a folder of plain notes on your Desktop called `Learn3D Courses`. Setup prepares it as an [Obsidian](https://obsidian.md) vault, so you can read your notes, follow the links between them and see how the ideas connect in the graph view.

1. Install Obsidian. It's free.
2. Choose **Open folder as vault** and pick `Learn3D Courses`.
3. Open `START HERE` inside any course.

The 3D lessons open in your web browser. Already have a vault? You can choose to keep a course there instead. Obsidian is optional: the memory works without it.

## What it is for

- **Learning something new**, from jet engines to chemistry
- **Studying** for a class or a certification, following the official outline
- **Training** for a job, from your own documents if you have them
- **Making material to share**: lessons are web pages you can present or send to someone

## Why I made it

It is easy to read an explanation, feel like you understand it, and forget it a month later. A chat makes that worse: the explanation scrolls away, and next time you have to remember where you were.

I wanted a teacher that shows you the thing and remembers for you. It should know what you have finished, notice what hasn't stuck, and bring it back before you forget it.

I made it free so that anybody can use it.

## The idea behind it

**Feeling that you know something isn't the same as remembering it.** So every lesson makes you do the work:

1. **Guess first.** A few questions before the teaching starts. Wrong guesses are expected, and they help.
2. **Handle it.** Turn the 3D model, tap its parts, pull it apart and put it back together.
3. **Explain it yourself.** You put the idea in your own words, and Claude gives you feedback.
4. **Check.** Recall questions show what landed and what didn't.
5. **Come back to it.** Reviews return after 1, 3, 7, 16 and 35 days.

<p align="center"><img src="assets/rocket-3d.gif" alt="A 3D rocket flying past a ringed planet" width="720"></p>

<p align="center"><em>Made for this page with Three.js, the same free 3D library the lessons use.</em></p>

## What you get

- A short interview about your goal, your level and how big the course should be
- Lessons researched from trusted sources and fact-checked, with the sources listed
- 3D models with guided walkthroughs, sliders and build challenges
- Audio narration by two hosts, generated on your own computer
- Recommended videos, each checked to be real
- A memory of your progress, gaps and reviews, kept as notes that open in Obsidian
- No paid services beyond your Claude plan

## Install

```bash
git clone https://github.com/GoCaego/learn3d.git
cd learn3d
bash setup.sh
```

Setup asks before it downloads anything, then builds a test lesson to make sure everything works. Then restart Claude Code and type `/learn3d` with your topic.

| Option | What it does |
|---|---|
| `bash setup.sh --no-audio` | Skips the narration voice, which is about 400 MB |
| `bash setup.sh --yes` | Installs everything without asking |

If you already have skills with these names, setup moves them to `~/.claude/skills-backup` first. It's safe to run again.

## Commands

| Type this | What happens |
|---|---|
| **`/learn3d how volcanoes work`** | Starts a new 3D course |
| **`/learn3d`** | Continues your most recent course |
| `/learned how volcanoes work` | Makes a course without the 3D focus |

Add "quick lesson" for a shorter one. Building a full lesson is a big job, so on a Pro plan you may reach your usage limit partway through.

## Requirements

- macOS. Linux should work, and Windows needs WSL
- Claude Code with a Pro or Max plan
- Google Chrome, which Claude uses to test every lesson
- Python 3.9 or later
- About 1 GB of free space if you install the narration voice

Setup offers to download Node.js and the audio tools if you don't have them.

## What is in this repo

| Path | What it holds |
|---|---|
| `skills/learn3d/` | The 3D skill: models, walkthroughs and fact-checking |
| `skills/learned/` | The course engine it runs on: interviews, reviews and progress |
| `sample-lesson/` | The finished lesson you can [try online](https://gocaego.github.io/learn3d/) |
| `guide.html` | The full guide |
| `setup.sh` | The installer |

## License and credits

Free to use, change and share, including commercially, under the [MIT license](LICENSE).

Parts of the course engine are adapted from the `teach` skill by [Matt Pocock](https://github.com/mattpocock/skills), also MIT. The 3D kit includes three.js, Rapier, matter-js and open fonts. See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
