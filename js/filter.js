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
/** global: Headers */

'use strict';
/**
 * @namespace OCA.Analytics.Filter
 */
OCA.Analytics.Filter = {
    optionTextsArray: {
        'EQ': t('analytics', 'equal to'),
        'GT': t('analytics', 'greater than'),
        'LT': t('analytics', 'less than'),
        'LIKE': t('analytics', 'contains'),
        'NOTLIKE': t('analytics', 'not contains'),
        'IN': t('analytics', 'list of values'),
        'NOTIN': t('analytics', 'not in list'),
    },
    calculatedColumnsEditorState: {
        items: [],
        editingIndex: null,
        parseError: false,
        draft: null,
        context: 'table',
        sourceHeaders: [],
        sourceColumns: [],
    },

    /**
     * Update indicator state of report menu options
     */
    updateReportMenuIndicators: function () {
        const filterOptions = OCA.Analytics.currentReportData.options.filteroptions || {};
        const map = {
            drilldown: 'optionsMenuColumnSelection',
            topN: 'optionsMenuTopN',
            timeAggregation: 'optionsMenuTimeAggregation'
        };
        for (const [key, id] of Object.entries(map)) {
            const el = document.getElementById(id);
            if (!el) {
                continue;
            }
            let active;
            if (key === 'drilldown') {
                active = !!(
                    (filterOptions.drilldown && Object.keys(filterOptions.drilldown).length)
                    || filterOptions.aggregate === false
                    || filterOptions.sort
                    || filterOptions.transformations
                );
            } else {
                active = filterOptions[key] !== undefined;
            }
            if (active) {
                el.classList.add('report-option-active');
            } else {
                el.classList.remove('report-option-active');
            }
        }
        const thresholdEl = document.getElementById('optionsMenuThreshold');
        if (thresholdEl) {
            const thresholds = OCA.Analytics.currentReportData.thresholds || [];
            if (Array.isArray(thresholds) && thresholds.length > 0) {
                thresholdEl.classList.add('report-option-active');
            } else {
                thresholdEl.classList.remove('report-option-active');
            }
        }

        const tableOptionsEl = document.getElementById('optionsMenuTableOptions');
        if (tableOptionsEl) {
            const calculatedColumns = OCA.Analytics.currentReportData.options.tableoptions?.calculatedColumns;
            if (typeof calculatedColumns === 'string' && calculatedColumns.trim() !== '') {
                tableOptionsEl.classList.add('report-option-active');
            } else {
                tableOptionsEl.classList.remove('report-option-active');
            }
        }

        const chartOptions = OCA.Analytics.currentReportData.options.chartoptions;
        const chartGuiState = OCA.Analytics.ChartOptions.getGuiState(chartOptions);
        const chartOptionsEl = document.getElementById('optionsMenuChartOptions');
        if (chartOptionsEl) {
            const seriesOptions = OCA.Analytics.Flexible.seriesOptions(OCA.Analytics.currentReportData.options.dataoptions);
            const hasCustomSettings = OCA.Analytics.ChartOptions.toSidebarEditorValue(chartOptions) !== ''
                || chartGuiState.model !== 'kpiModel'
                || chartGuiState.doughnutLabelStyle !== 'percentage'
                || !!chartGuiState.columnMapping
                || seriesOptions.some(option => option && Object.keys(option).length > 0);
            chartOptionsEl.classList.toggle('report-option-active', hasCustomSettings);
        }

        const aggregationFunctions = chartGuiState.aggregationFunctions;
        const analysisEl = document.getElementById('optionsMenuAnalysis');
        if (analysisEl) {
            analysisEl.classList.toggle('report-option-active', aggregationFunctions.length > 0);
        }
    },

    /**
     * Display the drilldown configuration dialog allowing the user
     * to enable or disable individual dimensions for aggregation.
     */
    openColumnsSelectionDialog: function () {
        OCA.Analytics.Report.hideReportMenu();

        const dialogOptions = {
            variant: 'enhanced',
            documentationUrl: 'https://github.com/Rello/analytics/wiki/Column-selection',
        };

        OCA.Analytics.Notification.htmlDialogInitiate(
            t('analytics', 'Columns'),
            OCA.Analytics.Filter.processColumnsSelectionDialog,
            dialogOptions
        );

        const container = document.importNode(document.getElementById('templateDrilldownOptions').content, true);
        const table = container.getElementById('drilldownOptionsTable');

        const filterOptions = OCA.Analytics.currentReportData.options.filteroptions || {};
        const definition = filterOptions.transformations || {version: 1, calculations: [], hidden: [], sort: [], aggregations: {}};
        const sourceColumns = OCA.Analytics.Filter.getTransformationSourceColumns();
        const visibleSource = sourceColumns.filter(column => column.role !== 'dimension'
            || (!Object.prototype.hasOwnProperty.call(filterOptions.drilldown || {}, column.ref)
                && !Object.prototype.hasOwnProperty.call(filterOptions.drilldown || {}, String(column.ref).replace(/^source:/, ''))));
        const legacySortColumn = filterOptions.sort?.column
            ?? visibleSource[Number(filterOptions.sort?.dimension)]?.ref;
        const selectedSort = definition.sort?.length ? definition.sort : (filterOptions.sort && legacySortColumn !== undefined ? [{
            column: String(legacySortColumn),
            direction: filterOptions.sort.direction,
        }] : []);
        sourceColumns.forEach((column, index) => {
            const row = OCA.Analytics.Filter.createTransformationColumnRow(column, definition, filterOptions, selectedSort);
            if (column.role === 'dimension') {
                row.querySelector('.transformInclude').id = 'drilldownColumn' + index;
            }
            table.appendChild(row);
        });
        const list = container.getElementById('transformCalculationList');
        (definition.calculations || []).forEach(calculation => {
            list.appendChild(OCA.Analytics.Filter.createTransformationCalculationRow(
                filterOptions.aggregate === false ? {...calculation, aggregation: 'none'} : calculation,
                sourceColumns, selectedSort, definition.calculations));
        });
        const priorityHeader = container.querySelector('.analyticsTransformColumnsHeader span:last-child');
        const updateSortPriorities = () => {
            const rows = [...document.querySelectorAll('#drilldownOptionsTable .analyticsTransformColumnRow, #transformCalculationList .analyticsTransformCalculation'),
                ...container.querySelectorAll('.analyticsTransformColumnRow, .analyticsTransformCalculation')];
            const sortedCount = rows.filter(row => row.querySelector('.transformSort').value).length;
            if (priorityHeader) priorityHeader.style.display = sortedCount < 2 ? 'none' : '';
            rows.forEach(row => {
                const priority = row.querySelector('.transformPriority');
                priority.style.display = sortedCount < 2 ? 'none' : '';
                priority.disabled = sortedCount < 2 || !row.querySelector('.transformSort').value;
            });
        };
        const bindSort = row => row.querySelector('.transformSort').addEventListener('change', updateSortPriorities);
        container.querySelectorAll('.analyticsTransformColumnRow, .analyticsTransformCalculation').forEach(bindSort);
        updateSortPriorities();
        container.getElementById('transformAddCalculation').onclick = function () {
            const id = 'calc:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
            const row = OCA.Analytics.Filter.createTransformationCalculationRow({
                id, name: '', expression: '', phase: 'after', aggregation: 'sum'
            }, sourceColumns, []);
            list.appendChild(row);
            bindSort(row);
            list.querySelectorAll('.analyticsTransformCalculation').forEach(row => row.refreshColumnChips());
            updateSortPriorities();
        };
        container.getElementById('transformPreviewButton').onclick = function () {
            OCA.Analytics.Filter.processColumnsSelectionDialog(true);
        };
        const imports = OCA.Analytics.Filter.getImportableTableCalculations(sourceColumns);
        const notice = container.getElementById('transformLegacyNotice');
        const importButton = container.getElementById('transformImportTableCalculations');
        if (imports.length) {
            notice.hidden = false;
            notice.textContent = t('analytics', 'Move existing table calculations here to use them in both chart and table. Missing numeric inputs will show as blank values.');
            importButton.hidden = false;
            importButton.onclick = function () {
                imports.forEach(calculation => {
                    if (list.querySelector('[data-ref="' + calculation.id + '"]')) return;
                    const row = OCA.Analytics.Filter.createTransformationCalculationRow(calculation, sourceColumns, []);
                    row.dataset.legacyIndex = calculation.legacyIndex;
                    list.appendChild(row);
                    bindSort(row);
                });
                list.querySelectorAll('.analyticsTransformCalculation').forEach(row => row.refreshColumnChips());
                updateSortPriorities();
                importButton.hidden = true;
                notice.textContent = t('analytics', 'Apply to move these calculations into the shared report data.');
            };
        } else if (OCA.Analytics.currentReportData.options.tableoptions?.calculatedColumns) {
            notice.hidden = false;
            notice.textContent = t('analytics', 'Pivot, threshold-based, or unsupported table calculations remain in Table options.');
        }

        OCA.Analytics.Notification.htmlDialogUpdate(
            container,
            t('analytics', 'Configure fields for both chart and table.'),
            dialogOptions
        );
        document.getElementById('analyticsDialogContainer').classList.add(
            'analyticsDialog--visualizationOptions', 'analyticsDialog--columnOptions'
        );
        // Keep validation visible when the user is editing a different section.
        const message = document.getElementById('transformColumnsMessage');
        const actions = document.querySelector('#analyticsDialogContainer .analyticsDialogButtonrow');
        actions.before(message);
    },

    getTransformationSourceColumns: function () {
        const report = OCA.Analytics.currentReportData;
        if (Array.isArray(report.sourceColumns) && report.sourceColumns.length) {
            return report.sourceColumns.filter(column => !String(column.ref).startsWith('calc:'));
        }
        return (report.header || []).map((name, index) => ({
            ref: OCA.Analytics.Flexible.isFlexible(report)
                ? OCA.Analytics.Flexible.referenceForIndex(report, index)
                : 'source:' + index,
            name,
            role: (report.keyFigures || []).includes(name) ? 'measure' : 'dimension',
            defaultAggregation: 'sum',
        }));
    },

    getImportableTableCalculations: function (sourceColumns) {
        const report = OCA.Analytics.currentReportData;
        const tableOptions = report.options.tableoptions || {};
        if (!tableOptions.calculatedColumns
            || (tableOptions.layout?.columns || []).length
            || (tableOptions.layout?.measures || []).length) return [];
        if ((report.thresholds || []).some(threshold =>
            Number(threshold.dimension ?? threshold.dimension2) >= OCA.Analytics.Visualization.thresholdCalculatedColumnOffset)) return [];
        const calculations = OCA.Analytics.Visualization.getCalculatedColumns({...tableOptions});
        try {
            const raw = String(tableOptions.calculatedColumns).trim();
            const stored = JSON.parse(raw.startsWith('[') ? raw : '[' + raw + ']');
            if (!Array.isArray(stored) || stored.length !== calculations.length) return [];
        } catch (error) {
            return [];
        }
        let displayed = [];
        try {
            displayed = OCA.Analytics.Visualization.getTableCalculatedColumnSources(
                report.data, report.header, tableOptions, report.columnRefs || []);
        } catch (error) {
            return [];
        }
        const resolve = reference => {
            if (!reference) return null;
            if (reference.startsWith('source-ref:')) {
                const ref = reference.slice('source-ref:'.length);
                return sourceColumns.some(column => column.ref === ref) ? ref : null;
            }
            const match = reference.match(/^source:(\d+):(.+)$/);
            if (!match) return null;
            const name = decodeURIComponent(match[2]);
            const byIndex = sourceColumns[Number(match[1])];
            if (byIndex?.name === name) return byIndex.ref;
            const matches = sourceColumns.filter(column => column.name === name);
            return matches.length === 1 ? matches[0].ref : null;
        };
        const converted = calculations.map((calc, index) => {
            const references = calc.references.length
                ? calc.references
                : displayed.map(column => column.reference);
            const stableRefs = references.map(resolve);
            let expression = null;
            if (calc.operation === 'formula') {
                expression = calc.expression.replace(/\b(?:ref|column|col)(\d+)\b/gi, (match, number) => {
                    const position = Number(number) - 1;
                    const ref = stableRefs[position];
                    return ref ? '{' + ref + '}' : match;
                });
                if (/[^0-9\s.+*/()-]/.test(expression.replace(/\{[A-Za-z0-9_:-]+\}/g, ''))
                    || expression.includes('/')) return null;
            } else if (['add', 'substract', 'subtract', 'multiply'].includes(calc.operation)) {
                const selected = calc.references.length
                    ? stableRefs
                    : calc.columns.map(position => resolve(displayed[position]?.reference));
                if (selected.length < 1 || selected.some(ref => !ref)) return null;
                const operator = calc.operation === 'multiply' ? ' * '
                    : (calc.operation === 'substract' || calc.operation === 'subtract' ? ' - ' : ' + ');
                expression = selected.map(ref => '{' + ref + '}').join(operator);
            }
            if (!expression || expression.includes('ref') && /\bref\d+\b/.test(expression)
                || /\b(?:column|col)\d+\b/i.test(expression)) return null;
            return {
                id: 'calc:legacy_' + index,
                // TRANSLATORS: Noun: a numeric report field computed from a formula.
                name: calc.title || t('analytics', 'Calculated measure'),
                expression,
                phase: 'after',
                aggregation: 'sum',
                legacyIndex: index,
            };
        });
        return converted.length && converted.every(Boolean) ? converted : [];
    },

    transformationSelect: function (choices, value, label) {
        const select = document.createElement('select');
        select.className = 'optionsInput';
        select.setAttribute('aria-label', label);
        choices.forEach(choice => select.add(new Option(choice.label, choice.value)));
        select.value = value;
        return select;
    },

    displayTransformationFormula: function (expression, sources) {
        const counts = sources.reduce((result, item) => {
            const label = item.name || item.title;
            result[label] = (result[label] || 0) + 1;
            return result;
        }, {});
        return String(expression || '').replace(/'(?:[^']|'')*'|\{([A-Za-z0-9_:-]+)\}/g, (token, ref) => {
            if (!ref) return token;
            const source = sources.find(item => item.ref === ref || item.id === ref);
            const label = source?.name || source?.title;
            return label && counts[label] === 1 ? '[' + label + ']' : token;
        });
    },

    createTransformationColumnRow: function (column, definition, options, sort) {
        const row = document.createElement('div');
        row.className = 'analyticsTransformColumnRow';
        row.dataset.ref = column.ref;
        row.dataset.role = column.role;
        const title = document.createElement('span');
        title.textContent = column.name;
        row.appendChild(title);
        const include = document.createElement('input');
        include.type = 'checkbox';
        include.className = 'transformInclude';
        // TRANSLATORS: Checkbox label; {column} is a data column name, e.g. Revenue.
        include.setAttribute('aria-label', t('analytics', 'Include {column}', {column: column.name}));
        include.checked = column.role === 'dimension'
            ? !Object.prototype.hasOwnProperty.call(options.drilldown || {}, column.ref)
                && !Object.prototype.hasOwnProperty.call(options.drilldown || {}, String(column.ref).replace(/^source:/, ''))
            : !(definition.hidden || []).includes(column.ref);
        row.appendChild(include);
        if (column.role === 'measure') {
            const aggregation = OCA.Analytics.Filter.transformationSelect([
                {value: 'none', label: t('analytics', 'None (original values)')},
                // TRANSLATORS: Noun: aggregation function that adds the values in a group.
                {value: 'sum', label: t('analytics', 'Sum')},
                // TRANSLATORS: Noun: arithmetic mean of the values in a group.
                {value: 'avg', label: t('analytics', 'Average')},
                {value: 'min', label: t('analytics', 'Minimum')},
                {value: 'max', label: t('analytics', 'Maximum')},
                // TRANSLATORS: Noun: number of values in a group.
                {value: 'count', label: t('analytics', 'Count')},
                // TRANSLATORS: Aggregation function: number of different values in a group.
                {value: 'count_distinct', label: t('analytics', 'Count distinct')},
            ], options.aggregate === false ? 'none'
                : (definition.aggregations || {})[column.ref] || column.defaultAggregation || column.aggregation || 'sum',
            // TRANSLATORS: Verb: choose an aggregation function; {column} is a numeric column name, e.g. Revenue.
            t('analytics', 'Aggregate {column}', {column: column.name}));
            aggregation.classList.add('transformAggregation');
            row.appendChild(aggregation);
        } else {
            row.appendChild(document.createElement('span'));
        }
        const sortIndex = sort.findIndex(item => String(item.column) === String(column.ref));
        const direction = OCA.Analytics.Filter.transformationSelect([
            {value: '', label: t('analytics', 'None')},
            {value: 'ASC', label: t('analytics', 'Ascending')},
            {value: 'DESC', label: t('analytics', 'Descending')},
        ], sortIndex >= 0 ? String(sort[sortIndex].direction).toUpperCase() : '',
        // TRANSLATORS: Verb: choose a sort direction; {column} is a column name, e.g. Revenue.
        t('analytics', 'Sort {column}', {column: column.name}));
        direction.classList.add('transformSort');
        row.appendChild(direction);
        const priority = document.createElement('input');
        priority.type = 'number';
        priority.min = '1';
        priority.step = '1';
        priority.className = 'optionsInput transformPriority';
        // TRANSLATORS: {column} is a column name, e.g. Revenue. Lower priority numbers are sorted first.
        priority.setAttribute('aria-label', t('analytics', 'Sort priority for {column}', {column: column.name}));
        priority.value = sortIndex >= 0 ? String(sortIndex + 1) : '';
        priority.disabled = direction.value === '';
        row.appendChild(priority);
        return row;
    },

    createTransformationCalculationRow: function (calculation, sourceColumns, sort, allCalculations = []) {
        const row = document.createElement('div');
        row.className = 'analyticsTransformCalculation';
        row.dataset.ref = calculation.id;
        row.dataset.originalName = calculation.name || '';
        const heading = document.createElement('div');
        heading.className = 'analyticsTransformCalculationHeading';
        const name = document.createElement('input');
        name.className = 'optionsInput transformCalculationName';
        name.type = 'text';
        // TRANSLATORS: Name of a numeric field computed from a formula.
        name.placeholder = t('analytics', 'Measure name');
        // TRANSLATORS: Name of a numeric field computed from a formula.
        name.setAttribute('aria-label', t('analytics', 'Measure name'));
        name.value = calculation.name || '';
        heading.appendChild(name);
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'button analyticsSecondary';
        remove.textContent = t('analytics', 'Remove');
        const refreshAllChips = () => document.querySelectorAll('#transformCalculationList .analyticsTransformCalculation')
            .forEach(item => item.refreshColumnChips());
        remove.onclick = () => { row.remove(); refreshAllChips(); };
        name.oninput = refreshAllChips;
        heading.appendChild(remove);
        row.appendChild(heading);
        const formula = document.createElement('input');
        formula.type = 'text';
        formula.className = 'optionsInput transformCalculationFormula';
        formula.setAttribute('aria-label', t('analytics', 'Formula'));
        formula.placeholder = t('analytics', 'Drag or click a column below, then use +, -, * or /');
        formula.value = OCA.Analytics.Filter.displayTransformationFormula(
            calculation.expression, [...sourceColumns, ...allCalculations]);
        row.appendChild(formula);
        const picker = document.createElement('div');
        picker.className = 'analyticsTransformColumnChips';
        const insertToken = token => {
            const start = formula.selectionStart;
            formula.setRangeText(token, start, formula.selectionEnd, 'end');
            formula.focus();
            formula.dispatchEvent(new Event('input', {bubbles: true}));
        };
        row.refreshColumnChips = () => {
            const calculations = [...document.querySelectorAll('#transformCalculationList .analyticsTransformCalculation')]
                .filter(other => other !== row)
                .map(other => ({ref: other.dataset.ref, name: other.querySelector('.transformCalculationName').value.trim()}))
                .filter(item => item.name);
            const available = [...sourceColumns, ...(row.isConnected ? calculations : allCalculations
                .filter(item => item.id !== calculation.id).map(item => ({ref: item.id, name: item.name})))];
            picker.replaceChildren();
            available.forEach(item => {
                const token = available.filter(other => other.name === item.name).length > 1
                    ? '{' + item.ref + '}' : '[' + item.name + ']';
                const chip = document.createElement('button');
                chip.type = 'button';
                chip.className = 'button analyticsSecondary';
                chip.textContent = item.name;
                chip.dataset.ref = item.ref;
                chip.draggable = true;
                chip.onclick = () => insertToken(token);
                chip.ondragstart = event => {
                    event.dataTransfer.setData('application/x-analytics-column', token);
                    event.dataTransfer.setData('text/plain', token);
                    event.dataTransfer.effectAllowed = 'copy';
                };
                picker.appendChild(chip);
            });
        };
        formula.ondragover = event => {
            if ([...event.dataTransfer.types].includes('application/x-analytics-column')) {
                event.preventDefault();
                event.dataTransfer.dropEffect = 'copy';
            }
        };
        formula.ondrop = event => {
            const token = event.dataTransfer.getData('application/x-analytics-column');
            if (!token) return;
            event.preventDefault();
            insertToken(token);
        };
        row.refreshColumnChips();
        row.appendChild(picker);
        const controls = document.createElement('div');
        controls.className = 'analyticsTransformCalculationControls';
        const phase = OCA.Analytics.Filter.transformationSelect([
            {value: 'before', label: t('analytics', 'For each source row')},
            {value: 'after', label: t('analytics', 'After aggregation')},
        ], calculation.phase || 'after', t('analytics', 'Calculation timing'));
        phase.classList.add('transformPhase');
        controls.appendChild(phase);
        const aggregation = OCA.Analytics.Filter.transformationSelect([
            {value: 'none', label: t('analytics', 'None (original values)')},
            // TRANSLATORS: Noun: aggregation function that adds the values in a group.
            {value: 'sum', label: t('analytics', 'Sum')},
            // TRANSLATORS: Noun: arithmetic mean of the values in a group.
            {value: 'avg', label: t('analytics', 'Average')},
            {value: 'min', label: t('analytics', 'Minimum')},
            {value: 'max', label: t('analytics', 'Maximum')},
            // TRANSLATORS: Noun: number of values in a group.
            {value: 'count', label: t('analytics', 'Count')},
            // TRANSLATORS: Aggregation function: number of different values in a group.
            {value: 'count_distinct', label: t('analytics', 'Count distinct')},
        ], calculation.aggregation || 'sum',
        // TRANSLATORS: Verb: choose how calculated numeric values are combined within a group.
        t('analytics', 'Aggregate calculated measure'));
        aggregation.classList.add('transformAggregation');
        aggregation.hidden = phase.value !== 'before';
        phase.onchange = () => { aggregation.hidden = phase.value !== 'before'; };
        controls.appendChild(aggregation);
        const include = document.createElement('label');
        // TRANSLATORS: Verb: include this column or calculated measure in the report.
        include.textContent = t('analytics', 'Include');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'transformInclude';
        checkbox.checked = calculation.visible !== false;
        include.className = 'analyticsTransformInclude';
        include.prepend(checkbox);
        controls.appendChild(include);
        const sortIndex = sort.findIndex(item => item.column === calculation.id);
        const direction = OCA.Analytics.Filter.transformationSelect([
            {value: '', label: t('analytics', 'No sort')},
            {value: 'ASC', label: t('analytics', 'Sort ascending')},
            {value: 'DESC', label: t('analytics', 'Sort descending')},
        ], sortIndex >= 0 ? String(sort[sortIndex].direction).toUpperCase() : '', t('analytics', 'Sort calculated measure'));
        direction.classList.add('transformSort');
        controls.appendChild(direction);
        const priority = document.createElement('input');
        priority.type = 'number';
        priority.min = '1';
        priority.className = 'optionsInput transformPriority';
        priority.setAttribute('aria-label', t('analytics', 'Sort priority'));
        // TRANSLATORS: Noun: sorting precedence; lower numbers are applied first.
        priority.placeholder = t('analytics', 'Priority');
        priority.value = sortIndex >= 0 ? String(sortIndex + 1) : '';
        priority.disabled = direction.value === '';
        controls.appendChild(priority);
        row.appendChild(controls);
        return row;
    },

    /**
     * Persist the drilldown dialog selections and reload the report.
     */
    processColumnsSelectionDialog: function (previewOnly = false) {
        let filterOptions = structuredClone(OCA.Analytics.currentReportData.options.filteroptions);
        if (!filterOptions || typeof filterOptions !== 'object' || Array.isArray(filterOptions)) {
            filterOptions = {};
        }
        const sourceRows = [...document.querySelectorAll('#drilldownOptionsTable .analyticsTransformColumnRow')];
        const calculationRows = [...document.querySelectorAll('#transformCalculationList .analyticsTransformCalculation')];
        const definition = {version: 1, calculations: [], hidden: [], aggregations: {}, sort: []};
        const drilldown = {};
        const sortable = [];
        const message = document.getElementById('transformColumnsMessage');
        const showError = text => {
            message.textContent = text;
            message.hidden = false;
        };
        message.hidden = true;
        message.textContent = '';
        const readSort = row => {
            const direction = row.querySelector('.transformSort').value;
            if (!direction) return;
            sortable.push({column: row.dataset.ref, direction, priority: row.querySelector('.transformPriority').value});
        };
        try {
            const names = new Map(sourceRows.map(row => [row.dataset.ref, row.firstChild.textContent]));
            calculationRows.forEach(row => {
                const name = row.querySelector('.transformCalculationName').value.trim();
                if (!name || [...names.values()].includes(name)) {
                    throw new Error(t('analytics', 'Use a unique name for every calculated measure.'));
                }
                names.set(row.dataset.ref, name);
            });
            const labelToRef = new Map([...names].map(([ref, name]) => [name, ref]));
            const labelCounts = [...names.values()].reduce((counts, name) => {
                counts[name] = (counts[name] || 0) + 1;
                return counts;
            }, {});
            calculationRows.forEach(row => {
                const previousName = row.dataset.originalName;
                if (previousName && !labelToRef.has(previousName)) labelToRef.set(previousName, row.dataset.ref);
            });
            sourceRows.forEach(row => {
                const ref = row.dataset.ref;
                if (!row.querySelector('.transformInclude').checked) {
                    if (row.dataset.role === 'dimension') drilldown[ref.replace(/^source:/, '')] = false;
                    else definition.hidden.push(ref);
                }
                if (row.dataset.role === 'measure') {
                    definition.aggregations[ref] = row.querySelector('.transformAggregation').value;
                }
                readSort(row);
            });
            calculationRows.forEach(row => {
                const name = row.querySelector('.transformCalculationName').value.trim();
                const expression = row.querySelector('.transformCalculationFormula').value.trim()
                    .replace(/'(?:[^']|'')*'|\[([^\]]+)\]/g, (token, label) => {
                        if (label === undefined) return token;
                        if (labelCounts[label] > 1) {
                            throw new Error(t('analytics', 'Use Insert column to choose between columns with the same name.'));
                        }
                        const ref = labelToRef.get(label);
                        if (!ref) throw new Error(t('analytics', 'The formula refers to an unavailable column.'));
                        return '{' + ref + '}';
                    });
                if (!name || !expression) {
                    throw new Error(t('analytics', 'Enter a name and formula for every calculated measure.'));
                }
                if (/[\[\]]/.test(expression.replace(/'(?:[^']|'')*'/g, ''))) {
                    throw new Error(t('analytics', 'The formula contains an incomplete column reference.'));
                }
                definition.calculations.push({
                    id: row.dataset.ref, name, expression,
                    phase: row.querySelector('.transformPhase').value,
                    aggregation: row.querySelector('.transformAggregation').value,
                });
                if (!row.querySelector('.transformInclude').checked) definition.hidden.push(row.dataset.ref);
                readSort(row);
            });
            if (sortable.length > 1 && sortable.some(item => !Number.isInteger(Number(item.priority)) || Number(item.priority) < 1)) {
                throw new Error(t('analytics', 'Enter a positive sort priority for every sorted column.'));
            }
            if (sortable.length > 1 && new Set(sortable.map(item => Number(item.priority))).size !== sortable.length) {
                throw new Error(t('analytics', 'Use a different priority for each sorted column.'));
            }
        } catch (error) {
            showError(error.message);
            return;
        }
        sortable.sort((a, b) => Number(a.priority) - Number(b.priority));
        definition.sort = sortable.map(({column, direction}) => ({column, direction}));
        if (Object.keys(drilldown).length) filterOptions.drilldown = drilldown;
        else delete filterOptions.drilldown;

        // Aggregation is selected per column; remove the legacy global override.
        delete filterOptions.aggregate;

        const sourceColumns = OCA.Analytics.Filter.getTransformationSourceColumns();
        const changedAggregations = sourceColumns.some(column => column.role === 'measure'
            && definition.aggregations[column.ref] !== (column.defaultAggregation || column.aggregation || 'sum'));
        const needsTransformation = definition.calculations.length > 0 || definition.hidden.length > 0
            || definition.sort.length > 1 || changedAggregations;
        if (needsTransformation && (filterOptions.topN || filterOptions.timeAggregation)) {
            showError(t('analytics', 'Remove Top N and time aggregation before using shared calculated measures or multi-column sorting.'));
            return;
        }
        if (needsTransformation) {
            filterOptions.transformations = definition;
            delete filterOptions.sort;
        } else {
            delete filterOptions.transformations;
            if (definition.sort.length === 1) {
                const item = definition.sort[0];
                const visibleSource = sourceColumns.filter(column => column.role !== 'dimension'
                    || (!Object.hasOwn(drilldown, column.ref) && !Object.hasOwn(drilldown, column.ref.replace(/^source:/, ''))));
                filterOptions.sort = OCA.Analytics.Flexible.isFlexible(OCA.Analytics.currentReportData)
                    ? {column: item.column, direction: item.direction.toLowerCase()}
                    : {dimension: visibleSource.findIndex(column => column.ref === item.column), direction: item.direction.toLowerCase()};
            } else {
                delete filterOptions.sort;
            }
        }

        const tableOptions = structuredClone(OCA.Analytics.currentReportData.options.tableoptions || {});
        const movedIndices = calculationRows.map(row => Number(row.dataset.legacyIndex))
            .filter(index => Number.isInteger(index) && index >= 0);
        if (movedIndices.length) {
            const raw = String(tableOptions.calculatedColumns || '').trim();
            try {
                const items = JSON.parse(raw.startsWith('[') ? raw : '[' + raw + ']');
                const remaining = items.filter((item, index) => !movedIndices.includes(index));
                if (remaining.length) {
                    tableOptions.calculatedColumns = remaining.map(item => JSON.stringify(item)).join(',');
                } else {
                    delete tableOptions.calculatedColumns;
                }
                if (Array.isArray(tableOptions.columnFormats)) {
                    tableOptions.columnFormats = tableOptions.columnFormats.map(format => {
                        const match = /^calculation:(\d+)$/.exec(format.reference || '');
                        if (!match) return format;
                        const index = Number(match[1]);
                        if (movedIndices.includes(index)) {
                            return {...format, reference: 'source-ref:calc:legacy_' + index};
                        }
                        const removedBefore = movedIndices.filter(moved => moved < index).length;
                        return removedBefore ? {...format, reference: 'calculation:' + (index - removedBefore)} : format;
                    });
                }
                if (Array.isArray(tableOptions.layout?.rows)) {
                    const originalRefs = OCA.Analytics.currentReportData.columnRefs || [];
                    tableOptions.layout.rows = tableOptions.layout.rows.map(item => {
                        const index = typeof item === 'number' ? item : (/^\d+$/.test(String(item)) ? Number(item) : -1);
                        return index >= 0 ? (originalRefs[index] || 'source:' + index) : item;
                    });
                    movedIndices.forEach(index => {
                        const ref = 'calc:legacy_' + index;
                        if (!tableOptions.layout.rows.includes(ref)) tableOptions.layout.rows.push(ref);
                    });
                }
            } catch (error) {
                showError(t('analytics', 'The existing table calculations could not be moved.'));
                return;
            }
        }

        if (previewOnly === true) {
            OCA.Analytics.Filter.previewTransformationResult(filterOptions, tableOptions);
            return;
        }

        OCA.Analytics.currentReportData.options.tableoptions = tableOptions;
        OCA.Analytics.currentReportData.options.filteroptions = filterOptions;
        OCA.Analytics.unsavedChanges = true;
        OCA.Analytics.Report.Backend.getData();
        OCA.Analytics.Notification.dialogClose();
    },

    previewTransformationResult: async function (filterOptions, tableOptions) {
        const button = document.getElementById('transformPreviewButton');
        const status = document.getElementById('transformPreviewStatus');
        const target = document.getElementById('transformPreviewResult');
        const reportId = OCA.Analytics.currentReportData.options.id;
        if (!reportId) {
            status.textContent = t('analytics', 'Save the report before previewing its data.');
            return;
        }
        button.disabled = true;
        status.textContent = t('analytics', 'Preparing preview…');
        target.replaceChildren();
        try {
            const draft = structuredClone(filterOptions);
            if (draft.transformations) draft.transformations.limit = 10;
            const params = new URLSearchParams({
                filteroptions: JSON.stringify(draft),
                tableoptions: JSON.stringify(tableOptions),
            });
            const response = await fetch(OC.generateUrl('apps/analytics/data/') + reportId + '?' + params, {
                headers: {'requesttoken': OC.requestToken, 'OCS-APIREQUEST': 'true'},
            });
            if (!response.ok) throw new Error(t('analytics', 'The preview request failed.'));
            const result = await response.json();
            if (result.error && result.error !== 0) throw new Error(String(result.error));
            const table = document.createElement('table');
            const head = table.createTHead().insertRow();
            (result.header || []).forEach(label => {
                const cell = document.createElement('th');
                cell.textContent = String(label);
                head.appendChild(cell);
            });
            const body = table.createTBody();
            (result.data || []).slice(0, 10).forEach(row => {
                const tableRow = body.insertRow();
                row.forEach(value => {
                    const cell = tableRow.insertCell();
                    cell.textContent = value === null || value === undefined ? '' : String(value);
                });
            });
            target.appendChild(table);
            status.textContent = t('analytics', 'Showing up to 10 result rows.');
        } catch (error) {
            status.textContent = error.message || t('analytics', 'The preview could not be prepared.');
        } finally {
            button.disabled = false;
        }
    },

    /**
     * Show the filter dialog where a dimension, comparison operator
     * and value can be selected for report filtering.
     */
    openFilterDialog: function (context = null) {
        // DOM click events still open the report dialog without a custom context.
        context = typeof context?.onApply === 'function' ? context : null;
        const apply = context ? () => context.onApply(OCA.Analytics.Filter.readFilterDialogRows())
            : OCA.Analytics.Filter.processFilterDialog;
        OCA.Analytics.Report.hideReportMenu();

        OCA.Analytics.Notification.htmlDialogInitiate(
            // TRANSLATORS: Noun: report filter settings.
            t('analytics', 'Filter'),
            apply,
            context?.dialogOptions || {}
        );

        let container = document.getElementById('templateFilterDialog').content;
        container = document.importNode(container, true);

        const availableDimensions = context?.dimensions || OCA.Analytics.currentReportData.dimensions;
        const optionTexts = OCA.Analytics.Filter.optionTextsArray;
        const table = container.getElementById('filterDialogTable');
        const addButton = container.getElementById('addFilterRowButton');

        const initRow = function (row, dimension = '', option = '', value = '') {
            const rowIndex = Array.from(table.querySelectorAll('.filterRow')).indexOf(row);
            const dimSelect = row.querySelector('.filterDialogDimension');
            dimSelect.id = rowIndex === 0 ? 'filterDialogDimension' : `filterDialogDimension${rowIndex}`;
            dimSelect.innerHTML = '';
            Object.keys(availableDimensions).forEach(key => {
                dimSelect.options.add(new Option(availableDimensions[key], key));
            });
            if (dimension) {
                dimSelect.value = dimension;
            }
            dimSelect.addEventListener('change', function (evt) {
                row.querySelector('.filterDialogValue').dataset.dropdownlistindex = evt.target.selectedIndex;
                if (context) {
                    optSelect.value = context.defaultOperators[dimSelect.value] || 'EQ';
                    updateDescription();
                }
            });

            const optSelect = row.querySelector('.filterDialogOption');
            optSelect.id = rowIndex === 0 ? 'filterDialogOption' : `filterDialogOption${rowIndex}`;
            optSelect.innerHTML = '';
            Object.keys(optionTexts).forEach(key => {
                optSelect.options.add(new Option(optionTexts[key], key));
            });
            optSelect.value = option || context?.defaultOperators[dimSelect.value] || 'EQ';
            const updateDescription = () => {
                if (!context) return;
                let description = row.querySelector('.filterReportNames');
                if (!description) {
                    description = document.createElement('div');
                    description.className = 'filterReportNames';
                    dimSelect.parentElement.append(description);
                }
                const reportNames = context.descriptions[dimSelect.value] || [];
                const names = Array.isArray(reportNames) ? reportNames : [reportNames];
                description.replaceChildren(...names.map(name => {
                    const report = document.createElement('div');
                    report.textContent = name;
                    return report;
                }));
            };
            updateDescription();

            const valueInput = row.querySelector('.filterDialogValue');
            valueInput.id = rowIndex === 0 ? 'filterDialogValue' : `filterDialogValue${rowIndex}`;
            valueInput.value = value;
            OCA.Analytics.Variables.filter(valueInput);
            valueInput.addEventListener('click', context
                ? event => OCA.Analytics.Report.showDropDownList(event, context.valuesFor(dimSelect.value))
                : OCA.Analytics.Report.showDropDownList);
            valueInput.addEventListener('keydown', function (event) {
                if (event.key === 'Enter') {
                    apply();
                }
            });
            valueInput.dataset.dropdownlistindex = dimSelect.selectedIndex;

            const removeIcon = row.querySelector('.icon-analytics-filterRow-remove');
            if (removeIcon) {
                removeIcon.addEventListener('click', function () {
                    row.remove();
                });
            }
        };

        const addRow = function (dimension = '', option = '', value = '') {
            const rowTemplate = document.getElementById('templateFilterDialogRow').content;
            const newRow = document.importNode(rowTemplate, true).firstElementChild;
            table.appendChild(newRow);
            initRow(newRow, dimension, option, value);
        };

        // initialize first row
        const firstRow = table.querySelector('.filterRow');

        const filterOptions = context ? {filter: context.filters} : OCA.Analytics.currentReportData.options.filteroptions;
        let existing = [];
        if (filterOptions && filterOptions.filter) {
            existing = Object.entries(filterOptions.filter).map(([dimension, data]) => [
                data.dimension ?? dimension,
                data
            ]);
        }

        if (existing.length > 0) {
            const [firstDim, firstData] = existing.shift();
            initRow(firstRow, firstDim, firstData.option, firstData.value);
            existing.forEach(([d, data]) => {
                addRow(d, data.option, data.value);
            });
        } else {
            initRow(firstRow);
        }

        addButton.addEventListener('click', function () {
            addRow();
        });

        OCA.Analytics.Notification.htmlDialogUpdate(
            container,
            // TRANSLATORS: {linkstart} and {linkend} wrap the documentation link. Preserve the text-variable syntax and any <br> tags in this guidance.
            t('analytics', 'Dynamic text variables can be used to select dates.<br>The selection is written between two % (e.g. %last2months%).<br>Use * and ? as wildcards for contains and not contains filters.<br>Separate values with commas or semicolons for list of values and not in list filters.<br>Information on available filters and alternative date formats is available in the {linkstart}Wiki{linkend}.')
                .replace('{linkstart}', '<a href="https://github.com/Rello/analytics/wiki/Filter,-chart-options-&-drilldown#text-variables" target="_blank">')
                .replace('{linkend}', '</a>')
        );
    },

    /**
     * Read report-style filter conditions from the shared dialog.
     */
    readFilterDialogRows: function () {
        return Array.from(document.querySelectorAll('#filterDialogTable .filterRow')).map(row => ({
            dimension: row.querySelector('.filterDialogDimension').value,
            option: row.querySelector('.filterDialogOption').value,
            value: row.querySelector('.filterDialogValue').value,
        })).filter(row => row.dimension !== '');
    },

    processFilterDialog: function () {
        const filterOptions = OCA.Analytics.currentReportData.options.filteroptions || (OCA.Analytics.currentReportData.options.filteroptions = {});
        filterOptions.filter = OCA.Analytics.Filter.readFilterDialogRows();

        if (Object.keys(filterOptions.filter).length === 0) {
            delete filterOptions.filter;
        }

        // Update global state
        OCA.Analytics.currentReportData.options.filteroptions = filterOptions;
        OCA.Analytics.unsavedChanges = true;
        OCA.Analytics.Report.Backend.getData();
        OCA.Analytics.Notification.dialogClose();
    },

    /**
     * Open the Top N dialog used to limit results to top/flop lists
     * or to group remaining values under an "others" category.
     */
    openTopNDialog: function () {
        OCA.Analytics.Report.hideReportMenu();

        OCA.Analytics.Notification.htmlDialogInitiate(
            // TRANSLATORS: Ranking option: keep the N highest-ranked items; N is the number chosen by the user.
            t('analytics', 'Top N'),
            OCA.Analytics.Filter.processTopNDialog
        );

        const container = document.importNode(document.getElementById('templateTopNOptions').content, true);

        const reportData = OCA.Analytics.currentReportData;
        const isFlexible = OCA.Analytics.Flexible.isFlexible(reportData);
        const headerArray = reportData.header;
        const dimensionSelect = container.getElementById('groupOptionDimension');
        dimensionSelect.innerHTML = '';
        if (isFlexible) {
            Object.entries(reportData.dimensions || {}).forEach(([reference, label]) => {
                dimensionSelect.options.add(new Option(label, reference));
            });
            container.querySelectorAll('.flexibleTopNMeasure').forEach(element => element.style.display = 'table-cell');
            const measureSelect = container.getElementById('groupOptionMeasure');
            OCA.Analytics.Flexible.columns(reportData).filter(column => column.role === 'measure'
                && reportData.columnRefs.includes(column.ref)).forEach(column => {
                measureSelect.options.add(new Option(column.name, column.ref));
            });
        } else {
            headerArray.forEach((header, index) => {
                dimensionSelect.options.add(new Option(header, index));
            });
        }

        const typeSelect = container.getElementById('groupOptionType');
        typeSelect.innerHTML = '';
        const typeOptions = [
            {value: 'none', text: t('analytics', 'none')},
            // TRANSLATORS: Ranking option: keep the N highest-ranked items; N is the number chosen by the user.
            {value: 'top', text: t('analytics', 'Top N')},
            // TRANSLATORS: Ranking option: keep the N lowest-ranked items; N is the number chosen by the user.
            {value: 'flop', text: t('analytics', 'Flop N')}
        ];
        typeOptions.forEach(({value, text}) => {
            typeSelect.options.add(new Option(text, value));
        });

        const filterOptions = OCA.Analytics.currentReportData.options.filteroptions;
        if (filterOptions !== null && filterOptions['topN'] !== undefined) {
            dimensionSelect.value = filterOptions.topN.dimension;
            if (isFlexible) container.getElementById('groupOptionMeasure').value = filterOptions.topN.measure;
            typeSelect.value = filterOptions.topN.type;
            container.getElementById('groupOptionNumber').value = filterOptions.topN.number;
            container.getElementById('groupOptionOthers').checked = filterOptions.topN.others === true;
        }

        OCA.Analytics.Notification.htmlDialogUpdate(
            container,
            t('analytics', 'Results can be limited to Top or Flop N. Remaining values may be summarized as "others".')
        );
    },

    /**
     * Apply grouping settings from the dialog and refresh the report.
     */
    processTopNDialog: function () {
        const filterOptions = OCA.Analytics.currentReportData.options.filteroptions || (OCA.Analytics.currentReportData.options.filteroptions = {});

        if (document.getElementById('groupOptionType').value !== 'none' && filterOptions.transformations) {
            OCA.Analytics.Notification.notification('error', t('analytics', 'Remove calculated measures and other column transformations before using Top N or time aggregation.'));
            return;
        }

        if (!filterOptions.topN) {
            filterOptions.topN = {};
        }

        filterOptions.topN.dimension = document.getElementById('groupOptionDimension').value;
        if (OCA.Analytics.Flexible.isFlexible(OCA.Analytics.currentReportData)) {
            filterOptions.topN.measure = document.getElementById('groupOptionMeasure').value;
        }
        filterOptions.topN.type = document.getElementById('groupOptionType').value;
        filterOptions.topN.number = parseInt(document.getElementById('groupOptionNumber').value);
        filterOptions.topN.others = document.getElementById('groupOptionOthers').checked;

        if (filterOptions.topN.type === 'none' || isNaN(filterOptions.topN.number)) {
            delete filterOptions.topN;
            // cleanup old legend settings where all items were displayed in a top N
            const storedDataOptions = OCA.Analytics.currentReportData.options.dataoptions;
            let dataOptions = OCA.Analytics.Flexible.seriesOptions(storedDataOptions);

            // Keep only the first 4 elements
            dataOptions = dataOptions.length > 4 ? dataOptions.slice(0, 4) : dataOptions;

            // Check if all first 4 elements are empty objects
            const allEmpty = dataOptions.length > 0 && dataOptions.every(obj => Object.keys(obj).length === 0 && obj.constructor === Object);

            OCA.Analytics.currentReportData.options.dataoptions = OCA.Analytics.Flexible.withSeriesOptions(
                storedDataOptions,
                allEmpty ? [] : dataOptions
            );
        }

        OCA.Analytics.currentReportData.options.filteroptions = filterOptions;
        // remove all data options for which there is no dimension anymore
        if (filterOptions.topN) {
            const storedDataOptions = OCA.Analytics.currentReportData.options.dataoptions;
            const seriesOptions = OCA.Analytics.Flexible.seriesOptions(storedDataOptions);
            if (seriesOptions.length > filterOptions.topN.number) {
                seriesOptions.splice(filterOptions.topN.number);
                OCA.Analytics.currentReportData.options.dataoptions = OCA.Analytics.Flexible.withSeriesOptions(
                    storedDataOptions,
                    seriesOptions
                );
            }
        }
        OCA.Analytics.unsavedChanges = true;
        OCA.Analytics.Report.Backend.getData();
        OCA.Analytics.Notification.dialogClose();
    },

    /**
     * Display the dialog for grouping time based dimensions.
     */
    openTimeAggregationDialog: function () {
        OCA.Analytics.Report.hideReportMenu();

        OCA.Analytics.Notification.htmlDialogInitiate(
            t('analytics', 'Time aggregation'),
            OCA.Analytics.Filter.processTimeAggregationDialog
        );

        const container = document.importNode(document.getElementById('templateTimeAggregationOptions').content, true);

        const dimensions = OCA.Analytics.currentReportData.dimensions;
        const filterOptions = OCA.Analytics.currentReportData.options.filteroptions;
        const dimSelect = container.getElementById('timeGroupingDimension');
        dimSelect.innerHTML = '';
        Object.keys(dimensions).forEach(key => {
            if (OCA.Analytics.Flexible.isFlexible(OCA.Analytics.currentReportData)) {
                const column = OCA.Analytics.Flexible.column(OCA.Analytics.currentReportData, key);
                if (!column || !['date', 'datetime'].includes(column.type)) {
                    return;
                }
            }
            if (!(filterOptions && filterOptions.drilldown && filterOptions.drilldown[key] !== undefined)) {
                dimSelect.options.add(new Option(dimensions[key], key));
            }
        });

        const groupingSelect = container.getElementById('timeGroupingGrouping');
        [
            {value: 'none', text: t('analytics', 'none')},
            {value: 'day', text: t('analytics', 'day')},
            {value: 'week', text: t('analytics', 'week')},
            {value: 'month', text: t('analytics', 'month')},
            // TRANSLATORS: Noun: a calendar quarter of three months, used for time aggregation.
            {value: 'quarter', text: t('analytics', 'quarter')},
            {value: 'year', text: t('analytics', 'year')}
        ].forEach(({value, text}) => {
            groupingSelect.options.add(new Option(text, value));
        });

        const modeSelect = container.getElementById('timeGroupingMode');
        [
            // TRANSLATORS: Noun: sum of the values within each time period.
            {value: 'summation', text: t('analytics', 'summation')},
            // TRANSLATORS: Noun: arithmetic mean of the values within each time period.
            {value: 'average', text: t('analytics', 'average')}
        ].forEach(({value, text}) => {
            modeSelect.options.add(new Option(text, value));
        });

        if (filterOptions && filterOptions.timeAggregation) {
            dimSelect.value = filterOptions.timeAggregation.column || filterOptions.timeAggregation.dimension;
            groupingSelect.value = filterOptions.timeAggregation.grouping;
            modeSelect.value = filterOptions.timeAggregation.mode;
        }

        OCA.Analytics.Notification.htmlDialogUpdate(
            container,
            t('analytics', 'Aggregate daily data into weeks, months, quarters, or years')
        );
    },

    /**
     * Save the selected time grouping configuration and refresh data.
     */
    processTimeAggregationDialog: function () {
        const filterOptions = OCA.Analytics.currentReportData.options.filteroptions || (OCA.Analytics.currentReportData.options.filteroptions = {});

        const grouping = document.getElementById('timeGroupingGrouping').value;

        if (grouping !== 'none' && filterOptions.transformations) {
            OCA.Analytics.Notification.notification('error', t('analytics', 'Remove calculated measures and other column transformations before using Top N or time aggregation.'));
            return;
        }

        if (!filterOptions.timeAggregation) {
            filterOptions.timeAggregation = {};
        }

        if (OCA.Analytics.Flexible.isFlexible(OCA.Analytics.currentReportData)) {
            filterOptions.timeAggregation.column = document.getElementById('timeGroupingDimension').value;
            delete filterOptions.timeAggregation.dimension;
        } else {
            filterOptions.timeAggregation.dimension = document.getElementById('timeGroupingDimension').value;
        }
        filterOptions.timeAggregation.grouping = grouping;
        filterOptions.timeAggregation.mode = document.getElementById('timeGroupingMode').value;

        if (grouping === 'none') {
            delete filterOptions.timeAggregation;
        }

        OCA.Analytics.currentReportData.options.filteroptions = filterOptions;
        OCA.Analytics.unsavedChanges = true;
        OCA.Analytics.Report.Backend.getData();
        OCA.Analytics.Notification.dialogClose();
    },

    /**
     * Render the currently active filters as clickable labels.
     */
    refreshFilterVisualisation: function () {
        const visContainer = document.getElementById("filterVisualisation");
        visContainer.innerHTML = "";
        const fragment = document.createDocumentFragment();
        const filterDimensions = OCA.Analytics.currentReportData.dimensions;
        const filterOptions = OCA.Analytics.currentReportData.options.filteroptions;
        if (filterOptions && filterOptions["filter"]) {
            for (const [filterIndex, filter] of Object.entries(filterOptions["filter"])) {
                const filterDimension = filter.dimension ?? filterIndex;
                let optionText = OCA.Analytics.Filter.optionTextsArray[filter["option"]];
                const container = document.createElement("span");
                let filterValue = filter["value"];
                if (filterValue.match(/%/g) && filterValue.match(/%/g).length === 2) {
                    optionText = "";
                    filterValue = filterValue.replace(/%/g, "");
                    filterValue = filterValue.replace(/\(.*?\)/g, "");
                }

                const removeIcon = document.createElement("span");
                removeIcon.classList.add("filterVisualizationRemove", "icon-close");
                removeIcon.addEventListener("click", OCA.Analytics.Filter.removeFilter);

                const textSpan = document.createElement("span");
                textSpan.innerText = filterDimensions[filterDimension] + " " + optionText + " " + filterValue;

                container.classList.add("filterVisualizationItem");
                container.dataset.filterIndex = filterIndex;
                container.appendChild(removeIcon);
                container.appendChild(textSpan);

                fragment.appendChild(container);
            }
        }
        visContainer.appendChild(fragment);
        OCA.Analytics.Filter.toggleSaveButtonDisplay();

        // update report menu indicators for active options
        OCA.Analytics.Filter.updateReportMenuIndicators();
    },

    toggleSaveButtonDisplay: function () {
        const saveIcon = document.getElementById("saveIcon");
        const editingPanorama = OCA.Analytics.currentContentType === 'panorama'
            && document.querySelector('#panoramaHeader[contenteditable="true"]') !== null;
        if (OCA.Analytics.unsavedChanges === true || editingPanorama) {
            saveIcon.style.removeProperty("display");
        } else {
            saveIcon.style.display = "none";
        }
    },

    pendingSave: null,

    handleSaveButton: function ({reload = true} = {}) {
        if (this.pendingSave) return this.pendingSave.result;
        const type = OCA.Analytics.currentContentType;
        const handler = OCA.Analytics.handlers['saveIcon']?.[type];
        if (!handler) return false;
        const save = {reload};
        this.pendingSave = save;
        save.result = handler(save).catch(error => {
            OCA.Analytics.Filter.Backend.handleRequestFailure(error, {restoreUnsavedChanges: true});
            return false;
        }).finally(() => {
            this.pendingSave = null;
        });
        return save.result;
    },

    /**
     * Remove a single active filter label and reload the data.
     */
    removeFilter: function (evt) {
        const parent = evt.target.closest('.filterVisualizationItem');
        let filterIndex = parent ? parent.dataset.filterIndex : evt.target.dataset.filterIndex;
        let filterOptions = OCA.Analytics.currentReportData.options.filteroptions;
        delete filterOptions['filter'][filterIndex];
        if (Array.isArray(filterOptions['filter'])) {
            filterOptions['filter'] = filterOptions['filter'].filter(() => true);
        }
        if (Object.keys(filterOptions['filter']).length === 0) {
            delete filterOptions['filter'];
        }
        OCA.Analytics.currentReportData.options.filteroptions = filterOptions;
        OCA.Analytics.unsavedChanges = true;
        OCA.Analytics.Report.Backend.getData();
    },

    /**
     * Launch the table options dialog for configuring layout and
     * appearance of the table visualization.
     */
    setVisualizationEnabled: function (kind, enabled) {
        const options = OCA.Analytics.currentReportData.options;
        const other = kind === 'chart' ? 'table' : 'chart';
        options.visualization = enabled
            ? (options.visualization === other || options.visualization === 'ct' ? 'ct' : kind)
            : other;
        const sidebar = document.getElementById('sidebarReportVisualization');
        if (sidebar) sidebar.value = options.visualization;
    },

    setDialogOptionsEnabled: function (dialog, selector, enabled) {
        dialog.querySelectorAll('.analyticsDialogSection').forEach(section => {
            const controls = section.matches(selector) ? [...section.children].filter(child => !child.matches('h2, .userGuidance, .analyticsModelSelector')) : [section];
            controls.forEach(control => {
                control.inert = !enabled;
                control.classList.toggle('analyticsOptionsDisabled', !enabled);
            });
        });
        dialog.querySelectorAll('aside').forEach(preview => {
            preview.inert = !enabled;
            preview.classList.toggle('analyticsOptionsDisabled', !enabled);
        });
    },

    openTableOptionsDialog: function () {
        OCA.Analytics.Report.hideReportMenu();

        const dialogOptions = {
            variant: 'enhanced',
            documentationUrl: 'https://github.com/Rello/analytics/wiki/Table-Options',
            leadingAction: {
                label: t('analytics', 'Reset table'),
                onClick: OCA.Analytics.Filter.processTableOptionsReset
            }
        };

        OCA.Analytics.Notification.htmlDialogInitiate(
            t('analytics', 'Table options'),
            OCA.Analytics.Filter.processTableOptionsDialog,
            dialogOptions
        );

        // clone the DOM template
        let container = document.getElementById('templateTableOptions').content;
        container = document.importNode(container, true);

        // Attach event listeners programmatically
        container.querySelectorAll('.columnSection').forEach(section => {
            section.addEventListener('drop', OCA.Analytics.Filter.Drag.drop);
            section.addEventListener('dragover', OCA.Analytics.Filter.Drag.allowDrop);
        });

        let tableOptions = OCA.Analytics.currentReportData.options.tableoptions || {};

        if (tableOptions.footer) {
            container.getElementById('totalOption').checked = true;
        }

        if (tableOptions.formatLocales !== undefined) {
            container.getElementById('formatLocalesOption').checked = false;
        }

        if (tableOptions.compactDisplay !== undefined) {
            container.getElementById('compactDisplayOption').checked = true;
        }

        if (tableOptions.calculatedColumns) {
            container.getElementById('tableOptionsCalculatedColumns').value = tableOptions.calculatedColumns;
        }

        OCA.Analytics.Notification.htmlDialogUpdate(
            container,
            t('analytics', 'Configure the source layout, calculated columns, and table display settings.'),
            dialogOptions
        );

        OCA.Analytics.Filter.Drag.initialize();
        OCA.Analytics.Filter.initializeCalculatedColumnsDialog();
        OCA.Analytics.TableOptions.mount();
    },

    /**
     * Read the values from the table options dialog and apply them
     * to the current report before requesting fresh data.
     */
    processTableOptionsDialog: function () {
        OCA.Analytics.TableOptions.apply();
    },

    readTableOptionsDialog: function (draft) {
        let tableOptions = structuredClone(draft || {});

        const showTotals = document.getElementById('totalOption')?.checked === true;
        if (showTotals) {
            tableOptions.footer = true;
        } else if (tableOptions) {
            delete tableOptions.footer;
        }

        // default is, that the locales are calculated
        const formatLocales = document.getElementById('formatLocalesOption')?.checked === true;
        if (!formatLocales) {
            tableOptions.formatLocales = false;
        } else if (tableOptions) {
            delete tableOptions.formatLocales;
        }

        // Compact view for table with less line space and bold first column
        const compactDisplay = document.getElementById('compactDisplayOption')?.checked === true;
        if (compactDisplay) {
            tableOptions.compactDisplay = true;
        } else if (tableOptions) {
            delete tableOptions.compactDisplay;
        }

        let layout = {};
        document.querySelectorAll('.columnSection').forEach(function (section) {
            const sectionId = section.id;
            // Initialize the layout[sectionId] as an empty array if undefined
            if (!layout[sectionId]) {
                layout[sectionId] = [];
            }
            const childNodes = section.getElementsByClassName('draggable');
            for (let i = 0; i < childNodes.length; i++) {
                const storedReference = childNodes[i].dataset.columnRef;
                const columnId = storedReference
                    ? storedReference
                    : parseInt(childNodes[i].id.replace('column-', ''));
                layout[sectionId].push(columnId);
            }
        });

        const isNonPivoted = layout.columns.length === 0 && layout.measures.length === 0;
        const isPivoted = layout.rows.length > 0 && layout.columns.length > 0 && layout.measures.length > 0;
        if (!isNonPivoted && !isPivoted) {
            return null;
        }

        const isSequential = (arr) => arr.every((val, i, array) => typeof val === 'number'
            && (i === 0 || val === array[i - 1] + 1));
        if (layout.columns.length === 0 && layout.measures.length === 0 && layout.notRequired.length === 0) {
            if (!isSequential(layout.rows)) {
                tableOptions.layout = layout;
            } else if (tableOptions && tableOptions.layout) {
                delete tableOptions.layout;
            }
        } else {
            tableOptions.layout = layout;
        }

        let calculatedColumns = document.getElementById('tableOptionsCalculatedColumns').value;
        if (calculatedColumns !== '') {
            tableOptions.calculatedColumns = calculatedColumns;
        } else if (tableOptions) {
            delete tableOptions.calculatedColumns;
        }

        if (JSON.stringify(tableOptions.layout) !== JSON.stringify(draft?.layout)) {
            delete tableOptions.colReorder;
            delete tableOptions.order;
        }
        return tableOptions;
    },

    /**
     * Reset all saved table settings to their defaults.
     */
    processTableOptionsReset: function () {
        if (OCA.Analytics.TableOptions?.active) {
            OCA.Analytics.TableOptions.reset();
            return;
        }
        if (OCA.Analytics.currentReportData.options.tableoptions !== null) {
            OCA.Analytics.currentReportData.options.tableoptions = null;
            OCA.Analytics.unsavedChanges = true;
            OCA.Analytics.Report.Backend.getData();
            OCA.Analytics.Notification.dialogClose();
        }
    },

    addTableOptionsResetButton: function () {
        const buttonRow = document.querySelector('.analyticsDialogButtonrow');
        if (!buttonRow || document.getElementById('tableOptionsResetState')) {
            return;
        }

        const resetButton = document.createElement('button');
        resetButton.type = 'button';
        resetButton.id = 'tableOptionsResetState';
        resetButton.className = 'button analyticsSecondary';
        resetButton.textContent = t('analytics', 'Reset table');
        resetButton.addEventListener('click', OCA.Analytics.Filter.processTableOptionsReset);

        buttonRow.insertBefore(resetButton, buttonRow.firstChild);
    },

    initializeCalculatedColumnsDialog: function (context = 'table') {
        const editor = document.getElementById('tableOptionsCalculatedColumnsEditor');
        const operationSelect = document.getElementById('tableOptionsCalculatedColumnsOperation');
        if (!editor || !operationSelect) {
            return;
        }

        OCA.Analytics.Filter.calculatedColumnsEditorState.context = context;
        const state = OCA.Analytics.Filter.calculatedColumnsEditorState;
        state.sourceColumns = OCA.Analytics.Visualization.getTableCalculatedColumnSources(
            OCA.Analytics.currentReportData.data,
            OCA.Analytics.currentReportData.header,
            OCA.Analytics.currentReportData.options.tableoptions || {},
            OCA.Analytics.currentReportData.columnRefs || []
        );
        const labelCounts = state.sourceColumns.reduce((counts, source) => {
            counts[source.label] = (counts[source.label] || 0) + 1;
            return counts;
        }, {});
        state.sourceColumns.forEach(source => {
            source.displayLabel = labelCounts[source.label] > 1
                ? source.label + ' (' + source.reference.split(':')[0] + ')'
                : source.label;
        });
        state.sourceHeaders = state.sourceColumns.map(source => source.displayLabel);

        operationSelect.innerHTML = '';
        OCA.Analytics.Filter.getCalculatedColumnOperations().forEach(operation => {
            operationSelect.options.add(new Option(operation.label, operation.value));
        });

        document.getElementById('tableOptionsCalculatedColumnsAdd').onclick = function () {
            OCA.Analytics.Filter.openCalculatedColumnEditor();
        };
        document.getElementById('tableOptionsCalculatedColumnsEditorClose').onclick = function () {
            OCA.Analytics.Filter.closeCalculatedColumnEditor();
        };
        document.getElementById('tableOptionsCalculatedColumnsCancel').onclick = function () {
            OCA.Analytics.Filter.closeCalculatedColumnEditor();
        };
        document.getElementById('tableOptionsCalculatedColumnsSave').onclick = function () {
            OCA.Analytics.Filter.saveCalculatedColumnEditor();
        };
        document.getElementById('tableOptionsCalculatedColumnsDelete').onclick = function () {
            OCA.Analytics.Filter.deleteCalculatedColumnEditor();
        };
        document.getElementById('tableOptionsCalculatedColumnsSourceAdd').onclick = function () {
            OCA.Analytics.Filter.addCalculatedColumnSource();
        };
        document.getElementById('tableOptionsCalculatedColumnsOperation').onchange = function () {
            OCA.Analytics.Filter.handleCalculatedColumnOperationChange();
        };
        editor.onclick = function (evt) {
            if (evt.target.id === 'tableOptionsCalculatedColumnsEditor') {
                OCA.Analytics.Filter.closeCalculatedColumnEditor();
            }
        };

        const parsedCalculatedColumns = OCA.Analytics.Filter.parseCalculatedColumnsValue(
            document.getElementById('tableOptionsCalculatedColumns').value
        );
        OCA.Analytics.Filter.calculatedColumnsEditorState.items = parsedCalculatedColumns.items
            .map(item => OCA.Analytics.Filter.hydrateCalculatedColumnReferences(item));
        OCA.Analytics.Filter.calculatedColumnsEditorState.parseError = parsedCalculatedColumns.parseError;
        OCA.Analytics.Filter.calculatedColumnsEditorState.editingIndex = null;
        OCA.Analytics.Filter.calculatedColumnsEditorState.draft = null;

        OCA.Analytics.Filter.renderCalculatedColumnsList();
        OCA.Analytics.Filter.syncCalculatedColumnsEditorContext();
        OCA.Analytics.Filter.closeCalculatedColumnEditor();
    },

    refreshCalculatedColumnSourcesFromLayout: function () {
        const state = OCA.Analytics.Filter.calculatedColumnsEditorState;
        const layout = {};
        document.querySelectorAll('.columnSection').forEach(section => {
            layout[section.id] = Array.from(section.getElementsByClassName('draggable'))
                .map(item => parseInt(item.id.replace('column-', ''), 10))
                .filter(index => !Number.isNaN(index));
        });
        if (!layout.rows) {
            return;
        }

        const tableOptions = {
            ...(OCA.Analytics.currentReportData.options.tableoptions || {}),
            layout: layout,
        };
        state.sourceColumns = OCA.Analytics.Visualization.getTableCalculatedColumnSources(
            OCA.Analytics.currentReportData.data,
            OCA.Analytics.currentReportData.header,
            tableOptions,
            OCA.Analytics.currentReportData.columnRefs || []
        );
        const labelCounts = state.sourceColumns.reduce((counts, source) => {
            counts[source.label] = (counts[source.label] || 0) + 1;
            return counts;
        }, {});
        state.sourceColumns.forEach(source => {
            source.displayLabel = labelCounts[source.label] > 1
                ? source.label + ' (' + source.reference.split(':')[0] + ')'
                : source.label;
        });
        state.sourceHeaders = state.sourceColumns.map(source => source.displayLabel);
        state.items = state.items.map(item => OCA.Analytics.Filter.hydrateCalculatedColumnReferences(item));
        OCA.Analytics.Filter.renderCalculatedColumnsList();
    },

    syncCalculatedColumnsEditorContext: function (deletedIndex = null) {
        if (OCA.Analytics.Filter.calculatedColumnsEditorState.context === 'report') {
            OCA.Analytics.Filter.renderColumnSelectionCalculatedColumns();
            return;
        }
        OCA.Analytics.Filter.Drag.syncCalculatedColumns(deletedIndex);
        OCA.Analytics.TableOptions?.calculationsChanged(deletedIndex);
    },

    getCalculatedColumnReferencedIndexes: function (item) {
        if (!item || typeof item !== 'object') {
            return [];
        }
        if (item.operation === 'formula') {
            try {
                return OCA.Analytics.Visualization.getCalculatedColumnExpressionColumnIndexes(item.expression);
            } catch (e) {
                return [];
            }
        }
        return Array.isArray(item.columns) ? item.columns : [];
    },

    isReportCalculatedColumnAvailable: function (item, visibleHeaders = OCA.Analytics.currentReportData.header || []) {
        const sourceHeaders = Array.isArray(item?.sourceHeaders) ? item.sourceHeaders : [];
        if (sourceHeaders.length === 0) {
            return false;
        }
        const visibleHeaderSet = new Set(visibleHeaders);
        return OCA.Analytics.Filter.getCalculatedColumnReferencedIndexes(item).every(index =>
            sourceHeaders[index] !== undefined && visibleHeaderSet.has(sourceHeaders[index])
        );
    },

    renderColumnSelectionCalculatedColumns: function () {
        if (OCA.Analytics.Filter.calculatedColumnsEditorState.context !== 'report') {
            return;
        }
        const table = document.getElementById('drilldownOptionsTable');
        if (!table) {
            return;
        }
        table.querySelectorAll('.drilldownCalculatedColumnRow').forEach(row => row.remove());

        const visibleHeaders = OCA.Analytics.currentReportData.header || [];
        OCA.Analytics.Filter.calculatedColumnsEditorState.items.forEach((item, index) => {
            const available = OCA.Analytics.Filter.isReportCalculatedColumnAvailable(item, visibleHeaders);
            const row = document.createElement('div');
            row.className = 'drilldownCalculatedColumnRow';
            row.style.display = 'table-row';

            const cellLabel = document.createElement('div');
            cellLabel.style.display = 'table-cell';
            cellLabel.textContent = item.title || t('analytics', 'Untitled calculated column');
            row.appendChild(cellLabel);

            const cellCheckbox = document.createElement('div');
            cellCheckbox.style.display = 'table-cell';
            cellCheckbox.style.width = '50px';
            const switchLabel = document.createElement('label');
            switchLabel.classList.add('analyticsSwitch', 'analyticsSwitch--centered');
            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.id = 'drilldownCalculatedColumn' + index;
            checkbox.name = 'drilldownCalculatedColumn';
            checkbox.setAttribute('role', 'switch');
            checkbox.setAttribute('aria-label', item.title || t('analytics', 'Calculated column'));
            checkbox.checked = available && item.visible !== false;
            checkbox.disabled = !available;
            const switchSlider = document.createElement('span');
            switchSlider.classList.add('analyticsSwitchSlider');
            switchSlider.setAttribute('aria-hidden', 'true');
            switchLabel.appendChild(checkbox);
            switchLabel.appendChild(switchSlider);
            cellCheckbox.appendChild(switchLabel);
            row.appendChild(cellCheckbox);
            table.appendChild(row);
        });
    },

    getCalculatedColumnOperations: function () {
        return [
            {value: 'add', label: t('analytics', 'Add')},
            {value: 'substract', label: t('analytics', 'Subtract')},
            {value: 'multiply', label: t('analytics', 'Multiply')},
            {value: 'divide', label: t('analytics', 'Divide')},
            {value: 'percentage', label: t('analytics', 'Percentage')},
            // TRANSLATORS: Calculation method: a custom mathematical formula entered by the user.
            {value: 'formula', label: t('analytics', 'Own Formular')},
        ];
    },

    hydrateCalculatedColumnReferences: function (item) {
        const sources = OCA.Analytics.Filter.calculatedColumnsEditorState.sourceColumns;
        const hydrated = {...item};

        if (Array.isArray(item.references) && item.references.length > 0) {
            hydrated.columns = item.references.map(reference =>
                sources.findIndex(source => source.reference === reference)
            );
            hydrated.unavailable = hydrated.columns.some(index => index < 0);
            if (item.operation === 'formula') {
                hydrated.editorExpression = String(item.expression || '').replace(/\bref(\d+)\b/gi, function (match, number) {
                    const sourceIndex = hydrated.columns[parseInt(number, 10) - 1];
                    return sourceIndex >= 0 ? '[' + sources[sourceIndex].displayLabel + ']' : '[' + t('analytics', 'Unavailable column') + ']';
                });
            }
            return hydrated;
        }

        if (item.operation === 'formula') {
            const referencedIndexes = OCA.Analytics.Filter.getFormulaColumnIndexes(item.expression);
            hydrated.columns = referencedIndexes;
            hydrated.references = referencedIndexes
                .map(index => sources[index]?.reference)
                .filter(reference => reference !== undefined);
            hydrated.unavailable = hydrated.references.length !== referencedIndexes.length;
            hydrated.expression = String(item.expression || '').replace(/\b(?:column|col)(\d+)\b/gi, function (match, number) {
                const sourceIndex = parseInt(number, 10) - 1;
                const referenceIndex = referencedIndexes.indexOf(sourceIndex);
                return referenceIndex >= 0 ? 'ref' + (referenceIndex + 1) : match;
            });
            hydrated.editorExpression = String(item.expression || '').replace(/\b(?:column|col)(\d+)\b/gi, function (match, number) {
                const source = sources[parseInt(number, 10) - 1];
                return source ? '[' + source.displayLabel + ']' : '[' + t('analytics', 'Unavailable column') + ']';
            });
        } else {
            hydrated.references = hydrated.columns
                .map(index => sources[index]?.reference)
                .filter(reference => reference !== undefined);
            hydrated.unavailable = hydrated.references.length !== hydrated.columns.length;
        }
        hydrated.version = 2;
        return hydrated;
    },

    parseCalculatedColumnsValue: function (rawValue) {
        if (rawValue === '' || rawValue === null || rawValue === undefined) {
            return {items: [], parseError: false};
        }

        const rawString = String(rawValue).trim();
        if (rawString === '') {
            return {items: [], parseError: false};
        }

        const normalized = rawString.charAt(0) === '[' ? rawString : '[' + rawString + ']';
        let parsedValue;

        try {
            parsedValue = JSON.parse(normalized);
        } catch (e) {
            return {items: [], parseError: true};
        }

        if (!Array.isArray(parsedValue)) {
            return {items: [], parseError: true};
        }

        const items = parsedValue
            .filter(item => item && typeof item === 'object')
            .map(item => {
                const operation = typeof item.operation === 'string' ? item.operation : 'add';
                const title = typeof item.title === 'string' ? item.title : '';
                const columns = Array.isArray(item.columns)
                    ? item.columns
                        .map(index => parseInt(index, 10))
                        .filter(index => !Number.isNaN(index) && index >= 0)
                    : [];

                return {
                    version: parseInt(item.version, 10) === 2 ? 2 : 1,
                    operation: operation,
                    columns: columns,
                    references: Array.isArray(item.references)
                        ? item.references.filter(reference => typeof reference === 'string' && reference !== '')
                        : [],
                    title: title,
                    expression: typeof item.expression === 'string' ? item.expression : '',
                    sourceHeaders: Array.isArray(item.sourceHeaders)
                        ? item.sourceHeaders.map(header => String(header))
                        : undefined,
                    visible: item.visible !== false,
                };
            });

        return {items: items, parseError: false};
    },

    serializeCalculatedColumnsValue: function (items) {
        if (!Array.isArray(items) || items.length === 0) {
            return '';
        }

        return items.map(item => {
            const serializedItem = {
                version: 2,
                operation: item.operation,
                references: Array.isArray(item.references) ? [...item.references] : [],
                title: item.title,
            };
            if (item.operation === 'formula') {
                serializedItem.expression = item.expression || '';
            }
            if (Array.isArray(item.sourceHeaders)) {
                serializedItem.sourceHeaders = item.sourceHeaders.map(header => String(header));
            }
            if (item.visible === false) {
                serializedItem.visible = false;
            }
            return JSON.stringify(serializedItem);
        }).join(',');
    },

    renderCalculatedColumnsList: function () {
        const list = document.getElementById('tableOptionsCalculatedColumnsList');
        const warning = document.getElementById('tableOptionsCalculatedColumnsWarning');
        if (!list || !warning) {
            return;
        }

        list.innerHTML = '';

        if (OCA.Analytics.Filter.calculatedColumnsEditorState.parseError) {
            warning.textContent = t('analytics', 'Existing calculated columns could not be parsed. The current raw value stays unchanged until you save a new calculated-column configuration.');
            warning.hidden = false;
        } else {
            warning.textContent = '';
            warning.hidden = true;
        }

        if (OCA.Analytics.Filter.calculatedColumnsEditorState.items.length === 0) {
            const emptyState = document.createElement('div');
            emptyState.className = 'tableOptionsCalculatedColumnsEmpty';
            emptyState.textContent = t('analytics', 'No calculated columns configured');
            list.appendChild(emptyState);
            return;
        }

        OCA.Analytics.Filter.calculatedColumnsEditorState.items.forEach((item, index) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'tableOptionsCalculatedColumnCard';
            button.addEventListener('click', function () {
                OCA.Analytics.Filter.openCalculatedColumnEditor(index);
            });

            const textWrap = document.createElement('span');

            const title = document.createElement('span');
            title.className = 'tableOptionsCalculatedColumnCardTitle';
            title.textContent = item.title || t('analytics', 'Untitled calculated column');

            const formula = document.createElement('span');
            formula.className = 'tableOptionsCalculatedColumnCardFormula';
            formula.textContent = OCA.Analytics.Filter.getCalculatedColumnFormulaText(item);

            const meta = document.createElement('span');
            meta.className = 'tableOptionsCalculatedColumnCardMeta';
            if (item.operation === 'formula') {
                // TRANSLATORS: Calculation method: a custom mathematical formula entered by the user.
                meta.textContent = t('analytics', 'Own Formular');
            } else {
                // TRANSLATORS: Calculation summary; {operation} is a localized method such as Add, and {count} is the number of input columns, e.g. 2.
                meta.textContent = t('analytics', '{operation} using {count} source columns', {
                    operation: OCA.Analytics.Filter.getCalculatedColumnOperationLabel(item.operation),
                    count: item.columns.length
                });
            }

            textWrap.appendChild(title);
            textWrap.appendChild(formula);
            textWrap.appendChild(meta);
            button.appendChild(textWrap);
            list.appendChild(button);
        });
    },

    getCalculatedColumnOperationLabel: function (operation) {
        const operationEntry = OCA.Analytics.Filter.getCalculatedColumnOperations().find(item => item.value === operation);
        return operationEntry ? operationEntry.label : operation;
    },

    getCalculatedColumnHeaderLabel: function (index, item = null) {
        const headers = OCA.Analytics.Filter.calculatedColumnsEditorState.sourceHeaders.length > 0
            ? OCA.Analytics.Filter.calculatedColumnsEditorState.sourceHeaders
            : OCA.Analytics.currentReportData.header || [];
        // TRANSLATORS: Fallback column label; {column} is the source column index, e.g. 2.
        return headers[index] || t('analytics', 'Column {column}', {column: index});
    },

    getCalculatedColumnFormulaText: function (item) {
        const labels = item.columns.map(index => OCA.Analytics.Filter.getCalculatedColumnHeaderLabel(index, item));

        if (item.operation === 'formula') {
            return item.editorExpression || item.expression || t('analytics', 'No formula entered');
        }

        if (labels.length === 0) {
            return t('analytics', 'No source columns selected');
        }

        if (item.operation === 'percentage') {
            if (labels.length < 2) {
                return labels.join(' / ');
            }
            return labels[0] + ' / ' + labels[1] + ' * 100';
        }

        if (item.operation === 'substract') {
            return labels.join(' - ');
        }

        if (item.operation === 'multiply') {
            return labels.join(' * ');
        }

        if (item.operation === 'divide') {
            return labels.join(' / ');
        }

        return labels.join(' + ');
    },

    openCalculatedColumnEditor: function (index = null) {
        const state = OCA.Analytics.Filter.calculatedColumnsEditorState;
        const currentItem = index !== null && state.items[index]
            ? state.items[index]
            : {operation: 'add', columns: [], title: ''};

        state.editingIndex = index;
        state.draft = {
            operation: currentItem.operation,
            columns: Array.isArray(currentItem.columns) ? [...currentItem.columns] : [],
            title: currentItem.title || '',
            expression: currentItem.expression || '',
            editorExpression: currentItem.editorExpression || currentItem.expression || '',
            references: Array.isArray(currentItem.references) ? [...currentItem.references] : [],
            sourceHeaders: Array.isArray(currentItem.sourceHeaders)
                ? [...currentItem.sourceHeaders]
                : [...state.sourceHeaders],
            visible: currentItem.visible !== false,
            unavailable: currentItem.unavailable === true,
        };

        document.getElementById('tableOptionsCalculatedColumnsEditorHeading').textContent = index === null
            ? t('analytics', 'Add calculated column')
            : t('analytics', 'Edit calculated column');
        document.getElementById('tableOptionsCalculatedColumnsTitle').value = state.draft.title;
        document.getElementById('tableOptionsCalculatedColumnsOperation').value = state.draft.operation;
        document.getElementById('tableOptionsCalculatedColumnsFormula').value = state.draft.editorExpression;
        document.getElementById('tableOptionsCalculatedColumnsDelete').hidden = index === null;

        OCA.Analytics.Filter.updateCalculatedColumnEditorMessage('');
        OCA.Analytics.Filter.handleCalculatedColumnOperationChange();
        if (state.draft.unavailable) {
            OCA.Analytics.Filter.updateCalculatedColumnEditorMessage(
                t('analytics', 'A table column used by this calculation is not available in the selected layout.')
            );
            document.getElementById('tableOptionsCalculatedColumnsSave').disabled = true;
            document.getElementById('tableOptionsCalculatedColumnsSourceAdd').disabled = true;
        } else {
            document.getElementById('tableOptionsCalculatedColumnsSave').disabled = false;
        }
        document.getElementById('tableOptionsCalculatedColumnsEditor').hidden = false;
        document.getElementById('tableOptionsCalculatedColumnsTitle').focus();
    },

    closeCalculatedColumnEditor: function () {
        const editor = document.getElementById('tableOptionsCalculatedColumnsEditor');
        if (editor) {
            editor.hidden = true;
        }
        OCA.Analytics.Filter.updateCalculatedColumnEditorMessage('');
        OCA.Analytics.Filter.calculatedColumnsEditorState.editingIndex = null;
        OCA.Analytics.Filter.calculatedColumnsEditorState.draft = null;
    },

    handleCalculatedColumnOperationChange: function () {
        const state = OCA.Analytics.Filter.calculatedColumnsEditorState;
        if (!state.draft) {
            return;
        }
        if (state.draft.unavailable) {
            OCA.Analytics.Filter.updateCalculatedColumnEditorMessage(
                t('analytics', 'A table column used by this calculation is not available in the selected layout.')
            );
            return;
        }

        const operation = document.getElementById('tableOptionsCalculatedColumnsOperation').value;
        state.draft.operation = operation;
        const formulaRow = document.getElementById('tableOptionsCalculatedColumnsFormulaRow');
        if (formulaRow) {
            formulaRow.hidden = operation !== 'formula';
        }

        if (operation === 'percentage' && state.draft.columns.length > 2) {
            state.draft.columns = state.draft.columns.slice(0, 2);
        }

        OCA.Analytics.Filter.populateCalculatedColumnSourceSelect();
        OCA.Analytics.Filter.renderCalculatedColumnSelectedSources();
    },

    populateCalculatedColumnSourceSelect: function () {
        const select = document.getElementById('tableOptionsCalculatedColumnsSourceSelect');
        const state = OCA.Analytics.Filter.calculatedColumnsEditorState;
        if (!select || !state.draft) {
            return;
        }

        select.innerHTML = '';
        select.options.add(new Option(t('analytics', 'Choose a column'), ''));

        const sourceHeaders = state.sourceHeaders;
        sourceHeaders.forEach((header, index) => {
            const option = new Option(header, index);
            option.disabled = state.draft.operation !== 'formula' && state.draft.columns.includes(index);
            select.options.add(option);
        });

        select.value = '';
    },

    renderCalculatedColumnSelectedSources: function () {
        const state = OCA.Analytics.Filter.calculatedColumnsEditorState;
        const selectedContainer = document.getElementById('tableOptionsCalculatedColumnsSelected');
        const hint = document.getElementById('tableOptionsCalculatedColumnsSelectedHint');
        const addButton = document.getElementById('tableOptionsCalculatedColumnsSourceAdd');
        if (!selectedContainer || !hint || !addButton || !state.draft) {
            return;
        }

        selectedContainer.innerHTML = '';

        if (state.draft.operation === 'formula') {
            hint.textContent = t('analytics', 'Select a source column to insert its reference into the formula.');
            addButton.disabled = false;
            const emptyState = document.createElement('div');
            emptyState.className = 'tableOptionsCalculatedColumnsSelectedEmpty';
            emptyState.textContent = t('analytics', 'Formula source columns are read from the formula.');
            selectedContainer.appendChild(emptyState);
            OCA.Analytics.Filter.populateCalculatedColumnSourceSelect();
            return;
        } else if (state.draft.operation === 'percentage') {
            hint.textContent = t('analytics', 'Select the numerator first and the denominator second.');
        } else if (state.draft.operation === 'substract') {
            hint.textContent = t('analytics', 'The first source column is the base value. All following columns are subtracted from it.');
        } else if (state.draft.operation === 'divide') {
            hint.textContent = t('analytics', 'The first source column is divided by all following columns.');
        } else if (state.draft.operation === 'multiply') {
            hint.textContent = t('analytics', 'All selected source columns are multiplied.');
        } else {
            hint.textContent = t('analytics', 'Select at least two source columns. Their order is preserved in the calculation.');
        }

        addButton.disabled = state.draft.operation === 'percentage' && state.draft.columns.length >= 2;

        if (state.draft.columns.length === 0) {
            const emptyState = document.createElement('div');
            emptyState.className = 'tableOptionsCalculatedColumnsSelectedEmpty';
            emptyState.textContent = t('analytics', 'No source columns selected');
            selectedContainer.appendChild(emptyState);
            OCA.Analytics.Filter.populateCalculatedColumnSourceSelect();
            return;
        }

        state.draft.columns.forEach((columnIndex, index) => {
            const item = document.createElement('div');
            item.className = 'tableOptionsCalculatedColumnsSelectedItem';

            const labelWrap = document.createElement('span');
            labelWrap.className = 'tableOptionsCalculatedColumnsSelectedLabel';

            const label = document.createElement('strong');
            label.textContent = OCA.Analytics.Filter.getCalculatedColumnHeaderLabel(columnIndex, state.draft);

            const meta = document.createElement('span');
            meta.className = 'tableOptionsCalculatedColumnsSelectedMeta';
            meta.textContent = OCA.Analytics.Filter.getCalculatedColumnSourceRoleLabel(state.draft.operation, index);

            labelWrap.appendChild(label);
            labelWrap.appendChild(meta);

            const actionWrap = document.createElement('span');
            actionWrap.className = 'tableOptionsCalculatedColumnsSelectedActions';

            const moveUp = document.createElement('button');
            moveUp.type = 'button';
            moveUp.textContent = t('analytics', 'Up');
            moveUp.disabled = index === 0;
            moveUp.addEventListener('click', function () {
                OCA.Analytics.Filter.moveCalculatedColumnSource(index, -1);
            });

            const moveDown = document.createElement('button');
            moveDown.type = 'button';
            moveDown.textContent = t('analytics', 'Down');
            moveDown.disabled = index === state.draft.columns.length - 1;
            moveDown.addEventListener('click', function () {
                OCA.Analytics.Filter.moveCalculatedColumnSource(index, 1);
            });

            const remove = document.createElement('button');
            remove.type = 'button';
            remove.textContent = t('analytics', 'Remove');
            remove.addEventListener('click', function () {
                OCA.Analytics.Filter.removeCalculatedColumnSource(index);
            });

            actionWrap.appendChild(moveUp);
            actionWrap.appendChild(moveDown);
            actionWrap.appendChild(remove);

            item.appendChild(labelWrap);
            item.appendChild(actionWrap);
            selectedContainer.appendChild(item);
        });

        OCA.Analytics.Filter.populateCalculatedColumnSourceSelect();
    },

    getCalculatedColumnSourceRoleLabel: function (operation, index) {
        if (operation === 'percentage') {
            return index === 0
                // TRANSLATORS: The dividend in a percentage calculation (numerator / denominator * 100).
                ? t('analytics', 'Numerator')
                // TRANSLATORS: The divisor in a percentage calculation (numerator / denominator * 100).
                : t('analytics', 'Denominator');
        }

        if (operation === 'substract') {
            return index === 0
                // TRANSLATORS: Noun: the starting value from which other selected values are subtracted.
                ? t('analytics', 'Base value')
                // TRANSLATORS: Noun: a value to subtract from the starting value.
                : t('analytics', 'Subtract value');
        }

        if (operation === 'divide') {
            return index === 0
                // TRANSLATORS: Noun: the starting value divided by the other selected values.
                ? t('analytics', 'Base value')
                // TRANSLATORS: Label for the divisor in a calculation.
                : t('analytics', 'Divide by');
        }

        if (operation === 'multiply') {
            // TRANSLATORS: Multiplication operand; {position} is its one-based position, e.g. 2.
            return t('analytics', 'Factor {position}', {position: index + 1});
        }

        // TRANSLATORS: Calculation input column; {position} is its one-based position, e.g. 2.
        return t('analytics', 'Source {position}', {position: index + 1});
    },

    addCalculatedColumnSource: function () {
        const state = OCA.Analytics.Filter.calculatedColumnsEditorState;
        const select = document.getElementById('tableOptionsCalculatedColumnsSourceSelect');
        if (!state.draft || !select) {
            return;
        }

        const selectedValue = parseInt(select.value, 10);
        if (Number.isNaN(selectedValue)) {
            OCA.Analytics.Filter.updateCalculatedColumnEditorMessage(t('analytics', 'Choose a source column first.'));
            return;
        }

        if (state.draft.operation !== 'formula' && state.draft.columns.includes(selectedValue)) {
            OCA.Analytics.Filter.updateCalculatedColumnEditorMessage(t('analytics', 'This source column is already selected.'));
            return;
        }

        if (state.draft.operation === 'percentage' && state.draft.columns.length >= 2) {
            OCA.Analytics.Filter.updateCalculatedColumnEditorMessage(t('analytics', 'A percentage calculation needs exactly two source columns.'));
            return;
        }

        if (state.draft.operation === 'formula') {
            const formulaInput = document.getElementById('tableOptionsCalculatedColumnsFormula');
            if (formulaInput) {
                const reference = '[' + state.sourceHeaders[selectedValue] + ']';
                const selectionStart = typeof formulaInput.selectionStart === 'number'
                    ? formulaInput.selectionStart
                    : formulaInput.value.length;
                const selectionEnd = typeof formulaInput.selectionEnd === 'number'
                    ? formulaInput.selectionEnd
                    : formulaInput.value.length;
                formulaInput.value = formulaInput.value.slice(0, selectionStart)
                    + reference
                    + formulaInput.value.slice(selectionEnd);
                formulaInput.focus();
                const cursorPosition = selectionStart + reference.length;
                formulaInput.setSelectionRange(cursorPosition, cursorPosition);
            }
        } else {
            state.draft.columns.push(selectedValue);
        }
        OCA.Analytics.Filter.updateCalculatedColumnEditorMessage('');
        OCA.Analytics.Filter.renderCalculatedColumnSelectedSources();
    },

    moveCalculatedColumnSource: function (index, direction) {
        const state = OCA.Analytics.Filter.calculatedColumnsEditorState;
        if (!state.draft) {
            return;
        }

        const targetIndex = index + direction;
        if (targetIndex < 0 || targetIndex >= state.draft.columns.length) {
            return;
        }

        const movedItem = state.draft.columns[index];
        state.draft.columns.splice(index, 1);
        state.draft.columns.splice(targetIndex, 0, movedItem);
        OCA.Analytics.Filter.renderCalculatedColumnSelectedSources();
    },

    removeCalculatedColumnSource: function (index) {
        const state = OCA.Analytics.Filter.calculatedColumnsEditorState;
        if (!state.draft) {
            return;
        }

        state.draft.columns.splice(index, 1);
        OCA.Analytics.Filter.updateCalculatedColumnEditorMessage('');
        OCA.Analytics.Filter.renderCalculatedColumnSelectedSources();
    },

    updateCalculatedColumnEditorMessage: function (message) {
        const messageElement = document.getElementById('tableOptionsCalculatedColumnsEditorMessage');
        if (!messageElement) {
            return;
        }

        if (!message) {
            messageElement.textContent = '';
            messageElement.hidden = true;
            return;
        }

        messageElement.textContent = message;
        messageElement.hidden = false;
    },

    getFormulaColumnIndexes: function (expression) {
        if (OCA.Analytics.Visualization?.getCalculatedColumnExpressionColumnIndexes) {
            return OCA.Analytics.Visualization.getCalculatedColumnExpressionColumnIndexes(expression);
        }

        const indexes = [];
        const regex = /\bcolumn(\d+)\b/gi;
        const expressionString = String(expression || '');
        let match;
        while ((match = regex.exec(expressionString)) !== null) {
            const index = parseInt(match[1], 10) - 1;
            if (!Number.isNaN(index) && index >= 0 && !indexes.includes(index)) {
                indexes.push(index);
            }
        }
        return indexes;
    },

    validateFormulaExpression: function (expression) {
        if (OCA.Analytics.Visualization?.parseCalculatedColumnExpression) {
            OCA.Analytics.Visualization.parseCalculatedColumnExpression(expression);
        }
    },

    parseCalculatedColumnEditorFormula: function (editorExpression) {
        const state = OCA.Analytics.Filter.calculatedColumnsEditorState;
        const sources = state.sourceColumns;
        let positionalExpression = String(editorExpression || '').replace(/\[([^\]]+)\]/g, function (match, label) {
            const sourceIndex = sources.findIndex(source => source.displayLabel === label);
            if (sourceIndex === -1) {
                throw new Error('Unknown formula column');
            }
            return 'column' + (sourceIndex + 1);
        });

        OCA.Analytics.Filter.validateFormulaExpression(positionalExpression);
        const columns = OCA.Analytics.Filter.getFormulaColumnIndexes(positionalExpression);
        const references = columns.map(index => sources[index]?.reference);
        if (references.some(reference => reference === undefined)) {
            throw new Error('Unknown formula column');
        }
        const expression = positionalExpression.replace(/\b(?:column|col)(\d+)\b/gi, function (match, number) {
            const sourceIndex = parseInt(number, 10) - 1;
            const referenceIndex = columns.indexOf(sourceIndex);
            return referenceIndex >= 0 ? 'ref' + (referenceIndex + 1) : match;
        });
        return {columns, references, expression};
    },

    saveCalculatedColumnEditor: function () {
        const state = OCA.Analytics.Filter.calculatedColumnsEditorState;
        if (!state.draft) {
            return;
        }
        if (state.draft.unavailable) {
            OCA.Analytics.Filter.updateCalculatedColumnEditorMessage(
                t('analytics', 'A table column used by this calculation is not available in the selected layout.')
            );
            return;
        }

        const title = document.getElementById('tableOptionsCalculatedColumnsTitle').value.trim();
        const operation = document.getElementById('tableOptionsCalculatedColumnsOperation').value;
        const editorExpression = document.getElementById('tableOptionsCalculatedColumnsFormula').value.trim();
        let expression = '';
        let columns = [...state.draft.columns];
        let references = columns.map(index => state.sourceColumns[index]?.reference);

        if (title === '') {
            OCA.Analytics.Filter.updateCalculatedColumnEditorMessage(t('analytics', 'Enter a title for the calculated column.'));
            return;
        }

        if (operation === 'formula') {
            if (editorExpression === '') {
                OCA.Analytics.Filter.updateCalculatedColumnEditorMessage(t('analytics', 'Enter a formula for the calculated column.'));
                return;
            }
            try {
                const parsedFormula = OCA.Analytics.Filter.parseCalculatedColumnEditorFormula(editorExpression);
                columns = parsedFormula.columns;
                references = parsedFormula.references;
                expression = parsedFormula.expression;
            } catch (e) {
                OCA.Analytics.Filter.updateCalculatedColumnEditorMessage(t('analytics', 'The formula could not be parsed.'));
                return;
            }
        } else if (operation === 'percentage' && columns.length !== 2) {
            OCA.Analytics.Filter.updateCalculatedColumnEditorMessage(t('analytics', 'A percentage calculation needs exactly two source columns.'));
            return;
        } else if (columns.length < 2) {
            OCA.Analytics.Filter.updateCalculatedColumnEditorMessage(t('analytics', 'Select at least two source columns.'));
            return;
        }

        const calculatedColumn = {
            version: 2,
            operation: operation,
            columns: columns,
            references: references,
            title: title,
            unavailable: false,
        };
        if (state.context === 'report') {
            calculatedColumn.sourceHeaders = [...state.sourceHeaders];
            calculatedColumn.visible = state.draft.visible !== false;
        }
        if (operation === 'formula') {
            calculatedColumn.expression = expression;
            calculatedColumn.editorExpression = editorExpression;
        }

        if (state.editingIndex === null) {
            state.items.push(calculatedColumn);
        } else {
            state.items[state.editingIndex] = calculatedColumn;
        }

        state.parseError = false;
        document.getElementById('tableOptionsCalculatedColumns').value = OCA.Analytics.Filter.serializeCalculatedColumnsValue(state.items);
        OCA.Analytics.Filter.renderCalculatedColumnsList();
        OCA.Analytics.Filter.syncCalculatedColumnsEditorContext();
        OCA.Analytics.Filter.closeCalculatedColumnEditor();
    },

    deleteCalculatedColumnEditor: function () {
        const state = OCA.Analytics.Filter.calculatedColumnsEditorState;
        if (state.editingIndex === null) {
            return;
        }

        const deletedIndex = state.editingIndex;
        state.items.splice(deletedIndex, 1);
        state.parseError = false;
        document.getElementById('tableOptionsCalculatedColumns').value = OCA.Analytics.Filter.serializeCalculatedColumnsValue(state.items);
        OCA.Analytics.Filter.renderCalculatedColumnsList();
        OCA.Analytics.Filter.syncCalculatedColumnsEditorContext(deletedIndex);
        OCA.Analytics.Filter.closeCalculatedColumnEditor();
    },

    /**
     * Open the dialog used to configure chart specific options such
     * as chart type, axis and colors for every data series.
     */
    openChartOptionsDialog: function () {
        OCA.Analytics.Report.hideReportMenu();

        const dialogOptions = {
            variant: 'enhanced',
            documentationUrl: 'https://github.com/Rello/analytics/wiki/Advanced-chart-options'
        };

        OCA.Analytics.Notification.htmlDialogInitiate(
            t('analytics', 'Chart options'),
            OCA.Analytics.Filter.processChartOptionsDialog,
            dialogOptions
        );

        let dataOptions;
        try {
            dataOptions = OCA.Analytics.Flexible.seriesOptions(OCA.Analytics.currentReportData.options.dataoptions);
        } catch (e) {
            dataOptions = [];
        }
        if (dataOptions === null) dataOptions = [];

        // clone the DOM template
        let container = document.getElementById('templateChartOptions').content;
        container = document.importNode(container, true);
        const table = container.getElementById('chartOptionsTable');
        const selectedChartType = OCA.Analytics.currentReportData.options.visualization === 'table'
            ? 'none' : OCA.Analytics.currentReportData.options.chart || 'column';
        const chartTypeField = container.getElementById('chartType_' + selectedChartType);
        if (chartTypeField) chartTypeField.checked = true;

        const guiState = OCA.Analytics.ChartOptions.getGuiState(OCA.Analytics.currentReportData.options.chartoptions);
        OCA.Analytics.Filter.renderChartColumnMapping(container, guiState, function (columnMapping, resetSeriesOptions = true) {
            const seriesTable = document.getElementById('chartOptionsTable');
            if (!seriesTable) {
                return;
            }
            const dataModel = document.querySelector('input[name="analyticsModel"]:checked')?.value || guiState.model;
            if (resetSeriesOptions) {
                const previous = OCA.Analytics.Filter.getChartOptionsSeriesRows(seriesTable);
                const oldItems = seriesTable._analyticsStyleItems || [];
                const key = item => JSON.stringify([item.groupKey, item.measureId, item.index]);
                const saved = new Map(oldItems.map((item, index) => [key(item), previous[index]]));
                const newItems = columnMapping && OCA.Analytics.Visualization.getChartSeriesItems(
                    OCA.Analytics.currentReportData, dataModel, columnMapping);
                dataOptions = newItems ? newItems.map(item => {
                    if (saved.has(key(item))) return saved.get(key(item));
                    const sameGroup = item.groupKey === undefined ? -1 : oldItems.findIndex(old => old.groupKey === item.groupKey);
                    return sameGroup >= 0 ? {...previous[sameGroup], type: 'line'} : {};
                }) : [];
            }
            if (columnMapping === false) {
                seriesTable.querySelectorAll('.chartOptionsSeriesRow').forEach(row => row.remove());
                document.getElementById('chartSegmentColors').hidden = true;
                return;
            }
            OCA.Analytics.Filter.renderChartOptionsSeriesRows(seriesTable, dataOptions, dataModel, columnMapping);
            document.getElementById('chartColumnMappingSection')?._analyticsSyncStyles?.();
        });
        if (guiState.model === 'accountModel') {
            container.getElementById('analyticsModelOpt2').checked = true;
        } else if (guiState.model === 'timeSeriesModel') {
            container.getElementById('analyticsModelOpt3').checked = true;
        }
        const doughnutLabelStyleSelect = container.getElementById('chartDoughnutLabelStyle');
        if (doughnutLabelStyleSelect) {
            doughnutLabelStyleSelect.value = guiState.doughnutLabelStyle;
        }
        OCA.Analytics.Filter.renderChartOptionsSeriesRows(table, dataOptions, guiState.model);

        OCA.Analytics.Notification.htmlDialogUpdate(
            container,
            t('analytics', 'Select the format of the data and how it should be visualized'),
            dialogOptions
        );

        const dialog = document.getElementById('analyticsDialogContainer');
        document.getElementById('analyticsDialogBtnGo').textContent = t('analytics', 'Apply');
        dialog.classList.add('analyticsDialog--chartOptions', 'analyticsDialog--visualizationOptions');
        dialog.querySelector('.analyticsEnhancedDialogLayout').append(
            document.getElementById('chartColumnMappingPreview')
        );
        dialog.dataset.chartType = selectedChartType;
        OCA.Analytics.Filter.setDialogOptionsEnabled(dialog, '#chartTypeSection', selectedChartType !== 'none');
        const mappingSection = document.getElementById('chartColumnMappingSection');
        const cleanup = dialog._analyticsDialogCleanup;
        dialog._analyticsDialogCleanup = () => {
            mappingSection?._analyticsDestroyPreview?.();
            cleanup?.();
        };
        dialog.addEventListener('change', event => {
            if (event.target.name === 'analyticsChartType') {
                OCA.Analytics.Filter.setDialogOptionsEnabled(dialog, '#chartTypeSection', event.target.value !== 'none');
                if (event.target.value === 'none') return;
                const previousDefault = OCA.Analytics.chartTypeMapping[dialog.dataset.chartType.replace(/St100$/, '')] || 'bar';
                const nextDefault = OCA.Analytics.chartTypeMapping[event.target.value.replace(/St100$/, '')] || 'bar';
                dialog.querySelectorAll('[name="optionsChartType"]').forEach(select => {
                    if (select.value === previousDefault) select.value = nextDefault;
                });
                dialog.dataset.chartType = event.target.value;
                mappingSection?._analyticsSyncStyles?.();
            }
            if (event.target.closest('#chartOptionsTable')) mappingSection?._analyticsSyncStyles?.();
            mappingSection?._analyticsRefreshPreview?.();
        });
        mappingSection?._analyticsSyncStyles?.();
        mappingSection?._analyticsStartPreview?.();

        document.querySelectorAll('#analyticsDialogContent input[name="analyticsModel"]').forEach(field => {
            field.addEventListener('change', function (evt) {
                const seriesTable = document.getElementById('chartOptionsTable');
                const mappingSection = document.getElementById('chartColumnMappingSection');
                if (seriesTable && mappingSection?._analyticsSetModel) {
                    dataOptions = OCA.Analytics.Filter.getChartOptionsSeriesRows(seriesTable);
                    mappingSection._analyticsSetModel(evt.target.value);
                }
            });
        });
    },

    renderChartColumnMapping: function (container, guiState, onChange = null) {
        const sourceReportData = OCA.Analytics.currentReportData;
        const chartData = OCA.Analytics.Visualization.getChartDataWithCalculatedColumns(
            sourceReportData, guiState.model, true);
        const reportData = {...sourceReportData, ...chartData};
        const section = container.getElementById('chartColumnMappingSection');
        const colors = container.getElementById('chartSegmentColors');
        const chartOptions = OCA.Analytics.ChartOptions;
        const columns = chartOptions.columnDescriptors(reportData);
        if (!section || columns.length < 2) {
            if (section) section.hidden = true;
            return;
        }

        const previewRoot = container.getElementById('chartColumnMappingPreview');
        const field = id => section.querySelector('#' + id) || previewRoot?.querySelector('#' + id);
        const category = field('chartColumnCategory');
        const seriesList = field('chartColumnSeries');
        const valueList = field('chartColumnValues');
        const seriesAdd = field('chartColumnSeriesAdd');
        const valueAdd = field('chartColumnValueAdd');
        const summary = field('chartColumnMappingSummary');
        const error = field('chartColumnMappingError');
        let dataModel = guiState.model;
        let automatic = !guiState.columnMapping;
        const getMapping = model => chartOptions.columnMapping(
            reportData,
            model,
            guiState.columnMapping || chartOptions.defaultColumnMapping(model === 'timeSeriesModel' ? reportData : sourceReportData, model)
        );
        let mapping = getMapping(dataModel);
        let preview = null;
        let timer = null;
        let mounted = false;
        let closed = false;
        const labelFor = id => columns.find(column => column.id === id)?.label || '';
        const listFormatter = new Intl.ListFormat(document.documentElement.lang || undefined, {type: 'conjunction'});
        const sampleLabels = new Map(columns.map(column => {
            const values = [...new Set((reportData.data || []).slice(0, 50)
                .map(row => row?.[column.index])
                .filter(value => value !== null && value !== undefined && value !== ''))]
                .slice(0, 2).map(value => String(value).slice(0, 24));
            return [column.id, values.length ? column.label + ' — ' + values.join(', ') : column.label];
        }));
        columns.forEach(column => category.add(new Option(column.label, chartOptions.encodeColumnId(column.id))));

        function readMapping() {
            if (!mapping.measures.length) return false;
            return automatic ? null : {
                category: mapping.category,
                series: dataModel === 'kpiModel' ? [...mapping.series] : [],
                measures: [...mapping.measures],
            };
        }

        function renderSelections(target, role) {
            target.replaceChildren();
            mapping[role].forEach((id, index) => {
                const row = document.createElement('div');
                row.className = 'chartColumnSelection';
                row.dataset.columnId = String(id);
                const name = document.createElement('span');
                name.textContent = labelFor(id);
                if (role === 'measures' && Number.isInteger(id) && id >= sourceReportData.header.length) {
                    const badge = document.createElement('small');
                    badge.className = 'chartColumnMappingHint';
                    badge.textContent = ' · ' + t('analytics', 'Calculated');
                    name.append(badge);
                }
                const actions = document.createElement('div');
                actions.className = 'chartColumnSelectionActions';
                if (mapping[role].length > 1) {
                    const up = document.createElement('button');
                    up.type = 'button';
                    up.textContent = '↑';
                    up.disabled = index === 0;
                    // TRANSLATORS: Reorder action; {column} is a chart field name, e.g. Revenue.
                    up.setAttribute('aria-label', t('analytics', 'Move {column} up', {column: labelFor(id)}));
                    up.addEventListener('click', () => {
                        [mapping[role][index - 1], mapping[role][index]] = [id, mapping[role][index - 1]];
                        changed();
                        target.children[index - 1]?.querySelector('button:not(:disabled)')?.focus();
                    });
                    actions.append(up);
                }
                const remove = document.createElement('button');
                remove.type = 'button';
                remove.textContent = '×';
                remove.className = 'chartColumnRemove';
                // TRANSLATORS: Remove a field from the chart mapping; {column} is its name, e.g. Revenue.
                remove.setAttribute('aria-label', t('analytics', 'Remove {column}', {column: labelFor(id)}));
                remove.addEventListener('click', () => {
                    mapping[role] = mapping[role].filter(column => column !== id);
                    changed();
                    (role === 'measures' ? valueAdd : seriesAdd).focus();
                });
                actions.append(remove);
                row.append(name, actions);
                target.append(row);
            });
        }

        function renderAdd(select, placeholder) {
            select.replaceChildren(new Option(placeholder, ''));
            columns.filter(column => column.id !== mapping.category
                && !mapping.measures.includes(column.id)
                && (dataModel !== 'kpiModel' || !mapping.series.includes(column.id)))
                .forEach(column => select.add(new Option(sampleLabels.get(column.id), chartOptions.encodeColumnId(column.id))));
            select.disabled = select.options.length === 1;
            select.hidden = select.disabled;
        }

        function renderSummary() {
            const values = listFormatter.format(mapping.measures.map(labelFor));
            const series = listFormatter.format(mapping.series.map(labelFor));
            const replacements = {values, category: labelFor(mapping.category), series};
            // Translate the complete sentence; insert field names as text nodes, never HTML.
            const markers = {values: '{values}', category: '{category}', series: '{series}'};
            const sentence = dataModel === 'accountModel'
                // TRANSLATORS: Chart summary; {values} lists numeric field names, e.g. Revenue, and {category} is the field naming each row, e.g. Region.
                ? t('analytics', 'Show {values}, with one series per {category} row.', markers)
                : dataModel === 'timeSeriesModel'
                    // TRANSLATORS: Chart summary; {values} lists numeric field names, e.g. Revenue, and {category} is the date field name, e.g. Date.
                    ? t('analytics', 'Show {values} over time using {category}.', markers)
                    : mapping.series.length
                        // TRANSLATORS: Chart summary; {values} lists numeric fields, {category} is the category field, and {series} lists grouping fields, e.g. Revenue, Date, and Region.
                        ? t('analytics', 'Show {values} by {category}, broken down by {series}.', markers)
                        // TRANSLATORS: Chart summary; {values} lists numeric field names, e.g. Revenue, and {category} is the category field name, e.g. Region.
                        : t('analytics', 'Show {values} by {category}.', markers);
            summary.replaceChildren();
            if (!mapping.measures.length) return;
            sentence.split(/(\{(?:values|category|series)\})/).forEach(part => {
                const key = part.slice(1, -1);
                if (Object.hasOwn(replacements, key) && part === '{' + key + '}') {
                    const strong = document.createElement('strong');
                    strong.textContent = replacements[key];
                    summary.append(strong);
                } else {
                    summary.append(document.createTextNode(part));
                }
            });
        }

        function renderPreview() {
            if (!mounted || closed) return;
            preview?.destroy();
            preview = null;
            const canvas = field('chartColumnPreviewCanvas');
            const message = field('chartColumnPreviewMessage');
            const status = field('chartColumnPreviewStatus');
            const chartContainer = field('chartColumnPreviewChart');
            canvas.setAttribute('aria-label', summary.textContent || t('analytics', 'Chart mapping preview'));
            message.hidden = false;
            status.textContent = '';
            if (!mapping.measures.length) {
                chartContainer.hidden = true;
                message.textContent = t('analytics', 'Select at least one value for the chart');
                return;
            }
            try {
                const table = document.getElementById('chartOptionsTable');
                const seriesOptions = table ? OCA.Analytics.Filter.getChartOptionsSeriesRows(table) : [];
                const basePreviewData = automatic && dataModel !== 'timeSeriesModel' ? sourceReportData : reportData;
                const previewData = {...basePreviewData, options: {...basePreviewData.options,
                    chart: document.querySelector('input[name="analyticsChartType"]:checked')?.value || basePreviewData.options.chart}};
                const result = OCA.Analytics.Visualization.chartMappingPreview(previewData, dataModel, automatic ? null : mapping, seriesOptions);
                // TRANSLATORS: {shown} is the number of preview rows and {total} is the number of report rows, e.g. 10 and 200.
                status.textContent = t('analytics', 'Preview: {shown} of {total} report rows. Current filters apply.', {
                    shown: result.shownRows.toLocaleString(), total: result.totalRows.toLocaleString(),
                });
                if (!result.shownRows) {
                    chartContainer.hidden = true;
                    message.textContent = t('analytics', 'No data to preview with the current filters.');
                    return;
                }
                chartContainer.hidden = false;
                message.hidden = !result.limited;
                message.textContent = t('analytics', 'The preview shows a selection of groups and values. Current filters apply.');
                result.config.options = OCA.Analytics.Visualization.applyThemeToChartOptions(result.config.options, canvas);
                preview = new Chart(canvas, result.config);
            } catch (exception) {
                // A preview failure must not prevent editing or applying the mapping.
                Chart.getChart(canvas)?.destroy();
                chartContainer.hidden = true;
                message.hidden = false;
                message.textContent = t('analytics', 'This mapping cannot be previewed. Check the selected fields and data format.');
            }
        }

        function schedulePreview() {
            clearTimeout(timer);
            if (mounted && !closed) timer = setTimeout(renderPreview, 100);
        }

        function update() {
            category.value = chartOptions.encodeColumnId(mapping.category);
            field('chartColumnCategoryLabel').textContent = dataModel === 'timeSeriesModel'
                ? t('analytics', 'Time / X-axis')
                : dataModel === 'accountModel' ? t('analytics', 'Series label column') : t('analytics', 'Horizontal axis');
            field('chartColumnValuesLabel').textContent = dataModel === 'accountModel'
                ? t('analytics', 'Value columns / X-axis') : t('analytics', 'Values to show');
            field('chartColumnSeriesFieldset').hidden = dataModel !== 'kpiModel';
            field('chartColumnMappingSwap').disabled = mapping.series.length !== 1;
            field('chartColumnMappingStatus').textContent = automatic
                ? t('analytics', 'Automatic chart mapping') : t('analytics', 'Custom mapping');
            renderSelections(valueList, 'measures');
            renderSelections(seriesList, 'series');
            renderAdd(valueAdd, t('analytics', 'Add value…'));
            renderAdd(seriesAdd, mapping.series.length ? t('analytics', 'Add breakdown…') : t('analytics', 'None — add breakdown…'));
            error.hidden = mapping.measures.length > 0;
            error.textContent = t('analytics', 'Select at least one value for the chart');
            renderSummary();
            schedulePreview();
        }

        function changed() {
            automatic = false;
            update();
            onChange?.(readMapping());
        }

        category.addEventListener('change', () => {
            const previous = mapping.category;
            mapping.category = chartOptions.decodeColumnId(category.value);
            mapping.series = mapping.series.map(id => id === mapping.category ? previous : id);
            mapping.measures = mapping.measures.filter(id => id !== mapping.category);
            changed();
        });
        [[valueAdd, 'measures'], [seriesAdd, 'series']].forEach(([select, role]) => {
            select.addEventListener('change', () => {
                if (select.value === '') return;
                mapping[role].push(chartOptions.decodeColumnId(select.value));
                changed();
            });
        });
        field('chartColumnMappingSuggest').addEventListener('click', () => {
            mapping = chartOptions.suggestColumnMapping(reportData, dataModel);
            changed();
        });
        field('chartColumnMappingSwap').addEventListener('click', () => {
            if (mapping.series.length !== 1) return;
            [mapping.category, mapping.series[0]] = [mapping.series[0], mapping.category];
            changed();
        });
        section._analyticsGetMapping = readMapping;
        section._analyticsSyncStyles = () => {
            const advancedRows = [...document.querySelectorAll('#chartOptionsTable .chartOptionsSeriesRow')];
            const items = OCA.Analytics.Visualization.getChartSeriesItems(sourceReportData, dataModel, mapping);
            const advancedTable = document.getElementById('chartOptionsTable');
            if (advancedTable) advancedTable._analyticsStyleItems = items;
            const matchingRows = predicate => advancedRows.filter((row, index) => items[index] && predicate(items[index]));
            const setAll = (rows, name, value) => {
                rows.forEach(row => {
                    const input = row.querySelector('[name="' + name + '"]');
                    input.value = value;
                    if (name === 'optionsColor') OCA.Analytics.Filter.updateColor({target: input});
                });
                section._analyticsSyncStyles();
                schedulePreview();
            };
            const sharedSelect = (rows, name, label, choices) => {
                const select = document.createElement('select');
                select.className = 'optionsInput';
                select.setAttribute('aria-label', label);
                const values = new Set(rows.map(row => row.querySelector('[name="' + name + '"]').value));
                if (values.size > 1) select.add(new Option(t('analytics', 'Mixed — customize'), ''));
                choices.forEach(([value, text]) => select.add(new Option(text, value)));
                select.value = values.size === 1 ? [...values][0] : '';
                select.addEventListener('change', () => {
                    if (select.value) setAll(rows, name, select.value);
                });
                return select;
            };
            valueList.querySelectorAll('.chartMeasureStyle').forEach(element => element.remove());
            [...valueList.children].forEach((row, index) => {
                const id = mapping.measures[index];
                const rows = matchingRows(item => item.measureId === id);
                if (!rows.length) return;
                const controls = document.createElement('div');
                controls.className = 'chartMeasureStyle';
                // TRANSLATORS: Chart type selector; {column} is a numeric field name, e.g. Revenue.
                controls.append(sharedSelect(rows, 'optionsChartType', t('analytics', 'Show {column} as', {column: labelFor(id)}), [
                    ['bar', t('analytics', 'Bars')], ['line', t('analytics', 'Line')],
                    ['doughnut', t('analytics', 'Doughnut')], ['funnel', t('analytics', 'Funnel')],
                ]));
                const more = document.createElement('details');
                const summary = document.createElement('summary');
                summary.textContent = t('analytics', 'More options');
                // TRANSLATORS: Chart axis selector; {column} is a numeric field name, e.g. Revenue.
                more.append(summary, sharedSelect(rows, 'optionsYAxis', t('analytics', 'Axis for {column}', {column: labelFor(id)}), [
                    ['primary', t('analytics', 'Left axis')], ['secondary', t('analytics', 'Right axis')],
                ]));
                controls.append(more);
                row.insertBefore(controls, row.querySelector('.chartColumnSelectionActions'));
            });
            colors.replaceChildren();
            const groups = new Map(items.filter(item => item.groupLabel).map(item => [item.groupKey, item.groupLabel]));
            const hasSharedColors = [...groups.keys()].some(key => matchingRows(item => item.groupKey === key).length > 1);
            colors.closest('.analyticsDialogSection').hidden = !hasSharedColors;
            document.querySelectorAll('.analyticsEnhancedDialogNavButton[data-target="chartColorsSection"]').forEach(link => {
                link.hidden = !hasSharedColors;
                link.style.display = hasSharedColors ? '' : 'none';
            });
            const hint = document.createElement('p');
            hint.className = 'chartColumnMappingHint';
            hint.textContent = groups.size
                ? t('analytics', 'Choose a color to use for all bars and lines in a group.')
                : t('analytics', 'Select a Split by field in Data & series to configure group colors.');
            colors.append(hint);
            groups.forEach((label, key) => {
                const rows = matchingRows(item => item.groupKey === key);
                const values = new Set(rows.map(row => row.querySelector('[name="optionsColor"]').value));
                const row = document.createElement('label');
                row.className = 'chartColumnSelection';
                const text = document.createElement('span');
                text.textContent = label;
                const color = document.createElement('input');
                color.type = 'color';
                color.className = 'chartOptionsColorInput';
                // TRANSLATORS: Chart color selector; {group} is a data series group label, e.g. Europe.
                color.setAttribute('aria-label', t('analytics', 'Color for {group}', {group: label}));
                color.value = [...values][0] || '#000000';
                if (values.size > 1) {
                    const mixed = document.createElement('span');
                    mixed.className = 'chartColumnMappingHint';
                    mixed.textContent = t('analytics', 'Mixed colors');
                    row.append(mixed);
                }
                color.addEventListener('change', () => setAll(rows, 'optionsColor', color.value));
                row.prepend(text);
                row.append(color);
                colors.append(row);
            });
        };
        section._analyticsSetModel = model => {
            dataModel = model;
            if (automatic) mapping = getMapping(dataModel);
            update();
            onChange?.(readMapping(), false);
        };
        section._analyticsStartPreview = () => {
            mounted = true;
            renderPreview();
        };
        section._analyticsRefreshPreview = schedulePreview;
        section._analyticsDestroyPreview = () => {
            closed = true;
            clearTimeout(timer);
            preview?.destroy();
            preview = null;
        };
        update();
    },

    getChartColumnMapping: function () {
        return document.getElementById('chartColumnMappingSection')?._analyticsGetMapping?.();
    },

    /**
     * Capture the current chart-series controls before a model change rebuilds
     * their rows. The new model may expose a different series list, but values
     * at indexes shared by both models should not lose unsaved user changes.
     */
    getChartOptionsSeriesRows: function (table) {
        return Array.from(table.querySelectorAll('.chartOptionsSeriesRow')).map(row => {
            const yAxis = row.querySelector('[name="optionsYAxis"]');
            const chartType = row.querySelector('[name="optionsChartType"]');
            const color = row.querySelector('[name="optionsColor"]');
            const option = {};

            if (yAxis) {
                option.yAxisID = yAxis.value;
            }
            if (chartType) {
                option.type = chartType.value;
            }
            if (color && color.value !== '') {
                option.backgroundColor = color.value;
                option.borderColor = color.value;
            }

            return option;
        });
    },

    renderChartOptionsSeriesRows: function (table, dataOptions, dataModel, columnMapping = undefined) {
        if (!table) {
            return;
        }

        table.querySelectorAll('.chartOptionsSeriesRow').forEach(row => row.remove());

        // get the default chart type to preset the drop downs
        const chartType = document.querySelector('input[name="analyticsChartType"]:checked')?.value
            || OCA.Analytics.currentReportData.options.chart || 'column';
        const defaultChartType = OCA.Analytics.chartTypeMapping[chartType.replace(/St100$/, '')] || 'bar';
        const seriesItems = OCA.Analytics.Visualization?.getChartSeriesItems
            ? OCA.Analytics.Visualization.getChartSeriesItems(
                OCA.Analytics.currentReportData,
                dataModel,
                columnMapping
            )
            : Object.values(OCA.Analytics.Core.getDistinctValues(OCA.Analytics.currentReportData.data, 0))
                .map(label => ({label: label}));

        const fragment = document.createDocumentFragment();
        seriesItems.forEach((series, i) => {
            const color = OCA.Analytics.Filter.checkColor(dataOptions, i);

            const row = document.createElement('div');
            row.className = 'chartOptionsSeriesRow';

            const titleCell = document.createElement('div');
            titleCell.className = 'chartOptionsSeriesTitle';

            const titleText = document.createElement('span');
            titleText.id = 'optionsTitle' + i;
            titleText.textContent = series.label || t('analytics', 'Data series');
            titleCell.appendChild(titleText);

            row.appendChild(titleCell);

            const yAxisCell = document.createElement('div');
            yAxisCell.className = 'chartOptionsSeriesSelect';
            const yAxisSelect = document.createElement('select');
            yAxisSelect.id = 'optionsYAxis' + i;
            yAxisSelect.name = 'optionsYAxis';
            yAxisSelect.className = 'optionsInput';
            yAxisSelect.setAttribute('aria-labelledby', 'chartOptionsSeriesAxisLabel ' + titleText.id);
            // TRANSLATORS: Chart axis: the primary vertical axis.
            yAxisSelect.appendChild(new Option(t('analytics', 'Primary'), 'primary'));
            // TRANSLATORS: Chart axis: the secondary vertical axis.
            yAxisSelect.appendChild(new Option(t('analytics', 'Secondary'), 'secondary'));
            yAxisSelect.value = OCA.Analytics.Filter.checkOption(dataOptions, i, 'yAxisID', 'primary', 'primary') ? 'primary' :
                (OCA.Analytics.Filter.checkOption(dataOptions, i, 'yAxisID', 'secondary', 'primary') ? 'secondary' : 'primary');
            yAxisCell.appendChild(yAxisSelect);
            row.appendChild(yAxisCell);

            const typeCell = document.createElement('div');
            typeCell.className = 'chartOptionsSeriesSelect';
            const typeSelect = document.createElement('select');
            typeSelect.id = 'optionsChartType' + i;
            typeSelect.name = 'optionsChartType';
            typeSelect.className = 'optionsInput';
            typeSelect.setAttribute('aria-labelledby', 'chartOptionsSeriesTypeLabel ' + titleText.id);
            // TRANSLATORS: Chart type: a line chart.
            typeSelect.appendChild(new Option(t('analytics', 'Line'), 'line'));
            // TRANSLATORS: Chart type: a bar chart.
            typeSelect.appendChild(new Option(t('analytics', 'Bar'), 'bar'));
            // TRANSLATORS: Chart type: a ring-shaped pie chart.
            typeSelect.appendChild(new Option(t('analytics', 'Doughnut'), 'doughnut'));
            // TRANSLATORS: Chart type: values shown as progressively sized funnel sections.
            typeSelect.appendChild(new Option(t('analytics', 'Funnel'), 'funnel'));
            typeSelect.value = OCA.Analytics.Filter.checkOption(dataOptions, i, 'type', 'line', defaultChartType) ? 'line' :
                (OCA.Analytics.Filter.checkOption(dataOptions, i, 'type', 'bar', defaultChartType) ? 'bar' :
                    (OCA.Analytics.Filter.checkOption(dataOptions, i, 'type', 'doughnut', defaultChartType) ? 'doughnut' :
                        (OCA.Analytics.Filter.checkOption(dataOptions, i, 'type', 'funnel', defaultChartType) ? 'funnel' : defaultChartType)));
            typeCell.appendChild(typeSelect);
            row.appendChild(typeCell);

            const colorCell = document.createElement('div');
            colorCell.className = 'chartOptionsSeriesColor';
            const colorWrap = document.createElement('label');
            colorWrap.className = 'chartOptionsSeriesColorWrap';
            colorWrap.setAttribute('for', 'optionsColor' + i);
            const colorInput = document.createElement('input');
            colorInput.id = 'optionsColor' + i;
            colorInput.name = 'optionsColor';
            colorInput.type = 'color';
            colorInput.className = 'chartOptionsColorInput';
            colorInput.setAttribute('aria-label', t('analytics', 'Color for {group}', {group: titleText.textContent}));
            colorInput.value = OCA.Analytics.Filter.normalizeHexColor(color, OCA.Analytics.Visualization.defaultColorPalette[i % OCA.Analytics.Visualization.defaultColorPalette.length]);
            colorInput.style.backgroundColor = colorInput.value;
            colorInput.addEventListener('input', OCA.Analytics.Filter.updateColor);
            colorInput.addEventListener('change', OCA.Analytics.Filter.updateColor);
            OCA.Analytics.Filter.updateColor({target: colorInput});
            colorWrap.appendChild(colorInput);
            colorCell.appendChild(colorWrap);
            row.appendChild(colorCell);

            fragment.appendChild(row);
        });

        table.appendChild(fragment);
    },

    /**
     * Open the threshold dialog used to maintain notifications and
     * coloring rules for the current report.
     */
    openThresholdDialog: function () {
        OCA.Analytics.Report.hideReportMenu();

        OCA.Analytics.Notification.htmlDialogInitiate(
            t('analytics', 'Thresholds'),
            OCA.Analytics.Notification.dialogClose
        );

        const reportId = parseInt(OCA.Analytics.currentReportData.options.id);

        // store report ID on the dialog for later updates
        document.getElementById('analyticsDialogContainer').dataset.reportId = reportId;

        fetch(OC.generateUrl('apps/analytics/report/') + reportId, {
            method: 'GET',
            headers: OCA.Analytics.headers(),
        })
            .then(response => response.json())
            .then(data => {
                let container = document.importNode(document.getElementById('templateThreshold').content, true);
                OCA.Analytics.Notification.htmlDialogUpdate(container, '');

                const dimensionSelect = document.getElementById('thresholdDimension');
                const dimensions = OCA.Analytics.currentReportData.header;
                dimensions.forEach((dim, idx) => {
                    const reference = OCA.Analytics.Flexible.isFlexible(OCA.Analytics.currentReportData)
                        ? OCA.Analytics.Flexible.referenceForIndex(OCA.Analytics.currentReportData, idx)
                        : idx;
                    dimensionSelect.options.add(new Option(dim, reference));
                });

                OCA.Analytics.Visualization.getCalculatedColumns(
                    OCA.Analytics.currentReportData.options.tableoptions || {}
                ).forEach((calculation, index) => {
                    if (!OCA.Analytics.Visualization.isCalculatedColumnRenderable(calculation)) {
                        return;
                    }
                    dimensionSelect.options.add(new Option(
                        calculation.title || t('analytics', 'Calculated column'),
                        OCA.Analytics.Visualization.thresholdCalculatedColumnOffset + index
                    ));
                });

                document.getElementById('thresholdValue').dataset.dropdownlistindex = OCA.Analytics.Flexible.isFlexible(OCA.Analytics.currentReportData)
                    ? OCA.Analytics.Flexible.indexForReference(OCA.Analytics.currentReportData, dimensionSelect.value)
                    : dimensionSelect.value;
                dimensionSelect.addEventListener('change', function (evt) {
                    const valueInput = document.getElementById('thresholdValue');
                    const isCalculatedColumn = parseInt(evt.target.value, 10)
                        >= OCA.Analytics.Visualization.thresholdCalculatedColumnOffset;
                    const notificationOption = document.querySelector('#thresholdSeverity option[value="1"]');
                    if (notificationOption) {
                        notificationOption.disabled = isCalculatedColumn;
                    }
                    if (isCalculatedColumn) {
                        delete valueInput.dataset.dropdownlistindex;
                        if (document.getElementById('thresholdSeverity').value === '1') {
                            document.getElementById('thresholdSeverity').value = '4';
                        }
                    } else {
                        valueInput.dataset.dropdownlistindex = OCA.Analytics.Flexible.isFlexible(OCA.Analytics.currentReportData)
                            ? OCA.Analytics.Flexible.indexForReference(OCA.Analytics.currentReportData, evt.target.value)
                            : evt.target.value;
                    }
                });
                document.getElementById('thresholdValue').addEventListener('click', OCA.Analytics.Report.showDropDownList);
                document.getElementById('thresholdCreateButton').addEventListener('click', OCA.Analytics.Threshold.handleThresholdCreateButton);
                document.getElementById('thresholdCreateNewButton').addEventListener('click', OCA.Analytics.Threshold.handleThresholdCreateNewButton);
                OCA.Analytics.Variables.threshold(document.getElementById('thresholdValue'));

                if (parseInt(data.type) !== OCA.Analytics.TYPE_INTERNAL_DB) {
                    document.getElementById('thresholdSeverity').remove(0);
                    document.getElementById('thresholdCreateNewButton').hidden = true;
                }

                OCA.Analytics.Threshold.getThreholdList(reportId);
            });
    },

    /**
     * Read all user configured chart options, merge them with any
     * existing settings and trigger a reload of the report.
     */
    processChartOptionsDialog: function () {
        if (document.getElementById('chartType_none').checked) {
            OCA.Analytics.Filter.setVisualizationEnabled('chart', false);
            OCA.Analytics.unsavedChanges = true;
            OCA.Analytics.Notification.dialogClose();
            OCA.Analytics.Report.Backend.getData();
            return;
        }
        const storedDataOptions = OCA.Analytics.currentReportData.options.dataoptions;
        const previousGuiState = OCA.Analytics.ChartOptions.getGuiState(
            OCA.Analytics.currentReportData.options.chartoptions
        );
        const columnMapping = OCA.Analytics.Filter.getChartColumnMapping();
        if (columnMapping === false) {
            OCA.Analytics.Notification.notification('error', t('analytics', 'Select at least one value for the chart'));
            return;
        }
        const previousColumnMapping = previousGuiState.columnMapping || null;
        const columnMappingChanged = columnMapping !== undefined
            && JSON.stringify(previousColumnMapping) !== JSON.stringify(columnMapping);
        let dataOptions = columnMappingChanged
            ? []
            : OCA.Analytics.Flexible.seriesOptions(storedDataOptions);
        const hiddenOptions = dataOptions.map(option =>
            typeof option?.hidden === 'boolean' ? option.hidden : undefined
        );
        const chartOptions = OCA.Analytics.currentReportData.options.chartoptions;
        let userDatasetOptions = [];
        let optionObject;

        // get the defaults (e.g. line or bar) to derive if there is any relevant change by the user
        const chartType = document.querySelector('input[name="analyticsChartType"]:checked')?.value
            || OCA.Analytics.currentReportData.options.chart || 'column';
        let defaultChartType = OCA.Analytics.chartTypeMapping[chartType.replace(/St100$/, '')] || 'bar';
        let defaultYAxis = 'primary';
        let defaultColors = OCA.Analytics.Visualization.defaultColorPalette;

        // loop all selections from the option dialog and add them to an array
        let optionsYAxis = document.getElementsByName('optionsYAxis');
        let optionsChartType = document.getElementsByName('optionsChartType');
        let optionsColor = document.getElementsByName('optionsColor');

        for (let i = 0; i < optionsYAxis.length; i++) {
            let j = i % defaultColors.length
            optionObject = {};
            if (optionsYAxis[i].value !== defaultYAxis) {
                optionObject['yAxisID'] = optionsYAxis[i].value;
            }
            if (optionsChartType[i].value !== defaultChartType) {
                optionObject['type'] = optionsChartType[i].value;
            }
            if (optionsColor[i].value !== defaultColors[j] && optionsColor[i].value !== '') {
                if (optionsColor[i].value.length === 7 && optionsColor[i].value.charAt(0) === '#') {
                    optionObject['backgroundColor'] = optionsColor[i].value;
                    optionObject['borderColor'] = optionsColor[i].value;
                }
            }
            userDatasetOptions.push(optionObject);
        }

        hiddenOptions.forEach((hidden, index) => {
            if (typeof hidden !== 'boolean') {
                return;
            }
            userDatasetOptions[index] ??= {};
            userDatasetOptions[index].hidden = hidden;
        });

        // keep one array entry per series and drop only when all values are defaults
        const hasAnyCustomSeriesOptions = userDatasetOptions.some(option => Object.keys(option).length !== 0);
        dataOptions = hasAnyCustomSeriesOptions ? userDatasetOptions : [];

        let dataModel = document.querySelector('input[name="analyticsModel"]:checked').value;
        const doughnutLabelStyleField = document.getElementById('chartDoughnutLabelStyle');
        const doughnutLabelStyle = doughnutLabelStyleField ? doughnutLabelStyleField.value : 'percentage';
        const guiPatch = {
            model: dataModel,
            doughnutLabelStyle: doughnutLabelStyle
        };
        if (columnMapping !== undefined) {
            guiPatch.columnMapping = columnMapping;
        }
        const chartOptionsObj = OCA.Analytics.ChartOptions.setGuiState(chartOptions, guiPatch);

        OCA.Analytics.currentReportData.options.dataoptions = OCA.Analytics.Flexible.withSeriesOptions(
            storedDataOptions,
            dataOptions
        );
        OCA.Analytics.Filter.setVisualizationEnabled('chart', true);
        OCA.Analytics.currentReportData.options.chart = chartType;
        OCA.Analytics.currentReportData.options.chartoptions = chartOptionsObj;
        OCA.Analytics.unsavedChanges = true;
        OCA.Analytics.Report.Backend.getData();
        OCA.Analytics.Notification.dialogClose();
    },

    /**
     * Close the currently opened dialog and clean up global listeners.
     */
    close: function () {
        OCA.Analytics.Report.hideDropDownList();
        document.getElementById('analytics_dialog_container').remove();
        document.getElementById('analytics_dialog_overlay').remove();
        // remove the global event listener which was added by the drop down lists
        document.removeEventListener('click', OCA.Analytics.Report.handleDropDownListClicked);
    },

    // function for shorter coding of the dialog creation
    /**
     * Helper used by option dialogs to preselect dropdown values based
     * on existing configuration objects.
     */
    checkOption: function (array, index, field, check, defaultChartType) {
        if (Array.isArray(array) && array.length && array[index]) {
            if (field in array[index]) {
                return array[index][field] === check ? 'selected' : '';
            } else if (check === defaultChartType) {
                return 'selected';
            } else {
                return '';
            }
        } else if (check === defaultChartType) {
            return 'selected';
        } else {
            return '';
        }
    },

    // function to define the color for a data series
    /**
     * Return the configured color for a dataset or a fallback from
     * the default palette when none is set.
     */
    checkColor: function (array, index) {
        let colors = OCA.Analytics.Visualization.defaultColorPalette;
        let j = index % colors.length
        let field = 'backgroundColor';
        if (Array.isArray(array) && array.length && array[index]) {
            if (field in array[index]) {
                return array[index][field];
            } else {
                return colors[j];
            }
        } else {
            return colors[j];
        }
    },

    /**
     * Ensure a value is a valid #RRGGBB color for native color inputs.
     */
    normalizeHexColor: function (value, fallback = '#4e79a7') {
        const validHexColor = /^#[0-9a-fA-F]{6}$/;
        if (typeof value === 'string' && validHexColor.test(value)) {
            return value;
        }
        if (typeof fallback === 'string' && validHexColor.test(fallback)) {
            return fallback;
        }
        return '#4e79a7';
    },

    // function to check non standard legend selections during save
    /**
     * Ensure custom legend visibility settings are stored and
     * obsolete entries removed before persisting chart options.
     */
    processChartLegendSelections: function (dataOptions) {
        if (!Array.isArray(dataOptions)) {
            dataOptions = [];
        }

        const chart = OCA.Analytics.chartObject;
        if (chart === null) {
            return dataOptions;
        }

        const isDoughnut = chart.config.type === 'doughnut';
        const datasets = isDoughnut ? [] : chart.data.datasets.filter(dataset => !dataset.analyticsFunction);
        const itemCount = isDoughnut ? chart.data.labels.length : datasets.length;
        for (let index = 0; index < itemCount; index++) {
            if (dataOptions[index] === null || typeof dataOptions[index] !== 'object' || Array.isArray(dataOptions[index])) {
                dataOptions[index] = {};
            }

            const hidden = isDoughnut
                ? !chart.getDataVisibility(index)
                : !chart.isDatasetVisible(index);
            dataOptions[index].hidden = hidden;
        }

        if (!isDoughnut) {
            const guiState = OCA.Analytics.ChartOptions.getGuiState(
                OCA.Analytics.currentReportData.options.chartoptions
            );
            const functionVisibility = chart.data.datasets
                .filter(dataset => dataset.analyticsFunction)
                .map(dataset => ({
                    mode: dataset.analyticsFunction,
                    sourceIndex: dataset.analyticsFunctionSourceIndex,
                    hidden: !chart.isDatasetVisible(chart.data.datasets.indexOf(dataset)),
                }));
            OCA.Analytics.currentReportData.options.chartoptions = OCA.Analytics.ChartOptions.setGuiState(
                OCA.Analytics.currentReportData.options.chartoptions,
                {...guiState, aggregationFunctions: functionVisibility}
            );
        }

        return dataOptions;
    },

    /**
     * Copy the current Chart.js visibility state into the pending report options.
     */
    syncChartLegendSelections: function (dataOptions = OCA.Analytics.currentReportData.options.dataoptions) {
        const storedDataOptions = dataOptions;
        let seriesOptions = OCA.Analytics.Flexible.seriesOptions(storedDataOptions);
        seriesOptions = OCA.Analytics.Filter.processChartLegendSelections(seriesOptions);
        seriesOptions = OCA.Analytics.Filter.cleanupDataOptionsArray(seriesOptions);
        dataOptions = OCA.Analytics.Flexible.withSeriesOptions(storedDataOptions, seriesOptions);
        OCA.Analytics.currentReportData.options.dataoptions = dataOptions;
        return dataOptions;
    },

    /**
     * Remove obsolete dataset option entries exceeding the number of
     * available categories in the current result set.
     */
    cleanupDataOptionsArray: function (dataOptions) {
        // Get the correct number of items from the report
        const chart = OCA.Analytics.chartObject;
        let itemCount;
        if (chart) {
            itemCount = chart.config.type === 'doughnut'
                ? chart.data.labels.length
                : chart.data.datasets.filter(dataset => !dataset.analyticsFunction).length;
        } else {
            const guiState = OCA.Analytics.ChartOptions.getGuiState(OCA.Analytics.currentReportData.options.chartoptions);
            itemCount = OCA.Analytics.Visualization?.getChartSeriesItems
                ? OCA.Analytics.Visualization.getChartSeriesItems(OCA.Analytics.currentReportData, guiState.model).length
                : OCA.Analytics.Core.getDistinctValues(OCA.Analytics.currentReportData.data, 0).length;
        }
        // Remove all array values beyond itemCount
        if (Array.isArray(dataOptions)) {
            dataOptions.splice(itemCount);
        }

        const allEmpty = dataOptions.length > 0 && dataOptions.every(obj => Object.keys(obj).length === 0 && obj.constructor === Object);

        return allEmpty ? [] : dataOptions;
    },

    // live update the background and font color of the input boxes
    /**
     * Update the color preview inputs while the user types and adjust
     * text color for readability.
     */
    updateColor: function (evt) {
        let field = evt.target;
        // Check if the selected color is valid (e.g., #RRGGBB format)
        if (field.value.length === 7 && field.value.charAt(0) === '#') {
            field.style.backgroundColor = field.value;

            // Convert HEX to RGB
            const hexToRgb = (hex) => {
                hex = hex.replace('#', '');
                let bigint = parseInt(hex, 16);
                return {
                    r: (bigint >> 16) & 255, // Extract red value
                    g: (bigint >> 8) & 255,  // Extract green value
                    b: bigint & 255,         // Extract blue value
                };
            };

            // Calculate brightness based on luminance formula
            const calculateBrightness = ({r, g, b}) => {
                return (0.299 * r + 0.587 * g + 0.114 * b);
            };

            const rgb = hexToRgb(field.value);
            const brightness = calculateBrightness(rgb);

            // Adjust font color based on brightness
            // If brightness is below 128, set text to white; otherwise, set it to black
            field.style.color = brightness < 128 ? '#FFFFFF' : '#000000';
        }
    }
};

