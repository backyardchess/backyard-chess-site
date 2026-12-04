/* dc-lite: a small renderer for the Backyard Chess Club pages.
   Supports {{holes}}, <sc-for list as>, <sc-if value>, on* event holes, ref holes,
   DCLogic.setState re-rendering with in-place DOM patching. */
(function () {
  'use strict';

  class DCLogic {
    constructor() { this.state = {}; this.props = {}; }
    setState(patch) { Object.assign(this.state, patch || {}); if (this.__schedule) this.__schedule(); }
    renderVals() { return {}; }
  }
  window.DCLogic = DCLogic;

  const HOLE_ONLY = /^\s*\{\{\s*([^}]+?)\s*\}\}\s*$/;
  const HOLE = /\{\{\s*([^}]+?)\s*\}\}/g;

  function lookup(scope, path) {
    let v = scope;
    for (const k of path.trim().split('.')) { if (v == null) return undefined; v = v[k]; }
    return v;
  }
  function interp(str, scope) {
    const m = str.match(HOLE_ONLY);
    if (m) return lookup(scope, m[1]);
    return str.replace(HOLE, (_, p) => { const v = lookup(scope, p); return v == null ? '' : String(v); });
  }

  function listen(el, type) {
    el.__lt = el.__lt || {};
    if (el.__lt[type]) return;
    el.__lt[type] = true;
    el.addEventListener(type, function (e) { const f = this.__h && this.__h[type]; if (typeof f === 'function') f.call(this, e); });
  }

  // Build a fresh DOM subtree from template nodes for the given scope.
  function build(node, scope, out) {
    if (node.nodeType === 3) {
      out.appendChild(document.createTextNode(node.data.indexOf('{{') >= 0 ? String(interp(node.data, scope) ?? '') : node.data));
      return;
    }
    if (node.nodeType !== 1) return;
    const tag = node.localName;
    if (tag === 'sc-for') {
      const list = interp(node.getAttribute('list') || '', scope) || [];
      const as = node.getAttribute('as') || 'item';
      (Array.isArray(list) ? list : []).forEach((it, i) => {
        const s = Object.create(scope); s[as] = it; s.$index = i;
        for (const c of node.childNodes) build(c, s, out);
      });
      return;
    }
    if (tag === 'sc-if') {
      let v = interp(node.getAttribute('value') || '', scope);
      if (v === 'false' || v === '') v = false;
      if (v) for (const c of node.childNodes) build(c, scope, out);
      return;
    }
    if (tag === 'helmet') return;
    const el = node.cloneNode(false);
    for (const a of Array.from(el.attributes)) {
      if (a.value.indexOf('{{') < 0) continue;
      const name = a.name.toLowerCase();
      if (name === 'ref') { el.removeAttribute(a.name); el.__ref = interp(a.value, scope); continue; }
      if (name.length > 2 && name.slice(0, 2) === 'on') {
        el.removeAttribute(a.name);
        (el.__h = el.__h || {})[name.slice(2)] = interp(a.value, scope);
        continue;
      }
      const v = interp(a.value, scope);
      if (v === false || v == null) el.removeAttribute(a.name); else el.setAttribute(a.name, String(v));
    }
    const src = node.localName === 'template' ? node.content : node;
    for (const c of src.childNodes) build(c, scope, el);
    out.appendChild(el);
  }

  // Patch `cur` (live) to match `next` (fresh), keeping live nodes where possible.
  function patch(cur, next, refs) {
    const a = Array.from(cur.childNodes).filter((n) => !n.__dyn), b = Array.from(next.childNodes);
    for (let i = 0; i < b.length; i++) {
      const o = a[i], n = b[i];
      if (!o) { cur.appendChild(n); collectRefs(n, refs); continue; }
      if (o.nodeType !== n.nodeType || (o.nodeType === 1 && o.localName !== n.localName)) {
        cur.replaceChild(n, o); collectRefs(n, refs); continue;
      }
      if (o.nodeType === 3) { if (o.data !== n.data) o.data = n.data; continue; }
      if (o.nodeType !== 1) continue;
      // attributes
      for (const at of Array.from(o.attributes)) if (!n.hasAttribute(at.name) && !(o.__car && at.name === 'class')) o.removeAttribute(at.name);
      for (const at of Array.from(n.attributes)) { const v = (o.__car && at.name === 'class') ? at.value + ' mcar' : at.value; if (o.getAttribute(at.name) !== v) o.setAttribute(at.name, v); }
      // handlers
      o.__h = n.__h;
      if (n.__h) for (const t in n.__h) listen(o, t);
      if (n.__ref) refs.push([n.__ref, o]);
      if (o.localName === 'input' || o.localName === 'textarea' || o.localName === 'select') continue;
      patch(o, n, refs);
    }
    for (let i = a.length - 1; i >= b.length; i--) cur.removeChild(a[i]);
  }
  function collectRefs(n, refs) {
    if (n.nodeType !== 1) return;
    if (n.__h) for (const t in n.__h) listen(n, t);
    if (n.__ref) refs.push([n.__ref, n]);
    for (const c of n.childNodes) collectRefs(c, refs);
  }

  function mount(root, tplEl, Component) {
    const comp = new Component();
    let queued = false;
    comp.__schedule = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; render(); }); };
    function render() {
      const vals = comp.renderVals() || {};
      const scratch = document.createElement('div');
      for (const c of tplEl.content.childNodes) build(c, vals, scratch);
      const refs = [];
      patch(root, scratch, refs);
      for (const [f, el] of refs) if (typeof f === 'function') { try { f(el); } catch (e) { console.error(e); } }
      try { window.dispatchEvent(new Event('dc:render')); } catch (e) {}
    }
    render();
    return comp;
  }
  window.DCLite = { mount };
})();
