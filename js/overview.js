/**
 * SPDX-FileCopyrightText: 2027 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/** global: OCA, OC, t */
'use strict';

OCA.Analytics.Overview = {
    init: function () {
        const user = OC.getCurrentUser();
        document.getElementById('overviewGreeting').textContent = user.displayName
            ? t('analytics', 'Hello, {name}', {name: user.displayName})
            : t('analytics', 'Welcome to Analytics');
        this.initQuickstart(user.uid);
        this.initSearch();
    },

    initQuickstart: function (uid) {
        const quickstart = document.getElementById('ulQuickstart');
        const create = document.getElementById('overviewCreate');
        const trigger = document.getElementById('newReportButton');
        const restore = document.getElementById('showQuickstart');
        const storage = OCA.Analytics.getLocalStorage();
        const key = 'analytics-hide-quickstart:' + OC.generateUrl('/') + ':' + uid;

        // Keep the same New action available in the header when Quickstart is hidden.
        const setHidden = hidden => {
            quickstart.hidden = hidden;
            restore.hidden = !hidden;
            create.open = false;
            if (hidden) document.querySelector('.overview-header').append(create);
            else quickstart.prepend(create);
        };
        const toggle = () => {
            setHidden(!quickstart.hidden);
            (quickstart.hidden ? restore : trigger).focus();
            try {
                if (quickstart.hidden) storage?.setItem(key, '1');
                else storage?.removeItem(key);
            } catch {
                // Storage may be read-only. Keep the current page usable.
            }
        };
        if (storage?.getItem(key) === '1') setHidden(true);
        document.getElementById('hideQuickstart').addEventListener('click', toggle);
        restore.addEventListener('click', toggle);
        document.getElementById('infoBoxIntro').addEventListener('click', OCA.Analytics.Wizard.showFirstStart);

        document.getElementById('overviewNewMenu').addEventListener('click', event => {
            const action = event.target.closest('a');
            if (!action) return;
            event.preventDefault();
            create.open = false;
            trigger.focus();
            if (action.id === 'newMenuImport') {
                OCA.Analytics.Navigation.handleImportButton();
            } else {
                OCA.Analytics.handlers.create?.[action.dataset.type]?.();
            }
        });
        create.addEventListener('keydown', event => {
            if (event.key === 'Escape' && create.open) {
                create.open = false;
                trigger.focus();
            }
        });
        document.addEventListener('click', event => {
            if (create.open && !create.contains(event.target)) create.open = false;
        });
        create.addEventListener('focusout', event => {
            if (event.relatedTarget && !create.contains(event.relatedTarget)) create.open = false;
        });
    },

    initSearch: function () {
        const input = document.getElementById('overviewSearch');
        const search = input.closest('.overview-search');
        const results = document.getElementById('overviewResults');
        const close = () => {
            if (results.hidden) return;
            results.hidden = true;
            results.replaceChildren();
        };
        const update = () => {
            const query = input.value.trim().toLocaleLowerCase();
            close();
            if (!query) return;

            // Read the canonical sidebar rows so inline renames are current and favorites aren't duplicated.
            const rows = document.querySelectorAll(':is(#section-reports, #section-panoramas, #section-datasets) a[data-item_type][data-name]');
            const matches = document.createDocumentFragment();
            for (const {dataset} of rows) {
                if (Number(dataset.type) === OCA.Analytics.TYPE_GROUP || !dataset.name.toLocaleLowerCase().includes(query)) continue;
                matches.append(this.buildItem(dataset));
            }
            if (!matches.childElementCount) {
                const empty = document.createElement('li');
                empty.textContent = t('analytics', 'No results found');
                matches.append(empty);
            }
            results.append(matches);
            results.hidden = false;
            results.scrollTop = 0;
        };
        input.addEventListener('input', update);
        input.addEventListener('focus', update);
        results.addEventListener('click', event => {
            if (event.target.closest('a')) {
                input.value = '';
                close();
            }
        });
        search.addEventListener('focusout', event => {
            if (event.relatedTarget && !search.contains(event.relatedTarget)) close();
        });
        document.addEventListener('click', event => {
            if (!search.contains(event.target)) close();
        });
        search.addEventListener('keydown', event => {
            if (results.hidden || event.isComposing) return;
            const row = event.target.closest('li');
            if (event.key === 'Escape') {
                event.preventDefault();
                input.value = '';
                input.focus();
                close();
            } else if (event.key === 'Enter' && event.target === input) {
                results.querySelector('a')?.click();
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                if (event.key === 'ArrowDown') {
                    (row ? row.nextElementSibling : results.firstElementChild)?.querySelector('a')?.focus();
                } else {
                    (row?.previousElementSibling?.querySelector('a') || input).focus();
                }
            }
        });
        document.addEventListener('keydown', event => {
            if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented
                || event.target.closest('input, textarea, select, [contenteditable], [role="dialog"]')
                || !input.getClientRects().length || document.querySelector('[aria-modal="true"]:not([hidden])')) return;
            event.preventDefault();
            input.focus();
        });
    },

    buildItem: function ({item_type: type, id, name}) {
        const labels = {
            // TRANSLATORS: Noun, the type of an item on the overview.
            report: t('analytics', 'Report'),
            // TRANSLATORS: Noun, a dashboard containing multiple reports.
            panorama: t('analytics', 'Panorama'),
            // TRANSLATORS: Noun, the type of an item on the overview.
            dataset: t('analytics', 'Dataset')
        };
        const row = document.importNode(document.getElementById('templateOverviewItem').content, true);
        const link = row.querySelector('a');
        link.href = OCA.Analytics.Navigation.getNavigationTuple(type, id)[0];
        link.title = name;
        link.dataset.item_type = type;
        link.dataset.id = id;
        row.querySelector('.analytics-navigation-menu-icon').classList.add('icon-analytics-' + type);
        row.querySelector('.analytics-overview-name').textContent = name;
        row.querySelector('.analytics-overview-type').textContent = labels[type];
        link.addEventListener('click', event => this.openItem(event, type, id));
        return row;
    },

    openItem: function (event, type, id) {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        const anchor = OCA.Analytics.Navigation.revealItem(type, id);
        if (!anchor) return;
        event.preventDefault();
        anchor.click();
        anchor.scrollIntoView({block: 'nearest'});
    }
};
