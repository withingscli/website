import { createStage, HERO_VIEW } from "./body.js";
import { DEMOS, SCENES, TALL_HERO_VIEW } from "./demos.js";
import { clamp } from "./maths.js";

const root = document.documentElement;
const find = (selector, within = document) => within.querySelector(selector);
const findAll = (selector, within = document) => [...within.querySelectorAll(selector)];
const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const announce = (text) => { find("#announcer").textContent = text; };

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const field = Object.assign(document.createElement("textarea"), { value: text });
    field.style.cssText = "position:fixed;opacity:0";
    document.body.append(field);
    field.select();
    const worked = document.execCommand("copy");
    field.remove();
    return worked;
  }
}

for (const button of findAll(".copy")) {
  let restore;
  button.addEventListener("click", async () => {
    const worked = await copyText(button.dataset.copy);
    button.focus();
    button.textContent = worked ? "Copied" : "Failed";
    button.classList.toggle("ok", worked);
    announce(worked ? "Copied to clipboard" : "Copy failed");
    clearTimeout(restore);
    restore = setTimeout(() => {
      button.textContent = "Copy";
      button.classList.remove("ok");
      announce("");
    }, 1600);
  });
}

find("#theme").addEventListener("click", () => {
  const isDark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.theme = isDark ? "light" : "dark";
  try {
    localStorage.setItem("theme", root.dataset.theme);
  } catch {
    announce("Theme will not be remembered");
  }
});

document.addEventListener("click", (event) => {
  const link = event.target.closest?.("a");
  if (!link?.href) return;
  if (link.href.includes("github.com")) window.datafast("visit_github");
  else if (link.href.includes("akeemjenkins.com")) window.datafast("visit_akeemjenkins");
});

const escapeHtml = (text) => text.replace(/[&<>]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[character]);
const paint = (line) => escapeHtml(line).replace(
  /("(?:[^"\\]|\\.)*")(\s*:)?|(-?\b\d+(?:\.\d+)?\b)|\b(true|false|null)\b/g,
  (_, text, colon, number, word) => {
    if (text) return colon ? `<span class="k">${text}</span>${colon}` : `<span class="s">${text}</span>`;
    return `<span class="n">${number ?? word}</span>`;
  },
);

const terminal = find(".hero-terminal");
const commandLine = find(".terminal-command", terminal);
const output = find(".terminal-output", terminal);
const caption = find(".terminal-say", terminal);
let latestRun = 0;

function markLimb(limb) {
  for (const line of findAll(".limb", output)) line.classList.remove("limb");
  const lines = findAll(".line", output);
  const line = lines.find((candidate) => candidate.textContent.includes(`"${limb}"`));
  if (!line) return;
  line.classList.add("limb");
  scrollOutput(line, 0.6);
}

function scrollOutput(line, at) {
  output.scrollTo({ top: line.offsetTop - output.offsetTop - output.clientHeight * at, behavior: isStill ? "auto" : "smooth" });
}

async function play(name, stage) {
  latestRun += 1;
  const run = latestRun;
  const { command, lines, marks, say, scene } = DEMOS[name];
  for (const key of findAll(".demo-key")) key.setAttribute("aria-pressed", String(key.dataset.demo === name));
  const marked = lines.map((line) => marks.some((mark) => line.includes(`"${mark}"`)));
  const markup = lines.map((line, index) => `<span class="line${marked[index] ? " hot" : ""}">${paint(line)}</span>`);
  if (isStill) {
    commandLine.textContent = command;
    output.innerHTML = markup.join("");
    caption.textContent = say;
    stage?.show(scene);
    return;
  }
  terminal.classList.add("typing");
  commandLine.textContent = "";
  output.replaceChildren();
  for (let typed = 1; typed <= command.length; typed += 1) {
    commandLine.textContent = command.slice(0, typed);
    await wait(10 + Math.random() * 22);
    if (run !== latestRun) return;
  }
  await wait(160);
  if (run !== latestRun) return;
  terminal.classList.remove("typing");
  if (activeSection === hero) stage?.show(scene);
  caption.textContent = say;
  for (let index = 0; index < markup.length; index += 1) {
    output.insertAdjacentHTML("beforeend", markup[index]);
    if (index < 18) await wait(24);
    if (run !== latestRun) return;
  }
}

