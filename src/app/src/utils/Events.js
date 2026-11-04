/*
the caller should define the pointerdown event and call startDrag with the appropiate values

Dragging is driven by Pointer Events, so mouse, touch and pen input share one
code path. A drag follows the pointer that started it (activePointerId) and
ignores any other pointer until it is released or cancelled.
*/

import {gn, scaleMultiplier, isPrimaryPointer} from './lib';

let dragged = false;
let dragthumbnail;
let dragmousex = 0;
let dragmousey = 0;
let timeoutEvent;
let dragcanvas;
let dragDiv;
let fcnstart;
let fcnend;
let updatefcn;
let fcnclick;
let scaleStartsAt = 1;
let delta = 10;
let pinchcenter = {
    x: 0,
    y: 0,
    distance: 0
};
let lastZoomScale = 1;
let activePointerId;
// Pointers currently pressed, keyed by pointerId (used by two finger gestures)
const activePointers = new Map();

export default class Events {
    // Getters/setters for globally used properties
    static get dragged () {
        return dragged;
    }

    static set dragged (newDragged) {
        dragged = newDragged;
    }

    static get dragthumbnail () {
        return dragthumbnail;
    }

    static set dragthumbnail (newDragthumbnail) {
        dragthumbnail = newDragthumbnail;
    }

    static get dragmousex () {
        return dragmousex;
    }

    static set dragmousex (newDragmousex) {
        dragmousex = newDragmousex;
    }

    static get dragmousey () {
        return dragmousey;
    }

    static set dragmousey (newDragmousey) {
        dragmousey = newDragmousey;
    }

    static get timeoutEvent () {
        return timeoutEvent;
    }

    static set timeoutEvent (newTimeoutEvent) {
        timeoutEvent = newTimeoutEvent;
    }

    static get dragcanvas () {
        return dragcanvas;
    }

    static set dragcanvas (newDragcanvas) {
        dragcanvas = newDragcanvas;
    }

    static get dragDiv () {
        return dragDiv;
    }

    static get scaleStartsAt () {
        return scaleStartsAt;
    }

    static set scaleStartsAt (newScaleStartsAt) {
        scaleStartsAt = newScaleStartsAt;
    }

    static get pinchcenter () {
        return pinchcenter;
    }

    // Number of pointers currently pressed anywhere in the window
    static get pointerCount () {
        return activePointers.size;
    }

    // Instead of popping the dragging block, etc to the outer-most frame,
    // which causes delays while the content is reflowed, we create a
    // small drag div that is a parent of frame that the dragging block
    // can be a child of. This improves dragging performance.
    static init () {
        Events.trackPointers();
        Events.panPageOnBackgroundDrag();
        dragDiv = document.createElement('div');
        dragDiv.id = 'dragDiv';
        dragDiv.style.position = 'absolute';
        dragDiv.style.left = '0px';
        dragDiv.style.top = '0px';
        dragDiv.style.width = '0px'; // size doesn't matter since children float
        dragDiv.style.height = '0px';
        dragDiv.style.zIndex = 7001; // slightly higher than ScratchJr.dragginLayer
        var frameDiv = gn('frame');
        frameDiv.appendChild(dragDiv);
    }
    // Keeps activePointers up to date so multi pointer gestures (pinch zoom in
    // the paint editor) can read the position of every finger.
    static trackPointers () {
        var remember = function (e) {
            if (e.type == 'pointerdown' || activePointers.has(e.pointerId)) {
                activePointers.set(e.pointerId, e);
            }
        };
        var forget = function (e) {
            activePointers.delete(e.pointerId);
        };
        window.addEventListener('pointerdown', remember, true);
        window.addEventListener('pointermove', remember, true);
        window.addEventListener('pointerup', forget, true);
        window.addEventListener('pointercancel', forget, true);
    }

    // When the editor is larger than the window, dragging an area that does
    // not start a drag of its own (empty stage, palette or scripts background
    // that cannot scroll, ...) pans the page instead of needing the scrollbar.
    // The decision is taken on the first pointermove, after every pointerdown
    // handler had the chance to claim the pointer by installing window.onpointermove.
    static panPageOnBackgroundDrag () {
        var panning;
        var lastX;
        var lastY;
        var stop = function () {
            panning = undefined;
        };
        window.addEventListener('pointerdown', function (e) {
            var root = document.documentElement;
            var scrollable = (root.scrollHeight > root.clientHeight) || (root.scrollWidth > root.clientWidth);
            if (!scrollable || !isPrimaryPointer(e)) {
                return;
            }
            panning = {id: e.pointerId, claimed: undefined};
            lastX = e.clientX;
            lastY = e.clientY;
        });
        window.addEventListener('pointermove', function (e) {
            if (!panning || e.pointerId != panning.id) {
                return;
            }
            if (panning.claimed == undefined) {
                panning.claimed = !!window.onpointermove;
            }
            if (panning.claimed) {
                return;
            }
            window.scrollBy(lastX - e.clientX, lastY - e.clientY);
            lastX = e.clientX;
            lastY = e.clientY;
        });
        window.addEventListener('pointerup', stop);
        window.addEventListener('pointercancel', stop);
    }

