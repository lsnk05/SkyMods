'use strict';

const $ = (sel, root = document) => root.querySelector(sel);
const all = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const listen = (sel, event, handler) => all(sel).forEach(node => node.addEventListener(event, handler));
const asset = (name, type = 'webp') => 'assets/' + name + '.' + type;
const num = n => String(n).padStart(2, '0');
const pressed = (btn, value) => btn.setAttribute('aria-pressed', String(value));
const scenes = [
  ['bush', 'Savanna', 'A light aircraft on red earth among acacias'],
  ['palms', 'Tropical palms', 'Palm trees rising above dense vegetation and rooftops'],
  ['forest', 'Temperate forest', 'A stand of trees and mossy boulders in the mist'],
  ['snow', 'Winter hills', 'A snowy hillside under blue clouds at dusk'],
  ['savanna', 'Last light', 'An orange sunset over a savanna airstrip'],
  ['farm', 'Farmland', 'A field of corn beside the airfield']
];
const regions = [
  ['Savanna', 'savanna', 'Across the African and Australian savannas, open stands of acacia break up the grassland. Dry tufts and scattered stones leave stretches of red earth exposed.'],
  ['Temperate & taiga', 'forest', 'Birch and young pines grow in groups. Moss, ferns and fallen trunks fill the shade beneath them. Tall grasses follow the edges of clearings.'],
  ['Mediterranean', 'med', 'Stone pines, cypress and olive trees rise above juniper and yellow flowering scrub. Look for pockets of sage and asphodel on open ground.'],
  ['Desert', 'desert', 'Dunes give way to gravel, low shrubs and clumps of dry grass. Look for tall cacti in North America and clusters of Canary Island date palms across the Middle East.'],
  ['Tropics', 'tropics', 'In deep jungle, vines and strangler figs climb trees up to 50 metres tall. On tropical islands and near cities, a lighter canopy of palms opens above bamboo and ferns.']
];
const header = $('header');
const menu = $('.menu');
const sections = all('main section');
const links = all('header a[href^="#"]');

