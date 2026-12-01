/* =====================================================================
   LIMITED — the scanner effect (p5.js)

   How it works, in short:
   • Bootstrap runs the carousel (the slides, arrows and swiping).
   • When Bootstrap starts moving to a photo slide, we hide the real
     photo and p5 takes over: every frame, draw() paints only the part
     of the photo the light has already passed, plus the light itself.
   • When the light reaches the far edge, p5 clears its canvas and the
     real photo is switched back on underneath. You can't see the swap
     because p5 drew it in exactly the same spot.
   ===================================================================== */


// ---------- SETTINGS (safe to change) --------------------------------

const SCAN_DURATION = 2600;   // milliseconds for one whole scan
const WARM_UP       = 0.07;   // first 7% of the time: light switches on at the right edge
const COOL_DOWN     = 0.93;   // last 7% of the time: light switches off at the left edge

const LIGHT_COLOR = [247, 255, 252];   // the thin bright line (R, G, B)
const GLOW_COLOR  = [140, 255, 215];   // the soft glow around the line
const HAZE_COLOR  = [205, 255, 238];   // the afterglow trailing behind the line
const GLOW_WIDTH  = 240;               // how wide the glow spreads, in pixels
const HAZE_LENGTH = 0.22;              // afterglow length, as a fraction of the photo's width


// ---------- VARIABLES -------------------------------------------------

let carouselEl;       // the Bootstrap carousel (the <div id="limited">)
let carousel;         // Bootstrap's controller for it (has .next() and .prev())
let canvasEl;         // p5's <canvas> element
let pictures = {};    // p5 copies of every photo, looked up by file name
let scan = null;      // the scan in progress, or null when nothing is scanning


// ---------- SETUP: runs once when the page has loaded ----------------

function setup() {
  carouselEl = document.getElementById("limited");
  carousel   = bootstrap.Carousel.getOrCreateInstance(carouselEl);

  // Make a canvas exactly the size of the carousel and put it inside it
  // (style.css positions it on top of the slides).
  const inner = carouselEl.querySelector(".carousel-inner");
  const cnv = createCanvas(inner.offsetWidth, inner.offsetHeight);
  cnv.parent(carouselEl);
  canvasEl = cnv.elt;

  // Load a p5 copy of each photo so p5 can draw it slice by slice.
  // (The browser already has the files, so this doesn't download them twice.)
  for (const img of document.querySelectorAll(".scan-photo")) {
    const file = img.getAttribute("src");
    loadImage(file, loaded => { pictures[file] = loaded; });
  }

  // Listen to Bootstrap: "slide.bs.carousel" fires every time a slide change starts.
  carouselEl.addEventListener("slide.bs.carousel", event => {
    stopScan();                                        // finish any scan still running
    const photo = event.relatedTarget.querySelector(".scan-photo");
    if (photo) startScan(photo);                       // only photo slides get scanned
    updateCounterAndArrows(event.to);
  });

  updateCounterAndArrows(0);
}


// ---------- DRAW: runs about 60 times a second -----------------------

function draw() {
  clear();                       // wipe last frame (canvas becomes see-through)
  if (scan === null) return;     // nothing to do

  // How far through the scan are we? 0 = just started, 1 = finished.
  const t = (millis() - scan.startTime) / SCAN_DURATION;
  if (t >= 1) {
    stopScan();
    return;
  }

  // Where is the photo on screen, measured from the canvas's top-left corner?
  const photoBox  = scan.img.getBoundingClientRect();
  const canvasBox = canvasEl.getBoundingClientRect();
  const x = photoBox.left - canvasBox.left;
  const y = photoBox.top  - canvasBox.top;
  const w = photoBox.width;
  const h = photoBox.height;
  if (w === 0) return;           // slide not on screen yet

  // Position of the light. During the warm-up it waits at the right edge,
  // then it travels to the left edge, easing in and out.
  let travel = constrain(map(t, WARM_UP, COOL_DOWN, 0, 1), 0, 1);
  travel = (1 - cos(PI * travel)) / 2;          // smooth start and stop
  const lightX = lerp(x + w, x, travel);        // right edge → left edge

  // Brightness of the light: fades on, stays on, fades off (0 to 1).
  let brightness = 1;
  if (t < WARM_UP)   brightness = t / WARM_UP;
  if (t > COOL_DOWN) brightness = (1 - t) / (1 - COOL_DOWN);

  drawScannedPart(x, y, w, h, lightX);
  drawHaze(x, y, w, h, lightX, brightness);
  drawLight(y, h, lightX, brightness);
}


