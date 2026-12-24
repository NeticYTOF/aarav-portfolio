# aarav-portfolio

![no build](https://img.shields.io/badge/build-none-brightgreen) ![made of](https://img.shields.io/badge/made%20of-html%20%2B%20css%20%2B%20js-blue)

My site. One html file, some css, and a pile of javascript that draws everything out of pixels because apparently that's what I do now.

The main page is mumbai at dusk with the same city at sunrise underneath it, a local train that runs between the projects, and a different pixel world behind every section - one piece, jjk, brooklyn 99, my own nonsense. It's all canvas. The only real images in the whole thing are the ocean photo on the wanted poster and my face. There is no build step, no framework, no dependencies. It's just files, which is the one thing I got right.

site-v4 is ten made up businesses that each got their own complete website, plus a contract for a fake operating system I keep meaning to finish. That folder is the most fun part of the repo and also the least finished. The rest is rough the way hand written js is always rough: no tests, every drawing function is me nudging numbers until it looks less wrong, and the art is pixel by pixel by hand so some of it is straight up bad. It also only really gets looked at in Chrome, sorry Firefox.

## running it

You need a server. Double clicking index.html will not work, the js is modules and modules do not load off file://

    python3 -m http.server 8000

then open http://localhost:8000

The ten worlds are at http://localhost:8000/site-v4/ - keep the trailing slash, vercel serves it that way as well.

That's it. No npm, no build, no env vars, nothing to install.