const hero = find(".hero");
const finale = find(".finale");
const chapters = findAll("[data-scene]");
const stageHosts = new Map([...[hero, ...findAll(".chapter")].map((section) => [section, find("#stage-view")]), [finale, find("#finale-view")]]);
let activeSection = hero;

const stage = createStage({ still: isStill, onLimb: (limb) => { if (activeSection === hero) markLimb(limb); } });
if (stage) root.classList.add("has-stage");
else for (const view of findAll(".stage-view")) view.classList.add("flat");

const isTall = () => innerWidth < 900 || innerWidth / innerHeight < 1;
let isPaused = isStill;
let nextDemoAt = Number.POSITIVE_INFINITY;
let demoIndex = 0;
const demoNames = Object.keys(DEMOS);

function viewOf(section) {
  if (section === hero) return isTall() ? TALL_HERO_VIEW : HERO_VIEW;
  const { view, tallView } = SCENES[section.dataset.scene];
  return isTall() ? tallView : view;
}

const clearing = (section) => find(".hero-copy, .card, .finale-foot", section);

function stageIsOnScreen() {
  const box = stageHosts.get(activeSection).getBoundingClientRect();
  return box.bottom > 0 && box.top < innerHeight;
}

function activate(section) {
  if (section === activeSection) return;
  const changesHost = stageHosts.get(section) !== stageHosts.get(activeSection);
  activeSection = section;
  stage?.mount(stageHosts.get(section));
  stage?.setView(viewOf(section), { now: changesHost, keepClear: clearing(section) });
  for (const chapter of chapters) chapter.classList.toggle("current", chapter === section);
  if (section === hero) {
    stage?.show(DEMOS[demoNames[demoIndex]].scene);
    nextDemoAt = performance.now() + 5000;
  } else stage?.show(SCENES[section.dataset.scene].scene);
}

async function stepDemo(index) {
  demoIndex = index % demoNames.length;
  nextDemoAt = Number.POSITIVE_INFINITY;
  await play(demoNames[demoIndex], stage);
  nextDemoAt = performance.now() + 6800;
}

for (const key of findAll(".demo-key")) {
  key.addEventListener("click", () => {
    if (isPaused && !isStill) setPaused(false);
    stepDemo(demoNames.indexOf(key.dataset.demo));
  });
}

const pauseButtons = findAll(".pause");
function setPaused(value) {
  isPaused = value;
  root.classList.toggle("paused", value);
  for (const button of pauseButtons) {
    button.textContent = value ? "Play" : "Pause";
    button.setAttribute("aria-label", value ? "Play animations" : "Pause animations");
  }
  stage?.setVisible(!value && stageIsOnScreen());
}
for (const button of pauseButtons) {
  if (isStill) button.hidden = true;
  else button.addEventListener("click", () => setPaused(!isPaused));
}

const header = find("header.top");
const nights = findAll("[data-night]");
const progress = find(".progress path");
let scrollQueued = false;
function onScroll() {
  scrollQueued = false;
  const middle = innerHeight * 0.55;
  const inView = finale.getBoundingClientRect().top < innerHeight ? finale : [hero, ...chapters].find((section) => {
    const box = section.getBoundingClientRect();
    return box.top <= middle && box.bottom > middle;
  });
  if (inView) activate(inView);
  stage?.measureQuiet();
  stage?.setVisible(!isPaused && stageIsOnScreen());
  header.classList.toggle("on-night", nights.some((section) => {
    const box = section.getBoundingClientRect();
    return box.top <= 28 && box.bottom > 28;
  }));
  header.classList.toggle("scrolled", scrollY > 24);
  progress.style.strokeDashoffset = String(1 - clamp(scrollY / Math.max(1, root.scrollHeight - innerHeight)));
}
addEventListener("scroll", () => {
  if (scrollQueued) return;
  scrollQueued = true;
  requestAnimationFrame(onScroll);
}, { passive: true });
addEventListener("resize", () => {
  stage?.setView(viewOf(activeSection), { keepClear: clearing(activeSection) });
  onScroll();
});

