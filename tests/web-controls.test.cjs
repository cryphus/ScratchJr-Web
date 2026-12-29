const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const root = path.resolve(__dirname, '..');

function loadEvents() {
    const source = fs.readFileSync(path.join(root, 'src/app/src/utils/Events.js'), 'utf8')
        .replace(/^import .*;$/m, '')
        .replace('export default class Events', 'class Events');
    const context = vm.createContext({
        isPrimaryPointer: e => e.isPrimary !== false && !(e.type === 'pointerdown' && e.button > 0),
        scaleMultiplier: 1,
        setTimeout, clearTimeout,
        window: {getComputedStyle: el => ({webkitTransform: el.style.webkitTransform})},
        WebKitCSSMatrix: class {
            constructor(transform) {
                const values = transform.match(/translate3d\(([^p]+)px,([^p]+)px/);
                this.m41 = Number(values[1]);
                this.m42 = Number(values[2]);
            }
        }
    });
    vm.runInContext(source + '\nthis.Events = Events;', context);
    context.Events.window = context.window;
    return context.Events;
}

test('block stays centered on the pointer with a header, scrolling and repeated moves', () => {
    const Events = loadEvents();
    const block = {
        style: {webkitTransform: 'translate3d(371px,500px,0)'},
        getBoundingClientRect() {
            const values = this.style.webkitTransform.match(/translate3d\(([^p]+)px,([^p]+)px/);
            return {left: Number(values[1]) - 35, top: Number(values[2]) + 49 - 70,
                width: 76, height: 78.1};
        }
    };
    Events.dragcanvas = block;
    for (const [clientX, clientY] of [[600, 625], [800, 700], [250, 550]]) {
        Events.centerDraggedBlock({clientX, clientY});
        const rect = block.getBoundingClientRect();
        assert.ok(Math.abs(rect.left + rect.width / 2 - clientX) < 0.001);
        assert.ok(Math.abs(rect.top + rect.height / 2 - clientY) < 0.001);
    }
});

test('touch drag uses viewport coordinates even when page coordinates differ', () => {
    const Events = loadEvents();
    const block = {
        style: {webkitTransform: 'translate3d(0px,0px,0)'},
        getBoundingClientRect: () => ({left: 0, top: 49, width: 100, height: 80})
    };
    Events.dragcanvas = block;
    Events.centerDraggedBlock({pointerType: 'touch', clientX: 200, clientY: 300, pageX: 200, pageY: 700});
    assert.equal(block.left, 150);
    assert.equal(block.top, 211);
});

test('hit testing uses document coordinates so dragging works on a scrolled page', () => {
    const Events = loadEvents();
    const pt = Events.getTargetPoint({pointerType: 'mouse', clientX: 100, clientY: 20, pageX: 100, pageY: 420});
    assert.equal(pt.x, 100);
    assert.equal(pt.y, 420);
});

test('releasing over the scrolled palette overrides the script snap preview', () => {
    const palette = {getBoundingClientRect: () => ({left: -135, right: 885, top: 365, bottom: 429})};
    const block = {offsetWidth: 76, offsetHeight: 76};
    const context = vm.createContext({
        Events: loadEvents(),
        gn: () => palette,
        globalx: () => 0,
        globaly: () => 0,
        ScratchJr: {getActiveScript: () => ({owner: {flowCaret: {prev: {}}}})}
    });
    const paletteSource = fs.readFileSync(path.join(root, 'src/app/src/editor/ui/Palette.js'), 'utf8')
        .replace(/^import\s[^;]*;\s*$/gm, '')
        .replace('export default class Palette', 'class Palette');
    const rectangleSource = fs.readFileSync(path.join(root, 'src/app/src/geom/Rectangle.js'), 'utf8')
        .replace('export default class Rectangle', 'class Rectangle');
    const Palette = vm.runInContext(rectangleSource + '\n' + paletteSource + '\nPalette;', context);

    assert.equal(Palette.getLandingPlace(block, {clientX: 0, clientY: 420, pageX: 135, pageY: 560}), 'palette');
    assert.equal(Palette.getLandingPlace(block, {clientX: 0, clientY: 429, pageX: 135, pageY: 569}), 'scripts');
});

test('only the primary pointer with the main button starts a drag', () => {
    const Events = loadEvents();
    const window = Events.window;
    const start = e => Events.startDrag(e, {}, () => {}, () => {}, () => {}, () => {});
    start({pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 2, type: 'pointerdown', pageX: 0, pageY: 0});
    assert.equal(window.onpointermove, undefined, 'right click must not start a drag');
    start({pointerId: 2, pointerType: 'touch', isPrimary: false, button: 0, type: 'pointerdown', pageX: 0, pageY: 0});
    assert.equal(window.onpointermove, undefined, 'a second finger must not start a drag');
    start({pointerId: 3, pointerType: 'touch', isPrimary: true, button: 0, type: 'pointerdown', pageX: 0, pageY: 0});
    assert.equal(typeof window.onpointermove, 'function');
    assert.equal(typeof window.onpointercancel, 'function');
    window.onpointermove({pointerId: 9, pageX: 500, pageY: 500});
    assert.equal(Events.dragged, false, 'moves of other pointers are ignored');
    window.onpointermove({pointerId: 3, pageX: 500, pageY: 500});
    assert.equal(Events.dragged, true);
    window.onpointerup({pointerId: 3, clientX: 500, clientY: 500});
    assert.equal(window.onpointermove, undefined);
});

function loadAudio(muted) {
    const ended = [];
    const window = {__scratchJrMuted: muted, Audio: class {
        constructor(src) { this.src = src; this.playCount = 0; }
        play() { this.playCount++; return Promise.resolve(); }
    }};
    const context = vm.createContext({window, navigator: {mediaDevices: {}}, console: {log() {}},
        iOS: {soundDone: name => ended.push(name)}});
    vm.runInContext(fs.readFileSync(path.join(root, 'src/electronClient.js'), 'utf8'), context);
    return {audio: window.tablet, ended};
}

test('mute applies immediately to loaded UI sounds, project sounds and recorded previews', () => {
    const {audio} = loadAudio(false);
    audio.loadSoundFromDataURI('tap.wav', 'data:audio/wav;base64,ui');
    audio.loadSoundFromDataURI('pop.mp3', 'data:audio/mp3;base64,project');
    const preview = {muted: false};
    audio.audioCaptureElement = {audioPlaybackElement: preview};
    audio.setMuted(true);
    assert.equal(audio.currentAudio['tap.wav'].muted, true);
    assert.equal(audio.currentAudio['pop.mp3'].muted, true);
    assert.equal(preview.muted, true);
    audio.setMuted(false);
    assert.equal(audio.currentAudio['tap.wav'].muted, false);
    assert.equal(preview.muted, false);
    assert.equal(audio.currentAudio['pop.mp3'].volume, 0.8);
});

test('restored mute preference applies to new sounds without stalling sound blocks', () => {
    const {audio, ended} = loadAudio(true);
    audio.loadSoundFromDataURI('pop.mp3', 'data:audio/mp3;base64,project');
    const sound = audio.currentAudio['pop.mp3'];
    assert.equal(sound.muted, true);
    audio.io_playsound('pop.mp3');
    assert.equal(sound.playCount, 1);
    sound.onended();
    assert.deepEqual(ended, ['pop.mp3']);
});
