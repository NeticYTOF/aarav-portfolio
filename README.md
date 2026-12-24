# aarav-portfolio

![no build](https://img.shields.io/badge/build-none-brightgreen) ![made of](https://img.shields.io/badge/made%20of-html%20%2B%20css%20%2B%20js-blue)

my site. a single html file, a bit of css, and a heap of javascript that renders everything out
of pixels because apparently that's my thing now.

the homepage is mumbai at dusk, with the same city at sunrise tucked underneath it, a local train
running between the projects, and a different pixel world behind each section - one piece, jjk,
brooklyn 99, my own nonsense. all of it is canvas. the only actual images in the whole thing are
the ocean photo on the wanted poster and my face. no build step, no framework, no dependencies.
just files, which is the one thing i got right.

site-v4 is ten made up businesses, each with its own complete website, plus a contract for a fake
operating system i keep meaning to finish. that folder is the most fun part of the repo and also
the least finished. the rest is rough the way hand written js always is: no tests, every drawing
function is me nudging numbers until it looks less wrong, and the art is hand-done pixel by pixel
so some of it is straight up bad. and it really only gets looked at in chrome, sorry firefox.

## running it

you need a server. double clicking index.html won't work, since the js uses modules and modules
don't load over file://

    python3 -m http.server 8000

then open http://localhost:8000

the ten worlds live at http://localhost:8000/site-v4/ - keep the trailing slash, vercel serves
it the same way.

that's it. no npm, no build, no env vars, nothing to install.
