// Kitchen timers. Several can run at once, they show on every screen, and they
// count against the clock: a reload or a locked phone does not make them slow.
//
// Limit of the web: a page that is not open cannot ring. Cook mode keeps the
// screen on for that reason.

import { h, icon, replaceChildren, openDialog } from './dom.js';
import { formatClock, formatDuration } from './steps.js';

const KEY = 'rb3:timers';
let timers = load(); // [{ id, label, recipeId, total, endsAt, left }]  left: seconds, only while paused
let host = null;
let ticking = null;
let audio = null;
let ringing = null;
let ringingId = null;
let ringDialog = null;
const listeners = new Set();

function load() {
    try {
        const list = JSON.parse(localStorage.getItem(KEY) || '[]');
        // One that ran out hours ago is no use any more.
        return Array.isArray(list) ? list.filter(t => t && t.id && t.total > 0 && (t.left > 0 || Date.now() - t.endsAt < 3600e3)) : [];
    } catch { return []; }
}

function save() {
    try { localStorage.setItem(KEY, JSON.stringify(timers)); } catch { /* the timers live for this visit */ }
    listeners.forEach(fn => fn());
}

const secondsLeft = timer => (timer.left > 0 ? timer.left : (timer.endsAt - Date.now()) / 1000);

export const activeTimers = () => timers.slice();
export function onTimers(fn) { listeners.add(fn); return () => listeners.delete(fn); }

/** Must be called from a tap: browsers only allow sound after one. */
function unlockSound() {
    try {
        audio ||= new (window.AudioContext || window.webkitAudioContext)();
        // iOS also has 'interrupted', after a call or a locked screen.
        if (audio.state !== 'running') audio.resume().catch(() => {});
    } catch { audio = null; }
}

function chime() {
    navigator.vibrate?.([300, 120, 300]);
    if (!audio || audio.state !== 'running') return;
    [0, 0.18, 0.36].forEach((delay, i) => {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        const at = audio.currentTime + delay;
        osc.type = 'triangle';
        osc.frequency.value = [784, 988, 1175][i];
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.5, at + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.42);
        osc.connect(gain).connect(audio.destination);
        osc.start(at);
        osc.stop(at + 0.45);
    });
}

export function startTimer({ label, seconds, recipeId = '' }) {
    unlockSound();
    timers = [...timers, { id: `${Date.now()}${Math.random().toString(36).slice(2, 6)}`, label, recipeId, total: seconds, endsAt: Date.now() + seconds * 1000, left: 0 }];
    save();
    tick();
    run();
}

export function removeTimer(id) {
    timers = timers.filter(timer => timer.id !== id);
    save();
    tick();
}

function togglePause(id) {
    unlockSound();
    timers = timers.map(timer => {
        if (timer.id !== id) return timer;
        return timer.left > 0 ? { ...timer, endsAt: Date.now() + timer.left * 1000, left: 0 } : { ...timer, left: Math.max(1, secondsLeft(timer)) };
    });
    save();
    tick();
}

function addTime(id, seconds) {
    unlockSound();
    timers = timers.map(timer => {
        if (timer.id !== id) return timer;
        if (timer.left > 0) return { ...timer, left: timer.left + seconds };
        return { ...timer, endsAt: Math.max(Date.now(), timer.endsAt) + seconds * 1000, total: Math.max(timer.total, secondsLeft(timer) + seconds) };
    });
    save();
    tick();
}

function openTimer(id) {
    const timer = timers.find(t => t.id === id);
    if (!timer) return;
    const act = fn => () => { fn(); dialog.close(); };
    const dialog = openDialog([
        h('h2', { class: 'dialog-title' }, timer.label),
        h('p', { class: 'dialog-body' }, `Set for ${formatDuration(timer.total)}.`),
        h('div', { class: 'timer-actions' },
            h('button', { class: 'btn', type: 'button', onclick: act(() => togglePause(id)) },
                icon(timer.left > 0 ? 'play' : 'pause'), timer.left > 0 ? 'Go on' : 'Pause'),
            h('button', { class: 'btn', type: 'button', onclick: act(() => addTime(id, 60)) }, icon('plus'), '1 min'),
            h('button', { class: 'btn', type: 'button', onclick: act(() => addTime(id, 300)) }, icon('plus'), '5 min'),
            h('button', { class: 'btn btn-danger', type: 'button', onclick: act(() => removeTimer(id)) }, 'Stop timer'),
        ),
    ], { className: 'dialog-sheet' });
}

