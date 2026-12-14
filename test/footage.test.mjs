// Tests for skills/footage-renamer/scripts/footage.mjs. They make tiny clips with
// ffmpeg in a temporary folder, so ffmpeg must be installed. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../skills/footage-renamer/scripts/footage.mjs');
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const skip = !hasFfmpeg && 'ffmpeg is not installed';
const ORIGINAL = ['C0001.MP4', 'C0001M01.XML', 'C0002.MP4', 'C0002.WAV', 'DJI_0003.MP4', 'DJI_0003.SRT', 'IMG_0004.JPG', 'notes.txt'];

// Give a JPEG an EXIF "taken" date, as a camera would.
function withTakenDate(file, when, zone) {
  const src = fs.readFileSync(file);
  const dt = Buffer.from(`${when}\0`, 'latin1');
  const zn = Buffer.from(`${zone}\0`, 'latin1');
  const b = Buffer.alloc(56 + dt.length + zn.length);
  b.write('MM\0*', 0, 'latin1'); b.writeUInt32BE(8, 4);
  b.writeUInt16BE(1, 8); b.writeUInt16BE(0x8769, 10); b.writeUInt16BE(4, 12); b.writeUInt32BE(1, 14); b.writeUInt32BE(26, 18);
  b.writeUInt16BE(2, 26);
  b.writeUInt16BE(0x9003, 28); b.writeUInt16BE(2, 30); b.writeUInt32BE(dt.length, 32); b.writeUInt32BE(56, 36);
  b.writeUInt16BE(0x9011, 40); b.writeUInt16BE(2, 42); b.writeUInt32BE(zn.length, 44); b.writeUInt32BE(56 + dt.length, 48);
  dt.copy(b, 56); zn.copy(b, 56 + dt.length);
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), b]);
  const len = Buffer.alloc(2); len.writeUInt16BE(payload.length + 2);
  fs.writeFileSync(file, Buffer.concat([src.subarray(0, 2), Buffer.from([0xff, 0xe1]), len, payload, src.subarray(2)]));
}

function setup({ library = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'footage-renamer-'));
  const clips = path.join(root, 'Trip');
  fs.mkdirSync(clips);
  const make = (name, size, secs, filmed) => {
    const r = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `testsrc=size=${size}:rate=10`, '-t', String(secs),
      '-pix_fmt', 'yuv420p', '-metadata', `creation_time=${filmed}`, path.join(clips, name)]);
    assert.equal(r.status, 0, String(r.stderr));
  };
  // Taken or filmed in the order IMG_0004, C0002, DJI_0003, C0001; by name the order is C0001, C0002, DJI_0003, IMG_0004.
  make('C0001.MP4', '320x180', 2, '2026-03-29T05:12:03Z');
  make('C0002.MP4', '180x320', 2, '2026-03-29T05:12:01Z');
  make('DJI_0003.MP4', '320x180', 1, '2026-03-29T05:12:02Z');
  fs.writeFileSync(path.join(clips, 'C0001M01.XML'), '<xml/>');
  fs.writeFileSync(path.join(clips, 'DJI_0003.SRT'), '1\n');
  spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x240', '-frames:v', '1', path.join(clips, 'IMG_0004.JPG')]);
  withTakenDate(path.join(clips, 'IMG_0004.JPG'), '2026:03:29 05:12:00', '+00:00');
  fs.writeFileSync(path.join(clips, 'notes.txt'), 'keep me');
  fs.writeFileSync(path.join(clips, 'C0002.WAV'), 'a music track that happens to share a clip\'s name');
  if (library) {
    fs.writeFileSync(path.join(root, 'word-library.md'),
      '# Word library\n\n## Subjects\n- Pattern\n\n## Places\n- Lab\n\n## Actions\n- Moving\n\n## Uses\n- Detail\n- Mood\n');
  }
  return { root, clips, work: path.join(root, 'renaming Trip') };
}

function run(root, ...args) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: root, encoding: 'utf8' });
  return { code: r.status, out: r.stdout + r.stderr };
}

const listOf = (work) => fs.readFileSync(path.join(work, 'rename-list.md'), 'utf8');

