// SPDX-FileCopyrightText: 2026 Marcel Scherello
// SPDX-License-Identifier: AGPL-3.0-or-later

// Runs inside Chromium. Geometry heuristics are warnings, not WCAG violations.
function inspectLayout() {
  const warnings = [];
  const controls = [];
  const root = document.querySelector('#app-navigation.analytics-mobile-navigation-open') || document;
  const selector = 'button, a[href], input, select, [role=button], label, h1, h2, h3, .reportHeader, .infoBoxHeader';
  function warn(element, reason, rect = element.getBoundingClientRect()) {
    const { x, y, width, height } = rect;
    warnings.push({ reason, target: element.id || element.className || element.tagName,
      text: (element.innerText || element.ariaLabel || '').trim().slice(0, 60), x, y, width, height });
  }
  const nav = document.querySelector('#app-navigation');
  const bounds = nav.getBoundingClientRect();
  const rtl = getComputedStyle(nav).direction === 'rtl';
  const gap = rtl ? innerWidth - bounds.right : bounds.left;
  if (gap > 40 || gap < -1) warn(nav, 'Navigation offset from start edge: ' + Math.round(gap) + ' px');
  if (root === nav) {
    const content = document.querySelector('#app-content').getBoundingClientRect();
    const overlap = Math.min(content.right, bounds.right) - Math.max(content.left, bounds.left);
    if (overlap > 2) warn(nav, 'Drawer overlaps content by ' + Math.round(overlap) + ' px', {
      x: Math.max(content.left, bounds.left), y: bounds.top, width: overlap, height: bounds.height,
    });
    const toggle = document.querySelector('#mobileNavigationToggle');
    const rect = toggle.getBoundingClientRect();
    if (rect.left < 0 || rect.right > innerWidth) warn(nav, 'Menu toggle pushed outside viewport');
  }
  for (const el of root.querySelectorAll(selector)) {
    if (!el.closest('#app-navigation, #app-content') || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 5 || r.height < 5 || r.bottom <= 0 || r.top >= innerHeight) continue;
    const style = getComputedStyle(el);
    if (style.pointerEvents === 'none' || el.closest('[inert], .hidden-visually')) continue;
    if (nav.contains(el) && el.matches('a[data-name]') && el.dataset.editing !== 'true') {
      const label = el.querySelector('bdi[dir="auto"]');
      if (!label || getComputedStyle(label).textAlign !== (rtl ? 'right' : 'left')) {
        warn(el, 'Navigation name must follow its own text direction and align with the tree');
      }
    }
    if (el.classList.contains('analytics-navigation-icon')) {
      const icon = getComputedStyle(el, '::before');
      const offset = parseFloat(rtl ? icon.right : icon.left);
      if (icon.content !== 'none' && (!Number.isFinite(offset) || offset < 0 ||
          offset + parseFloat(icon.width) > parseFloat(style.paddingInlineStart))) {
        warn(el, 'Navigation icon outside the leading label padding');
      }
    }
    if (r.left < -1 || r.right > innerWidth + 1) {
      if (!el.closest('.dataTables_scrollBody, .dt-scroll-body')) warn(el, 'Outside viewport');
      continue;
    }
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    if (!el.contains(hit)) {
      if (hit && (hit.closest('button, a, input, select') || (root === nav && !nav.contains(hit))) && !hit.contains(el)) warn(el, 'Center covered by ' + (hit.id || hit.tagName));
      continue;
    }
    if (el.clientWidth && el.scrollWidth > el.clientWidth + 2 && style.textOverflow !== 'ellipsis' && el.innerText?.trim()) {
      warn(el, 'Width ' + el.scrollWidth + ' > ' + el.clientWidth + ' px');
    }
    if (el.clientHeight && el.scrollHeight > el.clientHeight + 2 && ['hidden', 'clip'].includes(style.overflowY)) {
      warn(el, 'Height ' + el.scrollHeight + ' > ' + el.clientHeight + ' px');
    }
    if (!el.matches('button, a[href], input, select, [role=button]')) continue;
    for (const [other, b] of controls) {
      if (el.contains(other) || other.contains(el)) continue;
      const dx = Math.min(r.right, b.right) - Math.max(r.left, b.left);
      const dy = Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top);
      if (dx > 3 && dy > 3) warn(el, 'Overlap with ' + (other.id || other.tagName) + ' (' + Math.round(dx) + ' × ' + Math.round(dy) + ' px)');
    }
    controls.push([el, r]);
  }
  return { checked: controls.length, warnings };
}

async function annotate(page, file, warnings, violations) {
  const selectors = violations.flatMap(rule => rule.nodes.map(node => node.target[0]));
  const overlay = await page.evaluateHandle(({ warnings, selectors }) => {
    const layer = document.createElement('div');
    layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;direction:ltr';
    const boxes = selectors.map(selector => document.querySelector(selector)?.getBoundingClientRect()).filter(Boolean);
    [...warnings, ...boxes].forEach(({x, y, width, height}, index) => {
      const color = index < warnings.length ? '#b55300' : '#c40035';
      const box = document.createElement('div');
      box.style.cssText = 'position:absolute;box-sizing:border-box;outline:3px solid ' + color;
      Object.assign(box.style, { left: x + 'px', top: y + 'px', width: width + 'px', height: height + 'px' });
      const badge = document.createElement('span');
      badge.style.cssText = 'position:absolute;left:0;top:-23px;padding:2px 6px;font:bold 14px/19px sans-serif;color:white;background:' + color;
      badge.textContent = index + 1;
      box.append(badge);
      layer.append(box);
    });
    document.body.append(layer);
    return layer;
  }, { warnings, selectors });
  try {
    await page.screenshot({ path: file });
  } finally {
    await overlay.evaluate(node => node.remove());
    await overlay.dispose();
  }
}

module.exports = { inspectLayout, annotate };
