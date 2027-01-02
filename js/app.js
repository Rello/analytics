/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2019-2024 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/** global: OCA */
/** global: OCP */
/** global: OC */
/** global: t */
/** global: table */
/** global: Chart */
/** global: cloner */
/** global: _ */

'use strict';

if (typeof window !== 'undefined') {
    window.__analyticsAppScriptLoaded = true;
}

document.addEventListener('DOMContentLoaded', function () {
    OCA.Analytics.initialDocumentTitle = document.title;
    OCA.Analytics.Visualization.hideElement('analytics-warning');
    OCA.Analytics.Visualization.showElement('analytics-intro');

    OCA.Analytics.translationAvailable = OCA.Analytics.Core.getInitialState('translationAvailable');
    OCA.Analytics.installedVersion = OCA.Analytics.Core.getInitialState('installedVersion');
    const versionElem = document.getElementById('analytics-version');
    if (versionElem) {
        versionElem.innerText = t('analytics', 'Version') + ': ' + OCA.Analytics.installedVersion;
    }

    OCA.Analytics.Core.init();
});

OCA = OCA || {};

OCA.Analytics = OCA.Analytics || {};
Object.assign(OCA.Analytics, {
    TYPE_GROUP: 0,
    TYPE_INTERNAL_FILE: 1,
    TYPE_INTERNAL_DB: 2,
    TYPE_GIT: 3,
    TYPE_EXTERNAL_FILE: 4,
    TYPE_EXTERNAL_REGEX: 5,
    TYPE_SPREADSHEET: 7,
    TYPE_SHARED: 99,
    SHARE_TYPE_USER: 0,
    SHARE_TYPE_GROUP: 1,
    SHARE_TYPE_LINK: 3,
    SHARE_TYPE_ROOM: 10,
    SHARE_PERMISSION_UPDATE: 2,

    PANORAMA_CONTENT_TYPE_REPORT: 0,
    PANORAMA_CONTENT_TYPE_TEXT: 1,
    PANORAMA_CONTENT_TYPE_PICTURE: 2,

    initialDocumentTitle: null,
    isReport: true,
    isDataset: false,
    isPanorama: false,

    chartObject: null,
    tableObject: [],
    datasources: [],
    datasets: [],
    reports: [],
    stories: [],
    handlers: {},

    currentReportData: {},
    currentPanorama: {},
    currentDataset: null,
    currentDatasetType: null,
    currentPage: 0,
    currentContentType: null,

    unsavedChanges: false,
    editMode: false,
    refreshTimer: null,
    currentXhrRequest: null,
    translationAvailable: false,
    installedVersion: '',
    isNewObject: false,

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

    /**
     * Return browser localStorage if available and accessible
     */
    getLocalStorage: function () {
        if (typeof window === 'undefined') {
            return null;
        }
        try {
            if (typeof window.localStorage === 'undefined') {
                return null;
            }
            return window.localStorage;
        } catch (e) {
            return null;
        }
    },

    registerHandler: function (context, type, handlerFunction) {
        if (!OCA.Analytics.handlers[context]) {
            OCA.Analytics.handlers[context] = {};
        }
        OCA.Analytics.handlers[context][type] = handlerFunction;
    },
});

OCA.Analytics.Core = OCA.Analytics.Core || {};
Object.assign(OCA.Analytics.Core = {
    /**
     * Initialize navigation and register UI handlers
     */
    init: function () {
        // Closing on focusout would move the next field between pointer down and click.
        document.addEventListener('click', OCA.Analytics.Variables.closeOutside, true);
        document.addEventListener('keyup', event => {
            if (event.key === 'Tab') OCA.Analytics.Variables.closeOutside(event);
        });
        // shared report?
        if (document.getElementById('sharingToken').value !== '') {
            document.getElementById('byAnalytics').classList.toggle('analyticsFullscreen');
            OCA.Analytics.Report.Backend.getData();
            return;
        }

        // URL semantic is analytics/*type*/id
        // match[1] = type
        // match[2] = id
        let regex = /\/analytics\/([a-zA-Z0-9]+)\/(\d+)/;
        let match = window.location.href.match(regex);

        if (match) {
            OCA.Analytics.Navigation.init(match);
        } else {
            OCA.Analytics.Navigation.init();
            // Dashboard has to be loaded from the navigation as it depends on the report index
        }

        OCA.Analytics.Report.reportOptionsEventlisteners();
        OCA.Analytics.Panorama.reportOptionsEventlisteners();
        OCA.Analytics.Overview.init();
        document.getElementById('fullscreenToggle').addEventListener('click', OCA.Analytics.Visualization.toggleFullscreen);
        document.getElementById('saveIcon').addEventListener('click', () => OCA.Analytics.Filter.handleSaveButton());

        document.getElementById('optionsMenuIcon').addEventListener('click', OCA.Analytics.Core.toggleOptionsMenu);
        document.getElementById('mobileNavigationToggle')?.addEventListener('click', OCA.Analytics.Navigation.toggleMobileNavigation);
        document.addEventListener('keydown', function (evt) {
            if (evt.key === 'Escape') {
                OCA.Analytics.Navigation.closeMobileNavigation();
            }
        });
        document.addEventListener('click', OCA.Analytics.Core.handleMenusDocumentClick);
    },

    toggleOptionsMenu: function () {
        if (OCA.Analytics.currentContentType === 'panorama') {
            document.getElementById('optionsMenuMainPanorama').style.removeProperty('display');
            document.getElementById('optionsMenuMainReport').style.setProperty('display', 'none', 'important');
        } else if (OCA.Analytics.currentContentType === 'report') {
            document.getElementById('optionsMenuMainPanorama').style.setProperty('display', 'none', 'important');
            document.getElementById('optionsMenuMainReport').style.removeProperty('display');
        }
        document.getElementById('optionsMenu').classList.toggle('open');
        OCA.Analytics.Report.closeReportSubmenus();
    },

    /**
     * Close open options, navigation menus, and app settings when clicking outside them.
     *
     * @param {MouseEvent} evt The document click event
     */
    handleMenusDocumentClick: function (evt) {
        const target = evt.target instanceof Element ? evt.target : evt.target?.parentElement;
        if (!target || target.closest('#optionsMenuIcon, .menuButton, #settingsButton')) {
            return;
        }

        document.querySelectorAll('#optionsMenu.open, .app-navigation-entry-menu.open').forEach(menu => {
            if (!menu.contains(target)) {
                menu.classList.remove('open');
            }
        });

        const appSettingsContent = document.getElementById('app-settings-content');
        if (appSettingsContent?.style.display !== 'none' && !target.closest('#app-settings')) {
            appSettingsContent.style.display = 'none';
        }
    },

    /**
     * Return unique values of a given column
     */
    getDistinctValues: function (array, index) {
        let unique = [];
        let distinct = [];
        if (array === undefined) {
            return distinct;
        }
        for (let i = 0; i < array.length; i++) {
            if (!unique[array[i][index]]) {
                distinct.push(array[i][index]);
                unique[array[i][index]] = 1;
            }
        }
        return distinct;
    },

    /**
     * Read a value from the initial state injected by PHP
     */
    getInitialState: function (key) {
        const app = 'analytics';
        const elem = document.querySelector('#initial-state-' + app + '-' + key);
        if (elem === null) {
            return false;
        }
        if (typeof elem.value !== 'string' || elem.value === '') {
            return false;
        }
        try {
            return JSON.parse(atob(elem.value));
        } catch (error) {
            console.warn('Failed to parse analytics initial state for key:', key, error);
            return false;
        }
    }
});

OCA.Analytics.Translation = OCA.Analytics.Translation || {};
Object.assign(OCA.Analytics.Translation = {
    /**
     * Translate a single text value and return the translated string
     */
    translateText: function (text, targetLanguage) {
        if (typeof text !== 'string' || text === '') {
            return Promise.resolve(text);
        }

        const requestUrl = OC.generateUrl('ocs/v2.php/translation/translate');
        return fetch(requestUrl, {
            method: 'POST',
            headers: OCA.Analytics.headers(),
            body: JSON.stringify({
                fromLanguage: null,
                text: text,
                toLanguage: targetLanguage
            })
        })
            .then(response => {
                if (!response.ok) {
                    if (response.status === 400) {
                        OCA.Analytics.Notification.notification('error', t('analytics', 'Translation error. Possibly wrong ISO code?'));
                        return Promise.reject('400 Error');
                    }
                    return Promise.reject(new Error('Translation request failed with status ' + response.status));
                }
                return response.text();
            })
            .then(OCA.Analytics.Translation.parseTranslationResponse);
    },

    /**
     * Extract translated text from the translation app XML response
     */
    parseTranslationResponse: function (data) {
        const parser = new DOMParser();
        const xmlDoc = parser.parseFromString(data, 'text/xml');
        const parserError = xmlDoc.querySelector('parsererror');
        if (parserError) {
            throw new Error('Malformed translation response');
        }

        const textNode = xmlDoc.getElementsByTagName('text')[0];
        if (!textNode || textNode.textContent === null) {
            throw new Error('Missing translation text');
        }

        return textNode.textContent;
    },

    /**
     * Send current report text to translation service
     */
    translate: function () {
        let targetLanguage = document.getElementById('translateLanguage').value;
        targetLanguage = targetLanguage === 'EN' ? 'EN-US' : targetLanguage;

        const reportData = OCA.Analytics.currentReportData;
        const reportOptions = reportData.options || {};
        const name = reportOptions.name || '';
        const subheader = reportOptions.subheader || '';
        const header = Array.isArray(reportData.header) ? reportData.header : [];
        const dimensions = reportData.dimensions && typeof reportData.dimensions === 'object' ? reportData.dimensions : {};

        Promise.all([
            OCA.Analytics.Translation.translateText(name, targetLanguage),
            OCA.Analytics.Translation.translateText(subheader, targetLanguage),
            Promise.all(header.map(item => OCA.Analytics.Translation.translateText(item, targetLanguage))),
            Promise.all(Object.entries(dimensions).map(([key, value]) => {
                return OCA.Analytics.Translation.translateText(value, targetLanguage)
                    .then(translatedValue => [key, translatedValue]);
            })),
        ])
            .then(([translatedName, translatedSubheader, translatedHeader, translatedDimensions]) => {
                if (!OCA.Analytics.currentReportData.options || typeof OCA.Analytics.currentReportData.options !== 'object') {
                    OCA.Analytics.currentReportData.options = {};
                }
                OCA.Analytics.currentReportData.options.name = translatedName;
                OCA.Analytics.currentReportData.options.subheader = translatedSubheader;
                OCA.Analytics.currentReportData.header = translatedHeader;
                OCA.Analytics.currentReportData.dimensions = Object.fromEntries(translatedDimensions);
                OCA.Analytics.Report.resetContentArea();
                OCA.Analytics.Report.buildReport();
            })
            .catch(error => {
                console.log('There has been a problem with your fetch operation: ', error);
            });

    },

    /**
     * Populate translation language selector
     */
    languages: function () {
        let translateLanguage = document.getElementById('translateLanguage');
        translateLanguage.innerHTML = '';

        let option = document.createElement('option');
        option.text = t('analytics', 'Choose language');
        option.value = '';
        translateLanguage.appendChild(option);

        const translationLanguages = OCA.Analytics.Core.getInitialState('translationLanguages');
        if (!Array.isArray(translationLanguages)) {
            return;
        }

        const set = new Set();
        for (const item of translationLanguages) {
            if (!set.has(item.from)) {
                set.add(item.from)
                let option = document.createElement('option');
                option.text = item.fromLabel;
                option.value = item.from;
                translateLanguage.appendChild(option);
            }
        }
    }
});

