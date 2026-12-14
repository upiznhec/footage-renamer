# Footage Renamer

Rename a folder of video clips with an AI agent, so that every file name says what is in the shot and what it is good for in an edit: `Person_Cherry-blossom-street_Walking_Mood_007.MP4` instead of `C8048.MP4`. Part of the Social Media AI Workflow Library (DSM 596 capstone, USC), Workflow 4.

- **The agent looks at every clip**: a script takes a frame from the start, middle and end of each clip, and the agent describes the clip from those frames.
- **You check the words first**: you don't need a word list of your own. After looking at every clip, the agent drafts one from your footage (subjects, places, actions and uses) for you to change or approve, and names the files with it.
- **The same words every time**: the words of the names you approve are saved in a word library, `word-library.md`. Next time the agent starts the word list from it and reuses a saved word whenever it means the same thing (Grass again rather than Lawn), so a file search finds every clip of it, across projects. New words are still allowed; the library guides the names, it does not limit them.
- **Nothing changes until you say OK**: after the word list, you see the whole list of new names, with a sentence on what each clip shows, and choose whether the numbers follow the filming order and whether each kind of shot goes into its own folder.
- **Files stay together**: files that share a name with a clip (a camera's .XML, .SRT, .LRF or .THM file, or a RAW photo next to its JPG) are renamed with it.
- **Undo**: every change is logged, and one command puts the old names back.
- **Your footage stays on your computer.** The agent looks only at the small pictures the script makes; your agent app sends those to its model.

## How to start

Open your agent (Claude Code, Codex or DeepSeek Harness, with a model that can see images) in the folder that holds your footage folder, and send:

```
Use the footage renamer at https://github.com/upiznhec/footage-renamer. If it isn't in this folder yet, download it here first. Then follow skills/footage-renamer/SKILL.md.

Rename my clips.
Which folder: [the folder that holds the clips, e.g., Busan trip]
Photos too: [yes / no]
Anything else: [e.g., also rename the clips in its subfolders, or leave this blank]
```

Your word library, `word-library.md`, is saved in the folder you opened the agent in. Next time, open the agent in the same folder (keeping each shoot in its own folder inside it), so new names use the same words.

The agent follows [skills/footage-renamer/SKILL.md](skills/footage-renamer/SKILL.md) and runs [scripts/footage.mjs](skills/footage-renamer/scripts/footage.mjs) for counting, pictures, checking the list, renaming and undo.

Needs Node.js 20 or newer and ffmpeg. If ffmpeg is missing, the agent asks before installing it. Tests: `npm test` (needs ffmpeg).

## Credits

The method (look at frames of each clip, build a word library, name each clip Subject_Place_Action_Use_number, check the list, then rename) comes from a video by 斯呆拉sister (stellasister) on rednote, [上百条视频素材🎬如何交给 AI快速整理？](https://www.xiaohongshu.com/explore/6a93f71f000000002a03e0d3), and is used with her permission. The instructions and the script in this repository are our own and are under the [MIT License](LICENSE).