test('the whole flow: scan, pictures, add, words, order, rename, undo', { skip }, () => {
  const { root, clips, work } = setup();

  let r = run(root, 'scan', 'Trip');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Found 3 clip\(s\)/);
  assert.match(r.out, /2 camera file\(s\) share a name with a clip \(\.XML, \.SRT\)|2 camera file\(s\) share a name with a clip \(\.SRT, \.XML\)/);
  assert.match(r.out, /1 other file\(s\) share a name with a clip \(\.WAV\) but are not camera files, so they keep their names: C0002\.WAV/);
  r = run(root, 'scan', 'Trip', '--photos');
  assert.match(r.out, /and 1 photo\(s\)/);

  r = run(root, 'pictures', 'Trip');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /4 made/);
  assert.equal(fs.readdirSync(path.join(work, 'pictures')).length, 4);
  r = run(root, 'pictures', 'Trip', '--from', '2', '--to', '3');
  assert.equal(r.out.trim().split('\n').filter((l) => l.endsWith('.jpg')).length, 2);

  // A description for every file first, no names yet.
  fs.writeFileSync(path.join(work, 'batch.md'), [
    '| 1 | | | Colour bars, moving |',
    '| 2 | | | Upright bars |',
    '| 3 | | | Short clip of bars |',
    '| 4 | | | A photo of bars |',
  ].join('\n'));
  r = run(root, 'add', 'Trip');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /0 of 4 files have a new name; 4 have a description/);
  assert.match(r.out, /Next file without a name: row 1/);

  // The word list the person checks, drawn from the descriptions and the library.
  fs.writeFileSync(path.join(work, 'word-list.md'), [
    '# Word list: Trip', '',
    '## Subjects', '- Pattern: test bars', '',
    '## Places', '- Lab', '',
    '## Actions', '- Moving: the bars move', '- Moving bars: colour bars that scroll', '- Still: nothing moves', '',
    '## Uses', '- Detail', '- Mood',
  ].join('\n'));
  r = run(root, 'words', 'Trip');
  assert.match(r.out, /Subjects: Pattern\b/);
  assert.match(r.out, /Word list for this folder/);
  assert.match(r.out, /Actions: Moving, Moving-bars \(new; looks like Moving\), Still \(new\)/, 'the list marks words new to the library and close to another word');

  // Names from the word list; the descriptions stay.
  fs.writeFileSync(path.join(work, 'batch.md'), [
    '| 1 | Pattern_Lab_Moving-bars_Detail | Detail |',
    '| 2 | C0002.MP4 | Pattern_Lab_Moving_Mood_002.MP4 | Mood | Upright bars |',
    '| 3 | Pattern_Lab_Moving | Mood |',
    '| 4 | Patterns_Lab_Sitting_Detail | Detail |',
  ].join('\n'));
  r = run(root, 'add', 'Trip');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /4 of 4 files have a new name/);
  assert.match(r.out, /Row 3: the name has 3 part/);
  assert.match(r.out, /Patterns \(row 4; looks like Pattern\)/, 'a new word close to a known word is pointed out');
  assert.match(r.out, /Actions: Sitting \(row 4\)/, 'a word off the word list is allowed and pointed out');
  assert.doesNotMatch(r.out, /Moving-bars \(row/, 'a word on the word list is not new');
  assert.equal(fs.readFileSync(path.join(work, 'batch.md'), 'utf8'), '');
  assert.match(listOf(work), /\| 1 \| C0001\.MP4 \| Pattern_Lab_Moving-bars_Detail_001\.MP4 \| Detail \| Colour bars, moving \|/, 'a row without a description keeps the one it had');
  assert.match(listOf(work), /\| 2 \| C0002\.MP4 \| Pattern_Lab_Moving_Mood_002\.MP4 \|/);

  fs.writeFileSync(path.join(work, 'batch.md'), '| 3 | Pattern_Lab_Moving_Mood | Mood |\n| 4 | Pattern_Lab_Still_Detail | Detail |\n');
  r = run(root, 'add', 'Trip');
  assert.match(r.out, /Problems: none/);

  r = run(root, 'words', 'Trip');
  assert.match(r.out, /Every word in the new names is on the word list or in the word library/);

  r = run(root, 'order', 'Trip', 'filmed');
  assert.equal(r.code, 0, r.out);
  assert.match(listOf(work), /\| 1 \| IMG_0004\.JPG \| Pattern_Lab_Still_Detail_001\.JPG \|/, 'a photo is placed by the date in its EXIF data');
  assert.match(listOf(work), /\| 2 \| C0002\.MP4 \| Pattern_Lab_Moving_Mood_002\.MP4 \|/, 'the numbers follow the filming order');
  assert.match(listOf(work), /\| 4 \| C0001\.MP4 \| Pattern_Lab_Moving-bars_Detail_004\.MP4 \|/, 'the words stay with their file');
  assert.ok(!fs.existsSync(path.join(work, 'pictures')), 'pictures with old row numbers are removed');

  r = run(root, 'rename', 'Trip', '--dry-run');
  assert.equal(r.code, 0, r.out);
  assert.ok(fs.existsSync(path.join(clips, 'C0001.MP4')), 'a dry run changes nothing');

  r = run(root, 'rename', 'Trip');
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(fs.readdirSync(clips).sort(), [
    'C0002.WAV',
    'Pattern_Lab_Moving-bars_Detail_004.MP4',
    'Pattern_Lab_Moving-bars_Detail_004M01.XML',
    'Pattern_Lab_Moving_Mood_002.MP4',
    'Pattern_Lab_Moving_Mood_003.MP4',
    'Pattern_Lab_Moving_Mood_003.SRT',
    'Pattern_Lab_Still_Detail_001.JPG',
    'notes.txt',
  ]);
  assert.match(r.out, /Saved 2 new word\(s\)/);
  const lib = fs.readFileSync(path.join(root, 'word-library.md'), 'utf8');
  assert.match(lib, /## Actions\n- Moving\n- Still: nothing moves\n- Moving-bars: colour bars that scroll\n/, 'approved words join the library in list order, with their notes from the word list');
  assert.equal(lib.match(/- Pattern\n/g).length, 1, 'words already there are not added twice');

  r = run(root, 'undo', 'Trip');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /still in the word library/);
  assert.deepEqual(fs.readdirSync(clips).sort(), ORIGINAL);

  r = run(root, 'rename', 'Trip', '--folders');
  assert.equal(r.code, 0, r.out);
  assert.ok(fs.existsSync(path.join(clips, 'Mood', 'Pattern_Lab_Moving_Mood_003.SRT')));
  r = run(root, 'undo', 'Trip');
  assert.match(r.out, /removed 2 empty folder/);
  assert.deepEqual(fs.readdirSync(clips).sort(), ORIGINAL);

  // Folders can follow any one part of the names. --folders with no part still means use, and it
  // does not swallow the --dry-run after it.
  r = run(root, 'rename', 'Trip', '--folders', '--dry-run');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Dry run\..*\n.*\nFiles go into 2 new folder\(s\) named after their use\./);
  assert.deepEqual(fs.readdirSync(clips).sort(), ORIGINAL, 'a dry run after --folders changes nothing');
  r = run(root, 'rename', 'Trip', '--folders', 'action');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Made 3 folder\(s\) named after their action\./);
  assert.ok(fs.existsSync(path.join(clips, 'Still', 'Pattern_Lab_Still_Detail_001.JPG')));
  assert.ok(fs.existsSync(path.join(clips, 'Moving', 'Pattern_Lab_Moving_Mood_002.MP4')));
  assert.ok(fs.existsSync(path.join(clips, 'Moving-bars', 'Pattern_Lab_Moving-bars_Detail_004M01.XML')), 'a camera file goes with its clip');
  r = run(root, 'undo', 'Trip');
  assert.match(r.out, /removed 3 empty folder/);
  assert.deepEqual(fs.readdirSync(clips).sort(), ORIGINAL);
  r = run(root, 'rename', 'Trip', '--folders', 'date');
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /--folders takes one part of the names: subject, place, action or use \(not "date"\)/);
  assert.deepEqual(fs.readdirSync(clips).sort(), ORIGINAL, 'an unknown part changes nothing');
  fs.rmSync(root, { recursive: true, force: true });
});