OCA.Analytics.Variables = {
    sequence: 0,
    current: ['%currentDate%', '%currentTime%', '%now%'],
    dates: ['%today%', '%yesterday%', '%last week%', '%last month%', '%current month%', '%current year%'],

    report(name, subheader, hasDataset) {
        const choices = () => hasDataset() ? [...this.current, '%lastUpdateDate%', '%lastUpdateTime%', '%owner%'] : this.current;
        const help = t('analytics', 'Text variables are replaced when the report runs.');
        this.attach(name, t('analytics', 'Insert a title variable'), choices, help);
        this.attach(subheader, t('analytics', 'Insert a subheader variable'), choices, help);
    },

    dataset(input) {
        this.attach(input, t('analytics', 'Insert a title variable'), this.current,
            t('analytics', 'Text variables are replaced in the dataset list.'));
    },

    dimension(input) {
        this.attach(input, t('analytics', 'Insert a dimension variable'), this.current,
            t('analytics', 'Text variables are replaced when the data is added.'));
    },

    threshold(input) {
        this.attach(input, t('analytics', 'Use a date variable'),
            ['%today%', '%next day%', '%next 2 days%', '%yesterday%', '%current week%', '%current month%'],
            t('analytics', 'Use a relative date as the threshold value (YYYY-MM-DD).'), true);
    },

    filter(input) {
        this.attach(input, t('analytics', 'Use a date variable'),
            [...this.dates, '%last2months%', '%current quarter%', '%last quarter%'],
            t('analytics', 'Dates use “greater than” unless you select “less than”. Quarters match the whole quarter.'), true);
    },

    file(input) {
        this.attach(input, t('analytics', 'Insert a file name variable'),
            this.dates.map(date => date + '(Y-m-d)'),
            t('analytics', 'Edit the path here and insert a date in the file name. The date is resolved when the file is read.'));
    },

    closeOutside(event) {
        for (const toggle of document.querySelectorAll('.analyticsVariableToggle[aria-expanded="true"]')) {
            if (!toggle.closest('.analyticsVariableField').contains(event.target)) {
                toggle.setAttribute('aria-expanded', 'false');
                document.getElementById(toggle.getAttribute('aria-controls')).hidden = true;
            }
        }
    },

    // Headers, dimensions and paths support embedded text. Date comparisons
    // and custom CSV columns are parsed as a single expression.
    attach(input, label, choices, help, wholeValue = false) {
        const field = document.getElementById('templateVariableField').content.firstElementChild.cloneNode(true);
        const toggle = field.querySelector('button');
        const panel = field.querySelector('.analyticsVariables');
        panel.id = 'analyticsVariables-' + ++this.sequence;
        toggle.setAttribute('aria-controls', panel.id);
        toggle.setAttribute('aria-label', label);
        toggle.title = label;
        panel.querySelector('small').textContent = help;
        const focused = document.activeElement === input;
        input.replaceWith(field);
        toggle.before(input);
        if (focused) input.focus({preventScroll: true});

        const show = open => {
            if (open) {
                panel.querySelectorAll('button').forEach(button => button.remove());
                for (const token of typeof choices === 'function' ? choices() : choices) {
                    const button = document.createElement('button');
                    button.type = 'button';
                    button.textContent = token;
                    if (token === '%now%') {
                        button.title = t('analytics', 'Unix timestamp');
                    }
                    panel.append(button);
                }
            }
            panel.hidden = !open;
            toggle.setAttribute('aria-expanded', String(open));
        };
        toggle.addEventListener('click', () => {
            show(panel.hidden);
            if (!panel.hidden && input.dataset.type === 'filePicker') input.focus();
        });
        field.addEventListener('keydown', event => {
            if (event.key === 'Enter' && event.target === input) show(false);
            if (event.key === 'Escape' && !panel.hidden) {
                event.preventDefault();
                event.stopPropagation();
                show(false);
                toggle.focus();
            }
        });
        panel.addEventListener('click', event => {
            if (!event.target.matches('button')) return;
            if (wholeValue) input.value = event.target.textContent;
            else input.setRangeText(event.target.textContent, input.selectionStart, input.selectionEnd, 'end');
            show(false);
            input.focus();
            input.dispatchEvent(new Event('input', {bubbles: true}));
            input.dispatchEvent(new Event('change', {bubbles: true}));
        });
    },
};

