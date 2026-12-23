// os/fs.js — the file system behind the desktop.
//
// Everything the OS shows as a file is a real file here: a row in IndexedDB,
// addressed by an absolute POSIX-ish path, with a type, a parent, timestamps
// and a size. Nothing in File Explorer, Start Menu or the desktop icons is a
// hardcoded list. Create a folder in the explorer and it exists on the next
// load; rename a world and both the folder and its app record follow.
//
// Why IndexedDB and not localStorage. A file system is a set of records read
// and written as groups — mkdir is a transaction, rename touches every
// descendant, a directory listing is a query. localStorage offers a single
// atomic string per key, so every operation here would be a read-modify-write
// with no way to be atomic, and there is nowhere to put a Blob. IndexedDB
// gives keyed stores, secondary indexes, transactions and binary values, which
// is exactly the shape of the problem. The data outlives a reload and clears
// only when the visitor says so.
//
// The schema, settled after weighing a normalised parent/child table against a
// flat one:
//
//   nodes   keyPath 'path'   one record per file and per folder, keyed by its
//           index 'parent'    full absolute path. The path is the primary key
//           index 'type'      precisely because it is unique and needs no
//                           surrogate: rename is delete+put, and a lookup is
//           { path, name,    one get. The 'parent' index is what makes
//             parent,        list(path) an index range scan rather than a
//             type,          filter over every row; 'type' exists so a query
//             created,       for "every app" is also an index scan.
//             modified,
//             size?, meta,
//             content? }
//
//   blobs   keyPath 'path'   binary payloads, split out so a 4 MB photo in
//           { path, data }    /Users/Aarav does not have to be deserialised
//                           every time the folder is listed.
//
//   meta    keyPath 'key'    small key/value table. It carries the seed
//           { key, value }   version, so the ten businesses are written once
//                           and never clobber a folder the visitor made.
//
// Three decisions worth defending:
//
//   Text lives on the node, binary lives in blobs. Reading a text file is a
//   single get; the explorer lists a folder without touching binary at all.
//
//   Deletes are synchronous cascades, not asynchronous garbage collection.
//   remove() collects the subtree inside the transaction and deletes it in the
//   same commit, so there is no window in which a parent is gone but its
//   children are still listed.
//
//   The ten businesses are seeded, not hardcoded. The explorer reads them from
//   the 'parent' index like any other folder. Deleting one leaves it deleted.
//
// Consumers: File Explorer (list/read/write/rename/delete + onChange), Start
// Menu (installedApps), desktop icons (list of '/Users/Aarav/Desktop').

import { WORLDS, bySlug } from '../worlds.js';
import { worldUrl } from '../os-shell.js';

// ── constants ───────────────────────────────────────────────────────────────

const DB_NAME = 'aarav-os-fs';
const DB_VERSION = 1;

const DIR = 'dir';
const FILE = 'file';

// Bumped whenever the seed below changes shape. A visitor on an older value
// gets the new seed; a visitor already on this one keeps whatever they have
// done to their own disk.
const SEED_VERSION = 2;

const NODE_STORE = 'nodes';
const BLOB_STORE = 'blobs';
const META_STORE = 'meta';

// ── path handling ───────────────────────────────────────────────────────────

/**
 * Collapse a path to its canonical form: absolute, single leading slash, no
 * trailing slash except on the root, no '.' or '..' segments, no empty
 * segments from doubled slashes. '..' at the root is absorbed rather than
 * escaping, because a visitor mashing keys in the rename box cannot be allowed
 * out of the disk.
 */
export function normalize(p) {
  const parts = String(p ?? '').split('/');
  const out = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') { out.pop(); continue; }
    out.push(part);
  }
  return '/' + out.join('/');
}

/** Join fragments into one canonical path. Absolute fragments reset the rest. */
export function join(...parts) {
  let acc = '';
  for (const part of parts) {
    if (part == null) continue;
    if (!acc || part.startsWith('/')) acc = part;
    else acc += '/' + part;
  }
  return normalize(acc);
}

/** Resolve a possibly-relative path against a base directory. */
export function resolve(base, p) {
  const s = String(p ?? '');
  return s.startsWith('/') ? normalize(s) : join(base ?? '/', s);
}