test('the first renaming makes the word library', { skip }, () => {
  const { root, work } = setup({ library: false });
  run(root, 'scan', 'Trip');
  let r = run(root, 'words', 'Trip');
  assert.match(r.out, /No word library yet/);
  fs.writeFileSync(path.join(work, 'batch.md'), '| 1 | Bars_Studio_Scrolling_B-roll | B-roll | Bars |\n| 2 | Bars_Studios_Scrolling_B-roll | B-roll | Bars |\n');
  r = run(root, 'add', 'Trip');
  assert.match(r.out, /Studio \(row 1; looks like Studios\); Studios \(row 2; looks like Studio\)/, 'close words in one batch are pointed out');
  fs.writeFileSync(path.join(work, 'batch.md'), '| 2 | Bars_Studio_Scrolling_B-roll | B-roll | Bars |\n');
  r = run(root, 'add', 'Trip');
  assert.doesNotMatch(r.out, /New words/, 'a word another row uses is not new');
  r = run(root, 'rename', 'Trip');
  assert.equal(r.code, 0, r.out);
  assert.equal(fs.readFileSync(path.join(root, 'word-library.md'), 'utf8'), [
    '# Word library',
    '',
    'The words of names you approved. New names reuse them where they fit, so the same thing gets the same word in every project. You can edit this file.',
    '',
    '## Subjects',
    '- Bars',
    '',
    '## Places',
    '- Studio',
    '',
    '## Actions',
    '- Scrolling',
    '',
    '## Uses',
    '- B-roll',
    '',
  ].join('\n'));
  fs.rmSync(root, { recursive: true, force: true });
});

