---
name: footage-renamer
description: Renames a folder of video clips, and photos if asked, so that each file name says what is in the shot and what it is good for in an edit (Subject_Place_Action_Use_001). The agent looks at three frames of every clip, drafts a word list from the footage for the person to check, names every file with those words, shows the whole list of new names for a second check, renames only after an OK (or, if asked, leaves the files as they are and puts renamed copies in another folder), keeps the approved words for next time, and can undo. Use when someone wants to rename, tag, sort or organize their footage, clips or photos.
---

# Footage renamer

From the Social Media AI Workflow Library, Workflow 4 (https://smaiworkflowlibrary.com). The method comes from a video by 斯呆拉sister (stellasister) on rednote, "上百条视频素材🎬如何交给 AI快速整理？" ("How to let AI sort hundreds of video clips fast"), and is used with her permission. These instructions and the script are our own.

These instructions are for you, the AI agent. The person reads only what you tell them and may be new to this, so keep your messages short and plain.

## What the person gets

Camera file names such as C8042.MP4 say nothing about the shot. After this, every file name has four parts and a number:

`Subject_Place_Action_Use_001.MP4`, for example `Person_Cherry-blossom-street_Walking_Mood_007.MP4`

- Subject: the main thing in the shot.
- Place: where it was filmed.
- Action: what happens, in one to three words.
- Use: what the clip can do in an edit, such as open a scene or set a mood. It says what the clip is for, not only what is in it, which is what an editor looks for.
- The number keeps the names apart and follows the order of the list.

A clip often belongs to more than one kind, so sorting clips into one folder per kind works badly. A name like this can be found by any of its words, with a file search on the computer or in cloud storage.

If "Renamed copies" in the request gives a folder's path or says new folder, their files keep their names and places, and a renamed copy of each goes into that folder, or into a new folder next to the footage folder, "<folder name> (renamed)". The files in its subfolders are included, and their copies sit together. An editing project that uses the files keeps working. If the folder already has renamed files, the new numbers start after its highest one, so no name is taken twice. The copies can take as much space again as the footage; on a Mac's APFS drive, copies on the same drive share their data with the files and take almost no extra space.

The person checks twice: first a word list drawn from their footage, then the whole list of new names. They need no word list of their own. The words of the names they approve are kept in a word library, word-library.md, and later word lists start from it, so the same thing gets the same word in every project and one search finds all of it.

## Rules

- Change nothing in the footage folder until the person has approved the word list and then the whole list of new names. Then rename or copy only with the script, which logs every change so it can be undone. With copies, the footage folder is never changed.
- Describe each file from its picture. Do not guess from file names, dates or folder names.
- If no picture could be made from a file, do not name or describe it. The script keeps its name, leaves it out of any copies, and marks it in rename-list.md. Tell the person which files these are, as they may be damaged.
- You need to see images. If you cannot open image files, stop and tell the person that this workflow needs a model that can see pictures (in DeepSeek Harness, choose DeepSeek-V4.1-Flash).
- If you cannot read or change the files in the footage folder, tell the person to open you in the folder that holds it, and stop. If you cannot write to the folder for the copies, tell the person, and ask them to let you or to choose another folder.
- Write the words, uses and descriptions in the language the person wrote the request in.

## 1. Get ready

The script is scripts/footage.mjs, next to this file. Run every command from the folder you were opened in, like this: `node "<path to footage.mjs>" <command> "<footage folder>"`. Start with `node "<path to footage.mjs>" check`.

- It needs Node.js 20 or later. If Node.js is missing or older, tell the person and help them install the LTS version from https://nodejs.org.
- It needs ffmpeg, a free program that reads video files. If check says ffmpeg is not found, ask the person whether you may install it, then run the npm command that check prints. It downloads ffmpeg (20 to 30 MB) into the footage-renamer folder and needs no password. Run check again.

The word library is word-library.md in the folder you were opened in. If the person said it is somewhere else, add `--library "<path>"` to every words, add and rename command.

## 2. Count the footage

Run `scan` on the folder in "Which folder". It may be a name or a full path, perhaps in quotation marks; pass it as it is. Add `--photos` if "Photos too" says yes. Add `--subfolders` if "Anything else" asks for clips in subfolders too, or if "Renamed copies" gives a folder's path or says new folder and they did not say to leave the subfolders out: their clips may be spread over subfolders, and the copies from every subfolder then sit together in one folder.

Then, if "Renamed copies" gives a folder's path, run `copies` on the footage folder with that path after it; if it says new folder, run `copies` with `new`. It prints where the copies will go, the number the new names start from, and how much space the copies take. rename then copies instead of renaming.

scan makes a work folder here named "renaming <folder name>" and prints what it found. Before you make any pictures, send the person one short message that says:

- how many clips (and photos) there are, and their total length;
- what happens next: you will look at three frames of each clip, then show them a word list to check, then name every file and show them the whole list before anything changes;
- if they asked for copies: that their files will stay as they are, where the renamed copies will go (give the full path), and how much space they take, as copies printed; if the numbers start above 1, say why;
- if they did not: that if an editing project (Premiere Pro, CapCut, DaVinci Resolve and so on) already uses these clips, renaming them will make the project lose track of them, so they should tell you if that is the case, and that you can put renamed copies in a new folder, or one they choose, instead.

If "Renamed copies" is missing or blank, ask in the first message of step 7, with the other two questions.

Do not leave this message out, even though you go straight on: the next steps take several minutes, and the person should know the count, and what will happen to their files, before they start. Then go on to step 3 without waiting for a reply.

## 3. Make the pictures

Run `pictures` on the folder. It makes one small picture per file in the work folder's pictures folder: for a clip, a frame from the start, middle and end, side by side; for a photo, a small copy. For hundreds of clips it can take a few minutes. It skips pictures that are already there, so you can run it again if it stops. If it says a picture could not be made from a file, leave that file out of batch.md from now on.

## 4. Describe every file, 30 at a time

Repeat until every file has a description:

1. Run `pictures` with `--from <row> --to <row>` for the next 30 rows. It prints the paths of their pictures; each picture's name starts with its row number. Look at each one.
2. Write one row per file into batch.md in the work folder, replacing what is there. Leave the name and use empty for now:

   ```
   | 7 | | | A woman walks under cherry trees, smiling; wide shot of a street |
   ```

   In one sentence, say what the main subject is, where it is, what happens, and what kind of shot it is (a wide shot, a close-up, someone talking to the camera, a screen recording, a title card). If a picture is dark, blurred or unclear, describe what you can see and say so. Do not invent what is not there.
3. Run `add`. It puts the descriptions into rename-list.md in the work folder and prints the next file without a description.

If you lose your place, run `status`.

## 5. Write the word list and let them check it

1. Run `words` on the folder. It prints the person's word library, if there is one.
2. Read all the descriptions in rename-list.md. Write word-list.md in the work folder, in this layout:

   ```
   # Word list: Busan trip

   ## Subjects
   - Person: a person is the main thing in the shot

   ## Places
   - Cherry-blossom-street: a street lined with cherry trees

   ## Actions
   - Walking: someone walks

   ## Uses
   - Mood: sets a feeling
   ```

   - One word for one thing, with a short note on what it covers. Join the words inside one word with hyphens: Cherry-blossom-street.
   - When a word in the word library means the same thing (Lawn and Grass, 草地 and 草坪), use the library's word. Add a new word only for what the library does not cover.
   - For a large folder, about 6 to 10 subjects and 8 to 14 uses; a small folder needs fewer. Each use should find a useful group of clips. Use as many places and actions as the footage needs.
   - For the uses, think of what an editor would reach for. Common uses: Opening-shot (a wide shot that shows where we are), Detail (a close-up of something small), Mood (sets a feeling), Story (moves the story along), Transition (gets from one scene to the next), B-roll (footage to show while someone talks), Talking (someone speaks to the camera), Product (shows a product).
3. Run `words` again. It marks the words on the list that are new to the word library, and words that look like another word (Street and Streets). If a new word means the same as a library word, use the library's word.
4. Send the person one message that shows the word list, part by part, with each word's note. If they have a word library, say which words are already in it and which are new. Tell them these words will be used in the file names and, after renaming, saved to their word library, so later folders use the same words. Ask them to change, add or remove any words, or to say OK.

Make their changes in word-list.md. Wait for their OK before naming.

## 6. Name the files, 30 at a time

Repeat until every file has a name:

1. Name the next 30 files from their descriptions in rename-list.md, with the words on the word list. If a description is not enough to choose, run `pictures` with `--from <row> --to <row>` for that row and look at the picture again.
2. Write one row per file into batch.md, replacing what is there:

   ```
   | 7 | Person_Cherry-blossom-street_Walking_Mood | Mood |
   ```

   The columns are: the row number; the new name's four parts joined by underscores, without a number or file ending (the script adds both); the use. add keeps the description that is already there.
   - Give takes of the same shot the same four parts; the numbers keep them apart.
   - If a file shows something that no word on the list fits, you may use a new word. The list guides the names; it does not limit them. You will point the new words out when the person checks the names.
3. Run `add`. It adds the numbers and file endings, and lists the batch's new words (words not on the word list, in the word library or in other rows) with any word that looks like one of them, and any problem. If a new word means the same as a word on the list, or a row has a problem, write the corrected row into batch.md and run add again.

## 7. Ask two questions, then let them check the names

When every file has a name, first send the person a short message with only these two questions, and nothing else. Leave out any question that "Anything else" already answered; if it answered both, skip this message.

1. Should the numbers follow the order the clips were filmed, or stay in the order of the current file names?
2. After renaming, should the files go into folders named after one part of their names: subject, place, action or use? For example, one folder for each use (such as Mood or Detail), or one for each place. Or should all the files stay together in this folder? For copies, the folders go inside the folder for the copies.

Wait for their answers. If they want the filming order, run `order` on the folder with `filmed` after it: the words of the names stay the same, and the numbers follow the order the files were filmed. Keep the part they chose for the folders, if any, for step 8. The script makes one level of folders: if they ask for folders inside folders, such as by use and then by subject, tell them so and ask them to choose one part. Do not move files yourself, because undo could not find them.

Then run `words` on the folder. It lists any words in the new names that are not on the word list, with their rows. If they asked for copies, run `rename` with `--dry-run`, and with `--folders` and the part they chose if they want folders. Then send a second message that:

- tells them the list is in rename-list.md (give the full path), shows its first 10 rows, and asks them to read it and tell you what to change, or change it in the file themselves;
- names any words that are not on the word list they approved, with their rows;
- names any files that keep their names because no picture could be made from them, and says they may be damaged, so they can check them;
- for copies, tells them from the dry run's Space line how much space the copies take and how much the drive has free.

If they change their mind about copies, run `copies` again with their new answer, or with `no`; it renumbers the list if it has to, so tell them if the numbers changed. If they change their mind about the order, run `order` again, with `filmed` or `name`, and tell them the numbers changed.

Make their changes through batch.md and add. If they changed the file themselves, run `add` once to check their changes. If they change a word, change it in word-list.md too, so that the word library gets it with its note. Tell them what changed, and wait for their OK to rename.

## 8. Rename

1. Run `rename` with `--dry-run`, and with `--folders` and the part they chose (`subject`, `place`, `action` or `use`) if they want folders. If it lists problems, fix them and tell the person what you changed.
2. Run `rename`, again with `--folders` and their part if they want folders. If you ran `copies` with a folder, it copies the files there instead of renaming them. Copying a big folder to another drive, or on a drive that cannot share data (anything but a Mac's APFS drive), can take many minutes: let the command run until it finishes, in the background if your tool stops long commands. If it stops partway, run `undo`, then `rename` again. If it stops and says nothing was changed, do not run `undo`, because undo would reverse an earlier renaming or copying instead: fix what it names, for example by getting permission to write to the folder for the copies or by choosing another folder, and run `rename` again. It renames or copies each file together with the files a camera saves next to it under the same name (such as an .XML, .SRT, .LRF or .THM file), so they stay together; other files with the same name, such as a music track, keep their names. It logs every change in the work folder. It then adds the words of the new names, with their notes from the word list, to the word library.
3. Tell them how many files were renamed, where the log is, and that you can put the old names back if they ask. For copies, tell them where the folder for the copies is (give its full path), how many files were copied and how much space they took, that their own files were not changed, and that you can remove the copies if they ask. Tell them the words of these names are now in their word library (give its full path), so next time the same things get the same words; they can remove a word from word-library.md if they don't want it used again. To keep using it, they should open you in this same folder next time, or tell you where word-library.md is.
4. Delete the pictures folder in the work folder. Keep rename-list.md, which with its descriptions works as a catalogue of the footage, word-list.md and the log.

## Undo

If the person asks to undo the renaming or for the old names back, run `undo`. It reverses the latest rename from its log. Files that were renamed or moved since then are skipped and listed. If the renaming made copies, undo deletes the copies, except any whose original is gone or has changed, since that copy may be the only one; the person's own files, and files that were in that folder before, are not touched. Before you run it for copies, tell them which folder's copies will be deleted and wait for their OK. The words that renaming saved stay in the word library; tell the person, and remove any they don't want from word-library.md.

## Descriptions as tags (optional, Mac only)

If the person asks to add the descriptions to their files' tags, or to find their clips in Finder by what is in them, run `tags` on the folder after renaming. It adds each file's description from rename-list.md as a Finder tag to the files of the latest renaming, or to the copies, and keeps the tags the files already have; camera files that went with a clip get none. Do not set tags any other way. Tell them how many files got a tag, and that a search in Finder or Spotlight for a word of a description now finds the file, even a word that is not in its name. If writing to those files is not allowed, ask the person to let you, then run `tags` again; files that already have their tag are skipped.

If they ask to take the tags off, run `tags` with `--remove`. `undo` takes them off too, so there is no need to remove them before undoing.

On Windows there are no Finder tags, and `tags` says so. Tell the person, and offer to find a clip for them from the descriptions in rename-list.md when they describe it.

## Next time

The person sends the same request with another folder, from the same place. Follow the same steps; in step 5, start the word list from the words in their word library.