/** Parent directory of a path. The root is its own parent. */
export function dirname(p) {
  const n = normalize(p);
  if (n === '/') return '/';
  const at = n.lastIndexOf('/');
  return at <= 0 ? '/' : n.slice(0, at);
}

/** Last segment of a path. The root is named '/'. */
export function basename(p) {
  const n = normalize(p);
  return n === '/' ? '/' : n.slice(n.lastIndexOf('/') + 1);
}

/**
 * Whether `a` contains `b` — the test behind "delete this" refusing to delete
 * the disk, and behind a directory move refusing to move into itself.
 */
export function isAncestor(a, b) {
  const x = normalize(a);
  const y = normalize(b);
  if (x === y) return false;
  return x === '/' ? y !== '/' : y.startsWith(x + '/');
}

// ── errors ──────────────────────────────────────────────────────────────────

// A failed filesystem call names what went wrong in words an app can show.
// Plain Error subclasses, so `instanceof Error` still holds for any caller.
export class FSError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'FSError';
    this.code = code;
  }
}

const err = (code, message) => { throw new FSError(code, message); };

// ── IndexedDB plumbing ──────────────────────────────────────────────────────

const wrap = (req) => new Promise((res, rej) => {
  req.onsuccess = () => res(req.result);
  req.onerror = () => rej(req.error ?? new FSError('UNKNOWN', 'IndexedDB request failed'));
});

/**
 * Run `body` inside one transaction and resolve with its value once the
 * transaction commits. Committing is the point: a caller that resolves before
 * commit can read the next operation's state and see the old value.
 */
function transact(db, stores, mode, body) {
  return new Promise((res, rej) => {
    const tx = db.transaction(stores, mode);
    let value;
    let failed = false;
    tx.oncomplete = () => { if (!failed) res(value); };
    tx.onabort = () => { failed = true; rej(tx.error ?? new FSError('ABORT', 'transaction aborted')); };
    tx.onerror = () => { failed = true; rej(tx.error ?? new FSError('UNKNOWN', 'transaction failed')); };
    Promise.resolve(body(tx))
      .then((v) => { value = v; })
      .catch((e) => {
        failed = true;
        try { tx.abort(); } catch { /* already finished */ }
        rej(e);
      });
  });
}

/** Open (and on first run, create) the database. */
function openDatabase() {
  return new Promise((res, rej) => {
    let req;
    try {
      req = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (e) {
      rej(new FSError('UNAVAILABLE', 'This browser will not give the desktop a disk (IndexedDB blocked)'));
      return;
    }
    req.onupgradeneeded = (ev) => {
      const db = req.result;
      if (!db.objectStoreNames.contains(NODE_STORE)) {
        const nodes = db.createObjectStore(NODE_STORE, { keyPath: 'path' });
        // list(path) is the single hottest read in the OS: every explorer
        // paint, every breadcrumb, every menu open is an index range scan.
        nodes.createIndex('parent', 'parent', { unique: false });
        nodes.createIndex('type', 'type', { unique: false });
      }
      if (!db.objectStoreNames.contains(BLOB_STORE)) {
        db.createObjectStore(BLOB_STORE, { keyPath: 'path' });
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: 'key' });
      }
      void ev;
    };
    req.onsuccess = () => {
      const db = req.result;
      // Another tab asking for a newer version needs this one's connection to
      // go away first. Without this the upgrade hangs until the tab closes.
      db.onversionchange = () => db.close();
      res(db);
    };
    req.onerror = () => rej(req.error ?? new FSError('UNKNOWN', 'could not open the desktop disk'));
    req.onblocked = () => rej(new FSError('BLOCKED', 'another tab is holding the desktop disk'));
  });
}

// ── the file system ─────────────────────────────────────────────────────────

/**
 * Build a file system. `createFileSystem()` returns an independent instance;
 * the module exports one already-built `fs` that the whole OS shares.
 */