test('copies new: rename leaves the files alone and puts renamed copies in a new folder', { skip }, () => {
  const { root, clips, work } = setup();
  fs.mkdirSync(path.join(clips, 'Day 2'));
  fs.renameSync(path.join(clips, 'C0002.MP4'), path.join(clips, 'Day 2', 'C0002.MP4'));
  const before = fs.readdirSync(clips).sort();
  let r = run(root, 'scan', 'Trip', '--photos', '--subfolders');
  assert.equal(r.code, 0, r.out);
  fs.writeFileSync(path.join(work, 'batch.md'), [
    '| 1 | Pattern_Lab_Moving_Detail | Detail | Bars |',
    '| 2 | Pattern_Lab_Moving_Mood | Mood | Bars |',
    '| 3 | Pattern_Lab_Moving_Mood | Mood | Bars |',
    '| 4 | Pattern_Lab_Still_Detail | Detail | Bars |',
  ].join('\n'));
  r = run(root, 'add', 'Trip');
  assert.match(r.out, /Problems: none/, r.out);
  const copies = path.join(root, 'Trip (renamed)');
  r = run(root, 'copies', 'Trip', 'new');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /leave the files in .*Trip as they are and put a renamed copy of each in .*Trip \(renamed\) \(a new folder\)/);
  assert.match(r.out, /Space: /);
  assert.ok(!fs.existsSync(copies), 'choosing makes nothing yet');

  r = run(root, 'rename', 'Trip', '--dry-run');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Ready to copy 4 file\(s\) and 2 camera file\(s\) that share their names into .*Trip \(renamed\)/);
  assert.match(r.out, /Space: /);
  assert.ok(!fs.existsSync(copies), 'a dry run makes nothing');

  r = run(root, 'rename', 'Trip');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /The files in .* were not changed/);
  assert.deepEqual(fs.readdirSync(clips).sort(), before, 'the files keep their names and places');
  assert.deepEqual(fs.readdirSync(copies).sort(), [
    'Pattern_Lab_Moving_Detail_001.MP4',
    'Pattern_Lab_Moving_Detail_001M01.XML',
    'Pattern_Lab_Moving_Mood_002.MP4',
    'Pattern_Lab_Moving_Mood_003.MP4',
    'Pattern_Lab_Moving_Mood_003.SRT',
    'Pattern_Lab_Still_Detail_004.JPG',
  ], 'copies from every subfolder sit together, with their camera files and not the music track');
  assert.equal(fs.statSync(path.join(copies, 'Pattern_Lab_Moving_Mood_002.MP4')).size, fs.statSync(path.join(clips, 'Day 2', 'C0002.MP4')).size);
  assert.ok(fs.existsSync(path.join(root, 'word-library.md')));

  r = run(root, 'scan', 'Trip', '--photos', '--subfolders');
  assert.match(r.out, /Found 3 clip\(s\)/, 'a later scan does not count the copies');
  assert.match(listOf(work), /\| 1 \| C0001\.MP4 \| Pattern_Lab_Moving_Detail_001\.MP4 \|/, 'a later scan keeps the choice and the names');

  fs.writeFileSync(path.join(copies, 'Pattern_Lab_Moving_Detail_001.MP4'), 'changed by the person');
  r = run(root, 'rename', 'Trip');
  assert.equal(r.code, 2, 'copying again does not overwrite the copies');
  assert.match(r.out, /is already there/);
  r = run(root, 'copies', 'Trip', 'new');
  assert.match(r.out, /These files were copied before/);

  r = run(root, 'undo', 'Trip');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Removed 5 copied file\(s\)\. The files in .* were not changed/);
  assert.match(r.out, /kept Trip \(renamed\)\/Pattern_Lab_Moving_Detail_001\.MP4: its original Trip\/C0001\.MP4 is not there or has changed/, 'a copy the person changed is kept');
  assert.deepEqual(fs.readdirSync(copies), ['Pattern_Lab_Moving_Detail_001.MP4']);
  assert.deepEqual(fs.readdirSync(clips).sort(), before);
  fs.rmSync(root, { recursive: true, force: true });
});