OCA.Analytics.Datasource = OCA.Analytics.Datasource || {};
Object.assign(OCA.Analytics.Datasource, {
    registeredDatasourceLoading: false,
    metadataCache: new Map(),
    metadataRequests: new Map(),
    dropdownRequest: 0,

    /**
     * Cache metadata only for this page lifetime. Each caller receives its own copy.
     */
    loadMetadata: async function (requestUrl) {
        const cached = this.metadataCache.get(requestUrl);
        if (cached && performance.now() - cached.loadedAt < 60000) {
            return structuredClone(cached.data);
        }
        let request = this.metadataRequests.get(requestUrl);
        if (!request) {
            request = (async () => {
                const response = await fetch(requestUrl, {
                    method: 'GET',
                    headers: OCA.Analytics.headers(),
                    cache: 'no-store'
                });
                if (!response.ok) throw new Error('Could not load datasource metadata');
                const data = await response.json();
                if (!data || !data.datasources || !data.options || !data.reportTemplates) {
                    throw new Error('Invalid datasource metadata');
                }
                this.metadataCache.set(requestUrl, {data, loadedAt: performance.now()});
                return data;
            })();
            this.metadataRequests.set(requestUrl, request);
        }
        try {
            return structuredClone(await request);
        } finally {
            if (this.metadataRequests.get(requestUrl) === request) {
                this.metadataRequests.delete(requestUrl);
            }
        }
    },

    /**
     * Load data source list and fill dropdown element
     */
    buildDropdown: async function (target, filter) {
        const requestId = ++this.dropdownRequest;
        const select = document.getElementById(target);
        const isCurrent = () => this.dropdownRequest === requestId
            && document.getElementById(target) === select;
        this.registeredDatasourceLoading = !filter;
        let optionsInit = document.createDocumentFragment();
        let optionInit = document.createElement('option');
        optionInit.value = '';
        optionInit.innerText = t('analytics', 'Loading');
        optionsInit.appendChild(optionInit);
        document.getElementById(target).innerHTML = '';
        document.getElementById(target).appendChild(optionsInit);

        let filterDatasource = '';
        if (filter) {
            filterDatasource = '/' + filter;
        }
        // need to offer an await here, because the data source options are important for subsequent functions in the sidebar
        let requestUrl = OC.generateUrl('apps/analytics/datasource' + filterDatasource);
        if (!filter) {
            requestUrl = OC.generateUrl('apps/analytics/datasource/own');
        }
        const data = await this.loadMetadata(requestUrl);
        if (!isCurrent()) return false;

        OCA.Analytics.datasources = data;
        OCA.Analytics.Datasource.fillDropdown(target, data, !filter);
        if (!filter) {
            OCA.Analytics.Datasource.loadRegisteredDatasources(target, isCurrent);
        }
        return true;
    },

    /**
     * Fill dropdown element with data source entries
     */
    fillDropdown: function (target, data, addLoadingMore) {
        // The wizard or sidebar can close while registered data sources are loading.
        const select = document.getElementById(target);
        if (!select) return;
        let options = document.createDocumentFragment();
        let option = document.createElement('option');
        option.value = '';
        option.innerText = t('analytics', 'Please select');
        options.appendChild(option);

        let sortedOptions = OCA.Analytics.Datasource.sortOptions(data['datasources']);
        sortedOptions.forEach((entry) => {
            let value = entry[1];
            option = document.createElement('option');
            option.value = entry[0];
            option.innerText = value;
            options.appendChild(option);
        });
        if (addLoadingMore) {
            option = document.createElement('option');
            option.value = '';
            option.disabled = true;
            option.dataset.loadingMore = 'true';
            option.innerText = t('analytics', 'Loading more...');
            options.appendChild(option);
        }
        select.innerHTML = '';
        select.appendChild(options);
        if (select.dataset.typeId) {
            // in case the value was set in the sidebar before the dropdown was ready
            select.value = select.dataset.typeId;
        }
    },

    /**
     * Load registered data sources after the internal data sources are already available
     */
    loadRegisteredDatasources: async function (target, isCurrent = () => true) {
        let data = null;
        try {
            data = await this.loadMetadata(OC.generateUrl('apps/analytics/datasource/registered'));
            if (!isCurrent()) return;
        } catch (error) {
            if (!isCurrent()) return;
            console.error('Could not load registered data sources', error);
            OCA.Analytics.Datasource.registeredDatasourceLoading = false;
            OCA.Analytics.Datasource.fillDropdown(target, OCA.Analytics.datasources, false);
            document.dispatchEvent(new CustomEvent('analytics:registeredDatasourcesLoaded'));
            return;
        }

        const catalogue = OCA.Analytics.datasources;
        for (const key of ['datasources', 'options', 'reportTemplates', 'icons']) {
            catalogue[key] = Object.assign({}, catalogue[key], data[key]);
        }
        OCA.Analytics.Datasource.registeredDatasourceLoading = false;
        OCA.Analytics.Datasource.fillDropdown(target, OCA.Analytics.datasources, false);
        document.dispatchEvent(new CustomEvent('analytics:registeredDatasourcesLoaded'));
    },

    /**
     * Sort object keys alphabetically by value
     */
    sortOptions: function (obj) {
        let sortable = [];
        for (let key in obj)
            if (obj.hasOwnProperty(key))
                sortable.push([key, obj[key]]);
        sortable.sort(function (a, b) {
            let x = a[1].toLowerCase(),
                y = b[1].toLowerCase();
            return x < y ? -1 : x > y ? 1 : 0;
        });
        return sortable;
    },

    /**
     * Generate configuration form for the selected data source
     */
    buildDatasourceRelatedForm: function (datasource, showPreview = false, {stacked = false, sectionContainer} = {}) {
        let template = OCA.Analytics.datasources.options[datasource];
        let form = document.createElement('div');
        let container = form;
        let insideSection = false;
        form.id = 'dataSourceOptions';

        if (typeof (template) === 'undefined') {
            if (OCA.Analytics.Datasource.registeredDatasourceLoading) {
                OCA.Analytics.Notification.notification('error', t('analytics', 'Datasources still loading. Retry'));
            } else {
                OCA.Analytics.Notification.notification('error', t('analytics', 'Data source not available anymore'));
            }
            return form;
        }

        for (let templateOption of template) {
            // loop all options of the data source template and create the input form

            // if it is a section, we don´t need the usual labels
            if (templateOption.type === 'section') {
                if (stacked && sectionContainer) {
                    container = sectionContainer(templateOption);
                    continue;
                }
                if (stacked) {
                    container = document.createElement('details');
                    const summary = document.createElement('summary');
                    summary.textContent = templateOption.name;
                    container.append(summary);
                    form.append(container);
                    continue;
                }
                let tableRow = OCA.Analytics.Datasource.buildOptionsSection(templateOption);
                form.appendChild(tableRow);
                insideSection = true;
                continue;
            }

            // create the label column
            let tableRow = document.createElement('div');
            if (!stacked) tableRow.style.display = insideSection ? 'none' : 'table-row';
            const label = document.createElement('label');
            label.htmlFor = templateOption.id;
            label.style.display = 'table-cell';
            label.style.width = '100%';
            label.innerText = templateOption.name;
            // create the info icon column
            let infoColumn = document.createElement('div');
            infoColumn.style.display = 'table-cell';
            infoColumn.style.minWidth = '20px';

            //create the input fields
            let input = OCA.Analytics.Datasource.buildOptionsInput(templateOption);
            input.style.display = 'table-cell';
            if (templateOption.type) {
                if (['valueList', 'tf', 'sheetPicker'].includes(templateOption.type)) {
                    input = OCA.Analytics.Datasource.buildOptionsSelect(templateOption);
                    if (templateOption.type === 'sheetPicker') {
                        input.addEventListener('focus', () => OCA.Analytics.Datasource.loadSheetOptions(input));
                        form.querySelector('#link').addEventListener('change', () => OCA.Analytics.Datasource.loadSheetOptions(input));
                    }
                } else if (templateOption.type === 'filePicker') {
                    input.addEventListener('click', () => {
                        // Allow caret placement while editing a variable in the path.
                        if (!input.parentElement.querySelector('.analyticsVariableToggle[aria-expanded="true"]')) {
                            OCA.Analytics.Datasource.handleFilepicker(input, Number(datasource));
                        }
                    });
                } else if (templateOption.type === 'columnPicker') {
                    input.addEventListener('click', () => OCA.Analytics.Datasource.handleColumnPicker(form, Number(datasource), input));
                }
            }
            if (templateOption.id === 'path' && [6, 8].includes(Number(datasource))) {
                const picker = document.importNode(document.getElementById('templateJsonPickerButton').content, true);
                picker.querySelector('button').addEventListener('click', () => OCA.Analytics.JsonPicker.open(form, datasource, input));
                infoColumn.appendChild(picker);
            }
            container.appendChild(tableRow);
            tableRow.appendChild(label);
            tableRow.appendChild(input);
            tableRow.appendChild(infoColumn);
            if (templateOption.allowTextVariables === true) OCA.Analytics.Variables.file(input);
        }
        if (showPreview) {
            const preview = document.importNode(document.getElementById('templateDatasourcePreviewButton').content, true);
            preview.querySelector('button').addEventListener('click', () => OCA.Analytics.Datasource.preview(form, datasource));
            form.appendChild(preview);
        }
        return form;
    },

    readOptions(container, excludedTypes = []) {
        const options = {};
        for (const field of container.querySelectorAll('input[id], select[id], textarea[id]')) {
            if (field.id && !excludedTypes.includes(field.dataset.type)) options[field.id] = field.value;
        }
        return options;
    },

    fillOptions(container, options, escaped = true) {
        for (const field of container.querySelectorAll('input[id], select[id], textarea[id]')) {
            if (!Object.hasOwn(options, field.id)) continue;
            const raw = String(options[field.id] ?? '');
            const value = escaped ? OCA.Analytics.Visualization.unescapeHtml(raw) : raw;
            if (field.dataset.type === 'sheetPicker' && value) field.add(new Option(value, value));
            field.value = value;
            if (field.type === 'checkbox') field.checked = true;
        }
        const sheet = container.querySelector('[data-type="sheetPicker"]');
        if (sheet) this.loadSheetOptions(sheet);
    },

    /**
     * Preview the current datasource settings without saving the report.
     */
    preview: async function (form, datasource) {
        const options = this.readOptions(form);
        const controller = new AbortController();
        const dialog = OCA.Analytics.Notification.htmlDialogInitiate(
            t('analytics', 'Data preview'), null, {closeOnly: true}
        );
        dialog._analyticsDialogCleanup = () => controller.abort();
        try {
            const response = await fetch(OC.generateUrl('apps/analytics/data'), {
                method: 'POST',
                headers: OCA.Analytics.headers(),
                signal: controller.signal,
                body: JSON.stringify({type: Number(datasource), options: JSON.stringify(options), limit: 20})
            });
            if (!response.ok) {
                const failure = response.status === 400 ? await response.json().catch(() => null) : null;
                throw new Error(failure?.error || t('analytics', 'The preview request failed.'));
            }
            const data = await response.json();
            if (document.getElementById('analyticsDialogContainer') !== dialog) return;
            const content = OCA.Analytics.Datasource.renderPreview(data);
            OCA.Analytics.Notification.htmlDialogUpdate(content, t('analytics', 'Preview of the first 20 rows.'));
        } catch (error) {
            if (error.name === 'AbortError' || document.getElementById('analyticsDialogContainer') !== dialog) return;
            const content = document.createElement('p');
            content.setAttribute('role', 'alert');
            content.textContent = error.message || t('analytics', 'The preview could not be prepared.');
            OCA.Analytics.Notification.htmlDialogUpdate(content, '');
        }
    },

    /**
     * Show tabular source data while retaining the response for troubleshooting.
     */
    renderPreview: function (data) {
        const content = document.importNode(document.getElementById('templateDatasourcePreview').content, true);
        const tableContainer = content.querySelector('[data-role="table"]');
        const status = content.querySelector('[data-role="status"]');
        const raw = content.querySelector('details');
        content.querySelector('#simulationData').textContent = JSON.stringify(data, null, 2);
        const failed = data.error && String(data.error) !== '0';
        const rows = Array.isArray(data.data) ? data.data : [];
        if (failed) {
            status.setAttribute('role', 'alert');
            status.textContent = String(data.error);
            raw.open = true;
        } else if (data.data !== undefined && data.data !== null && !Array.isArray(data.data)) {
            status.textContent = typeof data.data === 'string' ? data.data : JSON.stringify(data.data);
            raw.open = true;
        } else if (!rows.length) {
            status.textContent = t('analytics', 'No sample rows available.');
        } else if (!rows.every(Array.isArray)) {
            raw.open = true;
        } else {
            const headers = Array.isArray(data.header) ? data.header : [];
            const width = rows.reduce((width, row) => Math.max(width, row.length), headers.length);
            const table = document.createElement('table');
            const heading = table.createTHead().insertRow();
            for (let i = 0; i < width; i++) {
                const cell = document.createElement('th');
                cell.scope = 'col';
                // TRANSLATORS: Fallback heading for a source column without a name.
                cell.textContent = headers[i] ?? t('analytics', 'Column {number}', {number: i + 1});
                heading.appendChild(cell);
            }
            const body = table.createTBody();
            for (const row of rows) {
                const tr = body.insertRow();
                for (let i = 0; i < width; i++) {
                    const value = row[i];
                    tr.insertCell().textContent = value === undefined ? ''
                        : typeof value === 'string' ? value : JSON.stringify(value);
                }
            }
            tableContainer.appendChild(table);
        }
        return content;
    },

    /**
     * Fill the sheet dropdown from the selected workbook.
     */
    loadSheetOptions: async function (input) {
        const link = input.closest('#dataSourceOptions').querySelector('#link');
        const path = link.value.trim();
        if (path === input.dataset.loadedSheetPath) return;
        input._sheetRequest?.abort();
        input.dataset.loadedSheetPath = path;

        // A save during refresh must still submit the selected sheet, never the active sheet by default.
        const selected = input.value;
        input.replaceChildren(new Option(t('analytics', 'Please select'), ''));
        if (selected) input.add(new Option(selected, selected, false, true));
        if (!path) return;

        const controller = new AbortController();
        input._sheetRequest = controller;
        try {
            const url = OC.generateUrl('apps/analytics/datasource/spreadsheet/sheets')
                + '?' + new URLSearchParams({link: path});
            const response = await fetch(url, {headers: OCA.Analytics.headers(), signal: controller.signal});
            if (!response.ok) throw new Error('Could not list spreadsheet sheets');
            const {sheets} = await response.json();
            if (controller.signal.aborted) return;
            if (link.value.trim() !== path || !Array.isArray(sheets)) {
                delete input.dataset.loadedSheetPath;
                return;
            }
            const current = input.value;
            input.options.length = 1;
            for (const name of sheets) input.add(new Option(name, name));
            if (current && !sheets.includes(current)) {
                input.add(new Option(t('analytics', '{sheet} (unavailable)', {sheet: current}), current));
            }
            input.value = current;
        } catch (error) {
            if (!controller.signal.aborted) delete input.dataset.loadedSheetPath;
        }
    },

    /**
     * Create input element based on template definition
     */
    buildOptionsInput: function (templateOption) {
        let type = templateOption.type && templateOption.type === 'longtext' ? 'textarea' : 'input';
        let input = document.createElement(type);
        input.style.display = 'inline-flex';
        input.classList.add('sidebarInput');
        input.placeholder = templateOption.placeholder;
        input.id = templateOption.id;
        input.dataset.type = templateOption.type;
        if (templateOption.type && templateOption.type === 'number') {
            input.type = 'number';
            input.min = '1';
        }
        if (templateOption.type) {
            input.autocomplete = 'off';
        }
        return input;
    },

    /**
     * Create collapsible section header
     */
    buildOptionsSection: function (templateOption) {
        let tableRow = document.createElement('div');
        tableRow.classList.add('sidebarHeaderClosed');
        let label = document.createElement('a');
        label.style.display = 'table-cell';
        label.style.width = '100%';
        label.innerText = templateOption.name;
        label.id = 'optionSectionHeader';
        label.addEventListener('click', OCA.Analytics.Datasource.showHiddenOptions);
        tableRow.appendChild(label);
        return tableRow;
    },

    /**
     * Create checkbox with editable label indicator
     */
    buildOptionsCheckboxIndicator: function (templateOption) {
        let input = document.createElement('input');
        input.type = 'checkbox'
        input.disabled = true;
        input.style.display = 'inline-flex';
        //input.classList.add('sidebarInput');
        input.id = templateOption.id;
        input.dataset.type = templateOption.type;

        let edit = document.createElement('span');
        edit.style.display = 'inline-flex';
        edit.classList.add('icon', 'icon-rename');
        edit.style.minHeight = '36px';

        let div = document.createElement('div');
        div.style.display = 'table-cell';
        div.appendChild(input);
        div.appendChild(edit);
        return div;
    },

    /**
     * Create select box from placeholder string
     */
    buildOptionsSelect: function (templateOption) {
        let input = document.createElement('select');
        input.style.display = 'inline-flex';
        input.classList.add('sidebarInput');
        input.id = templateOption.id;
        input.dataset.type = templateOption.type;

        if (OCA.Analytics.Datasource.buildNestedTableSelect(input, templateOption)) {
            return input;
        }

        if (templateOption.type === 'sheetPicker') {
            let option = document.createElement('option');
            option.value = '';
            option.innerText = t('analytics', 'Please select');
            input.appendChild(option);
            return input;
        }

        for (const entry of OCA.Analytics.Datasource.valueListEntries(templateOption.placeholder)) {
            const separator = entry.indexOf('-');
            const option = document.createElement('option');
            option.value = separator === -1 ? entry : entry.slice(0, separator);
            option.innerText = separator === -1 ? entry : entry.slice(separator + 1);
            input.appendChild(option);
        }
        return input;
    },

    valueListEntries: function (entries) {
        if (/^\d+(?::\d+)?-/.test(entries)) {
            // Numeric values can have labels containing slashes.
            return entries.replace(/\/+$/, '').split(/\/(?=\d+(?::\d+)?-)/);
        }
        return entries.split('/');
    },

    /**
     * Group a flattened Tables data source list by its table and view IDs
     */
    buildNestedTableSelect: function (input, templateOption) {
        if (templateOption.id !== 'tableId' || typeof templateOption.placeholder !== 'string') {
            return false;
        }

        const rawOptions = OCA.Analytics.Datasource.valueListEntries(templateOption.placeholder);
        const parsedOptions = [];
        let hasView = false;

        for (const rawOption of rawOptions) {
            const separator = rawOption.indexOf('-');
            if (separator <= 0) {
                continue;
            }

            const value = rawOption.substring(0, separator);
            const label = rawOption.substring(separator + 1);
            const viewMatch = value.match(/^(\d+):(\d+)$/);
            const tableMatch = value.match(/^\d+$/);
            if (!tableMatch && !viewMatch) {
                continue;
            }

            parsedOptions.push({
                value: value,
                label: label,
                tableId: viewMatch ? viewMatch[1] : value,
                viewId: viewMatch ? viewMatch[2] : null,
            });
            hasView = hasView || viewMatch !== null;
        }

        if (!hasView) {
            return false;
        }

        const tables = new Map();
        for (const option of parsedOptions) {
            if (option.viewId === null) {
                tables.set(option.tableId, {
                    label: option.label,
                    value: option.value,
                    views: [],
                });
            }
        }

        const sharedViews = new Map();
        for (const option of parsedOptions) {
            if (option.viewId === null) {
                continue;
            }
            if (tables.has(option.tableId)) {
                tables.get(option.tableId).views.push(option);
            } else {
                if (!sharedViews.has(option.tableId)) {
                    sharedViews.set(option.tableId, []);
                }
                sharedViews.get(option.tableId).push(option);
            }
        }

        for (const table of tables.values()) {
            const group = document.createElement('optgroup');
            group.label = table.label;
            const displayOption = OCA.Analytics.Datasource.appendSelectOption(group, table.value, table.label);
            displayOption.hidden = true;
            displayOption.dataset.tableDisplayOption = 'true';
            const menuOption = OCA.Analytics.Datasource.appendSelectOption(
                group,
                table.value,
                t('analytics', 'Entire table')
            );
            menuOption.dataset.tableMenuOption = 'true';
            OCA.Analytics.Datasource.appendTableViews(group, table.views);
            input.appendChild(group);
        }

        for (const [tableId, views] of sharedViews) {
            const group = document.createElement('optgroup');
            group.label = t('analytics', 'Shared views') + ' #' + tableId;
            OCA.Analytics.Datasource.appendTableViews(group, views);
            input.appendChild(group);
        }

        OCA.Analytics.Datasource.configureTableSelectDisplayOptions(input);
        OCA.Analytics.Datasource.configureTablePicker(input);
        return true;
    },

    /**
     * Keep the select value contract while browsing large lists in the shared tree dialog.
     */
    configureTablePicker: function (input) {
        input.setAttribute('role', 'button');
        input.setAttribute('aria-haspopup', 'dialog');
        const open = () => {
            if (input.disabled) return;
            const content = document.importNode(document.getElementById('templateTablePicker').content, true);
            const tree = content.querySelector('[data-role="tree"]');
            let selected = input.value;
            OCA.Analytics.Notification.htmlDialogInitiate(t('analytics', 'Select table or view'), () => {
                input.value = selected;
                input.dispatchEvent(new Event('input', {bubbles: true}));
                input.dispatchEvent(new Event('change', {bubbles: true}));
                OCA.Analytics.Notification.dialogClose();
            });
            for (const group of input.querySelectorAll('optgroup')) {
                const section = document.createElement('details');
                const summary = document.createElement('summary');
                summary.textContent = group.label;
                section.appendChild(summary);
                for (const option of group.querySelectorAll('option')) {
                    if (option.dataset.tableDisplayOption === 'true') continue;
                    const row = document.createElement('label');
                    row.className = 'jsonPickerValue';
                    const radio = document.createElement('input');
                    radio.type = 'radio';
                    radio.name = 'analyticsTableSelection';
                    radio.value = option.value;
                    radio.checked = option.value === selected;
                    radio.addEventListener('change', () => { selected = radio.value; });
                    const text = document.createElement('span');
                    text.textContent = option.textContent;
                    row.append(radio, text);
                    section.appendChild(row);
                }
                tree.appendChild(section);
            }
            OCA.Analytics.Notification.htmlDialogUpdate(content, '');
        };
        input.addEventListener('pointerdown', event => {
            event.preventDefault();
            input.focus();
        });
        input.addEventListener('click', event => {
            event.preventDefault();
            open();
        });
        input.addEventListener('keydown', event => {
            if (['Tab', 'Escape', 'Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return;
            event.preventDefault();
            if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(event.key)) open();
        });
    },

    /**
     * Switch a selected "Entire table" menu entry to its hidden table-name display option
     */
    configureTableSelectDisplayOptions: function (input) {
        input.addEventListener('change', function () {
            const selectedOption = input.options[input.selectedIndex];
            if (!selectedOption || selectedOption.dataset.tableMenuOption !== 'true') {
                return;
            }

            for (const option of input.options) {
                if (option.dataset.tableDisplayOption === 'true' && option.value === selectedOption.value) {
                    option.selected = true;
                    return;
                }
            }
        });
    },

    /**
     * Append table views and disambiguate duplicate names within one table
     */
    appendTableViews: function (target, views) {
        const labelCounts = new Map();
        for (const view of views) {
            labelCounts.set(view.label, (labelCounts.get(view.label) || 0) + 1);
        }

        for (const view of views) {
            const label = labelCounts.get(view.label) > 1
                ? view.label + ' (#' + view.viewId + ')'
                : view.label;
            OCA.Analytics.Datasource.appendSelectOption(target, view.value, label);
        }
    },

    /**
     * Append one option to a select or option group
     */
    appendSelectOption: function (target, value, label) {
        const option = document.createElement('option');
        option.value = value;
        option.innerText = label;
        target.appendChild(option);
        return option;
    },

    /**
     * Reveal additional options in the sidebar
     */
    showHiddenOptions: function () {
        const dataSourceOptionsDiv = document.getElementById("dataSourceOptions");
        const divElements = dataSourceOptionsDiv.children;

        for (let i = 0; i < divElements.length; i++) {
            if (divElements[i].tagName.toLowerCase() === "div") {
                divElements[i].style.display = "table-row";
            }
        }
        document.getElementById('optionSectionHeader').parentElement.remove();
    },

    /**
     * Request data preview and show column picker dialog
     */
    handleColumnPicker: async function (form, source, input) {
        const controller = new AbortController();
        const dialog = OCA.Analytics.Notification.htmlDialogInitiate(
            t('analytics', 'Column Picker'),
            () => this.processColumnPickerDialog(dialog, input)
        );
        dialog._analyticsDialogCleanup = () => controller.abort();
        const apply = dialog.querySelector('#analyticsDialogBtnGo');
        apply.disabled = true;
        const options = this.readOptions(form, ['columnPicker']);
        try {
            const response = await fetch(OC.generateUrl('apps/analytics/data'), {
                method: 'POST',
                headers: OCA.Analytics.headers(),
                signal: controller.signal,
                body: JSON.stringify({type: source, options: JSON.stringify(options)})
            });
            const data = await response.json();
            if (controller.signal.aborted) return;
            if (!response.ok || (data.error && String(data.error) !== '0')) {
                OCA.Analytics.Notification.notification('error', data.error || t('analytics', 'Parameter missing'));
                OCA.Analytics.Notification.dialogClose();
                return;
            }
            if (!Array.isArray(data.header) || !data.header.length) throw new Error('Missing columns');
            this.createColumnPickerContent(data, source, input.value);
            apply.disabled = false;
        } catch (error) {
            if (controller.signal.aborted) return;
            OCA.Analytics.Notification.notification('error', t('analytics', 'Parameter missing'));
            OCA.Analytics.Notification.dialogClose();
        }
    },

    /**
     * Render the column picker list from provided data
     */
    createColumnPickerContent: function (data, source, selection) {
        const previewRow = Array.isArray(data.data) && Array.isArray(data.data[0])
            ? data.data[0]
            : [];

        // Headers are available even when the data source has no rows.
        const items = data.header.map((name, index) => {
            return {
                id: index + 1,
                name: name,
                text: previewRow[index] ?? '',
                checked: true
            };
        });

        const selectionTokens = selection
            .split(',')
            .map(str => str.trim())
            .filter(str => str !== '');
        const selectedColumnIds = selectionTokens
            .filter(str => /^\d+$/.test(str))
            .map(str => parseInt(str, 10));
        const renderedColumnIds = [];

        // sort the items and put selected ones in front
        items.sort((a, b) => {
            const indexA = selectedColumnIds.indexOf(a.id);
            const indexB = selectedColumnIds.indexOf(b.id);
            if (indexA < 0) return indexB >= 0 ? 1 : 0;
            if (indexB < 0) return -1;
            return indexA - indexB;
        });

        // selected ones should get the checkbox true
        items.forEach((item) => {
            item.checked = selectedColumnIds.includes(item.id);
        });

        // create the list element
        const list = document.createElement("ul");
        list.id = 'sortable-list';
        list.style.display = 'inline-block';
        list.style.listStyle = 'none';
        list.style.margin = '0';
        list.style.padding = '0';
        list.style.width = "400px"
        selectionTokens.forEach((token) => {
            if (/^\d+$/.test(token)) {
                const columnId = parseInt(token, 10);
                const item = items.find(item => item.id === columnId);
                if (item !== undefined && !renderedColumnIds.includes(columnId)) {
                    list.appendChild(this.buildColumnPickerRow(item, source));
                    renderedColumnIds.push(columnId);
                }
            } else {
                list.appendChild(this.buildColumnPickerRow({
                    id: 'fixedColumn',
                    name: t('analytics', 'Custom Column'),
                    text: token,
                    checked: true,
                    customColumn: true
                }, source));
            }
        });
        items.forEach((item) => {
            if (!renderedColumnIds.includes(item.id)) {
                list.appendChild(this.buildColumnPickerRow(item, source));
            }
        });

        // create the button below to add a custom column
        const button = document.createElement('div');
        button.innerText = t('analytics', 'Add custom column');
        button.style.backgroundPosition = '5px center';
        button.style.paddingLeft = '25px';
        button.classList.add('icon-add', 'sidebarPointer');
        button.id = 'addColumnButton';
        button.addEventListener('click', () => this.addFixedColumn(list, source));

        const content = document.createDocumentFragment();
        content.appendChild(list);
        content.appendChild(document.createElement('br'));
        content.appendChild(document.createElement('br'));
        content.appendChild(button);

        OCA.Analytics.Notification.htmlDialogUpdate(
            content,
            // TRANSLATORS: {linkstart} and {linkend} wrap the documentation link. Preserve the text-variable syntax and any <br> tags in this guidance.
            t('analytics', 'Select the required columns.<br>Rearrange the sequence with drag & drop.<br>Remove all selections to reset.<br>Add custom columns including text variables for dates. See the {linkstart}Wiki{linkend}.')
                .replace('{linkstart}', '<a href="https://github.com/Rello/analytics/wiki/Filter,-chart-options-&-drilldown#text-variables" target="_blank">')
                .replace('{linkend}', '</a>')
        );
    },

    /**
     * Append a new custom column to the picker
     */
    addFixedColumn: function (sortableList, source) {
        const item = {
            id: 'fixedColumn',
            name: t('analytics', 'Custom Column'),
            text: 'new',
            checked: true,
            customColumn: true
        }
        sortableList.appendChild(this.buildColumnPickerRow(item, source));
    },

    /**
     * Build a draggable list row for the column picker
     */
    buildColumnPickerRow: function (item, source) {
        const li = document.createElement("li");
        li.style.display = 'flex';
        li.style.alignItems = 'center';
        li.style.margin = '5px';
        li.style.backgroundColor = item.customColumn === true ? 'var(--color-warning-hover)' : 'var(--color-background-hover)';
        li.draggable = true;
        li.addEventListener("dragstart", OCA.Analytics.Notification.handleDragStart);
        li.addEventListener("dragover", OCA.Analytics.Notification.handleDragOver);
        li.addEventListener("drop", OCA.Analytics.Notification.handleDrop);

        const gripLines = document.createElement('div')
        gripLines.classList.add('icon-analytics-gripLines', 'sidebarPointer');

        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.id = item.id;
        checkbox.checked = item.checked;

        const span = document.createElement("span");
        span.textContent = item.name;
        span.style.marginLeft = '10px';
        li.append(gripLines, checkbox, span);
        if (item.customColumn) {
            const input = document.createElement('input');
            input.type = 'text';
            input.value = item.text;
            input.setAttribute('aria-label', item.name);
            li.append(input);
            if ([OCA.Analytics.TYPE_INTERNAL_FILE, OCA.Analytics.TYPE_EXTERNAL_FILE].includes(source)) {
                OCA.Analytics.Variables.attach(input, t('analytics', 'Use a date variable'), OCA.Analytics.Variables.dates,
                    t('analytics', 'Use a relative date as the column value.'), true);
            }
        } else {
            const preview = document.createElement('span');
            preview.textContent = item.text;
            preview.style.marginLeft = '10px';
            preview.style.color = 'var(--color-text-maxcontrast)';
            li.append(preview);
        }
        return li;
    },

    /**
     * Collect chosen columns from the picker dialog
     */
    processColumnPickerDialog: function (dialog, input) {
        //get the list and sequence of the selected items
        const checkboxList = dialog.querySelectorAll('#sortable-list input[type="checkbox"]');
        const checkboxIds = [];

        checkboxList.forEach(function (checkbox) {
            let id = checkbox.id;

            // if it is a custom column, the entered text has to be used as id
            if (id === 'fixedColumn') {
                id = checkbox.closest('li').querySelector('input[type="text"]').value;
            }
            if (checkbox.checked) {
                checkboxIds.push(id);
            }
        });
        input.value = checkboxIds.join(',');
        input.dispatchEvent(new Event('change', {bubbles: true}));
        OCA.Analytics.Notification.dialogClose();
    },

    /**
     * Open a file picker dialog for selecting a file path
     */
    handleFilepicker: function (input, type) {
        let mime;
        if (type === OCA.Analytics.TYPE_INTERNAL_FILE) {
            mime = ['text/csv', 'text/plain'];
        } else if (type === OCA.Analytics.TYPE_SPREADSHEET) {
            mime = ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'application/vnd.oasis.opendocument.spreadsheet',
                'application/vnd.ms-excel'];
        }
        OC.dialogs.filepicker(
            t('analytics', 'Select file'),
            function (path) {
                input.value = path;
                input.dispatchEvent(new Event('change'));
            },
            false,
            mime,
            true,
            1);
    },
});