export function createFileSystem() {
  let dbp = null;          // the open connection, shared by every call
  const listeners = new Set();

  // Open at most once, ever. Concurrent callers on a cold disk would each open
  // their own connection and one of them would block the others' upgrade.
  const db = () => (dbp ??= openDatabase());

  // ── change notification ──
  // Callers get one payload per committed operation: what happened, and which
  // paths are now different. An explorer re-renders the directories it is
  // showing and ignores the rest.
  const emit = (type, paths) => {
    if (!paths || !paths.length) return;
    const detail = { type, paths: [...new Set(paths)] };
    for (const fn of [...listeners]) {
      try { fn(detail); } catch { /* a broken listener must not break the disk */ }
    }
    if (typeof document !== 'undefined') {
      document.dispatchEvent(new CustomEvent('os:fschange', { detail }));
    }
  };

  const now = () => Date.now();

  /** Build a node record. Kept in one place so shape is never improvised. */
  const makeNode = (path, type, extra = {}) => ({
    path,
    name: basename(path),
    parent: path === '/' ? null : dirname(path),
    type,
    created: now(),
    modified: now(),
    ...extra,
  });

  /** Direct children of a directory, folders first then by name. */
  const byIndex = (a, b) => {
    if (a.type !== b.type) return a.type === DIR ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  };

  // ── reads ──

  /** The node at `path`, or null. Never throws for a missing path. */
  async function stat(p) {
    const path = normalize(p);
    const d = await db();
    return transact(d, [NODE_STORE], 'readonly', (tx) =>
      wrap(tx.objectStore(NODE_STORE).get(path)).then((n) => n ?? null));
  }

  /** Whether anything exists at `path`. */
  async function exists(p) {
    return (await stat(p)) !== null;
  }

  /** Direct children of `path`, folders first. Empty for a missing folder. */
  async function list(p) {
    const path = normalize(p);
    const d = await db();
    return transact(d, [NODE_STORE], 'readonly', async (tx) => {
      const kids = await wrap(tx.objectStore(NODE_STORE).index('parent').getAll(path));
      return kids.sort(byIndex);
    });
  }

  /**
   * A node with its descendants attached as `children`, depth-first.
   * `depth` omitted means the whole subtree; pass a number to stop early, which
   * is how the Start Menu reads "apps and nothing below apps".
   */
  async function tree(p, { depth } = {}) {
    const node = await stat(p);
    if (!node) return null;
    if (node.type !== DIR) return node;
    const kids = await list(node.path);
    if (depth === 0 || kids.length === 0) return { ...node, children: [] };
    const max = depth == null ? Infinity : depth - 1;
    const children = await Promise.all(kids.map(async (kid) =>
      (kid.type === DIR && max > 0) ? tree(kid.path, { depth: max }) : kid));
    return { ...node, children: children.sort(byIndex) };
  }

  /** File contents as text. Folders have no contents. */
  async function readFile(p) {
    const node = await stat(p);
    if (!node) err('ENOENT', `no such file: ${normalize(p)}`);
    if (node.type !== FILE) err('EISDIR', `not a file: ${node.path}`);
    const d = await db();
    // Binary arrives as a Blob in a second store; text rides on the node.
    const blob = await transact(d, [BLOB_STORE], 'readonly', (tx) =>
      wrap(tx.objectStore(BLOB_STORE).get(node.path)).then((b) => b?.data ?? null));
    if (blob) return typeof blob === 'string' ? blob : await blob.text();
    return node.content ?? '';
  }

  /** File contents as a Blob, text or binary alike. */
  async function readBlob(p) {
    const node = await stat(p);
    if (!node) err('ENOENT', `no such file: ${normalize(p)}`);
    if (node.type !== FILE) err('EISDIR', `not a file: ${node.path}`);
    const d = await db();
    const blob = await transact(d, [BLOB_STORE], 'readonly', (tx) =>
      wrap(tx.objectStore(BLOB_STORE).get(node.path)).then((b) => b?.data ?? null));
    if (blob) return typeof blob === 'string' ? new Blob([blob]) : blob;
    return new Blob([node.content ?? ''], { type: node.mime || 'text/plain' });
  }

  /** File contents parsed as JSON. */
  async function readJSON(p) {
    return JSON.parse(await readFile(p));
  }

  // ── writes ──

  /**
   * Create a folder. `recursive` walks up and creates every missing ancestor,
   * which is what an explorer's "new folder" does when the visitor typed
   * something like /Documents/2026/Notes.
   */
  async function mkdir(p, { recursive = true, meta } = {}) {
    const path = normalize(p);
    if (path === '/') return null;                 // the root always exists
    const d = await db();

    const result = await transact(d, [NODE_STORE], 'readwrite', async (tx) => {
      const store = tx.objectStore(NODE_STORE);
      const missing = [];
      // Walk down from the root, remembering which segments are absent, so one
      // commit creates the whole chain and never leaves a hole.
      let at = '';
      for (const seg of path.slice(1).split('/')) {
        at += '/' + seg;
        const found = await wrap(store.get(at));
        if (found) {
          if (found.type !== DIR) err('ENOTDIR', `a file is in the way: ${at}`);
        } else {
          missing.push(at);
        }
      }
      if (!missing.length) {
        // mkdir is create-only, so an existing folder is left alone — except
        // for meta the caller explicitly passed, which is merged in rather
        // than silently dropped. Silently ignoring it is how a caller ends up
        // wondering why the file it just wrote has no icon.
        if (meta) {
          const self = await wrap(store.get(path));
          if (self) await wrap(store.put({ ...self, meta: { ...self.meta, ...meta } }));
        }
        return null;
      }
      if (!recursive && missing.length > 1) {
        err('ENOENT', `no such directory: ${dirname(path)}`);
      }
      for (const at2 of missing) {
        await wrap(store.put(makeNode(at2, DIR, { meta })));
      }
      return missing;
    });

    emit('create', result ?? []);
    return stat(path);
  }

  /**
   * Write a file, creating or replacing it. A Blob is stored in the blob store
   * and leaves no content on the node; a string rides on the node itself.
   */
  async function writeFile(p, content, { meta, mime } = {}) {
    const path = normalize(p);
    if (path === '/') err('EISDIR', 'cannot write to the root');
    const d = await db();
    const isBlob = typeof Blob !== 'undefined' && content instanceof Blob;
    const text = isBlob ? '' : String(content ?? '');
    // Bytes, not characters: a file of emoji is bigger than its length.
    const size = isBlob ? content.size : new TextEncoder().encode(text).byteLength;

    await transact(d, [NODE_STORE, BLOB_STORE], 'readwrite', async (tx) => {
      const nodes = tx.objectStore(NODE_STORE);
      const prior = await wrap(nodes.get(path));
      if (prior && prior.type === DIR) err('EISDIR', `is a folder: ${path}`);
      const parent = await wrap(nodes.get(dirname(path)));
      if (!parent) err('ENOENT', `no such directory: ${dirname(path)}`);

      const node = makeNode(path, FILE, {
        created: prior?.created ?? now(),
        size,
        mime: mime ?? prior?.mime,
        meta: { ...(prior?.meta ?? {}), ...(meta ?? {}) },
      });
      if (isBlob) delete node.content; else node.content = text;
      await wrap(nodes.put(node));

      const blobs = tx.objectStore(BLOB_STORE);
      const priorBlob = await wrap(blobs.get(path));
      if (isBlob) await wrap(blobs.put({ path, data: content }));
      else if (priorBlob) await wrap(blobs.delete(path));
    });

    emit('write', [path]);
    return stat(path);
  }

  /** Write a JSON file, pretty-printed so it is readable in a text editor. */
  async function writeJSON(p, value, opts = {}) {
    return writeFile(p, JSON.stringify(value, null, 2), opts);
  }

  /**
   * Every path at or under `path`, parents before children.
   * readdir -r, and the first half of every cascade.
   */
  async function collect(path) {
    const node = await stat(path);
    if (!node) return [];
    const out = [node];
    if (node.type !== DIR) return out;
    for (const kid of await list(path)) out.push(...await collect(kid.path));
    return out;
  }

  /**
   * Delete a file or folder. Folders need `recursive` (default true) because a
   * folder that still holds things is a real mistake, not a silent no-op.
   */
  async function remove(p, { recursive = true } = {}) {
    const path = normalize(p);
    if (path === '/') err('EPERM', 'cannot delete the root');
    const node = await stat(path);
    if (!node) err('ENOENT', `no such file or folder: ${path}`);
    // Checked before collect(), which recurses: by the time the subtree is
    // gathered, a full folder and an empty one look identical.
    if (node.type === DIR && !recursive && (await list(path)).length) {
      err('ENOTEMPTY', `folder is not empty: ${path}`);
    }
    const doomed = await collect(path);

    const d = await db();
    await transact(d, [NODE_STORE, BLOB_STORE], 'readwrite', async (tx) => {
      const nodes = tx.objectStore(NODE_STORE);
      const blobs = tx.objectStore(BLOB_STORE);
      // Children first, so an aborted commit never leaves a live child pointing
      // at a parent that no longer exists.
      for (const n of doomed.reverse()) {
        await wrap(nodes.delete(n.path));
        if (n.type === FILE) await wrap(blobs.delete(n.path));
      }
    });

    emit('delete', doomed.map((n) => n.path));
    return true;
  }

  /**
   * Rename or move, including a whole subtree. Every descendant's key is
   * rewritten in the same commit as the parent's, so nothing is ever seen
   * half-moved.
   */
  async function rename(from, to) {
    const src = normalize(from);
    let dest = normalize(to);
    if (src === '/') err('EPERM', 'cannot rename the root');
    if (src === dest) return stat(src);
    // Moving a folder inside itself would build a cycle that no traversal ends.
    if (isAncestor(src, dest)) err('EINVAL', 'cannot move a folder into itself');

    const nodes = await collect(src);
    const d = await db();
    const clash = await stat(dest);
    if (clash) err('EEXIST', `already exists: ${dest}`);

    await transact(d, [NODE_STORE, BLOB_STORE], 'readwrite', async (tx) => {
      const store = tx.objectStore(NODE_STORE);
      const blobs = tx.objectStore(BLOB_STORE);
      const targetParent = await wrap(store.get(dirname(dest)));
      if (!targetParent) err('ENOENT', `no such directory: ${dirname(dest)}`);

      for (const n of nodes) {
        // src -> dest for the node itself, src/x -> dest/x for everything under.
        const path = dest + n.path.slice(src.length);
        const record = {
          ...n,
          path,
          name: basename(path),
          parent: dirname(path),
          modified: now(),
        };
        await wrap(store.put(record));
        const blob = await wrap(blobs.get(n.path));
        if (blob) await wrap(blobs.put({ path, data: blob.data }));
      }
      // Only after the new keys are in: readers inside this transaction, and
      // any concurrent one, see either the old tree or the new one.
      for (const n of nodes) {
        await wrap(store.delete(n.path));
        if (n.type === FILE) await wrap(blobs.delete(n.path));
      }
    });

    emit('rename', nodes.map((n) => n.path + ' -> ' + dest + n.path.slice(src.length)));
    return stat(dest);
  }

  /** Move a node into a folder, keeping its name. */
  async function move(src, destDir) {
    const dir = normalize(destDir);
    if ((await stat(dir))?.type !== DIR) err('ENOENT', `no such folder: ${dir}`);
    return rename(src, join(dir, basename(src)));
  }

  /** Copy a node, optionally renaming it on the way in. */
  async function copy(src, destDir, asName) {
    const source = normalize(src);
    const dir = normalize(destDir);
    if ((await stat(dir))?.type !== DIR) err('ENOENT', `no such folder: ${dir}`);
    const dest = join(dir, asName ?? basename(source));
    const nodes = await collect(source);
    if (await stat(dest)) err('EEXIST', `already exists: ${dest}`);

    const d = await db();
    await transact(d, [NODE_STORE, BLOB_STORE], 'readwrite', async (tx) => {
      const store = tx.objectStore(NODE_STORE);
      const blobs = tx.objectStore(BLOB_STORE);
      for (const n of nodes) {
        const path = dest + n.path.slice(source.length);
        await wrap(store.put({ ...n, path, name: basename(path), parent: path === '/' ? null : dirname(path), created: now(), modified: now() }));
        const blob = await wrap(blobs.get(n.path));
        if (blob) await wrap(blobs.put({ path, data: blob.data }));
      }
    });

    emit('create', nodes.map((n) => n.path + ' -> ' + dest + n.path.slice(source.length)));
    return stat(dest);
  }

  // ── change subscription ──

  /**
   * Subscribe to committed changes. Returns an unsubscribe function, so a
   * window that closes tears its own listener down and the set stays small.
   */
  function onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  // ── the ten businesses ──
  //
  // Seeded once, then left alone. Each one is an ordinary folder under
  // /Applications holding an app.json, which is the whole point: File Explorer
  // lists them by reading the disk, so it cannot drift from the manifest, and
  // an explorer that can delete can also un-install one.

  const APP_DIR = '/Applications';
  const DESKTOP_DIR = '/Users/Aarav/Desktop';
  const DOCUMENTS_DIR = '/Users/Aarav/Documents';
  // System apps live apart from installable ones. A visitor deleting an app
  // works in /Applications/; the file manager must be out of reach there.
  const SYSTEM_DIR = '/System';
  const EXPLORER_DIR = '/System/explorer';

  /** The manifest for one business, as stored on disk and as returned by list(). */
  const appMeta = (w) => ({
    app: true,
    slug: w.slug,
    name: w.name,
    trade: w.trade,
    line: w.line,
    icon: w.icon,
    accent: w.accent,
    opens: w.opens,
    url: worldUrl(w.slug),
  });

  /**
   * The structure the machine cannot boot without: the root, the home folders,
   * and the system apps. Checked on EVERY open, not once.
   *
   * This is deliberately separate from the versioned seed below. A version
   * marker means "this disk already got the content seed", so it short-circuits
   * every later run — which is right for content (a deleted business stays
   * deleted) and badly wrong for structure. If structural repair were behind
   * that gate, one deleted /System/explorer would brick the file manager
   * permanently, because no future seed would ever run again. A visitor cannot
   * be allowed to break the machine, so the machine repairs itself every open.
   */
  async function ensureStructure() {
    const d = await db();
    const repaired = await transact(d, [NODE_STORE], 'readwrite', async (tx) => {
      const store = tx.objectStore(NODE_STORE);
      const put = async (path, node) => {
        if (await wrap(store.get(path))) return false;
        await wrap(store.put(node));
        return true;
      };

      // The root is a real record, not an implicit case in every reader. That
      // keeps one rule everywhere — "does this parent exist?" — and gives the
      // explorer a node to name when someone opens the top of the disk.
      const added = [];
      if (await put('/', makeNode('/', DIR, { meta: { system: true, label: 'This Disk', root: true } }))) added.push('/');
      if (await put(APP_DIR, makeNode(APP_DIR, DIR, { meta: { system: true, label: 'Applications' } }))) added.push(APP_DIR);
      if (await put(SYSTEM_DIR, makeNode(SYSTEM_DIR, DIR, { meta: { system: true, label: 'System' } }))) added.push(SYSTEM_DIR);
      if (await put('/Users', makeNode('/Users', DIR, { meta: { system: true } }))) added.push('/Users');
      if (await put('/Users/Aarav', makeNode('/Users/Aarav', DIR, { meta: { system: true, home: true } }))) added.push('/Users/Aarav');
      for (const p of [DESKTOP_DIR, DOCUMENTS_DIR, '/Users/Aarav/Downloads']) {
        if (await put(p, makeNode(p, DIR, { meta: { system: true } }))) added.push(p);
      }

      // The file manager is part of the machine, not something a visitor
      // installs, so it lives under /System/ rather than /Applications/. That
      // separation is load-bearing: a visitor deleting "an app" walks
      // /Applications/, and must not be able to take the OS's own file manager
      // with them. It is a real node with real metadata so an explorer that
      // opens /System/ shows something, but its app id belongs to the registry
      // (apps.js) and the window manager, never to meta.app — which is a
      // boolean, tested only for truthiness.
      if (await put(EXPLORER_DIR, makeNode(EXPLORER_DIR, DIR, {
        meta: { system: true, app: true, id: 'sys:explorer', label: 'File Explorer' },
      }))) added.push(EXPLORER_DIR);

      return added;
    });
    if (repaired.length) emit('create', repaired);
    return repaired;
  }

  /**
   * The ten businesses, written once per SEED_VERSION. Put-if-absent
   * throughout, so a returning visitor who renamed, edited or deleted an app
   * keeps that decision: content is theirs, not ours to restore.
   */
  async function seed() {
    const d = await db();
    const marker = await transact(d, [META_STORE], 'readonly', (tx) =>
      wrap(tx.objectStore(META_STORE).get('seed')).then((r) => r?.value ?? 0));
    if (marker >= SEED_VERSION) return false;

    const added = await transact(d, [NODE_STORE, META_STORE], 'readwrite', async (tx) => {
      const store = tx.objectStore(NODE_STORE);
      const put = async (path, node) => {
        if (await wrap(store.get(path))) return null;
        await wrap(store.put(node));
        return path;
      };
      const addedPaths = [];
      for (const w of WORLDS) {
        const dir = `${APP_DIR}/${w.slug}`;
        const meta = appMeta(w);
        if (await put(dir, makeNode(dir, DIR, { meta }))) addedPaths.push(dir);
        const file = `${dir}/app.json`;
        if (await put(file, {
          ...makeNode(file, FILE, { size: 0, mime: 'application/json', meta: { app: true, slug: w.slug } }),
          content: JSON.stringify(meta, null, 2),
        })) addedPaths.push(file);
      }

      await wrap(tx.objectStore(META_STORE).put({ key: 'seed', value: SEED_VERSION }));
      return addedPaths;
    });
    if (added.length) emit('create', added);
    return true;
  }


  /**
   * Open the disk and make it usable: structure repaired first (every time),
   * then the versioned content seed. Safe to call any number of times, and safe
   * to call concurrently — the connection is opened once and shared.
   */
  async function open() {
    const d = await db();
    await ensureStructure();
    await seed();
    return d;
  }

  /** Apps on disk, from the 'parent' index — never from the manifest. */
  async function installedApps() {
    const rows = await list(APP_DIR);
    return rows.filter((n) => n.type === DIR && n.meta?.app);
  }

  /**
   * "Install" a business onto the desktop: a real file in a real folder, with
   * a launcher the window manager can open. Removing it removes the file.
   */
  async function installApp(slug) {
    const w = bySlug(slug);
    if (!w) err('ENOENT', `no such business: ${slug}`);
    await mkdir(DESKTOP_DIR, { recursive: true });
    const shortcut = `${DESKTOP_DIR}/${w.slug}.app`;
    await writeJSON(shortcut, { ...appMeta(w), installedAt: now() }, { meta: { app: true, slug, shortcut: true } });
    return stat(shortcut);
  }

  async function uninstallApp(slug) {
    const shortcut = `${DESKTOP_DIR}/${slug}.app`;
    if (await exists(shortcut)) await remove(shortcut, { recursive: true });
    return true;
  }

  return {
    // lifecycle
    open, seed, ensureStructure,
    // reads
    stat, exists, list, tree, readFile, readBlob, readJSON,
    // writes
    mkdir, writeFile, writeJSON, remove, rename, move, copy,
    // notifications
    onChange,
    // paths
    APP_DIR, DESKTOP_DIR, DOCUMENTS_DIR, SYSTEM_DIR, EXPLORER_DIR,
    // the ten businesses
    installedApps, installApp, uninstallApp, appMeta,
  };
}

/** The file system the whole OS shares. */
export const fs = createFileSystem();

export const ROOT = '/';
export const DIR_TYPE = DIR;
export const FILE_TYPE = FILE;
export { WORLDS };

/**
 * The contract's entry point. `mount(ctx)` opens the disk, seeds it on a first
 * visit, and republishes every committed change on the shared bus as
 * 'fs:changed', so explorers, the start menu and desktop icons all refresh off
 * one source of truth instead of each polling.
 *
 * It resolves once the disk is ready, so a caller who awaits `mount(ctx)` knows
 * every later `ctx.fs.list(...)` hits a seeded disk rather than racing the
 * seed. A browser that refuses IndexedDB — private windows, storage disabled —
 * resolves with `fs: null` and emits 'os:error' rather than throwing: the OS
 * still runs, it just has no disk, and it says why.
 */
export async function mount(ctx = {}) {
  const { bus } = ctx;
  try {
    await fs.open();
  } catch (error) {
    bus?.emit?.('os:error', { module: 'fs', error });
    return { fs: null, destroy() {} };
  }

  const off = fs.onChange((detail) => {
    for (const path of detail.paths) bus?.emit?.('fs:changed', { path, type: detail.type });
  });

  return { fs, destroy() { off(); } };
}