test('copies to a chosen folder: numbers go on from the files there, folders per use, and undo', { skip }, () => {
  const { root, clips, work } = setup();
  run(root, 'scan', 'Trip');
  fs.writeFileSync(path.join(work, 'batch.md'), '| 1 | Pattern_Lab_Moving_Detail | Detail | Bars |\n| 2 | Pattern_Lab_Moving_Mood | Mood | Bars |\n');
  run(root, 'add', 'Trip');
  // A library from an earlier shoot, with a name this shoot would also get.
  const library = path.join(root, 'Footage library');
  fs.mkdirSync(path.join(library, 'Mood'), { recursive: true });
  fs.writeFileSync(path.join(library, 'Mood', 'Pattern_Lab_Moving_Mood_002.MP4'), 'an earlier shoot');
  fs.writeFileSync(path.join(library, 'Sea_Beach_Waves_Mood_041.MP4'), 'an earlier shoot');
  fs.writeFileSync(path.join(library, 'notes 2024_08_15.txt'), 'not a renamed file');

  let r = run(root, 'copies', 'Trip', path.join(clips, 'Inside'));
  assert.notEqual(r.code, 0, 'copies cannot go inside the footage folder');
  assert.match(r.out, /can't go into the footage folder itself or a folder inside it/);

  r = run(root, 'copies', 'Trip', `"${library}"`);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /already has renamed files numbered up to 41, so the new numbers start at 42/);
  assert.match(listOf(work), /\| 1 \| C0001\.MP4 \| Pattern_Lab_Moving_Detail_042\.MP4 \|/);
  assert.match(listOf(work), /\| 2 \| C0002\.MP4 \| Pattern_Lab_Moving_Mood_043\.MP4 \|/);
  r = run(root, 'order', 'Trip', 'name');
  assert.match(listOf(work), /\| 2 \| C0002\.MP4 \| Pattern_Lab_Moving_Mood_043\.MP4 \|/, 'ordering keeps the start number');

  r = run(root, 'rename', 'Trip', '--folders', 'place', '--dry-run');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /The copies go into 1 new folder\(s\) named after their place\./, 'copies can be sorted by another part of the names too');
  assert.ok(!fs.existsSync(path.join(library, 'Lab')), 'a dry run makes no folder');

  r = run(root, 'rename', 'Trip', '--folders');
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(fs.readdirSync(path.join(library, 'Mood')).sort(), ['Pattern_Lab_Moving_Mood_002.MP4', 'Pattern_Lab_Moving_Mood_043.MP4'], 'the earlier file is kept and the new one gets its own number');
  assert.ok(fs.existsSync(path.join(library, 'Detail', 'Pattern_Lab_Moving_Detail_042.MP4')));
  assert.ok(fs.existsSync(path.join(clips, 'C0002.MP4')), 'the files keep their names');

  fs.rmSync(path.join(clips, 'C0002.MP4')); // the person deleted an original after copying
  r = run(root, 'undo', 'Trip');
  assert.match(r.out, /Removed 2 copied file\(s\) and 1 empty folder\(s\)/, 'the clip and the camera file saved next to it');
  assert.match(r.out, /kept Footage library\/Mood\/Pattern_Lab_Moving_Mood_043\.MP4: its original Trip\/C0002\.MP4 is not there/);
  assert.ok(fs.existsSync(path.join(library, 'Mood', 'Pattern_Lab_Moving_Mood_043.MP4')), 'the only copy left is kept');
  assert.ok(!fs.existsSync(path.join(library, 'Detail')), 'the emptied use folder it made is removed');
  assert.ok(fs.existsSync(path.join(library, 'Mood', 'Pattern_Lab_Moving_Mood_002.MP4')), 'files that were there before are not touched');

  r = run(root, 'copies', 'Trip', 'no');
  assert.match(r.out, /rename will rename the files in .* where they are\. The numbers start at 1 again/);
  assert.match(listOf(work), /\| 1 \| C0001\.MP4 \| Pattern_Lab_Moving_Detail_001\.MP4 \|/);
  fs.rmSync(root, { recursive: true, force: true });
});

