/**
 * SPDX-FileCopyrightText: 2027 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/** global: OCA, Chart, t */
'use strict';

OCA.Analytics.ReportWizard = class {
    step = 0;
    mode = 'live';
    storage = 'existing';
    layout = 'ct';
    chart = 'column';
    templates = [];
    selected = null;
    picker = null;
    choices = {};
    events = new AbortController();

    find(selector) {
        return this.dialog.querySelector(selector);
    }

    open() {
        this.title = t('analytics', 'New report');
        const onClose = () => this.close();
        this.dialog = OCA.Analytics.Wizard.open({
            title: this.title, template: 'reportWizard',
            initialFocus: '#wizardNewName', onClose,
            actions: [
                // TRANSLATORS: Return to the previous report setup step.
                {id: 'wizardPrevious', label: t('analytics', 'Back'), leading: true,
                    onClick: () => this.picker ? this.exitPicker() : this.go(this.step - 1)},
                {id: 'wizardNewCancel', label: t('analytics', 'Cancel'), onClick: onClose},
                // TRANSLATORS: Advance to the next report setup step.
                {id: 'wizardNext', label: t('analytics', 'Next'), primary: true, onClick: () => this.go(this.step + 1)},
                {id: 'wizardApply', label: t('analytics', 'Use template'), primary: true, onClick: () => this.applyTemplate()},
                {id: 'wizardNewCreate', label: t('analytics', 'Create report'), primary: true, onClick: () => this.create()},
            ],
        });
        if (!this.dialog) return;
        this.steps = [...this.dialog.querySelectorAll('.wizardSteps button')];
        this.name = this.find('#wizardNewName');
        this.subheader = this.find('#wizardNewSubheader');
        this.source = this.find('#wizardNewDatasource');
        this.fields = this.find('#wizardNewDatasourceSection');
        this.dataset = this.find('#wizardNewDataset');
        this.search = this.find('#wizardSearch');
        this.browseButton = this.find('#wizardBrowse');
        this.steps.forEach((button, index) => button.addEventListener('click', () => this.go(index)));
        this.dialog.addEventListener('input', () => this.clearError());
        this.dialog.addEventListener('keydown', event => {
            if (event.key === 'Enter' && !event.isComposing && [this.name, this.subheader].includes(event.target)) {
                event.preventDefault();
                this.go(1);
            }
        }, {capture: true});
        this.bindDetails();
        this.bindTemplates();
        this.bindSources();
        this.bindChoices('#wizardNewVisualPage .wizardSegment', 'layout');
        this.bindChoices('.wizardCharts', 'chart');
        this.find('.wizardPreviewHeading button').addEventListener('click', event => {
            const expanded = this.find('.wizardPreview').classList.toggle('expanded');
            event.currentTarget.setAttribute('aria-expanded', String(expanded));
        });
        this.render();
        this.name.select();
    }

    close() {
        if (this.picker) return this.exitPicker();
        this.events.abort();
        this.previewChart?.destroy();
        OCA.Analytics.Dialog.close(this.dialog);
    }

    bindDetails() {
        OCA.Analytics.Sidebar.Report.buildGroupingDropdown('wizardNewGrouping');
        this.find('#wizardNewGrouping').options[0].textContent = t('analytics', 'No group');
        OCA.Analytics.Variables.report(this.name, this.subheader,
            () => this.mode === 'stored' && this.storage === 'existing' && Number(this.dataset.value) > 0);
        for (const input of [this.name, this.subheader]) {
            input.addEventListener('input', () => this.preview());
        }
    }

    bindChoices(selector, key) {
        const buttons = this.find(selector).querySelectorAll('button');
        this.choices[key] = [...buttons];
        buttons.forEach(button => button.addEventListener('click', () => {
            this[key] = button.value;
            this.clearError();
            this.render();
        }));
    }

    bindSources() {
        this.bindChoices('#wizardNewTypeModeRow .wizardSegment', 'mode');
        this.bindChoices('#wizardStored .wizardSegment', 'storage');
        const existing = this.find('#wizardNewTypeStoredOld');
        existing.disabled = true;
        OCA.Analytics.Sidebar.Report.buildDatasetDropdown(this.dataset.id, true).then(() => {
            if (!this.dialog.isConnected) return;
            existing.disabled = this.dataset.options.length <= 1;
            if (existing.disabled) this.storage = 'new';
            this.render();
        }).catch(() => {
            if (!this.dialog.isConnected) return;
            this.storage = 'new';
            this.render();
            OCA.Analytics.Notification.notification('error', t('analytics', 'Failed to load dataset'));
        });
        this.dataset.addEventListener('change', OCA.Analytics.Sidebar.Report.showWizardDatasetSummary);
        this.source.addEventListener('change', () => {
            this.setSource(this.source.value);
            this.render();
        });
        document.addEventListener('analytics:registeredDatasourcesLoaded', () => this.loadTemplates(),
            {once: true, signal: this.events.signal});
        OCA.Analytics.Datasource.buildDropdown(this.source.id).then(current => {
            if (current) this.loadTemplates();
        }).catch(() => {
            if (this.dialog.isConnected) this.error(this.source, t('analytics', 'Could not load data sources'));
        });
    }

    setSource(id) {
        this.source.value = id;
        // The asynchronous registered-provider update rebuilds the select.
        this.source.dataset.typeId = id;
        this.fields.replaceChildren();
        if (id) {
            this.fields.append(OCA.Analytics.Datasource.buildDatasourceRelatedForm(Number(id), true, {stacked: true}));
        }
    }

    clearError() {
        const invalid = this.find('[aria-invalid]');
        invalid?.removeAttribute('aria-invalid');
        invalid?.removeAttribute('aria-describedby');
        this.find('#wizardError').hidden = true;
    }

    error(input, message) {
        const error = this.find('#wizardError');
        error.textContent = message;
        error.hidden = false;
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', error.id);
        input.focus();
    }

    go(step) {
        this.clearError();
        let invalid = null;
        if (step > 0 && !this.name.value.trim()) {
            step = 0;
            invalid = [this.name, t('analytics', 'The report name is missing')];
        } else if (step > 1 && this.mode === 'live' && !this.source.value) {
            step = 1;
            invalid = [this.source, t('analytics', 'Select a data source')];
        } else if (step > 1 && this.mode === 'stored' && this.storage === 'existing' && !this.dataset.value) {
            step = 1;
            invalid = [this.dataset, t('analytics', 'Select a dataset')];
        }
        this.step = step;
        this.render();
        this.find('#pageBody').scrollTop = 0;
        if (invalid) {
            this.error(...invalid);
            return false;
        }
        this.steps[step].focus({preventScroll: true});
        return true;
    }

    bindTemplates() {
        this.browseButton.addEventListener('click', () => this.browse(this.browseButton));
        this.find('#wizardSelectedTemplate button').addEventListener('click', event => this.browse(event.currentTarget));
        this.find('#wizardSourceTemplates').addEventListener('click', event => this.browse(event.currentTarget, this.source.value));
        this.find('#wizardNewTemplateOwnReport').addEventListener('click', () => this.removeTemplate(false));
        this.find('#wizardUnlock').addEventListener('click', () => this.removeTemplate(true));
        this.search.addEventListener('input', () => this.filterTemplates());
        this.find('#wizardClearSearch').addEventListener('click', () => {
            this.search.value = '';
            this.filterTemplates();
            this.search.focus();
        });
    }

    loadTemplates() {
        const {datasources, reportTemplates} = OCA.Analytics.datasources;
        this.templates = [];
        for (const [source, provider] of OCA.Analytics.Datasource.sortOptions(datasources)) {
            const entries = Object.entries(reportTemplates[source] || {})
                .filter(([, template]) => template?.report)
                .map(([id, definition]) => ({
                    source, provider, definition, key: source + '::' + id,
                    name: String(definition.name || definition.report.name || id),
                }));
            this.templates.push(...entries.sort((a, b) => a.name.localeCompare(b.name)));
        }
        this.browseButton.disabled = !this.templates.length;
        this.find('#wizardStartChoices').hidden = !this.templates.length;
        if (this.picker) this.filterTemplates();
        else this.render();
    }

    browse(opener, source = '') {
        this.clearError();
        this.picker = {opener, source, candidate: this.selected};
        this.search.value = '';
        this.render();
        this.filterTemplates();
        this.find('#pageBody').scrollTop = 0;
        this.search.focus();
    }

    exitPicker() {
        const {opener} = this.picker;
        this.picker = null;
        this.render();
        (opener.getClientRects().length ? opener : this.find('#wizardSelectedTemplate button')).focus();
    }

    filterTemplates() {
        const words = this.search.value.trim().toLocaleLowerCase().split(/\s+/);
        const matches = this.templates.filter(item => {
            if (this.picker.source && this.picker.source !== item.source) return false;
            const text = [item.provider, item.name, item.definition.report.subheader].join(' ').toLocaleLowerCase();
            return words.every(word => text.includes(word));
        });
        const list = this.find('#wizardNewTemplateList');
        list.replaceChildren();
        let group, count;
        for (const item of matches) {
            if (group?.dataset.source !== item.source) {
                group = document.createElement('details');
                group.dataset.source = item.source;
                group.open = true;
                const heading = document.createElement('summary');
                count = document.createElement('span');
                heading.append(OCA.Analytics.Datasource.createIcon(item.source), item.provider, count);
                group.append(heading);
                list.append(group);
            }
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'wizardNewTemplateItem';
            button.dataset.value = item.key;
            const {chart, layout} = this.templateLayout(item);
            const icon = document.createElement('span');
            icon.className = layout === 'table' ? 'icon-analytics-chartTable' : this.chartButton(chart).firstElementChild.className;
            icon.setAttribute('aria-hidden', 'true');
            button.append(icon, item.name);
            button.addEventListener('click', () => this.choose(item));
            group.append(button);
            count.textContent = group.childElementCount - 1;
        }
        this.find('#wizardEmpty').hidden = matches.length > 0;
        this.find('#wizardApply').disabled = !matches.length;
        this.choose(matches.find(item => item.key === this.picker.candidate?.key) || matches[0]);
    }

    choose(item) {
        this.picker.candidate = item;
        this.dialog.querySelectorAll('.wizardNewTemplateItem').forEach(button => {
            button.setAttribute('aria-pressed', String(button.dataset.value === item?.key));
        });
        this.preview();
    }

    chartButton(chart) {
        return this.choices.chart.find(button => button.value === chart);
    }

    templateLayout(item) {
        const {visualization, chart} = item.definition.report;
        return {
            layout: ['ct', 'chart'].includes(visualization) ? visualization : 'table',
            chart: this.chartButton(chart) ? chart : 'column',
        };
    }

    applyTemplate() {
        const item = this.picker.candidate;
        if (!item || item.key === this.selected?.key) return this.exitPicker();
        if (!this.selected) {
            // Keep the original form, including any file and sheet picker state, while editing a template.
            this.draft = {
                name: this.name.value, subheader: this.subheader.value, mode: this.mode,
                source: this.source.value, form: this.fields.firstElementChild,
                layout: this.layout, chart: this.chart,
            };
        }
        const report = item.definition.report;
        const previous = this.selected?.definition.report;
        if (!this.name.value.trim() || this.name.value === (previous?.name || this.selected?.name || this.name.defaultValue)) {
            this.name.value = report.name || item.name;
        }
        if (!this.subheader.value || this.subheader.value === previous?.subheader) {
            this.subheader.value = report.subheader || '';
        }
        this.selected = item;
        this.mode = 'live';
        Object.assign(this, this.templateLayout(item));
        const oldForm = this.source.value === item.source ? this.fields.firstElementChild : null;
        this.setSource(item.source);
        let options = report.link;
        if (typeof options === 'string') {
            try { options = JSON.parse(options); } catch { options = null; }
        }
        const source = OCA.Analytics.Datasource;
        const previousOptions = oldForm ? source.readOptions(oldForm) : {};
        source.fillOptions(this.fields, {...previousOptions, ...options}, false);
        this.exitPicker();
    }

    removeTemplate(keepSettings) {
        if (!this.selected) return;
        if (!keepSettings) {
            const draft = this.draft;
            this.name.value = draft.name;
            this.subheader.value = draft.subheader;
            this.mode = draft.mode;
            this.source.value = this.source.dataset.typeId = draft.source;
            this.fields.replaceChildren();
            if (draft.form) this.fields.append(draft.form);
            this.layout = draft.layout;
            this.chart = draft.chart;
        }
        this.selected = this.draft = null;
        this.clearError();
        this.render();
        if (keepSettings) this.find('#wizardNewVisualPage [aria-pressed="true"]').focus();
    }

    render() {
        const picking = !!this.picker;
        this.find('.analyticsDialogTitle').textContent = picking ? t('analytics', 'Choose a template') : this.title;
        this.find('.wizardSteps').hidden = picking;
        this.steps.forEach((button, index) => {
            this.find('#' + button.getAttribute('aria-controls')).hidden = picking || this.step !== index;
            if (index === this.step) button.setAttribute('aria-current', 'step');
            else button.removeAttribute('aria-current');
            button.classList.toggle('done', index < this.step);
            button.querySelector('b').textContent = index < this.step ? '✓' : index + 1;
        });
        this.find('#wizardPicker').hidden = !picking;
        this.find('#wizardNewCancel').hidden = picking;
        this.find('#wizardPrevious').hidden = !picking && this.step === 0;
        this.find('#wizardNext').hidden = picking || this.step === 2;
        this.find('#wizardNewCreate').hidden = picking || this.step !== 2;
        this.find('#wizardApply').hidden = !picking;
        this.find('.wizardPreview').classList.toggle('collapsible', !picking && this.step < 2);
        if (picking) return;

        for (const [key, buttons] of Object.entries(this.choices)) {
            buttons.forEach(button => button.setAttribute('aria-pressed', String(button.value === this[key])));
        }
        const locked = !!this.selected;
        this.find('#wizardNewTemplateOwnReport').setAttribute('aria-pressed', String(!locked));
        this.browseButton.setAttribute('aria-pressed', String(locked));
        this.browseButton.querySelector('strong').textContent = this.selected?.name || t('analytics', 'Use a template');
        this.browseButton.querySelector('small').textContent = locked
            ? t('analytics', '{source} · Change template', {source: this.selected.provider})
            : t('analytics', 'Browse by data source');
        this.renderSource(locked);
        this.renderLayout(locked);
        this.preview();
    }

    renderSource(locked) {
        this.find('#wizardNewTypeModeRow').hidden = locked;
        this.find('#wizardLive').hidden = this.mode !== 'live';
        this.find('#wizardStored').hidden = this.mode !== 'stored';
        this.find('#wizardNewTypeDimensionRow').hidden = this.storage !== 'new';
        this.find('#wizardNewTypeDatasetRow').hidden = this.storage !== 'existing';
        this.find('#wizardNewTypeDatasourceRow').hidden = locked;
        this.find('#wizardLiveHint').hidden = locked;
        const notice = this.find('#wizardSelectedTemplate');
        notice.hidden = !locked;
        const source = this.find('.wizardSource');
        const browse = this.find('#wizardSourceTemplates');
        const count = this.templates.filter(item => item.source === this.source.value).length;
        browse.hidden = !count;
        if (count) {
            browse.textContent = t('analytics', 'Browse {source} templates ({count})', {
                source: this.source.selectedOptions[0].textContent, count,
            });
        }
        source.querySelector('.analyticsDatasourceIcon')?.remove();
        notice.querySelector('.analyticsDatasourceIcon')?.remove();
        if (this.source.value) (locked ? notice : source).prepend(OCA.Analytics.Datasource.createIcon(this.source.value));
        if (locked) {
            notice.querySelector('strong').textContent = this.selected.name;
            notice.querySelector('small').textContent = this.selected.provider;
        }
    }

    renderLayout(locked) {
        this.find('#wizardNewVisualSelectionArea').hidden = locked;
        this.find('#wizardNewVisualTemplateHint').hidden = !locked;
        this.find('#wizardChartTypes').hidden = this.layout === 'table';
        this.find('#wizardChartHint').textContent = this.layout !== 'table' && OCA.Analytics.Visualization.usesTimeAxis(this.chart)
            ? t('analytics', 'This chart needs dates on the horizontal axis.')
            : t('analytics', 'You can change the layout later.');
        if (locked) {
            const layout = this.find('#wizardNewVisualSelectionArea .wizardSegment [aria-pressed="true"]').textContent;
            this.find('#wizardNewVisualTemplateHint strong').textContent = this.layout === 'table' ? layout
                : layout + ' · ' + this.chartButton(this.chart).textContent.trim();
            this.find('#wizardNewVisualTemplateHint small').textContent = t('analytics', 'Set by the {name} template', {name: this.selected.name});
        }
    }

    // Only the explicit Data preview action in the provider form requests real data.
    preview() {
        const item = this.picker?.candidate;
        this.find('.wizardPreview').hidden = !!this.picker && !item;
        const report = item?.definition.report;
        const {chart, layout} = item ? this.templateLayout(item) : this;
        this.find('#wizardSheet h3').textContent = (item ? report.name || item.name : this.name.value.trim()) || this.title;
        const subheader = this.find('#wizardSheet small');
        subheader.textContent = (item ? report.subheader : this.subheader.value) || '';
        subheader.hidden = !subheader.textContent;
        const key = chart + ':' + layout;
        if (this.previewKey === key) return;
        this.previewKey = key;
        this.previewChart?.destroy();
        this.previewChart = null;
        const container = this.find('#wizardReportPreviewChart');
        const table = this.find('#wizardReportPreviewTable');
        container.hidden = layout === 'table';
        table.hidden = layout === 'chart';
        const month = new Intl.DateTimeFormat(document.documentElement.lang || undefined, {month: 'short'});
        const labels = Array.from({length: 9}, (_, index) => month.format(new Date(2026, index, 1)));
        const values = [[3200, 4980, 4120, 6480, 5820, 7850, 6910, 8340, 9560],
            [1750, 2360, 2090, 3640, 3210, 4620, 3980, 5130, 5640]];
        const body = table.tBodies[0];
        body.replaceChildren();
        const start = layout === 'table' ? 0 : 6;
        for (let i = start; i < labels.length; i++) {
            const row = body.insertRow();
            row.insertCell().textContent = labels[i];
            for (const series of values) row.insertCell().textContent = series[i].toLocaleString();
        }
        if (container.hidden) return;
        const visualization = OCA.Analytics.Visualization;
        const single = ['doughnut', 'funnel'].includes(chart);
        const header = [...table.rows[0].cells].map(cell => cell.textContent);
        const data = labels.map((label, index) => [
            visualization.usesTimeAxis(chart) ? new Date(2026, index, 1).getTime() : label,
            values[0][index], values[1][index],
        ]);
        const sample = {header, data: single ? data.slice(-3).reverse() : data, options: {chart}};
        const {config} = visualization.chartMappingPreview(sample, 'kpiModel', {
            category: 0, series: [], measures: single ? [1] : [1, 2],
        });
        config.options.events = [];
        config.options.plugins.legend.display = layout === 'chart';
        if (config.options.scales) config.options.scales.x.title.display = false;
        const canvas = container.querySelector('canvas');
        canvas.setAttribute('aria-label', this.chartButton(chart).textContent.trim());
        visualization.applyThemeToChartOptions(config.options, canvas);
        this.previewChart = new Chart(canvas, config);
    }

    payload() {
        const stored = this.mode === 'stored';
        const dataset = stored && this.storage === 'existing' ? Number(this.dataset.value) : 0;
        const flexible = dataset && OCA.Analytics.Flexible.isFlexible(OCA.Analytics.datasets.find(item => Number(item.id) === dataset));
        const report = this.selected?.definition.report;
        const options = stored ? {} : OCA.Analytics.Datasource.readOptions(this.fields);
        return {
            name: this.name.value, subheader: this.subheader.value, parent: this.find('#wizardNewGrouping').value,
            type: stored ? OCA.Analytics.TYPE_INTERNAL_DB : Number(this.source.value),
            dataset, link: JSON.stringify(options),
            visualization: report?.visualization || this.layout, chart: report?.chart || this.chart,
            dimension1: flexible ? '' : report?.dimension1 || this.find('#wizardNewDimension1').value,
            dimension2: flexible ? '' : report?.dimension2 || this.find('#wizardNewDimension2').value,
            value: flexible ? '' : report?.value || this.find('#wizardNewValue').value,
        };
    }

    async create() {
        const button = this.find('#wizardNewCreate');
        if (button.disabled || !this.go(2)) return;
        button.disabled = true;
        this.find('.wizardSteps').inert = true;
        this.find('#pageBody').inert = true;
        this.find('#wizardPrevious').disabled = true;
        try {
            const payload = this.payload();
            const data = await OCA.Analytics.Sidebar.Report.create(payload, this.selected?.definition);
            let dataset;
            if (data && payload.type === OCA.Analytics.TYPE_INTERNAL_DB && !payload.dataset) {
                dataset = await fetch(OC.generateUrl('apps/analytics/dataset/') + data.dataset, {
                    headers: OCA.Analytics.headers(),
                }).then(response => response.ok && response.json()).catch(() => null);
            }
            const active = this.dialog.isConnected;
            if (active) this.close();
            if (!data) return;
            if (dataset?.id) OCA.Analytics.Navigation.addNavigationItem({...dataset, item_type: 'dataset'}, false);
            data.item_type = 'report';
            OCA.Analytics.Navigation.addNavigationItem(data, active);
            if (active) document.querySelector('#navigationDatasets a[data-id="' + data.id + '"][data-item_type="report"]')?.click();
        } catch (error) {
            OCA.Analytics.Notification.notification('error', error.message);
        } finally {
            button.disabled = false;
            this.find('.wizardSteps').inert = false;
            this.find('#pageBody').inert = false;
            this.find('#wizardPrevious').disabled = false;
        }
    }
};