function ring(timer) {
    ringingId = timer.id;
    if (audio && audio.state !== 'running') audio.resume().catch(() => {});
    chime();
    ringing = setInterval(chime, 2200);
    const finish = after => () => { after?.(); dialog.close(); };
    const dialog = ringDialog = openDialog([
        h('div', { class: 'ring-bell', 'aria-hidden': 'true' }, icon('timer')),
        h('h2', { class: 'dialog-title' }, 'Time is up'),
        h('p', { class: 'dialog-body' }, timer.label),
        h('div', { class: 'timer-actions' },
            h('button', { class: 'btn', type: 'button', onclick: finish(() => addTime(timer.id, 60)) }, icon('plus'), '1 min'),
            h('button', { class: 'btn', type: 'button', onclick: finish(() => addTime(timer.id, 300)) }, icon('plus'), '5 min'),
            h('button', { class: 'btn btn-primary', type: 'button', autofocus: true, onclick: finish() }, 'Done'),
        ),
    ], { className: 'dialog-ring' });
    dialog.addEventListener('close', () => {
        clearInterval(ringing);
        ringing = null;
        ringingId = null;
        const current = timers.find(t => t.id === timer.id);
        if (current && secondsLeft(current) <= 0) removeTimer(timer.id);
        else tick();
    });
}

function tick() {
    if (!host) return;
    const due = !ringing && timers.find(timer => secondsLeft(timer) <= 0);
    if (due) ring(due);
    // Update in place: rebuilding a button every half second eats taps.
    const wanted = timers.map(timer => timer.id);
    const present = [...host.children];
    if (present.map(el => el.dataset.id).join() !== wanted.join()) {
        replaceChildren(host, timers.map(timer => h('button', {
            class: 'timer-pill', type: 'button', dataset: { id: timer.id }, onclick: () => openTimer(timer.id),
        }, h('span', { class: 'timer-clock' }), h('span', { class: 'timer-name' }, timer.label))));
    }
    timers.forEach((timer, i) => {
        const pill = host.children[i];
        const left = secondsLeft(timer);
        const clock = formatClock(left);
        pill.firstChild.textContent = clock;
        pill.style.setProperty('--done', `${Math.min(100, Math.max(0, 100 - (left / timer.total) * 100))}%`);
        pill.classList.toggle('is-paused', timer.left > 0);
        pill.classList.toggle('is-due', timer.id === ringingId);
        pill.setAttribute('aria-label', `Timer, ${timer.label}. Change.`);
    });
    host.hidden = timers.length === 0;
    document.documentElement.classList.toggle('has-timers', timers.length > 0);
    if (timers.length === 0 && ticking) { clearInterval(ticking); ticking = null; }
}

function run() {
    if (!ticking && timers.length > 0) ticking = setInterval(tick, 400);
}

export function mountTimers(container) {
    host = container;
    // After a reload the browser wants a new tap before it allows sound. Any tap will do.
    document.addEventListener('pointerdown', () => { if (timers.length > 0 && audio?.state !== 'running') unlockSound(); }, true);
    document.addEventListener('keydown', () => { if (timers.length > 0 && audio?.state !== 'running') unlockSound(); }, true);
    // The app open in two tabs: both show the same timers.
    window.addEventListener('storage', e => {
        if (e.key !== KEY) return;
        timers = load();
        if (ringingId && !timers.some(timer => timer.id === ringingId && secondsLeft(timer) <= 0)) ringDialog?.close();
        listeners.forEach(fn => fn());
        tick();
        run();
    });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tick(); });
    tick();
    run();
}
