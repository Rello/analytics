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
            el.innerHTML = '<ul id="ulAnalytics"></ul>';
            OCA.Analytics.Dashboard.getFavorites();
        });
    }
})

OCA.Analytics = Object.assign({}, OCA.Analytics, {
    TYPE_GROUP: 0,
    TYPE_INTERNAL_FILE: 1,
    TYPE_INTERNAL_DB: 2,
    TYPE_GIT: 3,
    TYPE_EXTERNAL_FILE: 4,
    TYPE_EXTERNAL_REGEX: 5,
    TYPE_SPREADSHEET: 7,
    TYPE_SHARED: 99,
    // flexible mapping depending on type required by the used chart library
    // Add in all js files!
    chartTypeMapping: {
        'datetime': 'line',
        'column': 'bar',
        'columnSt': 'bar', // map stacked type also to base type; needed in filter
        'columnSt100': 'bar', // map stacked type also to base type; needed in filter
        'area': 'line',
        'line': 'line',
        'doughnut': 'doughnut',
        'funnel': 'funnel'
    },
    /**
     * Build common request headers for backend calls
     */
    headers: function () {
        let headers = new Headers();
        headers.append('requesttoken', OC.requestToken);
        headers.append('OCS-APIREQUEST', 'true');
        headers.append('Content-Type', 'application/json');
        return headers;
    },
    stories: [],
});

/**
 * @namespace OCA.Analytics.Dashboard
 */