// ---------- DRAWING HELPERS ------------------------------------------

// The part of the photo to the right of the light (already scanned).
function drawScannedPart(x, y, w, h, lightX) {
  const pic = pictures[scan.file];
  if (!pic) return;                         // photo not loaded yet
  const shownWidth = x + w - lightX;        // on screen
  if (shownWidth <= 0) return;

  // Same slice, measured in the photo file's own pixels
  const sliceStart = (lightX - x) / w * pic.width;
  const sliceWidth = pic.width - sliceStart;

  // image(picture, where-x, where-y, width, height, from-x, from-y, from-width, from-height)
  image(pic, lightX, y, shownWidth, h, sliceStart, 0, sliceWidth, pic.height);
}

// A soft glow on the freshly scanned side, fading out to the right.
function drawHaze(x, y, w, h, lightX, brightness) {
  const hazeLength = w * HAZE_LENGTH;
  blendMode(SCREEN);                        // brightens what's underneath, like light does
  strokeWeight(1);
  for (let i = 0; i < hazeLength; i++) {
    const hx = lightX + i;
    if (hx > x + w) break;                  // don't go past the photo's edge
    const fade = pow(1 - i / hazeLength, 2);   // strong near the light, fading fast
    stroke(HAZE_COLOR[0], HAZE_COLOR[1], HAZE_COLOR[2], 80 * fade * brightness);
    line(hx, y, hx, y + h);
  }
  blendMode(BLEND);                         // back to normal drawing
}

// The light bar: a soft glow made of 1-pixel lines that get fainter the
// further they are from the centre, then a bright thin line on top.
function drawLight(y, h, lightX, brightness) {
  const top    = y - h * 0.015;             // poke out slightly above and below the photo
  const bottom = y + h * 1.015;
  const half   = GLOW_WIDTH / 2;

  strokeWeight(1);
  for (let d = -half; d <= half; d++) {
    // two "bell curves" added together: a tight bright one and a wide faint one
    const tight = exp(-pow(d / 7, 2));
    const wide  = exp(-pow(d / (half * 0.35), 2));
    const alpha = (150 * tight + 40 * wide) * brightness;
    stroke(GLOW_COLOR[0], GLOW_COLOR[1], GLOW_COLOR[2], alpha);
    line(lightX + d, top, lightX + d, bottom);
  }

  const height = bottom - top;
  noStroke();
  fill(255, 255, 255, 200 * brightness);    // white halo
  rect(lightX - 2, top, 4, height);
  fill(LIGHT_COLOR[0], LIGHT_COLOR[1], LIGHT_COLOR[2], 255 * brightness);   // the core line
  rect(lightX - 1, top, 2, height);
}


// ---------- STARTING AND STOPPING A SCAN -----------------------------

function startScan(img) {
  const file = img.getAttribute("src");
  scan = { img: img, file: file, startTime: millis() };
  // Hide the real photo while p5 draws it (only if p5's copy is ready).
  if (pictures[file]) img.classList.add("is-scanning");
}

function stopScan() {
  if (scan !== null) scan.img.classList.remove("is-scanning");   // real photo back on
  scan = null;
  clear();
}


// ---------- COUNTER AND ARROWS ---------------------------------------

function updateCounterAndArrows(slideNumber) {
  const slides = [...carouselEl.querySelectorAll(".carousel-item")];
  const photoSlides = slides.filter(s => s.querySelector(".scan-photo"));
  const photoNumber = photoSlides.indexOf(slides[slideNumber]);   // -1 if it's a text slide

  const counter = document.getElementById("counter");
  if (photoNumber >= 0) {
    counter.textContent = nf(photoNumber + 1, 2) + " / " + nf(photoSlides.length, 2);
  } else {
    counter.textContent = "";
  }

  // Hide the left arrow on the first slide and the right arrow on the last.
  carouselEl.querySelector(".carousel-control-prev").classList.toggle("is-hidden", slideNumber === 0);
  carouselEl.querySelector(".carousel-control-next").classList.toggle("is-hidden", slideNumber === slides.length - 1);
}


// ---------- KEYBOARD AND WINDOW SIZE ---------------------------------

// Left / right arrow keys move through the slides.
function keyPressed() {
  if (keyCode === RIGHT_ARROW) carousel.next();
  if (keyCode === LEFT_ARROW)  carousel.prev();
}

// Keep the canvas the same size as the carousel when the window changes.
function windowResized() {
  const inner = carouselEl.querySelector(".carousel-inner");
  resizeCanvas(inner.offsetWidth, inner.offsetHeight);
}
