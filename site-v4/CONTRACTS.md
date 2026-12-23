# OS module contract

Twenty agents build the OS in parallel. This file is the seam between them.
Every module follows it, so integration is assembly rather than archaeology.

## Rule

Every module exports exactly one entry point:

```js
export function mount(ctx) { /* ... */ return { destroy() {} } }
```

`ctx` is the shared context below. **No module imports another module's
internals** — they talk through `ctx.bus` and `ctx.store`. Circular imports
are the failure this rule exists to prevent.

A module may receive `undefined` for a ctx field it depends on.
**Degrade, do not throw.** A missing subsystem must never white-screen the OS.

## Paths

```
js/os/wm.js          window manager
js/os/fs.js          virtual filesystem (IndexedDB)
js/os/explorer.js    file explorer app
js/os/startmenu.js   start menu
js/os/taskbar.js     taskbar + tray
js/os/desktop.js     desktop icon layer
js/os/boot.js        boot sequence
js/os/apps.js        app registry
js/os/contextmenu.js context menus
js/os/shortcuts.js   keyboard shortcut layer
js/os/theme.js       wallpaper / accent / day-night
js/os/state.js       state store + event bus
js/os/mobile.js      native phone layout
js/os/a11y.js        focus trap, live region, roving tabindex
js/os/persist.js     IndexedDB persistence
```

## ctx

Built once by OS12StateStore, passed to every `mount(ctx)`.

```
ctx.root      HTMLElement          the OS root
ctx.bus       { on, off, emit }    event bus
ctx.store     { get, set, patch }  state + window registry
ctx.fs        filesystem api        from fs.js

## The OS root element — pinned, do not invent another

**Correction — the shipped root is `#os-desktop`, not `#os-view`.**
OS20Integration's entry page builds:

    <section id="os-desktop" class="os" data-os-root hidden>

**Key on `.os` or on `[data-os-root]`, never on `#os-view`.** An earlier
revision of this contract pinned `#os-view`, which was my guess before any page
existed. Guessing a selector nobody had shipped is what produced OS14's dead
`.os-root` rule, so the rule now is: if a selector is not visible in
`works/os.html`, do not code against it.

There is no `.os-root` class. `ctx.root` resolves via `[data-os-root]`.

`.os` establishes `isolation: isolate` so it is a stacking context, which is
what stops a window at z-index 90 escaping above the taskbar at 500. Do not
remove it.


Z-index is declared once as custom properties on `.os` (OS13WindowCSS owns
this, so it stays the single source):

    --z-win:10   --z-win-focus:90   --z-chrome:500  --z-peek:600
    --z-mobile-switch:700  --z-search:700  --z-start:800
    --z-menu:900  --z-dialog:950  --z-boot:1000

Read them via `var(--z-chrome, 500)` so a module cannot drift from the scale.

**Geometry is never set in CSS.** The window manager writes
`left/top/width/height` inline. An inline declaration beats a stylesheet one,
so a `left: var(--x)` in CSS would silently do nothing. CSS owns transitions,
states and chrome only.

**`.win__body` has zero padding by design** so app padding never fights the
window's.
ctx.wm        window manager api    from wm.js
ctx.apps      app registry api     from apps.js
ctx.theme     theme api             from theme.js
ctx.shortcuts shortcut api         from shortcuts.js
ctx.a11y      a11y api              from a11y.js
```

## Window data shape

```
{
  id:      string,   // stable, persisted
  title:   string,
  icon:    string,   // inline SVG string
  state:   'open' | 'minimized' | 'maximized',
  focused: boolean,
  appId:   string    // slug from worlds.js, or 'sys:explorer'
}
```

## Window manager API — `ctx.wm`

```
open(appId, opts?)   -> window object
close(id)
minimize(id)
toggleMaximize(id)
focus(id)
list()               -> window[]
onChange(fn)         -> unsubscribe fn
```

The taskbar binds **directly** to `wm.onChange(fn)` and `wm.list()`. No DOM
scanning — that creates a second source of truth, which is the exact bug class
that already broke this OS.

App content renders into `.win__body` inside the window, never on the window
root, so app padding and chrome padding cannot fight.

## Events on `ctx.bus`

```
'win:open'      { id, appId }
'win:close'     { id, appId }
'win:focus'     { id }
'win:minimize'  { id }
'win:maximize'  { id, maximized }
'apps:changed'
'fs:changed'    { path }
'theme:changed' { accent, mode }
'os:ready'
'os:error'      { module, error }
```

## DOM contract

Every window root: `<section data-window data-window-id="<id>">`
State classes: `.is-focused`, `.is-minimized`, `.is-maximized`

```
.taskbar__task          one button per open window   (+ .is-focused)
.taskbar__task-icon
.taskbar__task-label
.taskbar__peek          hover preview                (+ .is-peeking)
.taskbar__tray
.taskbar__clock
.startmenu              (+ .is-open)
.start-item
.ctxmenu
.ctxmenu__item          (+ .is-danger)
.icon                   (+ .is-in, .is-selected)
.os-sr                  visually hidden live region
```

**Full BEM is canonical.** An earlier pinned list mixed conventions —
`.taskbar__items` was BEM but `.task-btn` and `.tray` were not. That
inconsistency was mine, and the BEM set wins.

**Tray indicator active flag: `[data-active="true"]`** — one convention, not
three. `.is-active` and `.has-focus` are dropped.

**Focused-window indicator:** `.taskbar__task-bar` if the builder emits it,
otherwise a `::after` on `.taskbar__task.is-focused`. Visible on the focused
button and only that button.

OS14ChromeCSS ships grouped selectors covering the older spellings too. Keep
those aliases until the OS is stable, then collapse — one line per part, no
visual consequence.

## Z-index

```
windows      10 – 100
chrome       500
peek         600
mobile switch 700
search panel 700
start menu   800
context menu 900
```

## Ownership grants

- `css/os/explorer.css` — **granted to OS3FileExplorer.** Scoped under
  `.fx-root`, namespaced `fx-*`, no overlap with chrome.css.
- `css/os/mobile.css` — **granted to OS15Mobile**, same rule.
- Any further app stylesheet: ask. The answer is yes provided it is
  namespaced and does not touch chrome.css or wm.css.

## Settled cross-module decisions

- **Chrome uses `var(--accent)`, not `--violet`,** so OS11ThemeSettings
  genuinely drives it. Re-tinting the environment per business is a core
  idea; a hardcoded violet defeats it.
- **Reduced motion is honoured in CSS** — both `[data-reduce-motion]` and
  `@media (prefers-reduced-motion: reduce)`. Correctness must not depend on JS
  setting an attribute.
- **Focus ring: 3px solid** on every interactive element, visible on both the
  paper ground and the ink bar.

## Hard floors

- Opening `/works/` fetches **zero** world assets.
- Opening an app costs **exactly one** world request. Never two.
- Zero horizontal overflow at 390 and 1440.
- Every module works under `prefers-reduced-motion: reduce`.
- No Docker, no build step, no dependencies, no TypeScript, no JSX.
- No mention of Dustin Brett, daedalOS, or Docker anywhere.