test('rename refuses to overwrite a file that is already there', { skip }, () => {
  const { root, clips, work } = setup();
  run(root, 'scan', 'Trip');
  fs.writeFileSync(path.join(work, 'batch.md'), '| 1 | Pattern_Lab_Moving_Detail | Detail | Bars |\n');
  run(root, 'add', 'Trip');
  fs.writeFileSync(path.join(clips, 'Pattern_Lab_Moving_Detail_001.MP4'), 'already here');
  const r = run(root, 'rename', 'Trip');
  assert.equal(r.code, 2, r.out);
  assert.match(r.out, /is already there/);
  assert.ok(fs.existsSync(path.join(clips, 'C0001.MP4')));
  assert.equal(fs.readFileSync(path.join(clips, 'Pattern_Lab_Moving_Detail_001.MP4'), 'utf8'), 'already here');
  assert.ok(!fs.existsSync(path.join(root, 'word-library.md')) || !/Detail_001/.test(fs.readFileSync(path.join(root, 'word-library.md'), 'utf8')));
  fs.rmSync(root, { recursive: true, force: true });
});

test('a run stopped before it changes anything leaves no log, and undo passes over an empty log', { skip }, () => {
  const { root, clips, work } = setup();
  run(root, 'scan', 'Trip');
  fs.writeFileSync(path.join(work, 'batch.md'), '| 1 | Pattern_Lab_Moving_Detail | Detail | Bars |\n| 2 | Pattern_Lab_Moving_Mood | Mood | Bars |\n');
  run(root, 'add', 'Trip');
  const logs = () => fs.readdirSync(work).filter((f) => f.startsWith('rename-log '));

  // A folder for the copies that nobody may write in, as when an agent's sandbox blocks it.
  const locked = path.join(root, 'Locked');
  fs.mkdirSync(locked);
  fs.chmodSync(locked, 0o555);
  let r = run(root, 'copies', 'Trip', locked);
  assert.equal(r.code, 0, r.out);
  r = run(root, 'rename', 'Trip', '--folders');
  fs.chmodSync(locked, 0o755);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /Stopped before copying anything: .*permission denied/i);
  assert.match(r.out, /Writing to that folder is not allowed\. Get permission to write there, or choose another folder for the copies\./);
  assert.match(r.out, /Nothing was changed\./);
  assert.deepEqual(logs(), [], 'no empty log is left behind');
  assert.deepEqual(fs.readdirSync(locked), []);

  // Rename where they are; then an empty log, as an older version left after a failed run. Undo passes over it.
  run(root, 'copies', 'Trip', 'no');
  r = run(root, 'rename', 'Trip');
  assert.equal(r.code, 0, r.out);
  const empty = path.join(work, 'rename-log 2099-01-01 00-00-00.csv');
  fs.writeFileSync(empty, 'old,new,kind\n');
  const later = new Date(Date.now() + 60000);
  fs.utimesSync(empty, later, later);
  r = run(root, 'undo', 'Trip');
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(fs.readdirSync(clips).sort(), ORIGINAL, 'undo uses the log that holds the renames');
  fs.rmSync(root, { recursive: true, force: true });
});

