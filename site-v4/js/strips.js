// ten slices of ten websites. pointing at one opens it, clicking goes in.
const box = document.getElementById('strips');
const items = [...box.children];
const open = (li) => items.forEach((el) => el.classList.toggle('open', el === li));

items.forEach((li) => {
  li.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') open(li); });
  li.addEventListener('focusin', () => { if (!li.matches(':active')) open(li); });
  // there's no hover on a touchscreen, so the first tap opens and the second goes in
  let touch = false;
  li.addEventListener('pointerdown', (e) => { touch = e.pointerType !== 'mouse' && !li.classList.contains('open'); }, true);
  li.addEventListener('click', (e) => { if (touch) { e.preventDefault(); touch = false; open(li); } });
});
open(items[2]);

addEventListener('keydown', (e) => {
  if (e.key === 'w' && !e.ctrlKey && !e.metaKey && !e.altKey) location.href = 'works/';
});