async function arrive() {
  stage?.mount(find("#stage-view"));
  stage?.setView(viewOf(hero), { now: true, keepClear: clearing(hero) });
  stage?.setVisible(!isPaused);
  onScroll();
  const bodyIsReady = stage ? stage.ready.then(() => true, () => false) : Promise.resolve(false);
  const [hasBody] = await Promise.all([Promise.race([bodyIsReady, wait(4000)]), isStill ? null : wait(620)]);
  root.classList.add("arrived");
  if (hasBody === false) {
    root.classList.remove("has-stage");
    for (const view of findAll(".stage-view")) view.classList.add("flat");
  }
  stage?.start();
  if (scrollY > innerHeight * 0.5) stage?.skipIntro();
  if (isStill) {
    await play("weighins", activeSection === hero ? stage : null);
    return;
  }
  await wait(1500);
  await stepDemo(0);
}
arrive();
if (!isStill) {
  setInterval(() => {
    if (activeSection !== hero || isPaused || document.hidden || performance.now() < nextDemoAt) return;
    stepDemo(demoIndex + 1);
  }, 300);
}

const reveals = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    entry.target.classList.add("seen");
    reveals.unobserve(entry.target);
  }
}, { rootMargin: "0px 0px -12% 0px" });
for (const element of findAll("[data-reveal]")) reveals.observe(element);

const loops = new IntersectionObserver((entries) => {
  for (const entry of entries) entry.target.classList.toggle("live", entry.isIntersecting);
});
for (const element of findAll("[data-loop]")) loops.observe(element);

const cipher = find(".cipher");
if (cipher && !isStill) {
  const digits = "0123456789abcdef";
  const characters = [...cipher.textContent];
  setInterval(() => {
    if (isPaused || document.hidden || !cipher.closest(".live")) return;
    for (let changes = 0; changes < 12; changes += 1) {
      const at = Math.floor(Math.random() * characters.length);
      if (digits.includes(characters[at])) characters[at] = digits[Math.floor(Math.random() * 16)];
    }
    cipher.textContent = characters.join("");
  }, 80);
}

function drawComparison() {
  const plot = find("#scatter");
  const tooltip = find("#scatter-tip");
  const rows = findAll("tr[data-project]").map(({ dataset }) => ({
    name: dataset.project, readings: Number(dataset.readings), reads: Number(dataset.reads),
  }));
  const taken = new Map();
  const place = ({ readings, reads }) => {
    const key = `${readings}/${reads}`;
    const already = taken.get(key) ?? 0;
    taken.set(key, already + 1);
    return { x: 64 + (reads / 12) * 580 + already * 17, y: 372 - (readings / 16) * 330 };
  };
  const svg = (name, attributes) => {
    const element = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  };
  const hide = () => { tooltip.hidden = true; };
  rows.forEach((project, index) => {
    const { x, y } = place(project);
    const isOurs = index === 0;
    const text = `${project.name}: ${project.readings} of 16 readings, ${project.reads} of 12 reads`;
    const group = svg("g", { class: isOurs ? "mark ours" : "mark", tabindex: "0", role: "img", "aria-label": text, style: `--order:${index}` });
    if (isOurs) for (const delay of [0, 1.1]) group.append(svg("circle", { cx: x, cy: y, r: 9, class: "ping", style: `animation-delay:${delay}s` }));
    group.append(svg("circle", { cx: x, cy: y, r: 15, class: "target" }), svg("circle", { cx: x, cy: y, r: isOurs ? 9 : 5.5, class: "dot" }));
    const show = () => {
      tooltip.textContent = text;
      tooltip.hidden = false;
      tooltip.style.left = `${(x / 720) * 100}%`;
      tooltip.style.top = `${(y / 430) * 100}%`;
    };
    group.addEventListener("pointerenter", show);
    group.addEventListener("focus", show);
    group.addEventListener("pointerleave", hide);
    group.addEventListener("blur", hide);
    plot.append(group);
  });
}
drawComparison();
