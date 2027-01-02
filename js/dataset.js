/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2019-2024 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/** global: OCA */
/** global: OCP */
/** global: OC */
'use strict';

document.addEventListener('DOMContentLoaded', function () {
    // Registered providers can arrive after the built-in sources and the job list.
    document.addEventListener('analytics:registeredDatasourcesLoaded', () => {
        if (OCA.Analytics.currentContentType !== 'dataset') return;
        OCA.Analytics.Dataset.Dataload.refreshSources();
    });

    // register handlers for the navigation bar
    OCA.Analytics.registerHandler('create', 'dataset', function () {
        OCA.Analytics.Dataset.Dataset.wizard();
    });

    OCA.Analytics.registerHandler('navigationClicked', 'dataset', function (event) {
        OCA.Analytics.Dataset.handleNavigationClicked(event);
    });

    OCA.Analytics.registerHandler('delete', 'dataset', function (event) {
        OCA.Analytics.Dataset.Dataset.handleDeleteButton(event);
    });

    OCA.Analytics.registerHandler('favoriteUpdate', 'dataset', function (id, isFavorite) {
        OCA.Analytics.Dataset.handleFavoriteUpdate(id, isFavorite);
    });
})

OCA = OCA || {};

OCA.Analytics.Dataset = OCA.Analytics.Dataset || {};
Object.assign(OCA.Analytics.Dataset = {
    sidebar_tabs: {},

    handleFavoriteUpdate: function (id, isFavorite) {
        OCA.Analytics.Navigation.updateFavoriteUI(id, 'dataset', 'false');
        const favoriteItem = document.querySelector('#section-favorites [data-id="' + id + '"][data-item_type="dataset"]');
        favoriteItem?.parentElement?.remove();

        if (isFavorite === 'true') {
            OCA.Analytics.Notification.notification('error', t('analytics', 'Datasets cannot be added to favorites'));
        }
    },

    handleNavigationClicked: function (evt) {
        OCA.Analytics.Sidebar.close();
        OCA.Analytics.Visualization.showContentByType('dataset');
        document.getElementById('menuBar').classList.add('analytics-mobile-navigation-only');

        let navigationItem = evt.target;
        if (navigationItem.dataset.id === undefined) navigationItem = evt.target.closest('div');
        document.getElementById('datasetTitle').textContent = navigationItem.dataset.name;
        OCA.Analytics.currentDataset = navigationItem.dataset.id;
        OCA.Analytics.currentDatasetType = navigationItem.dataset.type;
        OCA.Analytics.currentContentType = 'dataset';
        OCA.Analytics.isDataset = true;
        OCA.Analytics.isReport = false;

        OCA.Analytics.Dataset.constructTabs();

        document.getElementById('tabHeaderDataset').click();
    },

    registerSidebarTab: function (tab) {
        const id = tab.id;
        this.sidebar_tabs[id] = tab;
    },

    constructTabs: function () {
        document.querySelector('.datasetTabHeaders').innerHTML = '';
        document.querySelector('.datasetTabContainer').innerHTML = '';

        OCA.Analytics.Dataset.registerSidebarTab({
            id: 'tabHeaderDataset',
            class: 'tabContainerDataset',
            tabindex: '1',
            name: t('analytics', 'Settings'),
            action: OCA.Analytics.Dataset.Dataset.tabContainerDataset,
        });

        OCA.Analytics.Dataset.registerSidebarTab({
            id: 'tabHeaderData',
            class: 'tabContainerData',
            tabindex: '2',
            name: t('analytics', 'Data'),
            action: OCA.Analytics.Sidebar.Data.tabContainerData,
        });

        OCA.Analytics.Dataset.registerSidebarTab({
            id: 'tabHeaderDataload',
            class: 'tabContainerDataload',
            tabindex: '2',
            name: t('analytics', 'Automation'),
            action: () => OCA.Analytics.Dataset.Dataload.tabContainerDataload(),
        });

        let items = Object.values(OCA.Analytics.Dataset.sidebar_tabs);
        items.sort(OCA.Analytics.Dataset.sortByName);

        const tabHeaders = document.querySelector('.datasetTabHeaders');
        tabHeaders.setAttribute('role', 'tablist');
        tabHeaders.setAttribute('aria-label', t('analytics', 'Dataset maintenance'));
        for (const [index, tab] of items.entries()) {
            const li = document.createElement('li');
            li.classList.add('datasetTabHeaderItem');
            li.setAttribute('role', 'presentation');
            const button = document.createElement('button');
            button.type = 'button';
            button.classList.add('tabHeader');
            button.id = tab.id;
            button.textContent = tab.name;
            button.title = tab.name;
            button.setAttribute('role', 'tab');
            button.setAttribute('aria-controls', tab.class);
            button.setAttribute('aria-selected', 'false');
            button.tabIndex = index === 0 ? 0 : -1;
            li.appendChild(button);
            tabHeaders.appendChild(li);

            const div = document.createElement('div');
            div.classList.add('tab', tab.class);
            div.id = tab.class;
            div.setAttribute('role', 'tabpanel');
            div.setAttribute('aria-labelledby', tab.id);
            div.tabIndex = 0;
            div.hidden = true;
            const tabContainer = document.querySelector('.datasetTabContainer');
            tabContainer.appendChild(div);
            button.addEventListener('click', event => {
                tab.action.call(button, event);
                OCA.Analytics.Dataset.selectTab(tab.id);
            });
            button.addEventListener('keydown', OCA.Analytics.Dataset.handleTabKeydown);
        }
    },

    selectTab: function (id) {
        for (const tab of document.querySelectorAll('.datasetTabHeaders [role="tab"]')) {
            const selected = tab.id === id;
            tab.classList.toggle('selected', selected);
            tab.setAttribute('aria-selected', String(selected));
            tab.tabIndex = selected ? 0 : -1;
        }
    },

    handleTabKeydown: function (event) {
        const tabs = Array.from(event.currentTarget.closest('[role="tablist"]').querySelectorAll('[role="tab"]'));
        const currentIndex = tabs.indexOf(event.currentTarget);
        let nextIndex;
        switch (event.key) {
            case 'ArrowRight':
                nextIndex = (currentIndex + 1) % tabs.length;
                break;
            case 'ArrowLeft':
                nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
                break;
            case 'Home':
                nextIndex = 0;
                break;
            case 'End':
                nextIndex = tabs.length - 1;
                break;
            default:
                return;
        }
        event.preventDefault();
        tabs.forEach((tab, index) => { tab.tabIndex = index === nextIndex ? 0 : -1; });
        tabs[nextIndex].focus();
    },

    resetView: function () {
        OCA.Analytics.Dataset.selectTab(null);
        let tabs = document.querySelectorAll('.datasetTabContainer .tab');
        for (let i = 0; i < tabs.length; i++) {
            tabs[i].hidden = true;
            tabs[i].innerHTML = '';
        }

    },

    sortByName: function (a, b) {
        const aName = a.tabindex;
        const bName = b.tabindex;
        return ((aName < bName) ? -1 : ((aName > bName) ? 1 : 0));
    },
});

