/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

document.addEventListener('DOMContentLoaded', () => {
    const section = document.getElementById('analytics-admin-usage');
    if (!section) return;

    const overview = section.querySelector('#analytics-usage-overview');
    const status = section.querySelector('#analytics-usage-status');
    const details = section.querySelector('details');
    const datasetStatus = details.querySelector('[role="status"]');
    const more = details.querySelector('button');
    const locale = document.documentElement.lang || undefined;
    const number = new Intl.NumberFormat(locale);
    const date = new Intl.DateTimeFormat(locale, {dateStyle: 'medium', timeStyle: 'short'});

    async function request(path) {
        const response = await fetch(OC.generateUrl('apps/analytics/admin/usage' + path), {
            headers: {requesttoken: OC.requestToken},
        });
        if (!response.ok) throw new Error(response.statusText);
        return response.json();
    }

    function addRow(body, cells) {
        const row = body.insertRow();
        for (const value of cells) {
            row.insertCell().textContent = typeof value === 'number' ? number.format(value) : value;
        }
        return row;
    }

    async function loadOverview() {
        try {
            const data = await request('');
            for (const metric of overview.querySelectorAll('[data-total]')) {
                metric.textContent = number.format(data[metric.dataset.total]);
            }
            // TRANSLATORS: Counts of reports grouped by how they get their data.
            overview.querySelector('#analytics-report-breakdown').textContent = t('analytics',
                '{live} live · {stored} using stored data', {
                    live: number.format(data.reports - data.storedReports),
                    stored: number.format(data.storedReports),
                });
            const body = overview.querySelector('tbody');
            for (const source of data.sources) {
                const name = source.name ?? t('analytics', 'Unknown source #{id}', {id: source.id});
                const row = addRow(body, [name, source.live, source.imports, source.scheduled]);
                row.cells[0].prepend(OCA.Analytics.Datasource.createIcon(source));
            }
            overview.querySelector('#analytics-usage-sources').hidden = !data.sources.length;
            overview.querySelector('.analyticsAdminTable').hidden = !data.sources.length;
            status.textContent = '';
            overview.hidden = false;
        } catch {
            status.textContent = t('analytics', 'Could not load usage statistics. Reload the page to try again.');
        }
    }

    function showStorageWarnings(datasets, unmatchedRecords) {
        const notice = details.querySelector('.analyticsPolicyNotice');
        const warnings = [];
        if (unmatchedRecords) {
            warnings.push(t('analytics', 'Records without a matching dataset ({count})', {count: number.format(unmatchedRecords)}));
        }
        const missing = datasets.filter(item => item.ownerStatus === 'missing').length;
        if (missing) {
            warnings.push(t('analytics', 'Datasets whose owner was not found ({count})', {count: number.format(missing)}));
        }
        if (datasets.some(item => item.ownerStatus === 'unknown')) {
            warnings.push(t('analytics', 'Some dataset owners could not be checked.'));
        }
        notice.querySelector('#analytics-storage-warnings').textContent = warnings.join(' · ');
        notice.hidden = !warnings.length;
    }

    // Only scan stored records when an administrator opens the dataset list.
    async function loadDatasets() {
        if (!details.open) return;
        details.removeEventListener('toggle', loadDatasets);
        datasetStatus.textContent = t('analytics', 'Counting records…');
        try {
            const {datasets, unmatchedRecords} = await request('/datasets');
            const total = datasets.reduce((sum, item) => sum + item.records, unmatchedRecords);
            datasetStatus.textContent = datasets.length || unmatchedRecords
                ? t('analytics', 'Total records ({total})', {total: number.format(total)})
                : t('analytics', 'No datasets found.');
            showStorageWarnings(datasets, unmatchedRecords);
            const body = details.querySelector('tbody');
            function showMore() {
                for (const item of datasets.splice(0, 20)) {
                    const updated = item.updated ? date.format(item.updated * 1000) : '—';
                    const row = addRow(body, [item.name, item.owner, item.records, item.reports, updated, '']);
                    if (item.ownerStatus !== 'found') {
                        const warning = document.createElement('span');
                        warning.className = 'analyticsOwnerWarning';
                        warning.textContent = item.ownerStatus === 'missing'
                            ? t('analytics', 'Owner not found')
                            : t('analytics', 'Owner check unavailable');
                        row.cells[1].append(warning);
                    }
                }
                more.hidden = !datasets.length;
            }
            details.querySelector('.analyticsAdminTable').hidden = !datasets.length;
            more.addEventListener('click', showMore);
            showMore();
        } catch {
            datasetStatus.textContent = t('analytics', 'Could not load datasets. Reopen this list to try again.');
            details.addEventListener('toggle', loadDatasets);
        }
    }

    details.addEventListener('toggle', loadDatasets);
    loadOverview();
});
