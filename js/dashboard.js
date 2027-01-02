/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2019-2024 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/** global: OC */

'use strict';

document.addEventListener('DOMContentLoaded', function () {
    if (typeof OCA.Dashboard === 'object') {
        OCA.Dashboard.register('analytics', (el) => {
            OCA.Analytics.Dashboard.clearFavorites();
            el.innerHTML = '<ul id="ulAnalytics"></ul>';
            OCA.Analytics.Dashboard.getFavorites();
        });
    }
})

// The standalone Nextcloud dashboard loads this script without app.js.
OCA.Analytics ??= {};

/**
 * @namespace OCA.Analytics.Dashboard
 */
OCA.Analytics.Dashboard = {
    favoritesRequestId: 0,

    init: function () {
        OCA.Analytics.Visualization?.showContentByType('intro');
        this.clearFavorites();
        // show favorites when the Analytics app itself is loaded
        if (decodeURI(location.hash).length === 0) {
            OCA.Analytics.Dashboard.getFavorites();
        }
    },

    clearFavorites: function () {
        this.favoritesRequestId++;
        const list = document.getElementById('ulAnalytics');
        if (!list) return;
        for (const canvas of list.querySelectorAll('canvas')) Chart.getChart(canvas)?.destroy();
        list.replaceChildren();
    },

    getFavorites: function () {
        const requestId = ++OCA.Analytics.Dashboard.favoritesRequestId;
        const favoritesList = document.getElementById('ulAnalytics');
        if (!favoritesList) {
            return;
        }

        const headers = OCA.Analytics.headers?.() ?? {requesttoken: OC.requestToken, 'OCS-APIREQUEST': 'true'};
        // The standalone widget has no navigation list to resolve panorama IDs.
        const stories = OCA.Analytics.stories;
        const requests = ['favorites', stories ? 'panoramaFavorites' : 'panorama'].map(endpoint =>
            fetch(OC.generateUrl('apps/analytics/' + endpoint), {headers}));

        return Promise.all(requests)
            .then(responses => Promise.all(responses.map(response => OCA.Analytics.Dashboard.parseJsonResponse(response))))
            .then(responseData => {
                if (requestId !== OCA.Analytics.Dashboard.favoritesRequestId) {
                    return;
                }

                const favoritesList = document.getElementById('ulAnalytics');
                if (!favoritesList) {
                    return;
                }

                const reportFavorites = Array.isArray(responseData[0]) ? [...new Set(responseData[0])] : [];
                const panoramas = Array.isArray(responseData[1]) ? responseData[1] : [];
                const panoramaFavorites = stories
                    ? [...new Set(panoramas)].map(id => stories.find(item => Number(item.id) === Number(id))).filter(Boolean)
                    : panoramas.filter(item => Number(item.favorite) === 1);

                if (reportFavorites.length > 0 || panoramaFavorites.length > 0) {
                    favoritesList.replaceChildren();

                    for (let dataset of reportFavorites) {
                        const listItem = document.createElement('li');
                        listItem.id = 'analyticsWidgetItem-report-' + dataset;
                        listItem.className = 'analyticsWidgetItem';
                        favoritesList.appendChild(listItem);
                        OCA.Analytics.Dashboard.getData(dataset, requestId);
                    }

                    for (const story of panoramaFavorites) {
                        const listItem = document.createElement('li');
                        listItem.id = 'analyticsWidgetItem-panorama-' + story.id;
                        listItem.className = 'analyticsWidgetItem';
                        listItem.appendChild(OCA.Analytics.Dashboard.buildPanoramaRow(story.name, story.id));
                        listItem.addEventListener('click', OCA.Analytics.Dashboard.handleNavigationClicked);
                        favoritesList.appendChild(listItem);
                    }
                } else {
                    favoritesList.replaceChildren(OCA.Analytics.Dashboard.buildEmptyState());
                }
            })
            .catch(() => {
                if (requestId !== OCA.Analytics.Dashboard.favoritesRequestId) {
                    return;
                }

                const favoritesList = document.getElementById('ulAnalytics');
                if (!favoritesList) {
                    return;
                }

                favoritesList.replaceChildren(OCA.Analytics.Dashboard.buildEmptyState());
            });
    },

    getData: function (datasetId, requestId) {
        const url = OC.generateUrl('apps/analytics/data/' + datasetId, true);
        const cacheKey = `analytics-report-${datasetId}`;
        const storage = OCA.Analytics.Dashboard.getLocalStorage();

        // Retrieve cached data and version
        let cachedData = null;
        let cachedVersion = null;
        if (storage) {
            try {
                const cachedEntry = storage.getItem(cacheKey);
                if (cachedEntry) {
                    const parsed = JSON.parse(cachedEntry);
                    cachedData = parsed.data;
                    cachedVersion = parsed.version;
                }
            } catch (e) {
                try {
                    storage.removeItem(cacheKey);
                } catch (removeError) {
                }
            }
        }

        let xhr = new XMLHttpRequest();
        xhr.open('GET', url);
        xhr.setRequestHeader('requesttoken', OC.requestToken);
        xhr.setRequestHeader('OCS-APIREQUEST', 'true');

        // if data for that report is cached locally, send the version to the backend
        if (cachedVersion) {
            xhr.setRequestHeader('If-None-Match', cachedVersion );
        }

        xhr.onreadystatechange = function () {
            if (xhr.readyState === XMLHttpRequest.DONE) {
                if (requestId !== OCA.Analytics.Dashboard.favoritesRequestId) {
                    return;
                }
                let data;
                if (xhr.status === 200) {
                    try {
                        data = JSON.parse(xhr.response);
                    } catch (e) {
                        return;
                    }

                    // derive new version from ETag
                    const newVersion = xhr.getResponseHeader('ETag') || null;
                    // data needs to be marked as cacheable
                    const cacheable = xhr.getResponseHeader('X-Analytics-Cacheable') === 'true';

                    if (cacheable && newVersion && storage) {
                        try {
                            storage.setItem(cacheKey, JSON.stringify({ data, version: newVersion }));
                        } catch (e) {
                        }
                    }
                } else if (xhr.status === 304 && cachedData) {
                    data = cachedData;
                } else {
                    return;
                }
                const dashboard = OCA.Analytics.Dashboard;
                dashboard.createWidgetContent(dashboard.processReceivedData(data), requestId);
            }
        };
        xhr.send();
    },

    getLocalStorage: function () {
        if (typeof window === 'undefined') {
            return null;
        }
        try {
            return typeof window.localStorage === 'undefined' ? null : window.localStorage;
        } catch (e) {
            return null;
        }
    },

    processReceivedData: function (data) {
        const report = OCA.Analytics.Visualization.prepareReportData(data);
        // Keep the full response in the shared cache. Only limit a microchart after grouping and sorting.
        if (report.options.visualization !== 'table' && Array.isArray(report.data) && report.data.length > 20) {
            report.data = report.data.slice(-20);
        }
        return report;
    },

    createWidgetContent: function (jsondata, requestId) {
        if (requestId !== OCA.Analytics.Dashboard.favoritesRequestId) {
            return;
        }

        let report = jsondata['options']['name'];
        let reportId = jsondata['options']['id'];
        const type = jsondata.options.visualization;
        const widgetItem = document.getElementById('analyticsWidgetItem-report-' + reportId);
        if (!widgetItem) {
            return;
        }

        const failed = Number(jsondata.error ?? 0) !== 0;
        const data = !failed && Array.isArray(jsondata.data) ? jsondata.data.at(-1) : null;
        let subheader;
        if (data) {
            subheader = type === 'table' ? data[0] : jsondata.options.subheader;
        } else {
            subheader = failed ? jsondata.error : t('analytics', 'No data found');
        }
        const widgetRow = OCA.Analytics.Dashboard.buildWidgetRow(report, reportId, subheader, data, jsondata);
        if (widgetItem.closest('#analytics-content-intro')) {
            const subtitle = widgetRow.querySelector('.analyticsWidgetSmall');
            subtitle.title = subtitle.textContent;
            const value = widgetRow.querySelector('.analyticsWidgetValue');
            if (value) value.title = value.textContent;
        }
        widgetItem.replaceChildren(widgetRow);
        widgetItem.addEventListener('click', OCA.Analytics.Dashboard.handleNavigationClicked);

        if (!data) return;
        if (type !== 'table') {
            document.getElementById('kpi' + reportId).remove();
            const ctx = widgetRow.querySelector('canvas').getContext('2d');
            const visualization = OCA.Analytics.Visualization;
            visualization.buildChart(ctx, jsondata, visualization.defaultChartOptions({
                axes: false, legend: false, duration: 1500,
            }));
        } else {
            document.getElementById('chartContainer' + reportId).remove();
        }
    },

    parseJsonResponse: function (response) {
        if (!response.ok) {
            throw new Error('Failed dashboard request');
        }

        return response.json().catch(() => {
            throw new Error('Invalid dashboard response');
        });
    },

    buildEmptyState: function () {
        const overview = document.getElementById('templateOverviewEmpty');
        if (overview) return document.importNode(overview.content, true);

        const emptyState = document.createElement('li');
        emptyState.textContent = t('analytics', 'Add a report to the favorites to be shown here.');
        return emptyState;
    },

    buildWidgetRow: function (report, reportId, subheader, data, reportData) {
        let href = OC.generateUrl('apps/analytics/r/' + reportId);

        const link = document.createElement('a');
        link.href = href;

        const content1 = document.createElement('div');
        content1.className = 'analyticsWidgetContent1';

        const reportElement = document.createElement('div');
        reportElement.className = 'analyticsWidgetReport';
        reportElement.textContent = report;

        const subheaderElement = document.createElement('div');
        subheaderElement.className = 'analyticsWidgetSmall';
        subheaderElement.textContent = subheader;

        content1.appendChild(reportElement);
        content1.appendChild(subheaderElement);
        link.appendChild(content1);
        if (!data) return link;

        const dimension = data.length - 1;
        const thresholdColor = OCA.Analytics.Visualization.validateThreshold(dimension, data[dimension], reportData.thresholds);
        const value = OCA.Analytics.Dashboard.formatWidgetValue(data[dimension], reportData, dimension);
        const content2 = document.createElement('div');
        content2.className = 'analyticsWidgetContent2';

        const kpiContainer = document.createElement('div');
        kpiContainer.id = 'kpi' + reportId;

        const valueElement = document.createElement('div');
        valueElement.className = 'analyticsWidgetValue';
        valueElement.textContent = value;
        if (thresholdColor) {
            valueElement.setAttribute('style', thresholdColor);
        }
        kpiContainer.appendChild(valueElement);

        const chartContainer = document.createElement('div');
        chartContainer.id = 'chartContainer' + reportId;

        const canvas = document.createElement('canvas');
        canvas.id = 'myChart' + reportId;
        canvas.className = 'chartContainer';
        chartContainer.appendChild(canvas);

        content2.appendChild(kpiContainer);
        content2.appendChild(chartContainer);

        link.appendChild(content2);

        return link;
    },

    buildPanoramaRow: function (name, panoramaId) {
        let href = OC.generateUrl('apps/analytics/pa/' + panoramaId);

        const link = document.createElement('a');
        link.href = href;

        const content1 = document.createElement('div');
        content1.className = 'analyticsWidgetContent1';

        const nameElement = document.createElement('div');
        nameElement.className = 'analyticsWidgetReport';
        nameElement.textContent = name;
        content1.appendChild(nameElement);

        const content2 = document.createElement('div');
        content2.className = 'analyticsWidgetContent2';

        const icon = document.createElement('span');
        icon.className = 'analyticsWidgetIcon icon-analytics-panorama';
        content2.appendChild(icon);

        link.appendChild(content1);
        link.appendChild(content2);

        return link;
    },

    formatWidgetValue: function (value, reportData, sourceIndex) {
        const visualization = OCA.Analytics.Visualization;
        const reference = visualization.getTableColumnReference('source', sourceIndex,
            reportData?.header?.[sourceIndex], null, reportData?.columnRefs?.[sourceIndex]);
        const format = visualization.getTableColumnFormat(reportData?.options?.tableoptions, reference);
        if (format) {
            return visualization.formatTableColumnValue(value, format);
        }
        // Match the table's default numeric formatting, including integer zero.
        const number = parseFloat(value);
        return Number.isFinite(number) ? number.toLocaleString() : String(value ?? '');
    },

    handleNavigationClicked: function (evt) {
        // The standalone Nextcloud dashboard follows the widget link directly.
        const [, type, id] = evt.currentTarget.id.split('-');
        OCA.Analytics.Overview?.openItem(evt, type, id);
    },
}