OCA.Analytics.Dataset.Dataload = OCA.Analytics.Dataset.Dataload || {};
Object.assign(OCA.Analytics.Dataset.Dataload = {
    dataloadArray: [],
    datasetDescriptor: null,
    sourceHeader: [],

    getRequestErrorMessage: function (data, fallbackMessage) {
        if (typeof data === 'string' && data !== '') {
            return data;
        }
        if (data && typeof data.message === 'string' && data.message !== '') {
            return data.message;
        }
        if (data && data.ocs && data.ocs.meta && typeof data.ocs.meta.message === 'string' && data.ocs.meta.message !== '') {
            return data.ocs.meta.message;
        }
        return OCA.Analytics.Flexible.errorMessage(data, fallbackMessage);
    },

    fetchJson: function (requestUrl, options, fallbackMessage) {
        return fetch(requestUrl, options)
            .then(async response => {
                let rawData = '';
                let data = null;

                try {
                    rawData = await response.text();
                } catch (error) {
                    rawData = '';
                }

                if (rawData !== '') {
                    try {
                        data = JSON.parse(rawData);
                    } catch (error) {
                        if (response.ok) {
                            throw new Error(fallbackMessage);
                        }
                    }
                }

                if (!response.ok) {
                    throw new Error(OCA.Analytics.Dataset.Dataload.getRequestErrorMessage(data, fallbackMessage));
                }

                return data;
            });
    },

    showRequestError: function (error, fallbackMessage, closeDialog = false) {
        const message = error && error.message ? error.message : fallbackMessage;
        OCA.Analytics.Notification.notification('error', message);
        if (closeDialog) {
            OCA.Analytics.Notification.dialogClose();
        }
    },

    parseOptions: function (rawOption) {
        if (typeof rawOption !== 'string' || rawOption.trim() === '') {
            return {};
        }

        try {
            const parsedOptions = JSON.parse(rawOption);
            return parsedOptions !== null && typeof parsedOptions === 'object' ? parsedOptions : {};
        } catch (error) {
            OCA.Analytics.Notification.notification('error', t('analytics', 'The data load options could not be loaded'));
            return {};
        }
    },

    tabContainerDataload: function (createdId = null) {
        const loads = OCA.Analytics.Dataset.Dataload;
        const panel = document.getElementById('tabContainerDataload');
        const datasetId = OCA.Analytics.currentDataset;

        OCA.Analytics.Dataset.resetView();
        OCA.Analytics.Dataset.selectTab('tabHeaderDataload');
        OCA.Analytics.Visualization.showElement('tabContainerDataload');
        const loading = document.createElement('div');
        loading.className = 'get-metadata icon-loading';
        panel.replaceChildren(loading);

        if (parseInt(OCA.Analytics.currentDatasetType) !== OCA.Analytics.TYPE_INTERNAL_DB) {
            let message = '<div style="margin-left: 2em;" class="get-metadata"><p>' + t('analytics', 'Data maintenance is not possible for this type of report') + '</p></div>';
            document.getElementById('tabContainerDataload').innerHTML = message;
            return;
        }

        let url = OC.generateUrl('apps/analytics/dataload');
        let params = new URLSearchParams({datasetId: datasetId});
        let requestUrl = `${url}?${params}`;
        const descriptorUrl = OC.generateUrl('apps/analytics/dataset/') + datasetId;
        Promise.all([
            OCA.Analytics.Dataset.Dataload.fetchJson(requestUrl, {
                method: 'GET', headers: OCA.Analytics.headers()
            }, t('analytics', 'Failed to load data loads')),
            OCA.Analytics.Dataset.Dataload.fetchJson(descriptorUrl, {
                method: 'GET', headers: OCA.Analytics.headers()
            }, t('analytics', 'Failed to load dataset')),
        ])
            .then(async ([data, descriptor]) => {
                if (!loading.isConnected) return;
                loads.datasetDescriptor = descriptor;
                panel.replaceChildren(document.importNode(document.getElementById('templateDataload').content, true));
                const picker = document.getElementById('datasourceSelect');
                picker.addEventListener('change', () => { picker.dataset.typeId = picker.value; });
                const create = document.getElementById('dataloadCreate');
                const toggle = document.getElementById('newAutomation');
                if (!data.dataloads.length) {
                    create.hidden = false;
                    toggle.setAttribute('aria-expanded', 'true');
                }
                toggle.addEventListener('click', () => {
                    create.hidden = !create.hidden;
                    toggle.setAttribute('aria-expanded', String(!create.hidden));
                    if (!create.hidden) picker.focus();
                });
                document.getElementById('createDataloadButton').addEventListener('click', loads.handleCreateButton);
                document.getElementById('createDataDeletionButton').addEventListener('click', () => loads.createDataload(0));
                // Deletion filters work even while the source catalogue is loading.
                OCA.Analytics.datasources = {datasources: {}, options: {}, icons: {}, reportTemplates: {}};
                const sources = OCA.Analytics.Datasource.buildDropdown('datasourceSelect');
                loads.dataloadArray = data.dataloads;
                const loadList = document.getElementById('dataLoadList');
                const deleteList = document.getElementById('dataDeleteList');
                for (const job of loads.dataloadArray) {
                    job.id = Number(job.id);
                    job.dataset = Number(job.dataset);
                    job.datasource = Number(job.datasource);
                    const row = loads.buildDataloadRow(job);
                    (job.datasource === 0 ? deleteList : loadList).append(row);
                }
                document.getElementById('dataloadDeletions').hidden = !deleteList.childElementCount;
                if (!loadList.childElementCount) {
                    loadList.textContent = t('analytics', 'No data loads yet');
                }
                if (createdId) {
                    const row = panel.querySelector('.dataloadItem[data-dataload-id="' + Number(createdId) + '"]');
                    row?.querySelector('.dataloadToggle').click();
                    row?.querySelector('#dataloadName')?.focus();
                }
                try {
                    if (!await sources) return;
                } catch {
                    if (!picker.isConnected) return;
                    OCA.Analytics.Datasource.registeredDatasourceLoading = false;
                    picker.replaceChildren(new Option(t('analytics', 'Could not load data sources'), ''));
                    picker.disabled = true;
                    document.getElementById('createDataloadButton').disabled = true;
                    OCA.Analytics.Notification.notification('error', t('analytics', 'Could not load data sources'));
                }
                loads.refreshSources();
            })
            .catch(error => {
                if (!panel.isConnected || panel.hidden || OCA.Analytics.currentDataset !== datasetId) return;
                panel.textContent = loads.getRequestErrorMessage(error, t('analytics', 'Failed to load data loads'));
            });
    },

    refreshSources: function () {
        const loads = OCA.Analytics.Dataset.Dataload;
        for (const row of document.querySelectorAll('.dataloadItem[data-dataload-id]')) {
            const job = loads.dataloadArray.find(item => item.id === Number(row.dataset.dataloadId));
            if (!job || job.datasource === 0) continue;
            loads.updateRow(row, job);
            if (row.querySelector('#dataloadDetail:not([hidden]) #dataloadName:disabled') && OCA.Analytics.datasources.options[job.datasource]) {
                const focused = row.contains(document.activeElement);
                loads.buildDataloadOptions(row, job);
                if (focused) row.querySelector('#dataloadName').focus();
            }
        }
    },

    updateDatasourceDeletionOption: function () {
        // write dimension structure to data source array [0] in case it is required for a deletion job later

        // fill Options dropdown
        let optionSelectOptions = '';
        for (let i = 0; i < Object.keys(OCA.Analytics.Filter.optionTextsArray).length; i++) {
            optionSelectOptions = optionSelectOptions + Object.keys(OCA.Analytics.Filter.optionTextsArray)[i] + '-' + Object.values(OCA.Analytics.Filter.optionTextsArray)[i] + '/';
        }

        const descriptor = OCA.Analytics.Dataset.Dataload.datasetDescriptor;
        const dimensionPlaceholder = OCA.Analytics.Flexible.isFlexible(descriptor)
            ? OCA.Analytics.Flexible.dimensions(descriptor).map(column => column.ref + '-' + column.name).join('/')
            : 'dimension1-' + descriptor.dimension1 + '/dimension2-' + descriptor.dimension2;
        let datasetOptions = [];
        datasetOptions.push({
            id: 'filterDimension',
            name: t('analytics', 'Filter by'),
            type: 'valueList',
            placeholder: dimensionPlaceholder
        });
        datasetOptions.push({
            id: 'filterOption',
            name: t('analytics', 'Operator'),
            type: 'valueList',
            placeholder: optionSelectOptions
        });
        datasetOptions.push({id: 'filterValue', name: t('analytics', 'Value'), placeholder: ''});
        OCA.Analytics.datasources.options[0] = datasetOptions;
    },

    buildDataloadRow: function (job) {
        const loads = OCA.Analytics.Dataset.Dataload;
        const row = document.getElementById('templateDataloadRow').content.firstElementChild.cloneNode(true);
        row.dataset.dataloadId = job.id;
        const toggle = row.querySelector('.dataloadToggle');
        const title = row.querySelector('.dataloadTitle');
        title.id = 'dataloadTitle-' + job.id;
        const actions = row.querySelector('.dataloadActions');
        actions.setAttribute('role', 'group');
        actions.setAttribute('aria-labelledby', title.id);
        loads.updateRow(row, job);
        toggle.addEventListener('click', () => {
            if (toggle.getAttribute('aria-expanded') === 'true') {
                loads.closeEditor();
            } else {
                loads.buildDataloadOptions(row, job);
            }
        });
        row.querySelector('.dataloadTest').addEventListener('click', () => {
            if (loads.canRun(row)) loads.executeDataload(job, 'simulate');
        });
        row.querySelector('.dataloadRun').addEventListener('click', () => {
            if (loads.canRun(row)) loads.confirmRun(job);
        });
        return row;
    },

    updateRow: function (row, job) {
        const icon = row.querySelector('.dataloadIcon');
        const source = row.querySelector('.dataloadSource');
        if (job.datasource === 0) {
            icon.classList.add('icon-delete');
            source.textContent = t('analytics', 'Data deletion');
        } else {
            icon.replaceChildren(OCA.Analytics.Datasource.createIcon(job.datasource));
            source.textContent = OCA.Analytics.datasources.datasources[job.datasource]
                ?? (OCA.Analytics.Datasource.registeredDatasourceLoading
                    ? t('analytics', 'Loading') : t('analytics', 'The selected data source is unavailable'));
        }
        row.querySelector('.dataloadTitle').textContent = job.name;
        const options = document.getElementById('dataloadSchedule').options;
        const frequency = Array.from(options).find(option => option.value === (job.schedule || ''));
        row.querySelector('.dataloadScheduleLabel').textContent = frequency?.textContent ?? job.schedule;
    },

    closeEditor: function () {
        const detail = document.getElementById('dataloadDetail');
        if (detail.hidden) return;
        const toggle = detail.parentElement.querySelector('.dataloadToggle');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.removeAttribute('aria-controls');
        detail.hidden = true;
        delete detail.dataset.dataloadId;
        document.getElementById('dataloadDetailItems').replaceChildren();
    },

    buildDataloadFields: function (datasource) {
        const more = document.getElementById('templateDataloadMore').content.firstElementChild.cloneNode(true);
        if (!OCA.Analytics.datasources.options[datasource]) return more;

        const advanced = more.querySelector('.datasetFields');
        const summary = more.querySelector('summary').textContent;
        const form = OCA.Analytics.Datasource.buildDatasourceRelatedForm(datasource, false, {
            stacked: true,
            sectionContainer({name}) {
                if (name && name !== summary) {
                    const title = document.createElement('h4');
                    title.textContent = name;
                    advanced.append(title);
                }
                return advanced;
            },
        });
        // Keep collapsed fields inside the form so the source pickers can read them.
        form.append(more);
        return form;
    },

    buildDataloadOptions: function (row, dataload) {
        const loads = OCA.Analytics.Dataset.Dataload;
        loads.closeEditor();
        if (dataload.datasource === 0) loads.updateDatasourceDeletionOption();
        // Keep a single instance of the shared datasource fields and their IDs.
        const detail = document.getElementById('dataloadDetail');
        row.append(detail);
        detail.dataset.dataloadId = dataload.id;
        detail.hidden = false;
        const toggle = row.querySelector('.dataloadToggle');
        toggle.setAttribute('aria-expanded', 'true');
        toggle.setAttribute('aria-controls', detail.id);
        document.getElementById('dataloadCancelButton').onclick = () => {
            loads.closeEditor();
            toggle.focus();
        };
        document.getElementById('dataloadName').value = dataload.name;
        const unavailable = !OCA.Analytics.datasources.options[dataload.datasource];
        const items = detail.querySelector('#dataloadDetailItems');
        items.append(loads.buildDataloadFields(dataload.datasource));
        for (const control of ['dataloadName', 'dataloadSchedule', 'dataloadUpdateButton', 'dataloadCopyButton']) {
            document.getElementById(control).disabled = unavailable;
        }
        document.getElementById('dataloadDetailDelete').hidden = unavailable || dataload.datasource === 0;
        document.getElementById('dataloadUpdateButton').addEventListener('click', OCA.Analytics.Dataset.Dataload.handleUpdateButton);
        document.getElementById('dataloadDeleteButton').addEventListener('click', OCA.Analytics.Dataset.Dataload.handleDeleteButton);
        document.getElementById('dataloadCopyButton').addEventListener('click', OCA.Analytics.Dataset.Dataload.handleCopyButton);
        document.getElementById('dataloadSchedule').value = dataload.schedule || '';
        document.getElementById('dataloadOCC').innerText = 'occ analytics:load ' + dataload['id'];

        // This select survives a job change. Loads without a delete option must append.
        document.getElementById('delete').value = 'false';
        if (unavailable) return;

        if (Number(dataload.datasource) === 0) {
            OCA.Analytics.Variables.filter(detail.querySelector('#filterValue'));
        } else if (OCA.Analytics.Flexible.isFlexible(OCA.Analytics.Dataset.Dataload.datasetDescriptor)) {
            const mapping = OCA.Analytics.Flexible.parseMapping(dataload.storage_mapping);
            const mappingContainer = document.createElement('div');
            mappingContainer.id = 'flexibleDataloadMapping';
            items.append(mappingContainer);
            OCA.Analytics.Dataset.Dataload.sourceHeader = Array.isArray(mapping?.sourceHeader) ? mapping.sourceHeader : [];
            OCA.Analytics.Flexible.renderMappingEditor(
                mappingContainer,
                OCA.Analytics.Dataset.Dataload.datasetDescriptor,
                OCA.Analytics.Dataset.Dataload.sourceHeader,
                mapping
            );
        }

        OCA.Analytics.Datasource.fillOptions(detail, loads.parseOptions(dataload.option));
        loads.savedDraft = JSON.stringify(loads.readDraft(detail));
    },

    handleCreateButton: function () {
        if (document.getElementById('datasourceSelect').value === '') {
            OCA.Analytics.Notification.notification('error', t('analytics', 'Please select data source'));
        } else {
            OCA.Analytics.Dataset.Dataload.createDataload(document.getElementById('datasourceSelect').value);
        }
    },

    createDataload: function (datasourceId) {
        const picker = document.getElementById('datasourceSelect');
        let requestUrl = OC.generateUrl('apps/analytics/dataload');
        OCA.Analytics.Dataset.Dataload.fetchJson(requestUrl, {
            method: 'POST',
            headers: OCA.Analytics.headers(),
            body: JSON.stringify({
                datasetId: parseInt(OCA.Analytics.currentDataset),
                datasourceId,
            })
        }, t('analytics', 'Failed to create data load'))
            .then(data => {
                if (picker.isConnected) OCA.Analytics.Dataset.Dataload.tabContainerDataload(data.id);
            })
            .catch(error => {
                OCA.Analytics.Dataset.Dataload.showRequestError(error, t('analytics', 'Failed to create data load'));
            });
    },

    handleUpdateButton: function () {
        OCA.Analytics.Dataset.Dataload.updateDataload();
    },

    readDraft: function (detail) {
        const option = OCA.Analytics.Datasource.readOptions(detail.querySelector('#dataSourceOptions'));
        const replace = detail.querySelector('#dataloadDetailDelete:not([hidden]) select');
        if (replace) option.delete = replace.value;
        const body = {
            name: detail.querySelector('#dataloadName').value,
            schedule: detail.querySelector('#dataloadSchedule').value,
            option: JSON.stringify(option),
        };
        const mapping = detail.querySelector('#flexibleDataloadMapping');
        if (mapping && this.sourceHeader.length) {
            body.storageMapping = OCA.Analytics.Flexible.buildMapping(this.datasetDescriptor, this.sourceHeader, mapping);
        }
        return body;
    },

    canRun: function (row) {
        if (row.inert) return false;
        const editor = row.querySelector('#dataloadDetail:not([hidden])');
        if (editor?.querySelector('#dataSourceOptions') && this.savedDraft !== JSON.stringify(this.readDraft(editor))) {
            OCA.Analytics.Notification.notification('error', t('analytics', 'Save or cancel your changes before running this automation.'));
            editor.querySelector('#dataloadUpdateButton').focus();
            return false;
        }
        return true;
    },

    updateDataload: async function () {
        const detail = document.getElementById('dataloadDetail');
        const row = detail.closest('.dataloadItem');
        if (row.inert) return;
        const job = this.dataloadArray.find(item => item.id === Number(detail.dataset.dataloadId));
        const body = JSON.stringify(this.readDraft(detail));
        // Prevent duplicate saves and execution while this row's revision is changing.
        row.inert = true;
        try {
            const data = await this.fetchJson(OC.generateUrl('apps/analytics/dataload/') + job.id, {
                method: 'PUT', headers: OCA.Analytics.headers(), body,
            }, t('analytics', 'Failed to save data load'));
            if (data?.update !== true) throw new Error(t('analytics', 'Failed to save data load'));
            Object.assign(job, {
                schedule: data.schedule, name: data.name, option: data.option,
                storage_mapping: data.storageMapping, revision: data.revision,
            });
            if (row.isConnected) {
                this.updateRow(row, job);
                if (row.contains(detail) && !detail.hidden) this.buildDataloadOptions(row, job);
            }
            OCA.Analytics.Notification.notification('success', t('analytics', 'Saved'));
        } catch (error) {
            this.showRequestError(error, t('analytics', 'Failed to save data load'));
        } finally {
            row.inert = false;
        }
    },

    handleCopyButton: function () {
        OCA.Analytics.Dataset.Dataload.copyDataload();
    },

    copyDataload: function () {
        const detail = document.getElementById('dataloadDetail');
        let requestUrl = OC.generateUrl('apps/analytics/dataload/copy');
        OCA.Analytics.Dataset.Dataload.fetchJson(requestUrl, {
            method: 'POST',
            headers: OCA.Analytics.headers(),
            body: JSON.stringify({
                dataloadId: detail.dataset.dataloadId,
            })
        }, t('analytics', 'Failed to copy data load'))
            .then(data => {
                OCA.Analytics.Notification.notification('success', t('analytics', 'Data load copied'));
                if (detail.isConnected) OCA.Analytics.Dataset.Dataload.tabContainerDataload();
            })
            .catch(error => {
                OCA.Analytics.Dataset.Dataload.showRequestError(error, t('analytics', 'Failed to copy data load'));
            });
    },

    handleDeleteButton: function () {
        OCA.Analytics.Notification.confirm(
            t('analytics', 'Remove automation'),
            t('analytics', 'Remove this automation? The data in the dataset will be kept.'),
            function (e) {
                OCA.Analytics.Dataset.Dataload.deleteDataload();
                OCA.Analytics.Notification.dialogClose();
            }
        );
    },

    deleteDataload: function () {
        const detail = document.getElementById('dataloadDetail');
        let requestUrl = OC.generateUrl('apps/analytics/dataload/') + detail.dataset.dataloadId;
        OCA.Analytics.Dataset.Dataload.fetchJson(requestUrl, {
            method: 'DELETE',
            headers: OCA.Analytics.headers()
        }, t('analytics', 'Failed to delete data load'))
            .then(data => {
                if (detail.isConnected) OCA.Analytics.Dataset.Dataload.tabContainerDataload();
            })
            .catch(error => {
                OCA.Analytics.Dataset.Dataload.showRequestError(error, t('analytics', 'Failed to delete data load'));
            });
    },

    confirmRun: function (job) {
        const deletion = job.datasource === 0;
        const replace = this.parseOptions(job.option).delete;
        const label = deletion ? t('analytics', 'Delete data') : t('analytics', 'Run now');
        let question = t('analytics', 'Load data into this dataset using the saved settings?');
        if (deletion) {
            question = t('analytics', 'Delete all records that match the saved filter?');
        } else if (String(replace) === 'true') {
            question = t('analytics', 'Delete existing data before loading new records?');
        }
        const confirmed = {id: job.id, revision: job.revision};
        const dialog = OCA.Analytics.Notification.htmlDialogInitiate(job.name, () => {
            OCA.Analytics.Notification.dialogClose();
            this.executeDataload(confirmed, 'execute');
        }, {primaryLabel: label, initialFocus: '#analyticsDialogBtnCancel'});
        dialog.querySelector('.analyticsDialogContent').textContent = question;
    },

    activeMapping: function (job) {
        const detail = document.getElementById('dataloadDetail');
        if (detail?.dataset.dataloadId !== String(job.id)) return null;
        return detail.querySelector('#flexibleDataloadMapping');
    },

    executeDataload: async function (job, mode) {
        const dataloadId = String(job.id);
        const mapping = this.activeMapping(job);
        let dialog;
        if (mode === 'simulate') {
            dialog = OCA.Analytics.Notification.htmlDialogInitiate(
                t('analytics', 'Data source simulation'), null, {closeOnly: true}
            );
        }

        if (mode === 'execute') {
            OCA.Analytics.Notification.notification('success', t('analytics', 'Load started'));
        }

        const requestUrl = OC.generateUrl('apps/analytics/dataload/') + mode;
        return OCA.Analytics.Dataset.Dataload.fetchJson(requestUrl, {
            method: 'POST',
            headers: OCA.Analytics.headers(),
            body: JSON.stringify({dataloadId, revision: job.revision})
        }, t('analytics', 'Failed to run data load'))
            .then(data => {
                if (mode === 'simulate') {
                    if (!dialog.isConnected) return;
                    if (mapping?.isConnected && !data.blocked && Number(data.error) === 0) {
                        const header = Array.isArray(data.header) ? data.header : [];
                        OCA.Analytics.Dataset.Dataload.sourceHeader = header;
                        OCA.Analytics.Flexible.renderMappingEditor(
                            mapping,
                            OCA.Analytics.Dataset.Dataload.datasetDescriptor,
                            header,
                            data.storageMapping || job.storage_mapping,
                            Array.isArray(data.data?.[0]) ? data.data[0] : []
                        );
                    }
                    OCA.Analytics.Notification.htmlDialogUpdate(
                        OCA.Analytics.Datasource.renderPreview(data),
                        '',
                    );

                } else {
                    let messageType;
                    const summary = data.insert + ' ' + t('analytics', 'records inserted') + ', ' + data.update + ' ' + t('analytics', 'records updated') + ', ' + data.error + ' ' + t('analytics', 'errors') + ', ' + data.delete + ' ' + t('analytics', 'deletions');
                    if (parseInt(data.error) === 0) {
                        messageType = 'success';
                    } else {
                        messageType = 'error';
                    }
                    const message = messageType === 'error'
                        ? OCA.Analytics.Dataset.Dataload.getRequestErrorMessage(data, summary)
                        : summary;
                    OCA.Analytics.Notification.notification(messageType, message);
                }
            })
            .catch(error => {
                OCA.Analytics.Dataset.Dataload.showRequestError(error, t('analytics', 'Failed to run data load'), dialog?.isConnected);
            });
    },
});

