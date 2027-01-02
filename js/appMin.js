/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2019-2024 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/** global: OCA */
/** global: OCP */
/** global: OC */
/** global: table */
/** global: Chart */
/** global: cloner */
/** global: _ */

'use strict';
window.OCA = window.OCA || {};
const OCA = window.OCA;

if (!OCA.Analytics) {
    /**
     * @namespace
     */
    OCA.Analytics = {
        initialDocumentTitle: null,
        isDataset: false,
        currentReportData: {},
        datasources: [],
        datasourceOptions: [],
        datasets: [],
        reports: [],
        unsavedChanges: null,
        refreshTimer: null,
        currentXhrRequest: null,
    };
}

OCA.Analytics.Report = {

    initApplication: function () {
        const chartContainer = document.getElementById('chartContainer');
        const dataElement = document.getElementById('data');
        if (!chartContainer || !dataElement) {
            return;
        }

        OCA.Analytics.Visualization.hideElement('analytics-intro');
        OCA.Analytics.Visualization.hideElement('analytics-content');
        OCA.Analytics.Visualization.hideElement('analytics-loading');
        OCA.Analytics.Visualization.showElement('analytics-content');
        chartContainer.innerHTML = '<button id="chartZoomReset" hidden>Reset Zoom</button><canvas id="myChart" ></canvas>';
        document.getElementById('chartZoomReset').addEventListener('click', OCA.Analytics.Report.handleZoomResetButton);

        let initialReportData;
        try {
            initialReportData = JSON.parse(dataElement.value);
        } catch (e) {
            console.error('Analytics public report data could not be parsed', e);
            return;
        }

        OCA.Analytics.currentReportData = OCA.Analytics.Visualization.prepareReportData(initialReportData);
        const chartCanvas = document.getElementById('myChart');
        if (!chartCanvas) {
            return;
        }

        const visualization = OCA.Analytics.Visualization;
        visualization.buildChart(chartCanvas.getContext('2d'), OCA.Analytics.currentReportData, visualization.defaultChartOptions());
    },
};

document.addEventListener('DOMContentLoaded', function () {
    OCA.Analytics.Report.initApplication();
    OCA.Analytics.Visualization.hideElement('analytics-warning');
});