// Finder tags, read and set the way the script does it (finder-tags.js, macOS only).
const FINDER_TAGS = path.join(path.dirname(SCRIPT), 'finder-tags.js');
function finder(mode, list) {
  const f = path.join(os.tmpdir(), `finder-tags-test-${process.pid}.json`);
  fs.writeFileSync(f, JSON.stringify(list));
  const r = spawnSync('osascript', ['-l', 'JavaScript', FINDER_TAGS, mode, f], { encoding: 'utf8' });
  fs.rmSync(f, { force: true });
  assert.equal(r.status, 0, r.stderr);
  return mode === 'read' ? JSON.parse(r.stdout) : Number(r.stdout);
}
const tagsOf = (file) => finder('read', [{ path: file }])[0];

test('tags: each renamed file or copy gets its description as a Finder tag, and --remove takes it off', { skip: skip || (process.platform !== 'darwin' && 'Finder tags are a Mac feature') }, () => {
  const { root, clips, work } = setup();
  run(root, 'scan', 'Trip');
  fs.writeFileSync(path.join(work, 'batch.md'), '| 1 | Pattern_Lab_Moving_Detail | Detail | Bars of color |\n| 2 | Pattern_Lab_Moving_Mood | Mood | A slow pattern |\n');
  run(root, 'add', 'Trip');
  let r = run(root, 'tags', 'Trip');
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /Nothing has been renamed or copied yet/);

  r = run(root, 'rename', 'Trip');
  assert.equal(r.code, 0, r.out);
  const clip = path.join(clips, 'Pattern_Lab_Moving_Detail_001.MP4');
  finder('add', [{ path: clip, tag: 'Mine' }]); // a tag the person gave the file
  r = run(root, 'tags', 'Trip');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Added the description of 2 file\(s\) as a Finder tag\. Tags the files already had were kept\./);
  assert.deepEqual(tagsOf(clip), ['Mine', 'Bars of color']);
  assert.deepEqual(tagsOf(path.join(clips, 'Pattern_Lab_Moving_Detail_001M01.XML')), [], 'a camera file that went with its clip gets no tag');
  assert.deepEqual(tagsOf(path.join(clips, 'IMG_0004.JPG')), [], 'a file that was not renamed gets no tag');
  r = run(root, 'tags', 'Trip');
  assert.match(r.out, /Added the description of 0 file\(s\) as a Finder tag; 2 already had it\./, 'running it again changes nothing');
  r = run(root, 'tags', 'Trip', '--remove');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Removed the description tag from 2 file\(s\)\. Their other tags were kept\./);
  assert.deepEqual(tagsOf(clip), ['Mine']);

  // undo takes the description tags off as it puts the old names back.
  run(root, 'tags', 'Trip');
  r = run(root, 'undo', 'Trip');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Took the description tags off 2 file\(s\)\./);
  assert.deepEqual(tagsOf(path.join(clips, 'C0001.MP4')), ['Mine']);
  assert.deepEqual(tagsOf(path.join(clips, 'C0002.MP4')), []);

  // With copies, the copies get the tags and the person's own files do not.
  const library = path.join(root, 'Library');
  run(root, 'copies', 'Trip', library);
  r = run(root, 'rename', 'Trip');
  assert.equal(r.code, 0, r.out);
  r = run(root, 'tags', 'Trip');
  assert.match(r.out, /Added the description of 2 file\(s\) as a Finder tag/);
  assert.deepEqual(tagsOf(path.join(library, 'Pattern_Lab_Moving_Mood_002.MP4')), ['A slow pattern']);
  assert.deepEqual(tagsOf(path.join(clips, 'C0002.MP4')), [], "the person's own file gets no tag");
  assert.ok(!fs.readdirSync(work).some((f) => f.startsWith('tags')), 'no list of tags is left in the work folder');
  fs.rmSync(root, { recursive: true, force: true });
});