    static startDrag (e, c, atstart, atend, atdrag, atclick, athold) {
        if (!isPrimaryPointer(e)) {
            return;
        }
        dragged = false;
        activePointerId = e.pointerId;
        var pt = Events.getTargetPoint(e);
        dragmousex = pt.x;
        dragmousey = pt.y;
        dragthumbnail = c;
        fcnstart = atstart;
        fcnend = atend;
        fcnclick = atclick;

        if (athold) {
            Events.holdit(c, athold);
        }
        updatefcn = atdrag;
        // fingers and pens are less precise than a mouse: allow more slack
        // before a press turns into a drag
        delta = (e.pointerType == 'mouse') ? 7 : 10 * scaleMultiplier;
        window.onpointermove = function (evt) {
            if (evt.pointerId == activePointerId) {
                Events.mouseMove(evt);
            }
        };
        window.onpointerup = function (evt) {
            if (evt.pointerId == activePointerId) {
                Events.mouseUp(evt);
            }
        };
        window.onpointercancel = window.onpointerup;
    }

    static holdit (c, fcn) {
        var repeat = function () {
            Events.clearEvents();
            fcn(dragthumbnail);
            Events.clearDragAndDrop();
        };
        timeoutEvent = setTimeout(repeat, 500);
    }

    static clearDragAndDrop () {
        timeoutEvent = undefined;
        dragcanvas = undefined;
        dragged = false;
        dragthumbnail = undefined;
        fcnstart = undefined;
        fcnend = undefined;
        updatefcn = undefined;
        fcnclick = undefined;
    }

    static mouseMove (e) {
        // be forgiving about the click
        var pt = Events.getTargetPoint(e);
        if (!dragged && (Events.distance(dragmousex - pt.x, dragmousey - pt.y) < delta)) {
            return;
        }
        if (timeoutEvent) {
            clearTimeout(timeoutEvent);
        }
        timeoutEvent = undefined;
        if (!dragged) {
            fcnstart(e);
        }
        dragged = true;
        if (updatefcn) {
            updatefcn(e, dragcanvas);
        }
        dragmousex = pt.x;
        dragmousey = pt.y;
    }

    static distance (dx, dy) {
        return Math.round(Math.sqrt((dx * dx) + (dy * dy)));
    }

    static mouseUp (e) {
        if (timeoutEvent) {
            clearTimeout(timeoutEvent);
        }
        timeoutEvent = undefined;
        Events.clearEvents();
        if (!dragged) {
            Events.itIsAClick(e);
        } else {
            Events.performMouseUpAction(e);
        }
        Events.clearDragAndDrop();
    }

    static cancelAll () {
        if (timeoutEvent) {
            clearTimeout(timeoutEvent);
        }
        timeoutEvent = undefined;
        Events.clearEvents();
    }

    static clearEvents () {
        window.onpointermove = undefined;
        window.onpointerup = undefined;
        window.onpointercancel = undefined;
    }

    static performMouseUpAction (e) {
        if (fcnend) {
            fcnend(e, dragcanvas);
        }
    }

    static itIsAClick (e) {
        if (fcnclick) {
            fcnclick(e, dragthumbnail);
        }
    }

    static moveThumbnail (el, dx, dy) {
        if (!el) {
            return;
        }
        el.top += dy;
        el.left += dx;
        el.style.top = el.top + 'px';
        el.style.left = el.left + 'px';
    }

    static move3D (el, dx, dy) {
        if (!el) {
            return;
        }
        var mtx = new WebKitCSSMatrix(window.getComputedStyle(el).webkitTransform);
        el.top = dy + mtx.m42;
        el.left = dx + mtx.m41;
        el.style.webkitTransform = 'translate3d(' + el.left + 'px,' + el.top + 'px, 0)';
    }

    static centerDraggedBlock (e) {
        // viewport coordinates, like getBoundingClientRect()
        var rect = dragcanvas.getBoundingClientRect();
        Events.move3D(dragcanvas,
            e.clientX - rect.left - rect.width / 2,
            e.clientY - rect.top - rect.height / 2);
    }


    /*
    .m41 – corresponds to the ‘x’ value of a WebKitCSSMatrix
    .m42 – corresponds to the ‘y’ value of a WebKitCSSMatrix
    
    
    The clientX read-only property of the PointerEvent interface provides the horizontal 
    coordinate within the application's client area at which the event occurred 
    (as opposed to the coordinates within the page). 
    
    For example, clicking in the top-left corner of the client area will always 
    result in a mouse event with a clientX value of 0, regardless of whether the 
    page is scrolled horizontally.
    */

    static getTargetPoint (e) {
        // document coordinates: hit testing compares against offsetLeft/offsetTop
        // sums (globalx, localx, hitRect), which are relative to the document
        // and therefore unaffected by page scrolling
        return {
            x: e.pageX,
            y: e.pageY
        };
    }

    // The two pointers of a pinch gesture, or undefined when there aren't two
    static pinchPointers () {
        var pts = Array.from(activePointers.values());
        return (pts.length == 2) ? pts : undefined;
    }

    static updatePinchCenter () {
        var pts = Events.pinchPointers();
        if (!pts) {
            return;
        }
        var x1 = pts[0].clientX,
            y1 = pts[0].clientY;
        var x2 = pts[1].clientX,
            y2 = pts[1].clientY;
        var cx = x1 + (x2 - x1) / 2,
            cy = y1 + (y2 - y1) / 2;
        var d = Math.sqrt((x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1));
        pinchcenter = {
            x: cx,
            y: cy,
            distance: d
        };
    }

    static zoomScale () {
        var pts = Events.pinchPointers();
        if (!pts) {
            return lastZoomScale;
        }
        var x1 = pts[0].clientX,
            y1 = pts[0].clientY;
        var x2 = pts[1].clientX,
            y2 = pts[1].clientY;
        var d = Math.sqrt((x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1));
        lastZoomScale = d / pinchcenter.distance;
        return lastZoomScale;
    }
}
