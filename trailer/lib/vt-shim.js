// Virtual time for frame-accurate capture of a live page (from the Bucky Fuel trailer kit).
// Injected before any page script: performance.now, Date.now, requestAnimationFrame and timers all
// run on a clock that only moves when __vt.advance(ms) is called. CSS animations and transitions
// (including those inside shadow roots) are paused and seeked to the same clock on every advance.
module.exports = function vtShim(date0) {
    let vt = 0;
    const DATE0 = date0;
    const rafQ = new Map();
    const timers = new Map();
    let rafSeq = 0, timerSeq = 0;

    const RealDate = Date;
    function D(...a) { return a.length ? new RealDate(...a) : new RealDate(DATE0 + vt); }
    D.prototype = RealDate.prototype; D.now = () => DATE0 + vt; D.UTC = RealDate.UTC; D.parse = RealDate.parse;
    window.Date = D;
    performance.now = () => vt;
    window.requestAnimationFrame = cb => { const id = ++rafSeq; rafQ.set(id, cb); return id; };
    window.cancelAnimationFrame = id => { rafQ.delete(id); };
    window.setTimeout = (fn, ms = 0, ...args) => {
        const id = ++timerSeq;
        timers.set(id, { due: vt + Math.max(0, +ms || 0), fn, args, every: 0 });
        return id;
    };
    window.setInterval = (fn, ms = 0, ...args) => {
        const id = ++timerSeq, every = Math.max(1, +ms || 0);
        timers.set(id, { due: vt + every, fn, args, every });
        return id;
    };
    window.clearTimeout = window.clearInterval = id => { timers.delete(id); };

    const seen = new WeakMap();
    function roots() {
        const out = [document];
        const walk = r => r.querySelectorAll('*').forEach(el => { if (el.shadowRoot) { out.push(el.shadowRoot); walk(el.shadowRoot); } });
        walk(document);
        return out;
    }
    function syncAnimations() {
        for (const r of roots()) {
            for (const a of r.getAnimations()) {
                if (!seen.has(a)) { seen.set(a, vt); try { a.pause(); } catch (e) { } }
                try { a.currentTime = vt - seen.get(a); } catch (e) { }
            }
        }
    }
    function runTimers(until) {
        for (; ;) {
            let pick = null;
            for (const [id, t] of timers) if (t.due <= until && (!pick || t.due < pick.t.due || (t.due === pick.t.due && id < pick.id))) pick = { id, t };
            if (!pick) break;
            vt = Math.max(vt, pick.t.due);
            if (pick.t.every) pick.t.due += pick.t.every; else timers.delete(pick.id);
            try { typeof pick.t.fn === 'function' ? pick.t.fn(...pick.t.args) : (0, eval)(String(pick.t.fn)); } catch (e) { console.error(e); }
        }
    }

    window.__vt = {
        get now() { return vt; },
        advance(ms) {
            const target = vt + ms;
            runTimers(target);
            vt = target;
            const q = [...rafQ.values()];
            rafQ.clear();
            for (const cb of q) { try { cb(vt); } catch (e) { console.error(e); } }
            syncAnimations();
        },
        sync: syncAnimations,
    };
};