OCA.Analytics.Filter.Drag = {
    createDraggableItem: function (text, index, calculationIndex = null) {
        const div = document.createElement('div');
        div.id = 'column-' + index;
        div.className = 'draggable tableOptionsLayoutItem';
        div.draggable = true;
        div.ondragstart = OCA.Analytics.Filter.Drag.drag;
        if (calculationIndex !== null) {
            div.dataset.calculationIndex = calculationIndex;
        }
        if (OCA.Analytics.currentReportData.columnRefs?.length) {
            const columnRef = OCA.Analytics.Flexible.referenceForIndex(OCA.Analytics.currentReportData, index);
            if (columnRef) {
                div.dataset.columnRef = columnRef;
            }
        }

        const iconDiv = document.createElement('div');
        iconDiv.className = 'icon-analytics-gripLines sidebarPointer';
        div.appendChild(iconDiv);

        const textSpan = document.createElement('span');
        textSpan.textContent = text;
        div.appendChild(textSpan);

        return div;
    },

    getCalculatedColumnItems: function () {
        const calculatedColumnsInput = document.getElementById('tableOptionsCalculatedColumns');
        if (calculatedColumnsInput) {
            const parsed = OCA.Analytics.Filter.parseCalculatedColumnsValue(calculatedColumnsInput.value);
            return parsed.items
                .map(calc => OCA.Analytics.Visualization.normalizeCalculatedColumn(calc))
                .filter(calc => calc !== null && OCA.Analytics.Visualization.isCalculatedColumnRenderable(calc));
        }

        const tableOptions = OCA.Analytics.currentReportData.options.tableoptions || {};
        return OCA.Analytics.Visualization.getCalculatedColumns(tableOptions)
            .filter(calc => OCA.Analytics.Visualization.isCalculatedColumnRenderable(calc));
    },

    /**
     * Allow dropping an element during drag and drop operations.
     */
    allowDrop: function (ev) {
        ev.preventDefault();
    },

    /**
     * Handle start of a drag event and update placeholders.
     */
    drag: function (ev) {
        ev.dataTransfer.setData("text", ev.target.id);
        // Manage placeholders after updating layout
        OCA.Analytics.Filter.Drag.managePlaceholders();
    },

    /**
     * Drop handler used for rearranging table layout items.
     */
    drop: function (ev) {
        ev.preventDefault();
        const data = ev.dataTransfer.getData("text");
        const draggedElement = document.getElementById(data);
        let dropTarget = ev.target;

        // Check if the drop target is within a section or is the section title
        while (!dropTarget.classList.contains('columnSection') && !dropTarget.classList.contains('draggable')) {
            dropTarget = dropTarget.parentNode; // Traverse up to find the section
        }

        // Remove placeholder if present
        let placeholder = ev.target.querySelector('.placeholder');
        if (placeholder) {
            ev.target.removeChild(placeholder);
        }

        if (dropTarget.classList.contains('draggable')) {
            dropTarget.parentNode.insertBefore(draggedElement, dropTarget);
        } else if (dropTarget.classList.contains('columnSection')) {
            dropTarget.appendChild(draggedElement);
        }

        // Update layout and manage placeholders
        OCA.Analytics.Filter.Drag.managePlaceholders();
        OCA.Analytics.Filter.refreshCalculatedColumnSourcesFromLayout();
    },

    /**
     * Build the drag and drop table layout from current configuration
     * and attach all necessary event handlers.
     */
    initialize: function () {
        let layoutConfig = OCA.Analytics.currentReportData.options.tableoptions?.layout;
        if (OCA.Analytics.currentReportData.columnRefs?.length) {
            layoutConfig = OCA.Analytics.Flexible.resolveLayout(OCA.Analytics.currentReportData, layoutConfig);
        }
        const sourceHeaders = OCA.Analytics.currentReportData.header || [];
        const headerItems = [...sourceHeaders];
        let rowsSection = document.getElementById('rows');

        // Clear existing sections
        document.querySelectorAll('.section').forEach(function (section) {
            section.innerHTML = '<p>' + section.id.charAt(0).toUpperCase() + section.id.slice(1) + '</p>';
        });

        if (!layoutConfig || Object.keys(layoutConfig).length === 0) {
            // Fallback: Add all header items to the "rows" section
            headerItems.forEach((text, index) => {
                let draggableItem = OCA.Analytics.Filter.Drag.createDraggableItem(text, index);
                rowsSection.appendChild(draggableItem);
            });
        } else {
            const placedIndexes = new Set();
            // Append items to their respective sections based on layoutConfig
            Object.keys(layoutConfig).forEach(section => {
                let sectionElement = document.getElementById(section);
                layoutConfig[section].forEach(index => {
                    if (!sectionElement || headerItems[index] === undefined || placedIndexes.has(index)) {
                        return;
                    }
                    let draggableItem = OCA.Analytics.Filter.Drag.createDraggableItem(headerItems[index], index);
                    sectionElement.appendChild(draggableItem);
                    placedIndexes.add(index);
                });
            });

            headerItems.forEach((text, index) => {
                if (placedIndexes.has(index)) {
                    return;
                }
                rowsSection.appendChild(OCA.Analytics.Filter.Drag.createDraggableItem(text, index));
            });
        }

        // Manage placeholders initially
        OCA.Analytics.Filter.Drag.managePlaceholders();
    },

    syncCalculatedColumns: function (deletedIndex = null) {
        OCA.Analytics.Filter.Drag.managePlaceholders();
    },

    /**
     * Insert or remove drag-and-drop placeholders depending on section
     * content to guide the user during layout editing.
     */
    managePlaceholders: function () {
        // Function to create a placeholder div
        const createPlaceholder = () => {
            let placeholderDiv = document.createElement('div');
            placeholderDiv.className = 'dragAndDropPlaceholder';
            placeholderDiv.textContent = t('analytics', 'Drag fields here');
            return placeholderDiv;
        };

        document.querySelectorAll('.columnSection').forEach(section => {
            let placeholder = section.querySelector('.dragAndDropPlaceholder');
            if (section.getElementsByClassName('draggable').length === 0) {
                if (!placeholder) {
                    section.appendChild(createPlaceholder());
                }
            } else {
                if (placeholder) {
                    section.removeChild(placeholder);
                }
            }
        });
    },
};

