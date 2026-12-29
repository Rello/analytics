/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

document.addEventListener('DOMContentLoaded', () => {
    const section = document.getElementById('analytics-admin-datasources');
    if (!section) return;

    const form = section.querySelector('form');
    const list = form.querySelector('#analytics-sources');
    const sourceTemplate = form.querySelector('template');
    const status = section.querySelector('#analytics-policy-status');
    const error = section.querySelector('#analytics-policy-error');
    let saved;

    function updateSelection() {
        const all = form.elements.mode.value === 'all';
        list.querySelectorAll('input').forEach(input => {
            input.disabled = all;
            if (all) input.checked = true;
        });
        form.querySelector('#analytics-count').textContent = t('analytics', '{selected} of {total} selected', {
            selected: list.querySelectorAll('input:checked').length,
            total: saved.sources.length,
        });
        form.querySelector('.analyticsPolicyNotice').hidden = !saved.legacy.length;
        const lifted = saved.legacy.filter(id => all || list.querySelector('#analytics-source-' + id)?.checked);
        const names = ids => ids.map(id => saved.sources.find(source => source.id === id)?.name ?? '#' + id).join(', ');
        form.querySelector('#analytics-legacy').textContent = saved.legacy.length
            ? t('analytics', 'These settings will replace the occ restrictions on {sources}.', {sources: names(saved.legacy)}) : '';
        form.querySelector('#analytics-lifted').textContent = lifted.length
            ? t('analytics', 'Saving will enable {sources}.', {sources: names(lifted)}) : '';
    }

    function render() {
        const invalid = saved.mode === 'invalid';
        error.textContent = invalid
            ? t('analytics', 'Data source settings could not be read. Access is blocked. Review the selection and save to replace the settings.') : '';
        form.elements.mode.value = invalid ? 'review' : saved.mode;
        list.replaceChildren();
        for (const source of [...saved.sources].sort((a, b) => a.name.localeCompare(b.name))) {
            const row = sourceTemplate.content.cloneNode(true);
            const checkbox = row.querySelector('input');
            checkbox.id = 'analytics-source-' + source.id;
            checkbox.checked = source.allowed;
            const label = row.querySelector('label');
            label.htmlFor = checkbox.id;
            label.textContent = source.name;
            list.append(row);
        }
        updateSelection();
        form.hidden = false;
    }

    async function request(body) {
        const saving = !!body;
        const fields = form.querySelector('fieldset');
        fields.disabled = true;
        status.textContent = '';
        try {
            const response = await fetch(OC.generateUrl('apps/analytics/admin/datasources'), {
                method: saving ? 'PUT' : 'GET',
                headers: {requesttoken: OC.requestToken, 'Content-Type': 'application/json'},
                body: JSON.stringify(body),
            });
            const data = await response.json();
            if (!response.ok) {
                error.textContent = data.error || t('analytics', 'Could not load data source settings. Reload the page.');
                return;
            }
            saved = data;
            render();
            if (saving && saved.mode !== 'invalid') status.textContent = t('analytics', 'Data source settings saved.');
        } catch {
            error.textContent = t('analytics', 'Could not confirm data source settings. Reload the page.');
        } finally {
            fields.disabled = false;
        }
    }

    form.addEventListener('change', () => {
        status.textContent = '';
        updateSelection();
    });
    form.querySelector('button[type="button"]').addEventListener('click', () => {
        status.textContent = '';
        render();
    });
    form.addEventListener('submit', event => {
        event.preventDefault();
        const mode = form.elements.mode.value;
        const allowed = mode === 'all' ? [] : saved.sources
            .filter(source => list.querySelector('#analytics-source-' + source.id).checked)
            .map(source => ({id: source.id, class: source.class}));
        request({mode, allowed});
    });
    request();
});