OCA.Analytics.Dataset.Dataset = OCA.Analytics.Dataset.Dataset || {};
Object.assign(OCA.Analytics.Dataset.Dataset = {
    dataloadArray: [],
    currentDescriptor: null,

    createColumnRow: function (column = {}, allowRemove = true) {
        const row = document.createElement('div');
        row.className = 'flexibleColumnRow';
        if (column.ref) {
            row.dataset.columnRef = column.ref;
        }

        const name = document.createElement('input');
        name.className = 'sidebarInput flexibleColumnName';
        name.placeholder = t('analytics', 'Column name');
        name.value = column.name || '';

        const type = document.createElement('select');
        type.className = 'sidebarInput flexibleColumnType';
        ['text', 'decimal', 'date', 'datetime', 'boolean'].forEach(value => {
            type.add(new Option(t('analytics', value), value));
        });
        type.value = column.type || 'text';

        const role = document.createElement('select');
        role.className = 'sidebarInput flexibleColumnRole';
        // TRANSLATORS: Noun: a data column used to identify or group records, such as region or date.
        role.add(new Option(t('analytics', 'Dimension'), 'dimension'));
        // TRANSLATORS: Noun: a numeric data column that can be aggregated, such as revenue.
        role.add(new Option(t('analytics', 'Measure'), 'measure'));
        role.value = column.role || 'dimension';

        const nullableLabel = document.createElement('label');
        const nullable = document.createElement('input');
        nullable.type = 'checkbox';
        nullable.className = 'flexibleColumnNullable';
        nullable.checked = column.nullable === true;
        // TRANSLATORS: Column setting: allow missing values in this numeric field.
        nullableLabel.append(nullable, document.createTextNode(' ' + t('analytics', 'Nullable')));

        const aggregation = document.createElement('select');
        aggregation.className = 'sidebarInput flexibleColumnAggregation';
        ['sum', 'avg', 'min', 'max', 'count', 'count_distinct'].forEach(value => {
            aggregation.add(new Option(value, value));
        });
        aggregation.value = column.defaultAggregation || 'sum';

        const actions = document.createElement('span');
        actions.className = 'flexibleColumnActions';
        const up = document.createElement('button');
        up.type = 'button';
        up.className = 'analyticsSecondary';
        up.title = t('analytics', 'Move up');
        up.textContent = '↑';
        up.addEventListener('click', () => row.previousElementSibling?.before(row));
        const down = document.createElement('button');
        down.type = 'button';
        down.className = 'analyticsSecondary';
        down.title = t('analytics', 'Move down');
        down.textContent = '↓';
        down.addEventListener('click', () => row.nextElementSibling?.after(row));
        actions.append(up, down);
        if (allowRemove) {
            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'analyticsSecondary icon-delete';
            remove.title = t('analytics', 'Remove');
            remove.addEventListener('click', () => row.remove());
            actions.appendChild(remove);
        }

        const syncRole = () => {
            const isMeasure = role.value === 'measure';
            aggregation.hidden = !isMeasure;
        };
        role.addEventListener('change', syncRole);
        syncRole();
        row.append(name, type, role, nullableLabel, aggregation, actions);
        return row;
    },

    collectColumns: function (container) {
        return [...container.querySelectorAll('.flexibleColumnRow')].map((row, position) => {
            const role = row.querySelector('.flexibleColumnRole').value;
            const definition = {
                name: row.querySelector('.flexibleColumnName').value.trim(),
                type: row.querySelector('.flexibleColumnType').value,
                role: role,
                nullable: row.querySelector('.flexibleColumnNullable').checked,
                position: position,
                defaultAggregation: role === 'measure'
                    ? row.querySelector('.flexibleColumnAggregation').value
                    : null,
            };
            if (row.dataset.columnRef) {
                definition.ref = row.dataset.columnRef;
            }
            return definition;
        });
    },

    validateColumns: function (columns) {
        if (!columns.length || columns.some(column => column.name === '')) {
            return t('analytics', 'Every column needs a name');
        }
        if (!columns.some(column => column.role === 'dimension')) {
            return t('analytics', 'At least one dimension column is required');
        }
        return '';
    },

    initializeCreationEditor: function () {
        const list = document.getElementById('wizardDatasetFlexibleColumnList');
        const legacy = document.getElementById('wizardDatasetLegacyColumns');
        const flexible = document.getElementById('wizardDatasetFlexibleColumns');
        const renderDefaults = () => {
            if (list.children.length) {
                return;
            }
            list.append(
                this.createColumnRow({name: t('analytics', 'Date'), type: 'date', role: 'dimension', nullable: false}),
                this.createColumnRow({name: t('analytics', 'Region'), type: 'text', role: 'dimension', nullable: false}),
                this.createColumnRow({name: t('analytics', 'Value'), type: 'decimal', role: 'measure', nullable: true, defaultAggregation: 'sum'})
            );
        };
        document.querySelectorAll('input[name="wizardDatasetMode"]').forEach(input => {
            input.addEventListener('change', () => {
                const isFlexible = input.checked && input.value === OCA.Analytics.Flexible.STORAGE_MODE;
                legacy.hidden = isFlexible;
                flexible.hidden = !isFlexible;
                if (isFlexible) renderDefaults();
            });
        });
        document.getElementById('wizardDatasetFlexibleAddColumn').addEventListener('click', () => {
            list.appendChild(this.createColumnRow({role: 'measure', type: 'decimal', nullable: true, defaultAggregation: 'sum'}));
        });
    },

    tabContainerDataset: function () {
        const datasetId = OCA.Analytics.currentDataset;

        OCA.Analytics.Dataset.resetView();
        document.getElementById('tabHeaderDataset').classList.add('selected');
        OCA.Analytics.Visualization.showElement('tabContainerDataset');
        const loading = document.createElement('div');
        loading.className = 'get-metadata icon-loading';
        document.getElementById('tabContainerDataset').replaceChildren(loading);

        let requestUrl = OC.generateUrl('apps/analytics/dataset/') + datasetId;
        fetch(requestUrl, {
            method: 'GET',
            headers: OCA.Analytics.headers()
        })
            .then(response => response.json())
            .then(data => {
                if (!loading.isConnected) return;
                let table;
                if (data !== false) {
                    table = document.importNode(document.getElementById('templateDataset').content, true);
                    table.id = 'sidebarDataset';

                    document.getElementById('tabContainerDataset').innerHTML = '';
                    document.getElementById('tabContainerDataset').appendChild(table);

                    const name = document.getElementById('sidebarDatasetName');
                    name.value = data['name'];
                    OCA.Analytics.Variables.dataset(name);
                    document.getElementById('sidebarDatasetSubheader').value = data['subheader'];
                    OCA.Analytics.Dataset.Dataset.currentDescriptor = data;
                    if (OCA.Analytics.Flexible.isFlexible(data)) {
                        document.getElementById('datasetDimensionSection').hidden = true;
                        document.getElementById('datasetDimensionSectionHeader').hidden = true;
                        const schema = document.getElementById('flexibleDatasetSchema');
                        const list = document.getElementById('flexibleDatasetSchemaColumns');
                        schema.hidden = false;
                        OCA.Analytics.Flexible.columns(data).forEach(column => {
                            list.appendChild(OCA.Analytics.Dataset.Dataset.createColumnRow(column));
                        });
                        document.getElementById('flexibleDatasetSchemaAdd').addEventListener('click', () => {
                            list.appendChild(OCA.Analytics.Dataset.Dataset.createColumnRow({
                                role: 'measure', type: 'decimal', nullable: true, defaultAggregation: 'sum'
                            }));
                        });
                    } else {
                        document.getElementById('sidebarDatasetDimension1').value = data['dimension1'];
                        document.getElementById('sidebarDatasetDimension2').value = data['dimension2'];
                        document.getElementById('sidebarDatasetValue').value = data['value'];
                    }
                    document.getElementById('sidebarDatasetAiIndex').checked = parseInt(data['ai_index']) === 1;

                    document.getElementById('sidebarDatasetDeleteButton').addEventListener('click', OCA.Analytics.Dataset.Dataset.handleDeleteButton);
                    document.getElementById('sidebarDatasetUpdateButton').addEventListener('click', OCA.Analytics.Dataset.Dataset.handleUpdateButton);
                    document.getElementById('sidebarDatasetAiUpdateButton').addEventListener('click', OCA.Analytics.Dataset.Dataset.handleAiUpdateButton);

                    if (OCA.Analytics.Core.getInitialState('contextChatAvailable') === true) {
                        document.getElementById('datasetAiSectionDisabled').remove();
                    }

                    OCA.Analytics.Sidebar.assignSectionHeaderClickEvents();
                    //document.getElementById('sidebarDatasetExportButton').addEventListener('click', OCA.Analytics.Dataset.Dataset.handleExportButton);

                    // get status information like report and data count
                    OCA.Analytics.Dataset.Dataset.getStatus();
                } else {
                    table = '<div style="margin-left: 2em;" class="get-metadata"><p>' + t('analytics', 'No changes possible') + '</p></div>';
                    document.getElementById('tabContainerDataset').innerHTML = table;
                }
            });
    },


    getStatus: function () {
        // get status information like report and data count

        let requestUrl = OC.generateUrl('apps/analytics/dataset/') + OCA.Analytics.currentDataset + '/status';
        fetch(requestUrl, {
            method: 'GET',
            headers: OCA.Analytics.headers()
        })
            .then(response => response.json())
            .then(data => {
                const statusContainer = document.getElementById('sidebarDatasetStatusReports');
                const recordCount = document.getElementById('sidebarDatasetStatusRecords');
                if (!statusContainer || !recordCount) {
                    return;
                }

                recordCount.innerText = parseInt(data['data']['count']).toLocaleString();
                if (data['reports'].length === 0) {
                    statusContainer.textContent = t('analytics', 'This dataset is not used!');
                } else {
                    const list = document.createElement('ul');
                    for (const report of data.reports) {
                        const item = document.createElement('li');
                        item.textContent = report.name;
                        item.title = report.name;
                        list.appendChild(item);
                    }
                    statusContainer.replaceChildren(list);
                }
            });
    },

    handleDeleteButton: function (evt) {
        let id = evt.target.parentNode.dataset.id;
        if (id === undefined) id = OCA.Analytics.currentDataset;

        OCA.Analytics.Notification.confirm(
            t('analytics', 'Delete'),
            t('analytics', 'Are you sure?') + ' ' + t('analytics', 'All data including all reports will be deleted!'),
            function (e) {
                OCA.Analytics.Dataset.Dataset.delete(id);
                OCA.Analytics.Notification.dialogClose();
            }
        );
    },

    handleUpdateButton: function () {
        OCA.Analytics.Dataset.Dataset.update();
    },

    handleAiUpdateButton: function () {
        OCA.Analytics.Dataset.Dataset.aiUpdate();
    },

    handleExportButton: function () {
        OCA.Analytics.Dataset.Dataset.export();
    },

    wizard: function () {
        const wizard = OCA.Analytics.Wizard.open({
            title: t('analytics', 'New dataset'), template: 'wizardDatasetGeneral',
            initialFocus: '#wizardDatasetName',
            actions: [
                {id: 'wizardNewCancel', label: t('analytics', 'Cancel'), onClick: OCA.Analytics.Wizard.close},
                // TRANSLATORS: Create the configured dataset.
                {id: 'wizardNewCreate', label: t('analytics', 'Create'), primary: true, onClick: OCA.Analytics.Dataset.Dataset.create},
            ],
        });
        if (!wizard) return;
        const nameInput = wizard.querySelector('#wizardDatasetName');
        OCA.Analytics.Variables.dataset(nameInput);
        const createButton = wizard.querySelector('#wizardNewCreate');
        nameInput.addEventListener('keydown', function (event) {
            if (event.key === 'Enter') {
                event.preventDefault();
                createButton.click();
            }
        });
        OCA.Analytics.Dataset.Dataset.initializeCreationEditor();
    },

    create: function () {
        let name = document.getElementById('wizardDatasetName').value;
        const mode = document.querySelector('input[name="wizardDatasetMode"]:checked')?.value || 'legacy';
        let dimension1 = document.getElementById('wizardDatasetDimension1').value;
        let dimension2 = document.getElementById('wizardDatasetDimension2').value;
        let value = document.getElementById('wizardDatasetValue').value;
        let error;

        if (name === '') {
            error = t('analytics', 'The dataset name is missing');
            OCA.Analytics.Notification.notification('error', error);
            return;
        }

        let requestUrl = OC.generateUrl('apps/analytics/dataset');
        let body = {name: name, dimension1: dimension1, dimension2: dimension2, value: value};
        if (mode === OCA.Analytics.Flexible.STORAGE_MODE) {
            const columns = OCA.Analytics.Dataset.Dataset.collectColumns(document.getElementById('wizardDatasetFlexibleColumnList'));
            error = OCA.Analytics.Dataset.Dataset.validateColumns(columns);
            if (error !== '') {
                OCA.Analytics.Notification.notification('error', error);
                return;
            }
            requestUrl = OC.generateUrl('apps/analytics/dataset/flexible');
            body = {name: name, columns: columns};
        }
        const button = document.getElementById('wizardNewCreate');
        button.classList.add('loading');
        button.disabled = true;
        OCA.Analytics.Flexible.request(requestUrl, {
            method: 'POST',
            headers: OCA.Analytics.headers(),
            body: JSON.stringify(body)
        }, t('analytics', 'Failed to create dataset'))
            .then(result => {
                if (mode === OCA.Analytics.Flexible.STORAGE_MODE) {
                    return result;
                }
                return OCA.Analytics.Flexible.request(OC.generateUrl('apps/analytics/dataset/') + result, {
                    method: 'GET',
                    headers: OCA.Analytics.headers(),
                }, t('analytics', 'Failed to load dataset'));
            })
            .then(data => {
                OCA.Analytics.Dialog.close(button.closest('.analyticsDialog'));
                data.item_type = 'dataset';
                OCA.Analytics.Navigation.addNavigationItem(data);
                const anchor = document.querySelector('#navigationDatasets a[data-id="' + data.id + '"][data-item_type="dataset"]');
                anchor?.click();
            })
            .catch(requestError => {
                button.classList.remove('loading');
                button.disabled = false;
                OCA.Analytics.Notification.notification('error', requestError.message);
            });
    },

    delete: function (reportId) {
        let requestUrl = OC.generateUrl('apps/analytics/dataset/') + reportId;
        fetch(requestUrl, {
            method: 'DELETE',
            headers: OCA.Analytics.headers()
        })
            .then(response => response.json())
            .then(data => {
                OCA.Analytics.Navigation.removeNavigationItem(reportId, 'dataset');
                OCA.Analytics.Navigation.handleOverviewButton();
            });
    },

    export: function () {
        window.open(OC.generateUrl('apps/analytics/report/dataset/') + OCA.Analytics.currentDataset, '_blank')
    },

    aiUpdate: function () {
        const reportId = parseInt(OCA.Analytics.currentDataset);
        let requestUrl = OC.generateUrl('apps/analytics/dataset/') + reportId + '/provider';
        fetch(requestUrl, {
            method: 'POST',
            headers: OCA.Analytics.headers()
        })
            .then(response => response.json())
            .then(data => {
                OCA.Analytics.Notification.notification('success', t('analytics', 'Done'));
            });
    },

    update: function () {
        const reportId = parseInt(OCA.Analytics.currentDataset);
        const button = document.getElementById('sidebarDatasetUpdateButton');
        button.classList.add('loading');
        button.disabled = true;

        const descriptor = OCA.Analytics.Dataset.Dataset.currentDescriptor;
        const isFlexible = OCA.Analytics.Flexible.isFlexible(descriptor);
        let requestUrl = OC.generateUrl('apps/analytics/dataset/') + reportId;
        let body;
        if (isFlexible) {
            const columns = OCA.Analytics.Dataset.Dataset.collectColumns(document.getElementById('flexibleDatasetSchemaColumns'));
            const error = OCA.Analytics.Dataset.Dataset.validateColumns(columns);
            if (error !== '') {
                OCA.Analytics.Notification.notification('error', error);
                button.classList.remove('loading');
                button.disabled = false;
                return;
            }
            requestUrl += '/schema';
            body = {
                expectedSchemaVersion: descriptor.schemaVersion,
                name: document.getElementById('sidebarDatasetName').value,
                columns: columns,
            };
        } else {
            body = {
                name: document.getElementById('sidebarDatasetName').value,
                subheader: document.getElementById('sidebarDatasetSubheader').value,
                dimension1: document.getElementById('sidebarDatasetDimension1').value,
                dimension2: document.getElementById('sidebarDatasetDimension2').value,
                value: document.getElementById('sidebarDatasetValue').value,
                aiIndex: document.getElementById('sidebarDatasetAiIndex').checked ? 1 : null,
            };
        }
        OCA.Analytics.Flexible.request(requestUrl, {
            method: 'PUT',
            headers: OCA.Analytics.headers(),
            body: JSON.stringify(body)
        }, t('analytics', 'Failed to save dataset'))
            .then(data => {
                button.classList.remove('loading');
                button.disabled = false;
                if (isFlexible) {
                    OCA.Analytics.Dataset.Dataset.currentDescriptor = data;
                }
                if (button.isConnected) document.getElementById('datasetTitle').textContent = body.name;
                OCA.Analytics.Navigation.init(reportId);
                OCA.Analytics.Notification.notification('success', t('analytics', 'Saved'));
            })
            .catch(error => {
                button.classList.remove('loading');
                button.disabled = false;
                OCA.Analytics.Notification.notification('error', error.message);
            });
    },
});