function syncHeader() {
  header.classList.toggle('solid', window.scrollY > 35);
  const section = sections.filter(s => s.getBoundingClientRect().top <= header.offsetHeight + 36).pop();
  for (const link of links) {
    if (section && link.hash === '#' + section.id && !link.matches('.brand')) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}
function setMenu(on) {
  header.classList.toggle('open', on);
  menu.setAttribute('aria-expanded', String(on));
}
menu.onclick = () => setMenu(!header.classList.contains('open'));
listen('header a','click', () => setMenu(false));
document.addEventListener('click', e => { if (!header.contains(e.target)) setMenu(false); });
header.addEventListener('focusout', e => { if (!header.contains(e.relatedTarget)) setMenu(false); });
window.addEventListener('scroll', syncHeader, {passive:true});
window.addEventListener('resize', () => {setMenu(false); syncHeader();});
syncHeader();

// The atlas and the sound examples share a separate player.
const audio = new Audio();
const regionSound = $('.region .ambient');
let player = null;
let noticeTimer;
function notice(text) {
  clearTimeout(noticeTimer);
  $('#status').textContent = text;
  noticeTimer = setTimeout(() => $('#status').textContent = '', 5000);
}
function audioState() {
  GGRMusic.setPreview(Boolean(player));
  for (const button of all('[data-clip]')) pressed(button, player === button);
  $('.sound-label',regionSound).textContent = player === regionSound ? 'Stop recording' : 'Listen to the ' + ({savanna:'savanna', desert:'desert', forest:'forest', tropics:'jungle', med:'scrubland'})[regionSound.dataset.clip];
}
function stopAudio() {
  audio.pause();
  player = null;
  audioState();
}
function startAudio(button) {
  audio.pause();
  player = button;
  audio.volume = .7;
  audio.src = asset(button.dataset.clip,'mp3');
  audioState();
  audio.play().catch(err => {
    if (err.name === 'AbortError' || player !== button) return;
    stopAudio();
    notice('Could not play this sound. Check that the assets folder is present.');
  });
}
audio.addEventListener('ended',stopAudio);
listen('[data-clip]', 'click', e => player === e.currentTarget ? stopAudio() : startAudio(e.currentTarget));
document.addEventListener('visibilitychange', () => {if (document.hidden) stopAudio();});

function onSwipe(el, move) {
  let origin;
  el.addEventListener('touchstart', e => {
    origin = e.touches.length === 1 ? e.touches[0] : null;
  }, {passive:true});
  el.addEventListener('touchend', e => {
    if (!origin) return;
    const t = e.changedTouches[0], dx = origin.clientX - t.clientX;
    if (Math.abs(dx) > 50 && Math.abs(dx) > 1.6 * Math.abs(origin.clientY - t.clientY)) move(Math.sign(dx));
    origin = null;
  }, {passive:true});
}
const slides = scenes.slice(0,5);
let current = 0;
slides.forEach(([file, name], i) => {
  if (i) {
    const slide = document.createElement('div');
    slide.className = 'scene';
    slide.style.backgroundImage = 'url(' + asset(file) + ')';
    $('.landscape').append(slide);
  }
  const button = document.createElement('button');
  button.className = 'thumb';
  button.setAttribute('aria-label','Show ' + name);
  button.innerHTML = '<img src="' + asset(file) + '" alt="">';
  button.onclick = () => showScene(i);
  $('.thumbs').append(button);
});
function showScene(i) {
  current = (i + slides.length) % slides.length;
  const [,name,desc] = slides[current];
  all('.scene').forEach((el,n) => el.classList.toggle('active', current === n));
  all('.thumb').forEach((el,n) => pressed(el,current === n));
  $('#scene-name').textContent = name + '. ' + desc;
}
$('.hero .next').onclick = () => showScene(current + 1);
$('.hero .prev').onclick = () => showScene(current - 1);
onSwipe($('.hero'), dir => showScene(current + dir));
showScene(0);

const features = all('.feature-list details');
const figure = $('.feature-shot'), film = $('video',figure), playback = $('.film');
const mobile = matchMedia('(max-width:760px)');
const stills = matchMedia('(prefers-reduced-motion: reduce)');
let currentFeature = features[0], played = false, visible = false;
function filmState() {
  $('use',playback).setAttribute('href', film.ended ? '#again' : film.paused ? '#play' : '#pause');
  playback.setAttribute('aria-label', (film.ended ? 'Replay' : film.paused ? 'Play' : 'Pause') + ' scene');
}
function runFilm() {
  played = true;
  const url = asset(currentFeature.dataset.photo,'mp4');
  if (film.getAttribute('src') !== url) film.src = url;
  film.muted = true;
  film.play().catch(filmState);
}
film.onplaying = () => {film.classList.add('ready');filmState();};
film.onpause = film.onended = filmState;
film.onerror = () => {film.classList.remove('ready');filmState();};
playback.onclick = () => film.paused ? runFilm() : film.pause();
function placeFigure() {
  if (mobile.matches) $('summary',currentFeature).after(figure);
  else $('.showcase').prepend(figure);
}
function tryPreview() {
  if (visible && !played && !stills.matches && !navigator.connection?.saveData && !document.hidden) runFilm();
}
mobile.addEventListener('change',placeFigure);
placeFigure();
new IntersectionObserver(entries => {
  visible = entries[entries.length-1].intersectionRatio >= .28;
  if (visible) tryPreview();
  else film.pause();
}, {threshold:.28}).observe(figure);

features.forEach((panel, index) => {
  $('summary',panel).onclick = e => {
    if (player && $('.clips').contains(player)) stopAudio();
    if (panel.open) return;
    e.preventDefault();
    features.forEach(item => item.open = item === panel);
    currentFeature = panel;
    placeFigure();
    film.pause();
    film.classList.remove('ready');
    film.removeAttribute('src');
    film.load();
    played = false;
    filmState();
    const shot = $('img',figure);
    shot.src = asset(panel.dataset.photo);
    shot.alt = panel.dataset.alt;
    $('figcaption span:first-child',figure).textContent = num(index + 1) + ' / ' + num(features.length);
    $('figcaption span:last-child',figure).textContent = panel.dataset.caption;
    if (mobile.matches) panel.scrollIntoView({block:'nearest'});
    tryPreview();
  };
});
// The atlas uses the same numeric climate groups as the V61 coverage data.
const map = $('.map canvas');
const ctx = map.getContext('2d');
const rows = terrainAtlas.length, cols = terrainAtlas[0].length;
function drawAtlas(group) {
  ctx.clearRect(0,0,map.width,map.height);
  const scale = map.width / cols;
  for (let y=0;y<rows;y++) for(let x=0;x<cols;x++) {
    const id = Number(terrainAtlas[y][x]);
    if (!id) continue;
    ctx.beginPath();
    ctx.fillStyle = id === group ? '#ff753a' : (id === 6 ? '#363e39' : '#6a756c');
    ctx.arc((x+.5)*scale,(y+.5)*scale,scale*(id === group ? .44 : .375),0,2*Math.PI);
    ctx.fill();
  }
}
function chooseRegion(id) {
  const [name,clip,text] = regions[id-1];
  const replay = player === regionSound && regionSound.dataset.clip !== clip;
  all('[data-zone]').forEach(btn => pressed(btn, Number(btn.dataset.zone) === id));
  $('.region h3').textContent = name;
  $('.region p').textContent = text;
  regionSound.dataset.clip = clip;
  map.setAttribute('aria-label', name + ' regions highlighted in orange. ' + text);
  drawAtlas(id);
  if (replay) startAudio(regionSound);
  else audioState();
}
function zoneAt(event) {
  const box = map.getBoundingClientRect();
  const x = Math.floor((event.clientX - box.left) * cols / box.width);
  const y = Math.floor((event.clientY - box.top) * rows / box.height);
  const id = Number(terrainAtlas[y]?.[x]);
  return regions[id-1] ? id : 0;
}
listen('[data-zone]','click',e => chooseRegion(Number(e.currentTarget.dataset.zone)));
map.onclick = e => {const id = zoneAt(e); if(id) chooseRegion(id);};
map.onmousemove = e => map.style.cursor = zoneAt(e) ? 'pointer' : 'default';
chooseRegion(1);

listen('[data-method]','click',e => {
  for (const button of all('[data-method]')) {
    pressed(button,button === e.currentTarget);
    $('#' + button.dataset.method).hidden = button !== e.currentTarget;
  }
});
const trailer = $('#trailer'), video = $('video',trailer), viewer = $('#viewer');
listen('[data-video]', 'click', () => {
  trailer.showModal();
  stopAudio();
  film.pause();
  video.play().catch(err => { if (err.name !== 'AbortError') video.controls = true; });
});
trailer.addEventListener('close', () => video.pause());
listen('[data-close]', 'click', e => e.currentTarget.closest('dialog').close());
listen('dialog', 'click', e => {
  if (e.target !== e.currentTarget) return;
  const box = e.target.getBoundingClientRect();
  if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) e.target.close();
});
const gallery = [1,2,3,4,5,0].map(i => scenes[i]);
let photo = 0;
function displayPhoto(index) {
  GGRDepth.reset();
  photo = (index + gallery.length) % gallery.length;
  const [file,name,desc] = gallery[photo];
  $('.dialog-title span',viewer).textContent = name;
  $('.pager span',viewer).textContent = num(photo+1) + ' / ' + num(gallery.length);
  $('img',viewer).src = asset(file);
  $('img',viewer).alt = desc;
}
gallery.forEach(([file,name,desc], i) => {
  const button = document.createElement('button');
  button.setAttribute('aria-label','Enlarge ' + name);
  button.innerHTML = '<img alt="' + desc + '" loading="lazy" src="' + asset(file) + '"><span>' + name + '<svg><use href="#expand"/></svg></span>';
  button.onclick = () => {displayPhoto(i); viewer.showModal();};
  $('.mosaic').append(button);
  GGRDepth.bind(button);
});
GGRDepth.bind($('.stage',viewer));
viewer.addEventListener('close',GGRDepth.reset);
$('.next',viewer).onclick = () => displayPhoto(photo + 1);
$('.prev',viewer).onclick = () => displayPhoto(photo - 1);
onSwipe(viewer, dir => displayPhoto(photo + dir));
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && header.classList.contains('open')) {
    setMenu(false); menu.focus();
  }
  const dir = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
  if (!dir || e.altKey || e.metaKey || e.ctrlKey || trailer.open) return;
  if (viewer.open) displayPhoto(photo + dir);
  else if (window.scrollY < window.innerHeight * .45) showScene(current + dir);
});