OCA.Analytics.Share = OCA.Analytics.Share || {};
Object.assign(OCA.Analytics.Share = {

    searchTimeout: null,
    searchDelay: 300,
    searchRequestId: 0,
    searchAbortController: null,

    buildShareModal: function (evt) {
        if (document.querySelector('.app-navigation-entry-menu.open') !== null) {
            document.querySelector('.app-navigation-entry-menu.open').classList.remove('open');
        }

        let navigationItem = evt.target.closest('div');

        OCA.Analytics.Notification.htmlDialogInitiate(
            // TRANSLATORS: Verb: give other people access to this report, dataset, or panorama.
            t('analytics', 'Share') + ' ' + navigationItem.dataset.name,
            OCA.Analytics.Notification.dialogClose
        );

        OCA.Analytics.Share.updateShareModal(navigationItem.dataset.item_type, navigationItem.dataset.id);
    },

    updateShareModal: function (itemType, itemId) {
        if (!itemType) {
            itemType = document.getElementById('shareItemType').value;
        }
        if (!itemId) {
            itemId = document.getElementById('shareItemId').value;
        }

        // clone the DOM template
        let template = document.getElementById('templateShareModal').content;
        template = document.importNode(template, true);
        template.getElementById('linkShareList').appendChild(OCA.Analytics.Share.buildShareLinkRow(0, 0, true));
        template.getElementById('shareInput').addEventListener('keyup', OCA.Analytics.Share.searchShareeAPI);

        template.getElementById('shareItemType').value = itemType;
        template.getElementById('shareItemId').value = itemId;

        OCA.Analytics.Notification.htmlDialogUpdate(
            template,
            t('analytics', 'Select the share receiver')
        );

        let requestUrl = OC.generateUrl('apps/analytics/share/') + itemType + '/' + itemId;
        fetch(requestUrl, {
            method: 'GET',
            headers: OCA.Analytics.headers(),
        })
            .then(response => response.json())
            .then(data => {
                if (data !== false) {
                    const linkFrag = document.createDocumentFragment();
                    const shareeFrag = document.createDocumentFragment();
                    for (let share of data) {
                        if (parseInt(share.type) === OCA.Analytics.SHARE_TYPE_LINK) {
                            let li = OCA.Analytics.Share.buildShareLinkRow(parseInt(share['id']), share['token'], false, (String(share['pass']) === "true"), parseInt(share['permissions']), share['domain']);
                            linkFrag.appendChild(li);
                        } else {
                            if (!share['displayName']) {
                                share['displayName'] = share['uid_owner'];
                            }
                            let li = OCA.Analytics.Share.buildShareeRow(parseInt(share['id']), share['uid_owner'], share['displayName'], parseInt(share['type']), false, parseInt(share['permissions']));
                            shareeFrag.appendChild(li);
                        }
                    }
                    document.getElementById('linkShareList').appendChild(linkFrag);
                    document.getElementById('shareeList').appendChild(shareeFrag);
               } else {
                    let table = '<div style="margin-left: 2em;" class="get-metadata"><p>' + t('analytics', 'No changes possible') + '</p></div>';
                    //document.getElementById('tabContainerShare').innerHTML = table;
                }
            });

    },

    buildShareLinkRow: function (id, token, add = false, pw = false, permissions = OC.PERMISSION_READ, domain = false) {

        // clone the DOM template
        let linkRow = document.getElementById('templateSidebarShareLinkRow').content;
        linkRow = document.importNode(linkRow, true);

        linkRow.getElementById('row').dataset.id = id;
        if (add) linkRow.getElementById('shareLinkTitle').innerText = t('analytics', 'Add share link');
        // TRANSLATORS: Noun: a public link that gives access to the shared item.
        else linkRow.getElementById('shareLinkTitle').innerText = t('analytics', 'Share link');

        if (add) {
            linkRow.getElementById('sharingOptionsGroupMenu').remove();
            linkRow.getElementById('newLinkShare').addEventListener('click', OCA.Analytics.Share.createShare);
        } else {
            linkRow.getElementById('sharingOptionsGroupNew').remove();
            linkRow.getElementById('shareOpenDirect').href = OC.generateUrl('/apps/analytics/p/') + token;
            linkRow.getElementById('shareClipboardLink').value = new URL(OC.generateUrl('/apps/analytics/p/') + token, window.location.origin).href;
            linkRow.getElementById('shareClipboard').addEventListener('click', OCA.Analytics.Share.handleShareClipboard)
            linkRow.getElementById('moreIcon').addEventListener('click', OCA.Analytics.Share.showShareMenu);
            linkRow.getElementById('showPassword').addEventListener('click', OCA.Analytics.Share.showPassMenu);
            linkRow.getElementById('showPassword').nextElementSibling.htmlFor = 'showPassword' + id;
            linkRow.getElementById('showPassword').id = 'showPassword' + id;

            linkRow.getElementById('shareChart').addEventListener('click', OCA.Analytics.Share.showChartMenu);
            linkRow.getElementById('shareChart').nextElementSibling.htmlFor = 'shareChart' + id;
            linkRow.getElementById('shareChart').id = 'shareChart' + id;
            linkRow.getElementById('shareChartDomain').id = 'shareChartDomain' + id;
            linkRow.getElementById('shareChartLink').value = new URL(OC.generateUrl('/apps/analytics/pm/') + token, window.location.origin).href;
            linkRow.getElementById('shareChartClipboard').addEventListener('click', OCA.Analytics.Share.handleShareChartClipboard)

            linkRow.getElementById('linkPassSubmit').addEventListener('click', OCA.Analytics.Share.updateSharePassword);
            linkRow.getElementById('linkPassSubmit').dataset.id = id;
            linkRow.getElementById('shareChartSubmit').addEventListener('click', OCA.Analytics.Share.updateShareDomain);
            linkRow.getElementById('shareChartSubmit').dataset.id = id;
            linkRow.getElementById('deleteShareIcon').addEventListener('click', OCA.Analytics.Share.removeShare);
            linkRow.getElementById('deleteShare').dataset.id = id;
            if (pw) {
                linkRow.getElementById('linkPassMenu').classList.remove('hidden');
                linkRow.getElementById('showPassword' + id).checked = true;
            }
            if (domain) {
                linkRow.getElementById('shareChart' + id).click();
                linkRow.getElementById('shareChartDomain' + id).value = domain;
            }
            linkRow.getElementById('shareEditing').addEventListener('click', OCA.Analytics.Share.updateShareCanEdit);
            linkRow.getElementById('shareEditing').dataset.id = id;
            linkRow.getElementById('shareEditing').nextElementSibling.htmlFor = 'shareEditing' + id;
            linkRow.getElementById('shareEditing').id = 'shareEditing' + id;
            if (permissions === OC.PERMISSION_UPDATE) {
                linkRow.getElementById('shareEditing' + id).checked = true;
            }

        }
        return linkRow;
    },

    buildShareeRow: function (id, uid_owner, user_label, shareType = null, isSearch = false, permissions = OC.PERMISSION_READ) {

        // clone the DOM template
        let shareeRow = document.getElementById('templateSidebarShareShareeRow').content;
        shareeRow = document.importNode(shareeRow, true);

        shareeRow.getElementById('row').dataset.id = id;
        shareeRow.getElementById('avatar').innerText = uid_owner.charAt(0);
        shareeRow.getElementById('username').dataset.shareType = shareType;
        shareeRow.getElementById('username').dataset.user = uid_owner;
        shareeRow.getElementById('icon-more').addEventListener('click', OCA.Analytics.Share.showShareMenu);
        shareeRow.getElementById('deleteShare').addEventListener('click', OCA.Analytics.Share.removeShare);
        shareeRow.getElementById('deleteShare').dataset.id = id;
        shareeRow.getElementById('shareEditing').addEventListener('click', OCA.Analytics.Share.updateShareCanEdit);
        shareeRow.getElementById('shareEditing').dataset.id = id;
        shareeRow.getElementById('shareEditing').nextElementSibling.htmlFor = 'shareEditing' + id;
        shareeRow.getElementById('shareEditing').id = 'shareEditing' + id;
        if (permissions === OC.PERMISSION_UPDATE) {
            shareeRow.getElementById('shareEditing' + id).checked = true;
        }

        if (isSearch) {
            shareeRow.getElementById('username').addEventListener('click', OCA.Analytics.Share.createShare);
            shareeRow.getElementById('row').classList.add('shareSearchResultItem');
            shareeRow.getElementById('shareMenu').style.visibility = 'hidden';
        }
        if (shareType === OCA.Analytics.SHARE_TYPE_GROUP) {
            shareeRow.getElementById('icon').classList.add('icon-group');
            shareeRow.getElementById('username').innerText = user_label + ' (group)';
        } else if (shareType === OCA.Analytics.SHARE_TYPE_ROOM) {
            shareeRow.getElementById('icon').classList.add('icon-room');
            shareeRow.getElementById('username').innerText = user_label + ' (conversation)';
        } else if (shareType === OCA.Analytics.SHARE_TYPE_USER) {
            shareeRow.getElementById('username').innerText = user_label;
            let userIcon = document.createElement('img');
            userIcon.setAttribute('src', OC.generateUrl('/avatar/' + uid_owner + '/32'));
            shareeRow.getElementById('avatar').innerText = '';
            shareeRow.getElementById('avatar').appendChild(userIcon);
        }

        //shareType !== null ? li.appendChild(ShareIconGroup) : li.appendChild(ShareOptionsGroup);
        return shareeRow;
    },

    handleShareClipboard: function (evt) {
        let link = evt.target.nextElementSibling.value;
        evt.target.classList.replace('icon-clippy', 'icon-checkmark-color');
        let textArea = document.createElement('textArea');
        textArea.value = link;
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
        OCA.Analytics.Notification.notification('success', t('analytics', 'Link copied'));
    },

    handleShareChartClipboard: function (evt) {
        let link = evt.target.nextElementSibling.value;
        let textArea = document.createElement('textArea');
        textArea.value = link;
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
        OCA.Analytics.Notification.notification('success', t('analytics', 'Link copied'));
    },

    showShareMenu: function (evt) {
        const toggleState = evt.target.nextElementSibling.style.display;
        if (toggleState === 'none') evt.target.nextElementSibling.style.display = 'block';
        else evt.target.nextElementSibling.style.display = 'none';
    },

    showPassMenu: function (evt) {
        const toggleState = evt.target.checked;
        if (toggleState === true) evt.target.parentNode.parentNode.nextElementSibling.classList.remove('hidden');
        else evt.target.parentNode.parentNode.nextElementSibling.classList.add('hidden');
    },

    showChartMenu: function (evt) {
        const toggleState = evt.target.checked;
        if (toggleState === true) {
            evt.target.parentNode.parentNode.nextElementSibling.classList.remove('hidden');
            evt.target.parentNode.parentNode.nextElementSibling.nextElementSibling.classList.remove('hidden');
            evt.target.parentNode.parentNode.nextElementSibling.nextElementSibling.nextElementSibling.classList.remove('hidden');
        } else {
            evt.target.parentNode.parentNode.nextElementSibling.classList.add('hidden');
            evt.target.parentNode.parentNode.nextElementSibling.nextElementSibling.classList.add('hidden');
            evt.target.parentNode.parentNode.nextElementSibling.nextElementSibling.nextElementSibling.classList.add('hidden');
        }
    },

    createShare: function (evt) {
        let itemType = document.getElementById('shareItemType').value;
        let itemId = document.getElementById('shareItemId').value;

        let shareType = evt.target.dataset.shareType;
        let shareUser = evt.target.dataset.user;

        let requestUrl = OC.generateUrl('apps/analytics/share');
        fetch(requestUrl, {
            method: 'POST',
            headers: OCA.Analytics.headers(),
            body: JSON.stringify({
                item_type: itemType,
                item_source: itemId,
                type: shareType,
                user: shareUser,
            })
        })
            .then(response => response.json())
            .then(data => {
                OCA.Analytics.Share.updateShareModal();
            });
    },

    removeShare: function (evt) {
        let shareId = evt.target.parentNode.dataset.id;
        let requestUrl = OC.generateUrl('apps/analytics/share/') + shareId;
        fetch(requestUrl, {
            method: 'DELETE',
            headers: OCA.Analytics.headers(),
        })
            .then(response => response.json())
            .then(data => {
                OCA.Analytics.Share.updateShareModal();
            });
    },

    updateSharePassword: function (evt) {
       const shareId = evt.target.dataset.id;
        const password = evt.target.previousElementSibling.value;

        let requestUrl = OC.generateUrl('apps/analytics/share/') + shareId;
        fetch(requestUrl, {
            method: 'PUT',
            headers: OCA.Analytics.headers(),
            body: JSON.stringify({
                password: password
            })
        })
            .then(response => response.json())
            .then(data => {
                OCA.Analytics.Share.updateShareModal();
            });
    },

    updateShareDomain: function (evt) {
        const shareId = evt.target.dataset.id;
        const domain = evt.target.previousElementSibling.value;

        let requestUrl = OC.generateUrl('apps/analytics/share/') + shareId;
        fetch(requestUrl, {
            method: 'PUT',
            headers: OCA.Analytics.headers(),
            body: JSON.stringify({
                domain: domain
            })
        })
            .then(response => response.json())
            .then(data => {
                OCA.Analytics.Share.updateShareModal();
            });
    },

    updateShareCanEdit: function (evt) {
        const shareId = evt.target.dataset.id;
        const canEdit = evt.target.checked;

        let requestUrl = OC.generateUrl('apps/analytics/share/') + shareId;
        fetch(requestUrl, {
            method: 'PUT',
            headers: OCA.Analytics.headers(),
            body: JSON.stringify({
                canEdit: canEdit
            })
        })
            .then(response => response.json())
            .then(data => {
                OCA.Analytics.Share.updateShareModal();
            });
    },

    searchShareeAPI: function () {
        clearTimeout(OCA.Analytics.Share.searchTimeout);
        OCA.Analytics.Share.searchTimeout = setTimeout(OCA.Analytics.Share._executeShareSearch, OCA.Analytics.Share.searchDelay);
    },

    _executeShareSearch: function () {
        const shareInputElement = document.getElementById('shareInput');
        const resultElement = document.getElementById('shareSearchResult');
        if (!shareInputElement || !resultElement) {
            return;
        }

        const shareInput = shareInputElement.value;
        const requestId = ++OCA.Analytics.Share.searchRequestId;
        if (shareInput === '') {
            if (OCA.Analytics.Share.searchAbortController) {
                OCA.Analytics.Share.searchAbortController.abort();
                OCA.Analytics.Share.searchAbortController = null;
            }
            resultElement.innerHTML = '';
            resultElement.style.display = 'none';
            return;
        }

        if (OCA.Analytics.Share.searchAbortController) {
            OCA.Analytics.Share.searchAbortController.abort();
        }
        const abortController = typeof AbortController !== 'undefined' ? new AbortController() : null;
        OCA.Analytics.Share.searchAbortController = abortController;

        const URL = OC.linkToOCS('apps/files_sharing/api/v1/sharees').slice(0, -1);
        const params = new URLSearchParams();
        params.set('format', 'json');
        params.set('itemType', 'file');
        params.set('search', shareInput);
        params.set('lookup', 'false');
        params.set('perPage', '200');
        params.append('shareType[]', '0');
        params.append('shareType[]', '1');

        const requestUrl = URL + '?' + params.toString();
        fetch(requestUrl, {
            method: 'GET',
            headers: OCA.Analytics.headers(),
            signal: abortController ? abortController.signal : undefined,
        })
            .then(response => response.json())
            .then(data => {
                if (requestId !== OCA.Analytics.Share.searchRequestId) {
                    return;
                }
                OCA.Analytics.Share.searchAbortController = null;

                const jsondata = data;
                if (jsondata['ocs']['meta']['status'] === 'ok') {
                    resultElement.style.display = '';

                    const existingItems = resultElement.querySelectorAll('li.shareSearchResultItem');
                    const existingMap = {};
                    existingItems.forEach(li => {
                        const username = li.querySelector('#username').dataset.user;
                        const type = li.querySelector('#username').dataset.shareType;
                        existingMap[type + '|' + username] = li;
                    });

                    const newKeys = new Set();
                    const addItem = (shareWith, label, type) => {
                        const key = type + '|' + shareWith;
                        newKeys.add(key);
                        if (!existingMap[key]) {
                            const sharee = OCA.Analytics.Share.buildShareeRow(0, shareWith, label, type, true);
                            resultElement.appendChild(sharee);
                        } else {
                            const elem = existingMap[key].querySelector('#username');
                            if (elem.innerText !== label && type === OCA.Analytics.SHARE_TYPE_USER) {
                                elem.innerText = label;
                            }
                        }
                    };

                    for (let user of jsondata['ocs']['data']['users']) {
                        addItem(user['value']['shareWith'], user['label'], OCA.Analytics.SHARE_TYPE_USER);
                    }
                    for (let exactUser of jsondata['ocs']['data']['exact']['users']) {
                        addItem(exactUser['value']['shareWith'], exactUser['label'], OCA.Analytics.SHARE_TYPE_USER);
                    }
                    for (let group of jsondata['ocs']['data']['groups']) {
                        addItem(group['value']['shareWith'], group['label'], OCA.Analytics.SHARE_TYPE_GROUP);
                    }
                    for (let exactGroup of jsondata['ocs']['data']['exact']['groups']) {
                        addItem(exactGroup['value']['shareWith'], exactGroup['label'], OCA.Analytics.SHARE_TYPE_GROUP);
                    }
                    for (let room of jsondata['ocs']['data']['rooms']) {
                        addItem(room['value']['shareWith'], room['label'], OCA.Analytics.SHARE_TYPE_ROOM);
                    }

                    Object.keys(existingMap).forEach(key => {
                        if (!newKeys.has(key)) {
                            existingMap[key].remove();
                        }
                    });
                } else {
                    resultElement.style.display = 'none';
                    resultElement.innerHTML = '';
                }
            })
            .catch(error => {
                if (error && error.name === 'AbortError') {
                    return;
                }
                if (requestId !== OCA.Analytics.Share.searchRequestId) {
                    return;
                }
                OCA.Analytics.Share.searchAbortController = null;
                resultElement.style.display = 'none';
                resultElement.innerHTML = '';
            });
    },
});