test('a file no picture can be made from keeps its name, gets no description and is not copied', { skip }, () => {
  const { root, clips, work } = setup();
  fs.writeFileSync(path.join(clips, 'C0009.MP4'), 'not a video'); // a damaged clip
  let r = run(root, 'scan', 'Trip');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Found 4 clip\(s\)/);
  assert.match(r.out, /Could not read 1 file\(s\), so no picture can be made from them and they keep their names; they may be damaged: C0009\.MP4/);
  r = run(root, 'pictures', 'Trip');
  assert.match(r.out, /1 could not be made/);
  assert.match(r.out, /so this file keeps its name\. Do not name or describe it; tell the person which file it is, as it may be damaged\./);
  const note = /\| 3 \| C0009\.MP4 \|\s*\|\s*\| No picture could be made from this file, so it keeps its name\. It may be damaged\. \|/;
  assert.match(listOf(work), note);

  // A name and description for it are not taken, even when the rest of the batch is.
  fs.writeFileSync(path.join(work, 'batch.md'), [
    '| 1 | Pattern_Lab_Moving_Detail | Detail | Bars of color |',
    '| 2 | Pattern_Lab_Moving_Mood | Mood | A slow pattern |',
    '| 3 | Music-notation_Black-background_Animating_Graphic | Graphic | A guess |',
    '| 4 | Pattern_Lab_Moving_Detail | Detail | Short bars |',
  ].join('\n'));
  r = run(root, 'add', 'Trip');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Added 3 row\(s\)/);
  assert.match(r.out, /Not added: row 3 \(C0009\.MP4\)\. No picture could be made from this file, so a name or description would be a guess; leave it out of batch\.md\./);
  assert.match(r.out, /3 of 3 files have a new name; 3 have a description\./);
  assert.match(r.out, /1 file\(s\) keep their names, because no picture could be made from them; they may be damaged: row 3 \(C0009\.MP4\)\. Do not name or describe them\./);
  assert.doesNotMatch(r.out, /Next file without/);
  assert.match(listOf(work), note);
  assert.doesNotMatch(listOf(work), /A guess|Music-notation/);

  // A name typed into the list by hand for it is dropped as well.
  fs.writeFileSync(path.join(work, 'rename-list.md'), listOf(work).replace(/\| 3 \| C0009\.MP4 \|\s*\|/, '| 3 | C0009.MP4 | Pattern_Lab_Moving_Mood |'));
  r = run(root, 'rename', 'Trip', '--dry-run');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Ready to rename 3 file\(s\)/);
  assert.match(r.out, /1 file\(s\) keep their names, because no picture could be made from them; they may be damaged: row 3 \(C0009\.MP4\)\./);
  assert.doesNotMatch(r.out, /have no new name/);

  const library = path.join(root, 'Library');
  run(root, 'copies', 'Trip', library);
  r = run(root, 'rename', 'Trip');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /1 file\(s\) keep their names and are not copied, because no picture could be made from them/);
  assert.ok(fs.existsSync(path.join(clips, 'C0009.MP4')), 'the damaged file is left as it is');
  assert.deepEqual(fs.readdirSync(library).filter((f) => /\.MP4$/i.test(f)).sort(),
    ['Pattern_Lab_Moving_Detail_001.MP4', 'Pattern_Lab_Moving_Detail_004.MP4', 'Pattern_Lab_Moving_Mood_002.MP4']);

  // Once the file can be read again and a picture is made, it can be described and named.
  const fix = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=10', '-t', '1', '-pix_fmt', 'yuv420p', path.join(clips, 'C0009.MP4')]);
  assert.equal(fix.status, 0, String(fix.stderr));
  run(root, 'scan', 'Trip');
  r = run(root, 'pictures', 'Trip');
  assert.doesNotMatch(r.out, /could not be made/);
  assert.doesNotMatch(listOf(work), /No picture could be made/);
  r = run(root, 'status', 'Trip');
  assert.match(r.out, /Next file without a description: row 3 \(C0009\.MP4\)/);
  fs.rmSync(root, { recursive: true, force: true });
});
