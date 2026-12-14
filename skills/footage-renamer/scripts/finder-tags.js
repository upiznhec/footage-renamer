// Adds, removes or reads Finder tags with macOS's own file API (NSURL tag names), so footage.mjs
// needs no extra tool for its tags command. A file's other tags are kept.
//
//   osascript -l JavaScript finder-tags.js add|remove|read <list.json>
//
// list.json holds [{ "path": "/full/path/to/file", "tag": "the tag" }]. add and remove print how
// many files changed; a file that already has the tag (add) or does not have it (remove) is left
// as it is, so running it again is safe. read prints each file's tags as JSON.
ObjC.import('Foundation');

function tagsOf(url) {
  const ref = Ref();
  url.getResourceValueForKeyError(ref, $.NSURLTagNamesKey, null);
  const v = ref[0];
  return v && !v.isNil() ? ObjC.deepUnwrap(v) : [];
}

function run(argv) {
  const mode = argv[0];
  const text = ObjC.unwrap($.NSString.stringWithContentsOfFileEncodingError(argv[1], $.NSUTF8StringEncoding, null));
  const read = [];
  let changed = 0;
  for (const it of JSON.parse(text)) {
    const url = $.NSURL.fileURLWithPath(it.path);
    const have = tagsOf(url);
    if (mode === 'read') { read.push(have); continue; }
    let next;
    if (mode === 'add') {
      if (have.indexOf(it.tag) >= 0) continue;
      next = have.concat([it.tag]);
    } else if (mode === 'remove') {
      if (have.indexOf(it.tag) < 0) continue;
      next = have.filter((t) => t !== it.tag);
    } else throw new Error('Use add, remove or read.');
    const err = Ref();
    if (!url.setResourceValueForKeyError($(next), $.NSURLTagNamesKey, err)) {
      const why = err[0] && !err[0].isNil() ? ObjC.unwrap(err[0].localizedDescription) : 'unknown error';
      throw new Error(`${changed} file(s) changed, then could not change the tags of ${it.path}: ${why}`);
    }
    changed++;
  }
  return mode === 'read' ? JSON.stringify(read) : String(changed);
}