OCA.Analytics.Threshold = OCA.Analytics.Threshold || {};
Object.assign(OCA.Analytics.Threshold = {
    draggedItem: null,

    getThreholdList: function (reportId) {
        let requestUrl = OC.generateUrl('apps/analytics/threshold/') + reportId;
        fetch(requestUrl, {
            method: 'GET',
            headers: OCA.Analytics.headers(),
        })
            .then(response => response.json())
            .then(data => {
                if (data !== false) {
                    document.getElementById('thresholdList').innerHTML = '';
                    for (let threshold of data) {
                        const li = OCA.Analytics.Threshold.buildThresholdRow(threshold);
                        document.getElementById('thresholdList').appendChild(li);
                    }
                }
            });
    },

    handleThresholdCreateButton: function () {
        OCA.Analytics.Threshold.createThreashold();
    },

    handleThresholdCreateNewButton: function () {
        const reportId = parseInt(document.getElementById('analyticsDialogContainer').dataset.reportId);
        const isFlexible = OCA.Analytics.Flexible.isFlexible(OCA.Analytics.currentReportData);
        const sourceColumnRef = isFlexible
            ? Object.keys(OCA.Analytics.currentReportData.dimensions || {})[0] || OCA.Analytics.currentReportData.columnRefs?.[0]
            : null;
        let requestUrl = OC.generateUrl('apps/analytics/threshold');
        fetch(requestUrl, {
            method: 'POST',
            headers: OCA.Analytics.headers(),
            body: JSON.stringify({
                reportId: reportId,
                dimension: 0,
                option: 'new',
                value: 0,
                severity: 1,
                sourceColumnRef: sourceColumnRef,
            })
        })
            .then(response => response.json())
            .then(data => {
                OCA.Analytics.Threshold.getThreholdList(reportId);
                OCA.Analytics.Threshold.resetThresholdInputs();
                if (!OCA.Analytics.isDataset) {
                    OCA.Analytics.Report.resetContentArea();
                    OCA.Analytics.Report.Backend.getData();
                }
            });
    },

    handleThresholdDeleteButton: function (evt) {
        const thresholdId = evt.target.dataset.id;
        OCA.Analytics.Threshold.deleteThreshold(thresholdId);
    },

    editThreshold: function (data, element) {
        const dimension = parseInt(data.dimension, 10);
        document.getElementById('thresholdDimension').value = dimension >= OCA.Analytics.Visualization.thresholdCalculatedColumnOffset
            ? String(dimension)
            : data.source_column_ref || data.sourceColumnRef || data.dimension;
        document.getElementById('thresholdOption').value = data.option;
        document.getElementById('thresholdValue').value = data.value;
        document.getElementById('thresholdSeverity').value = data.severity;
        document.getElementById('thresholdColoring').value = data.coloring;
        document.getElementById('thresholdCreateButton').dataset.id = data.id;

        document.querySelectorAll('#thresholdList .thresholdItem.selected').forEach(item => {
            item.classList.remove('selected');
        });
        if (element) {
            element.classList.add('selected');
        }
    },

    resetThresholdInputs: function () {
        const dimensionSelect = document.getElementById('thresholdDimension');
        dimensionSelect.selectedIndex = 0;
        document.getElementById('thresholdOption').value = '=';
        document.getElementById('thresholdValue').value = '';
        document.getElementById('thresholdSeverity').value = '4';
        document.getElementById('thresholdColoring').value = 'value';
        delete document.getElementById('thresholdCreateButton').dataset.id;
        document.getElementById('thresholdValue').dataset.dropdownlistindex = OCA.Analytics.Flexible.isFlexible(OCA.Analytics.currentReportData)
            ? OCA.Analytics.Flexible.indexForReference(OCA.Analytics.currentReportData, dimensionSelect.value)
            : dimensionSelect.value;
    },

    buildThresholdRow: function (data) {
        let bulletColor, bullet;
        data.severity = parseInt(data.severity);
        if (data.severity === 2) {
            bulletColor = 'red';
        } else if (data.severity === 3) {
            bulletColor = 'orange';
        } else {
            bulletColor = 'green';
        }

        if (data.option === 'new') { // adjust the text for the "new records" option
            data.value = '';
            // TRANSLATORS: Noun: a newly added data row; also used as a notification subject.
            data.dimension1 = t('analytics', 'new record');
            data.option = '';
        }

        if (data.severity === 1) {
            bullet = document.createElement('img');
            bullet.src = OC.imagePath('notifications', 'notifications-dark.svg');
            bullet.classList.add('thresholdBullet');
        } else {
            bullet = document.createElement('div');
            bullet.style.backgroundColor = bulletColor;
            bullet.classList.add('thresholdBullet');
        }

        let item = document.createElement('div');
        item.classList.add('thresholdItem');
        item.dataset.id = data.id;
        item.draggable = true;
        item.addEventListener('dragstart', OCA.Analytics.Threshold.handleDragStart);
        item.addEventListener('dragover', OCA.Analytics.Threshold.handleDragOver);
        item.addEventListener('drop', OCA.Analytics.Threshold.handleDrop);

        let grip = document.createElement('div');
        grip.classList.add('icon-analytics-gripLines', 'sidebarPointer');

        let colorIcon = document.createElement('img');
        colorIcon.classList.add('thresholdColorIcon');
        if (data.coloring === 'row') {
            colorIcon.src = OC.imagePath('analytics', 'row.svg');
        } else {
            colorIcon.src = OC.imagePath('analytics', 'column.svg');
        }

        let text = document.createElement('div');
        text.classList.add('thresholdText');

        let dimension = OCA.Analytics.Visualization.getThresholdColumnLabel(
            data.dimension,
            data.source_column_ref || data.sourceColumnRef
        );
        text.innerText = dimension + ' ' + data.option + ' ' + data.value;
        text.addEventListener('click', function () {
            const row = this.parentNode;
            if (row.classList.contains('selected')) {
                row.classList.remove('selected');
                OCA.Analytics.Threshold.resetThresholdInputs();
            } else {
                OCA.Analytics.Threshold.editThreshold(data, row);
            }
        });

        let tDelete = document.createElement('div');
        tDelete.classList.add('icon-close');
        tDelete.classList.add('analyticsTesting');
        tDelete.dataset.id = data.id;
        tDelete.addEventListener('click', OCA.Analytics.Threshold.handleThresholdDeleteButton);

        item.appendChild(grip);
        item.appendChild(bullet);
        item.appendChild(colorIcon);
        item.appendChild(text);
        item.appendChild(tDelete);
        return item;
    },

    createThreashold: function () {
        const reportId = parseInt(document.getElementById('analyticsDialogContainer').dataset.reportId);

        if (document.getElementById('thresholdValue').value === '') {
            OCA.Analytics.Notification.notification('error', t('analytics', 'Missing data'));
            return;
        }

        const button = document.getElementById('thresholdCreateButton');
        const currentId = button.dataset.id;

        const create = () => {
            let requestUrl = OC.generateUrl('apps/analytics/threshold');
            const selectedColumn = document.getElementById('thresholdDimension').value;
            const isFlexible = OCA.Analytics.Flexible.isFlexible(OCA.Analytics.currentReportData);
            const selectedIndex = parseInt(selectedColumn, 10);
            const isCalculatedColumn = selectedIndex >= OCA.Analytics.Visualization.thresholdCalculatedColumnOffset;
            let sourceColumnRef = isFlexible ? selectedColumn : null;
            if (isFlexible && isCalculatedColumn) {
                const calculationIndex = selectedIndex - OCA.Analytics.Visualization.thresholdCalculatedColumnOffset;
                const calculation = OCA.Analytics.Visualization.getCalculatedColumns(
                    OCA.Analytics.currentReportData.options.tableoptions || {}
                )[calculationIndex];
                sourceColumnRef = (calculation?.columns || [])
                    .map(reference => String(reference).match(/^source-ref\|(c_[1-9][0-9]*)$/)?.[1])
                    .find(Boolean) || OCA.Analytics.currentReportData.columnRefs?.[0];
            }
            fetch(requestUrl, {
                method: 'POST',
                headers: OCA.Analytics.headers(),
                body: JSON.stringify({
                    reportId: reportId,
                    dimension: isFlexible && !isCalculatedColumn
                        ? OCA.Analytics.Flexible.indexForReference(OCA.Analytics.currentReportData, selectedColumn)
                        : selectedColumn,
                    sourceColumnRef: sourceColumnRef,
                    option: document.getElementById('thresholdOption').value,
                    value: document.getElementById('thresholdValue').value,
                    severity: document.getElementById('thresholdSeverity').value,
                    coloring: document.getElementById('thresholdColoring').value,
                })
            })
                .then(response => response.json())
                .then(data => {
                    delete button.dataset.id;
                    OCA.Analytics.Threshold.getThreholdList(reportId);
                    OCA.Analytics.Threshold.resetThresholdInputs();
                    if (!OCA.Analytics.isDataset) {
                        OCA.Analytics.Report.resetContentArea();
                        OCA.Analytics.Report.Backend.getData();
                    }
                });
        };

        if (currentId) {
            let delUrl = OC.generateUrl('apps/analytics/threshold/') + currentId;
            fetch(delUrl, {
                method: 'DELETE',
                headers: OCA.Analytics.headers(),
            })
                .then(() => create());
        } else {
            create();
        }
    },

    deleteThreshold: function (thresholdId) {
        let requestUrl = OC.generateUrl('apps/analytics/threshold/') + thresholdId;
        const reportId = parseInt(document.getElementById('analyticsDialogContainer').dataset.reportId);
        fetch(requestUrl, {
            method: 'DELETE',
            headers: OCA.Analytics.headers(),
        })
            .then(response => response.json())
            .then(data => {
                OCA.Analytics.Threshold.getThreholdList(reportId);
                OCA.Analytics.Threshold.resetThresholdInputs();
                if (!OCA.Analytics.isDataset) {
                    OCA.Analytics.Report.resetContentArea();
                    OCA.Analytics.Report.Backend.getData();
                }
            });
    },

    handleDragStart: function (e) {
        OCA.Analytics.Threshold.draggedItem = this;
        e.dataTransfer.effectAllowed = 'move';
    },

    handleDragOver: function (e) {
        if (e.preventDefault) {
            e.preventDefault();
        }
        e.dataTransfer.dropEffect = 'move';
        return false;
    },

    handleDrop: function (e) {
        if (e.stopPropagation) {
            e.stopPropagation();
        }
        if (OCA.Analytics.Threshold.draggedItem !== this) {
            this.parentNode.insertBefore(OCA.Analytics.Threshold.draggedItem, this);
        }
        OCA.Analytics.Threshold.saveOrder();
        return false;
    },

    saveOrder: function () {
        const ids = [];
        document.querySelectorAll('#thresholdList > div').forEach(item => {
            ids.push(item.dataset.id);
        });
        const reportId = parseInt(document.getElementById('analyticsDialogContainer').dataset.reportId);
        let requestUrl = OC.generateUrl('apps/analytics/threshold/order/') + reportId;
        fetch(requestUrl, {
            method: 'PUT',
            headers: OCA.Analytics.headers(),
            body: JSON.stringify({order: ids})
        });
    },
});