OCA.Analytics.Filter.Backend = {
    getResponseErrorMessage: async function (response, fallbackMessage) {
        try {
            const data = await response.json();
            if (typeof data?.error === 'string' && data.error !== '') {
                return data.error;
            }
        } catch (error) {
        }

        return fallbackMessage;
    },

    handleRequestFailure: function (error, options = {}) {
        if (options.restoreUnsavedChanges === true) {
            OCA.Analytics.unsavedChanges = true;
        }

        OCA.Analytics.Notification.notification('error', error?.message || t('analytics', 'Request could not be processed'));
        console.error(error);
    },

    /**
     * Create a copy of the current report on the server and load it.
     */
    newReport: async function () {
        const reportId = parseInt(OCA.Analytics.currentReportData.options.id);

        if (typeof (OCA.Analytics.currentReportData.options.filteroptions) === 'undefined') {
            OCA.Analytics.currentReportData.options.filteroptions = {};
        }

        OCA.Analytics.unsavedChanges = false;

        let requestUrl = OC.generateUrl('apps/analytics/report/copy');
        let headers = new Headers();
        headers.append('requesttoken', OC.requestToken);
        headers.append('OCS-APIREQUEST', 'true');
        headers.append('Content-Type', 'application/json');

        try {
            let response = await fetch(requestUrl, {
                method: 'POST',
                headers: headers,
                body: JSON.stringify({
                    reportId: reportId,
                    visualization: OCA.Analytics.currentReportData.options.visualization,
                    chart: OCA.Analytics.currentReportData.options.chart,
                    chartoptions: JSON.stringify(OCA.Analytics.currentReportData.options.chartoptions),
                    dataoptions: JSON.stringify(OCA.Analytics.currentReportData.options.dataoptions),
                    filteroptions: JSON.stringify(OCA.Analytics.currentReportData.options.filteroptions),
                    tableoptions: JSON.stringify(OCA.Analytics.currentReportData.options.tableoptions),
                })
            });

            if (!response.ok) {
                throw new Error(await OCA.Analytics.Filter.Backend.getResponseErrorMessage(
                    response,
                    t('analytics', 'Request could not be processed')
                ));
            }

            const id = await response.json();

            response = await fetch(OC.generateUrl('apps/analytics/report/') + id, {
                method: 'GET',
                headers: OCA.Analytics.headers(),
            });

            if (!response.ok) {
                throw new Error(await OCA.Analytics.Filter.Backend.getResponseErrorMessage(
                    response,
                    t('analytics', 'Request could not be processed')
                ));
            }

            const data = await response.json();
            data.item_type = 'report';
            OCA.Analytics.isNewObject = false;
            OCA.Analytics.Navigation.addNavigationItem(data);
            const anchor = document.querySelector('#navigationDatasets a[data-id="' + data.id + '"][data-item_type="report"]');
            anchor?.click();
        } catch (error) {
            OCA.Analytics.Filter.Backend.handleRequestFailure(error, {restoreUnsavedChanges: true});
        }
    },

    /**
     * Persist all current filter and option settings for the report.
     */
    saveReport: async function (save = {reload: true}) {
        const options = OCA.Analytics.currentReportData.options;
        const reportId = parseInt(options.id);
        const stillOpen = () => OCA.Analytics.currentContentType === 'report' && OCA.Analytics.currentReportData.options === options;
        OCA.Analytics.unsavedChanges = false;

        if (typeof (OCA.Analytics.currentReportData.options.filteroptions) === 'undefined') {
            OCA.Analytics.currentReportData.options.filteroptions = {};
        } else {
            OCA.Analytics.currentReportData.options.filteroptions = OCA.Analytics.currentReportData.options.filteroptions;
        }

        let tableOptions = OCA.Analytics.currentReportData.options.visualization === 'chart'
            ? structuredClone(OCA.Analytics.currentReportData.options.tableoptions || {}) : {};

        //get the table states
        if (OCA.Analytics.tableObject.length !== 0) {
            let key = Object.keys(OCA.Analytics.tableObject)[0];
            let fullState = OCA.Analytics.tableObject[key].state();
            if (fullState.order.length !== 0) {
                tableOptions.order = fullState.order;
            }
            if (fullState.length !== 10) {
                tableOptions.length = fullState.length;
            }
            if (!fullState.colReorder.every((value, index) => value === index)) {
                // store the column order just if the index is not counting upwards, because this is the default
                tableOptions.colReorder = {
                    order: fullState.colReorder
                };
            }
        }

        // get the other states which are not related to the tableState itself
        if ((OCA.Analytics.currentReportData.options.tableoptions)?.formatLocales === false) {
            tableOptions.formatLocales = false;
        }

        if ((OCA.Analytics.currentReportData.options.tableoptions)?.footer === true) {
            tableOptions.footer = true;
        }

        if ((OCA.Analytics.currentReportData.options.tableoptions)?.compactDisplay === true) {
            tableOptions.compactDisplay = true;
        }

        if ((OCA.Analytics.currentReportData.options.tableoptions)?.layout) {
            tableOptions.layout = OCA.Analytics.currentReportData.options.tableoptions.layout;
        }

        if ((OCA.Analytics.currentReportData.options.tableoptions)?.calculatedColumns) {
            tableOptions.calculatedColumns = OCA.Analytics.currentReportData.options.tableoptions.calculatedColumns;
        }

        for (const key of ['columnFormats', 'density', 'showHeader', 'striped']) {
            if (OCA.Analytics.currentReportData.options.tableoptions?.[key] !== undefined) {
                tableOptions[key] = OCA.Analytics.currentReportData.options.tableoptions[key];
            }
        }

        OCA.Analytics.currentReportData.options.tableoptions = tableOptions;

        let dataOptions = OCA.Analytics.currentReportData.options.dataoptions;
        dataOptions === '' || dataOptions === null ? dataOptions = [] : dataOptions = OCA.Analytics.currentReportData.options.dataoptions;

        // function to check non standard legend selections during save
        dataOptions = OCA.Analytics.Filter.syncChartLegendSelections(dataOptions);

        let requestUrl = OC.generateUrl('apps/analytics/report/') + reportId + '/options';
        let headers = new Headers();
        headers.append('requesttoken', OC.requestToken);
        headers.append('OCS-APIREQUEST', 'true');
        headers.append('Content-Type', 'application/json');

        try {
            const response = await fetch(requestUrl, {
                method: 'POST',
                headers: headers,
                body: JSON.stringify({
                    visualization: OCA.Analytics.currentReportData.options.visualization,
                    chart: OCA.Analytics.currentReportData.options.chart,
                    chartoptions: JSON.stringify(OCA.Analytics.currentReportData.options.chartoptions),
                    dataoptions: JSON.stringify(dataOptions),
                    filteroptions: JSON.stringify(OCA.Analytics.currentReportData.options.filteroptions),
                    tableoptions: JSON.stringify(OCA.Analytics.currentReportData.options.tableoptions),
                })
            });

            if (!response.ok) {
                throw new Error(await OCA.Analytics.Filter.Backend.getResponseErrorMessage(
                    response,
                    t('analytics', 'Request could not be processed')
                ));
            }

            if (await response.json() !== true) {
                throw new Error(t('analytics', 'Request could not be processed'));
            }

            // Preserve any changes made while the toolbar save was in flight.
            if (!stillOpen() || OCA.Analytics.unsavedChanges) return true;
            if (save.reload) {
                delete OCA.Analytics.currentReportData.options;
                OCA.Analytics.Report.Backend.getData();
            } else {
                OCA.Analytics.Filter.toggleSaveButtonDisplay();
            }
            return true;
        } catch (error) {
            OCA.Analytics.Filter.Backend.handleRequestFailure(error, {restoreUnsavedChanges: stillOpen()});
            return false;
        }
    },

    /**
     * Save and start the automatic refresh timer with the given interval.
     */
    saveRefresh: async function (evt) {
        OCA.Analytics.Report.hideReportMenu();
        let refresh = evt.target.id;
        refresh = parseInt(refresh.substring(7));
        const datasetId = parseInt(OCA.Analytics.currentReportData.options.id);

        let requestUrl = OC.generateUrl('apps/analytics/report/') + datasetId + '/refresh';
        let headers = new Headers();
        headers.append('requesttoken', OC.requestToken);
        headers.append('OCS-APIREQUEST', 'true');
        headers.append('Content-Type', 'application/json');

        try {
            const response = await fetch(requestUrl, {
                method: 'POST',
                headers: headers,
                body: JSON.stringify({
                    refresh: refresh,
                })
            });

            if (!response.ok) {
                throw new Error(await OCA.Analytics.Filter.Backend.getResponseErrorMessage(
                    response,
                    t('analytics', 'Request could not be processed')
                ));
            }

            await response.json();
            OCA.Analytics.Notification.notification('success', t('analytics', 'Saved'));
            if (OCA.Analytics.currentContentType === 'report' && Number(OCA.Analytics.currentReportData.options?.id) === datasetId) {
                OCA.Analytics.Report.Backend.startRefreshTimer(refresh);
            }
        } catch (error) {
            OCA.Analytics.Filter.Backend.handleRequestFailure(error);
        }
    },
}; 