OCA.Analytics.Dashboard = {
    favoritesRequestId: 0,

    init: function () {
        OCA.Analytics.Visualization?.showContentByType('intro');
        document.getElementById('ulAnalytics').innerHTML = '';
        // show favorites when the Analytics app itself is loaded
        if (decodeURI(location.hash).length === 0) {
            OCA.Analytics.Dashboard.getFavorites();
        }
    },

    getFavorites: function () {
        const requestId = ++OCA.Analytics.Dashboard.favoritesRequestId;
        const favoritesList = document.getElementById('ulAnalytics');
        if (!favoritesList) {
            return;
        }

        const requests = [];
        requests.push(fetch(OC.generateUrl('apps/analytics/favorites'), {
            method: 'GET',
            headers: OCA.Analytics.headers(),
        }));
        requests.push(fetch(OC.generateUrl('apps/analytics/panoramaFavorites'), {
            method: 'GET',
            headers: OCA.Analytics.headers(),
        }));

        Promise.all(requests)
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
                const panoramaFavorites = Array.isArray(responseData[1]) ? [...new Set(responseData[1])] : [];

                if (reportFavorites.length > 0 || panoramaFavorites.length > 0) {
                    favoritesList.replaceChildren();

                    for (let dataset of reportFavorites) {
                        const listItem = document.createElement('li');
                        listItem.id = 'analyticsWidgetItem-report-' + dataset;
                        listItem.className = 'analyticsWidgetItem';
                        favoritesList.appendChild(listItem);
                        OCA.Analytics.Dashboard.getData(dataset, requestId);
                    }

                    for (let panorama of panoramaFavorites) {
                        let story = OCA.Analytics.stories.find(x => parseInt(x.id) === parseInt(panorama));
                        if (story !== undefined) {
                            const listItem = document.createElement('li');
                            listItem.id = 'analyticsWidgetItem-panorama-' + panorama;
                            listItem.className = 'analyticsWidgetItem';
                            listItem.appendChild(OCA.Analytics.Dashboard.buildPanoramaRow(story.name, panorama));
                            listItem.addEventListener('click', OCA.Analytics.Dashboard.handleNavigationClicked);
                            favoritesList.appendChild(listItem);
                        }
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
                if (xhr.status === 200) {
                    let data;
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

                    if (data.data?.length > 20) {
                        data['data'] = data['data'].slice(data['data'].length - 20); //just the last 20 records for the micro charts
                    }

                    data = OCA.Analytics.Dashboard.processReceivedData(data);
                    OCA.Analytics.Dashboard.createWidgetContent(data, requestId);
                }
                else if (xhr.status === 304 && cachedData) {
                    let data = OCA.Analytics.Dashboard.processReceivedData(cachedData);
                    OCA.Analytics.Dashboard.createWidgetContent(data, requestId);
                }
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
        if (!data.data?.length || Number(data.error ?? 0) !== 0) return data;
        data.options.chartoptions = OCA.Analytics.ChartOptions.parseAndNormalize(data.options.chartoptions);

        data.options.dataoptions = OCA.Analytics.Flexible.parseDataOptions(data.options.dataoptions);

        const parsedFilterOptions = OCA.Analytics.ChartOptions.safeParse(data.options.filteroptions, {});
        data.options.filteroptions = (
            parsedFilterOptions !== null
            && typeof parsedFilterOptions === 'object'
            && !Array.isArray(parsedFilterOptions)
        ) ? parsedFilterOptions : {};

        const parsedTableOptions = OCA.Analytics.ChartOptions.safeParse(data.options.tableoptions, {});
        data.options.tableoptions = (parsedTableOptions !== null && typeof parsedTableOptions === 'object') ? parsedTableOptions : {};

        const processing = data.queryProcessing || {};
        if (!processing.backendProcessed || !processing.sorting) {
            data = OCA.Analytics.Visualization.sortDates(data);
        }
        if (!processing.backendProcessed || !processing.timeAggregation) {
            data = OCA.Analytics.Visualization.applyTimeAggregation(data);
        }
        if (!processing.backendProcessed || !processing.topN) {
            data = OCA.Analytics.Visualization.applyTopN(data);
        }

        return data;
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
            let ctx = document.getElementById('myChart' + jsondata['options']['id']).getContext('2d');
            OCA.Analytics.Visualization.buildChart(ctx, jsondata, this.getDefaultChartOptions());

            //OCA.Analytics.Dashboard.buildChart(jsondata);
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

    buildChart: function (jsondata) {

        let ctx = document.getElementById('myChart' + jsondata['options']['id']).getContext('2d');

        // store the full chart type for deriving the stacked attribute later
        // the general chart type is used for the chart from here on
        let chartTypeFull;
        jsondata.options.chart === '' ? chartTypeFull = 'column' : chartTypeFull = jsondata.options.chart;
        let chartType = chartTypeFull.replace(/St100$/, '').replace(/St$/, '');

        // get the default settings for a chart
        let chartOptions = OCA.Analytics.Dashboard.getDefaultChartOptions();
        Chart.defaults.elements.line.borderWidth = 2;
        Chart.defaults.elements.line.tension = 0.1;
        Chart.defaults.elements.point.radius = 0;
        Chart.defaults.plugins.tooltip.enabled = document.getElementById('myChart' + jsondata['options']['id']).clientHeight > 50;
        Chart.defaults.plugins.legend.display = false;

        // convert the data array
        let [xAxisCategories, datasets] = OCA.Analytics.Flexible.isFlexible(jsondata)
            ? OCA.Analytics.Visualization.convertDataToChartJsFormat(jsondata, chartType)
            : OCA.Analytics.Dashboard.convertDataToChartJsFormat(jsondata.data, chartType, jsondata.options);

        // do the color magic
        let colors = OCA.Analytics.Visualization.defaultColorPalette;
        for (let i = 0; i < datasets.length; ++i) {
            let j = i - (Math.floor(i / colors.length) * colors.length)

            // in only one dataset is being shown, create a fancy gradient fill
            if (datasets.length === 1 && chartType !== 'column' && chartType !== 'doughnut') {
                const [r, g, b] = OCA.Analytics.Visualization.getHexToRgb(colors[j]);

                datasets[0].backgroundColor = function (context) {
                    const chart = context.chart;
                    const {ctx, chartArea} = chart;
                    let gradient = ctx.createLinearGradient(0, 0, 0, chart.height);
                    gradient.addColorStop(0, 'rgb(' + r + ',' + g + ',' + b + ')');
                    gradient.addColorStop(1, 'rgb(' + r + ',' + g + ',' + b + ',0)');
                    return gradient;
                }
                datasets[i].borderColor = colors[j];
                Chart.defaults.elements.line.fill = true;
            } else if (chartType === 'doughnut') {
                // special array handling for doughnuts
                if (jsondata.options.dataoptions !== null) {
                    const arr = OCA.Analytics.Flexible.seriesOptions(jsondata.options.dataoptions);
                    let index = 0;
                    for (const obj of arr) {
                        if (obj.backgroundColor) {
                            colors[index] = obj.backgroundColor;
                        }
                        index++;
                    }
                }
                datasets[i].backgroundColor = datasets[i].borderColor = colors;
                Chart.defaults.elements.line.fill = false;
            } else {
                datasets[i].backgroundColor = colors[j];
                Chart.defaults.elements.line.fill = false;
                datasets[i].borderColor = colors[j];
            }
        }

        // derive the stacked or the stacked-100 option and adjust the data and options
        let stacked = chartTypeFull.endsWith('St') || chartTypeFull.endsWith('St100');
        let stacked100 = chartTypeFull.endsWith('St100');
        if (stacked === true) {
            chartOptions.scales['primary'].stacked = chartOptions.scales['x'].stacked = true;
        }
        if (stacked100 === true) {
            datasets = OCA.Analytics.Report.calculateStacked100(datasets);
            chartOptions.scales['primary'].max = 100;
        }

        // overwrite some default chart options depending on the chart type
        if (chartType === 'datetime') {
            chartOptions.scales['x'].type = 'time';
            chartOptions.scales['x'].distribution = 'linear';
        } else if (chartType === 'area') {
            chartOptions.scales['x'].type = 'time';
            chartOptions.scales['x'].distribution = 'linear';
            chartOptions.scales['primary'].stacked = true;
            chartOptions.scales['x'].stacked = false; // area does not work otherwise
            Chart.defaults.elements.line.fill = true;
        } else if (chartType === 'doughnut') {
            chartOptions.scales['x'].display = false;
            chartOptions.scales['primary'].display = chartOptions.scales['primary'].grid.display = false;
            chartOptions.scales['secondary'].display = chartOptions.scales['secondary'].grid.display = false;
            chartOptions.circumference = 180;
            chartOptions.rotation = -90;
            datasets[0]['borderWidth'] = 0;
        }

        // the user can add/overwrite chart options
        // the user can put the options in array-format into the report definition
        // these are merged with the standard report settings
        // e.g. the display unit for the x-axis can be overwritten '{"scales": {"x": {"time": {"unit" : "month"}}}}'
        // e.g. add a secondary y-axis '{"scales": {"yAxes": [{},{"id":"B","position":"right"}]}}'
        chartOptions = OCA.Analytics.ChartOptions.compose(
            chartOptions,
            jsondata.options.chartoptions,
            OCA.Analytics.Flexible.seriesOptions(jsondata.options.dataoptions)
        );

        // never show any axis in the dashboard
        chartOptions.scales['secondary'].display = false;
        chartOptions.scales['primary'].display = false;

        // the user can modify dataset/series settings
        // these are merged with the data array coming from the backend
        // e.g. assign one series to the secondary y-axis: '[{"yAxisID":"B"},{},{"yAxisID":"B"},{}]'
        //let userDatasetOptions = document.getElementById('userDatasetOptions').value;
        let userDatasetOptions = OCA.Analytics.Flexible.seriesOptions(jsondata.options.dataoptions);
        if (Array.isArray(userDatasetOptions) && userDatasetOptions.length !== 0 && chartType !== 'doughnut') {
            datasets = cloner.deep.merge({}, datasets);
            datasets = cloner.deep.merge(datasets, userDatasetOptions);
            datasets = Object.values(datasets);
        }

        let myChart = new Chart(ctx, {
            type: OCA.Analytics.chartTypeMapping[chartType],
            data: {
                labels: xAxisCategories,
                datasets: datasets
            },
            options: chartOptions,
        });
    },

    getDefaultChartOptions: function () {
        return {
            bezierCurve: false, //remove curves from your plot
            scaleShowLabels: false, //remove labels
            pointDot: false, //remove the points markers
            scaleShowGridLines: false, //set to false to remove the grids background
            maintainAspectRatio: false,
            responsive: true,
            scales: {
                'primary': {
                    stacked: false,
                    position: 'left',
                    display: false,
                    grid: {
                        display: false,
                    },
                },
                'secondary': {
                    stacked: false,
                    position: 'right',
                    display: false,
                    grid: {
                        display: false,
                    },
                },
                'x': {
                    type: 'category',
                    distribution: 'linear',
                    grid: {
                        display: false
                    },
                    display: false,
                },
            },
            animation: {
                duration: 1500 // general animation time
            },
            interaction: {
                mode: 'x',
                intersect: false,
            },
            plugins: {
                legend: {
                    display: false,
                },
                tooltip: OCA.Analytics.Visualization.getSharedTooltipOptions(),
                datalabels: {
                    display: false,
                    formatter: (value, ctx) => {
                        let sum = 0;
                        let dataArr = ctx.chart.data.datasets[0].data;
                        dataArr.map(data => {
                            sum += data;
                        });
                        value = (value * 100 / sum).toFixed(0);
                        if (value > 5) {
                            return value + "%";
                        } else {
                            return '';
                        }
                    },
                }
            },
        };
    },

    convertDataToChartJsFormat: function (data, chartType, options) {
        const isTopGrouping = options?.filteroptions?.group?.type === 'top';
        let datasets = [], xAxisCategories = [];
        let datasetCounter = 0;
        const guiState = OCA.Analytics.ChartOptions.getGuiState(options?.chartoptions);
        const dataModel = guiState.model;

        if (dataModel === 'accountModel') {
            const header = data.header.slice(1);
            const rows = data.data;
            xAxisCategories = header;
            rows.forEach(row => {
                const label = row[0];
                const dataPoints = row.slice(1).map((value, index) => ({x: xAxisCategories[index], y: value}));
                datasets.push({label: label, data: dataPoints});
            });
        } else if (dataModel === 'timeSeriesModel') {
            const header = data.header.slice(1);
            const rows = data.data;
            xAxisCategories = rows.map(r => r[0]);
            header.forEach((seriesName, index) => {
                const dataset = {label: seriesName, data: [], hidden: datasetCounter >= 4 && !isTopGrouping};
                rows.forEach(row => {
                    dataset.data.push({x: row[0], y: parseFloat(row[index + 1])});
                });
                datasets.push(dataset);
                datasetCounter++;
            });
        } else {
            const labelMap = new Map();
            const existingCategories = new Set();
            data.forEach((row) => {
                let dataSeriesColumn, characteristicColumn, value;
                if (row.length >= 3) {
                    [dataSeriesColumn, characteristicColumn, value] = row.slice(-3);
                } else if (row.length === 2) {
                    [characteristicColumn, value] = row;
                    dataSeriesColumn = '';
                }

                if (!existingCategories.has(characteristicColumn)) {
                    existingCategories.add(characteristicColumn);
                    xAxisCategories.push(characteristicColumn);
                }

                if (!labelMap.has(dataSeriesColumn)) {
                    labelMap.set(dataSeriesColumn, {
                        ...(chartType !== 'doughnut' && {label: dataSeriesColumn || undefined}),
                        data: [],
                        hidden: datasetCounter >= 4 && !isTopGrouping
                    });
                    datasetCounter++;
                }

                const dataset = labelMap.get(dataSeriesColumn);
                if (chartType === 'doughnut') {
                    dataset.data.push(parseFloat(value));
                } else {
                    dataset.data.push({x: characteristicColumn, y: parseFloat(value)});
                }
            });
            datasets = Array.from(labelMap.values());
        }

        if (chartType === 'doughnut') {
            datasets = [{data: datasets.flatMap(d => d.data)}];
        }

        return [xAxisCategories, datasets];
    },

    handleNavigationClicked: function (evt) {
        if (typeof OCA.Dashboard !== 'object') {
            evt.preventDefault();
            history.pushState(null, '', evt.target.href);
        }

        let liId = evt.target.closest('a').parentElement.id;
        let itemType = liId.includes('panorama') ? 'panorama' : 'report';
        let id = liId.replace('analyticsWidgetItem-' + itemType + '-', '');
        let selector = '#navigationDatasets [data-id="' + id + '"][data-item_type="' + itemType + '"]';
        if (document.querySelector(selector) !== null) {
            document.querySelector(selector).click();
        }
    },
}
