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

OCA.Analytics.Panorama = {
    stories: {},
}
/**
 * @namespace OCA.Analytics.Navigation
 */
OCA.Analytics.Navigation = {
    setMobileNavigationOpen: function (open) {
        const navigation = document.getElementById('app-navigation');
        const toggle = document.getElementById('mobileNavigationToggle');
        navigation?.classList.toggle('analytics-mobile-navigation-open', open);
        toggle?.setAttribute('aria-expanded', String(open));
    },

    toggleMobileNavigation: function () {
        const navigation = document.getElementById('app-navigation');
        OCA.Analytics.Navigation.setMobileNavigationOpen(
            !navigation?.classList.contains('analytics-mobile-navigation-open')
        );
    },

    closeMobileNavigation: function () {
        OCA.Analytics.Navigation.setMobileNavigationOpen(false);
    },

    init: function (navigationItem) {
        document.getElementById('navigationDatasets').innerHTML = '<div style="text-align:center; padding-top:100px" class="get-metadata icon-loading"></div>';
        OCA.Analytics.Navigation.getNavigationContent(navigationItem);
    },

    getShortItemType: function (itemType) {
        if (itemType === 'dataset') {
            return 'd';
        }
        if (itemType === 'panorama') {
            return 'pa';
        }
        return 'r';
    },

    getNavigationTuple: function (itemType, id) {
        const shortItemType = OCA.Analytics.Navigation.getShortItemType(itemType);
        return [
            OC.generateUrl('apps/analytics/' + shortItemType + '/' + id),
            shortItemType,
            String(id)
        ];
    },

    getNavigationContent: function (navigationItem) {
        let requests = [];
        // always fetch datasets so they can be listed together with reports
        requests.push(fetch(OC.generateUrl('apps/analytics/dataset'), {
            method: 'GET',
            headers: OCA.Analytics.headers()
        }));

        requests.push(fetch(OC.generateUrl('apps/analytics/report'), {
            method: 'GET',
            headers: OCA.Analytics.headers()

        }));
        requests.push(fetch(OC.generateUrl('apps/analytics/panorama'), {
            method: 'GET',
            headers: OCA.Analytics.headers()
        }));

        Promise.all(requests)
            .then(responses => Promise.all(responses.map(r => r.json())))
            .then(responseData => {
                const datasets = responseData[0];
                const reports = responseData[1];
                const panoramas = responseData[2];

                OCA.Analytics.datasets = datasets;
                let data;
                if (Array.isArray(panoramas)) {
                    OCA.Analytics.stories = panoramas;
                    OCA.Analytics.reports = panoramas.concat(reports);
                    data = panoramas.concat(reports, datasets);
                } else {
                    OCA.Analytics.reports = reports;
                    data = reports.concat(datasets);
                }

                OCA.Analytics.Navigation.buildNavigation(data);

                if (navigationItem === undefined) {
                    OCA.Analytics.Navigation.collapseAllGroups();
                    OCA.Analytics.Navigation.showOverview();
                } else {
                    let navigationType = navigationItem[1]; // r, pa, d
                    let navigationId = navigationItem[2];
                    // Map short type to real item_type
                    const typeMap = {r: 'report', pa: 'panorama', d: 'dataset'};
                    const mappedType = typeMap[navigationType] || navigationType;

                    // Find the item with both id and item_type
                    const foundItem = data.find(
                        o => parseInt(o.id) === parseInt(navigationId) && o.item_type === mappedType
                    );

                    if (navigationId && foundItem) {
                        OCA.Analytics.Sidebar?.close?.();
                        const navigationItemElem = OCA.Analytics.Navigation.revealItem(mappedType, navigationId);
                        if (OCA.Analytics.isNewObject) {
                            OCA.Analytics.isNewObject = false;
                            document.querySelector(
                                '#navigationDatasets [data-id="' + navigationId + '"][data-item_type="' + mappedType + '"] #navigationMenuEdit'
                            ).click();
                        } else if (navigationItemElem) {
                            navigationItemElem.click();
                        }
                    }
                }
            });
    },

    sections: {report: 'section-reports', panorama: 'section-panoramas', dataset: 'section-datasets'},

    revealItem: function (itemType, id) {
        const anchor = document.querySelector(
            '#' + OCA.Analytics.Navigation.sections[itemType] + ' a[data-id="' + id + '"][data-item_type="' + itemType + '"]'
        );
        let parent = anchor?.parentElement;
        while (parent && parent.id !== 'navigationDatasets') {
            if (parent.classList.contains('collapsible')) {
                parent.classList.add('open');
            }
            parent = parent.parentElement;
        }
        return anchor;
    },

    buildNavigation: function (data = []) {
        OCA.Analytics.Sidebar?.close?.();
        const nav = document.getElementById('navigationDatasets');
        nav.innerHTML = '';

        nav.appendChild(OCA.Analytics.Navigation.buildOverviewButton());
        nav.appendChild(OCA.Analytics.Navigation.buildSection(t('analytics', 'Favorites'), 'section-favorites', 'icon-analytics-star'));
        nav.appendChild(OCA.Analytics.Navigation.buildSection(t('analytics', 'Panoramas'), 'section-panoramas', 'icon-analytics-panorama'));
        nav.appendChild(OCA.Analytics.Navigation.buildSection(t('analytics', 'Reports'), 'section-reports', 'icon-analytics-report'));
        nav.appendChild(OCA.Analytics.Navigation.buildSection(t('analytics', 'Datasets'), 'section-datasets', 'icon-analytics-dataset'));

        for (let navigation of data) {
            // always render the item in its original section
            OCA.Analytics.Navigation.buildNavigationRow(navigation, OCA.Analytics.Navigation.sections[navigation.item_type]);

            // additionally show favorites in the favorites section
            if (parseInt(navigation.favorite) === 1 &&
                parseInt(navigation.type) !== OCA.Analytics.TYPE_GROUP) {
                OCA.Analytics.Navigation.buildNavigationRow(navigation, 'section-favorites');
            }
        }

        nav.appendChild(OCA.Analytics.Navigation.buildNewGroupPlaceholder());
        nav.appendChild(OCA.Analytics.Navigation.buildSettingsButton());
    },

    buildSettingsButton: function () {
        let li = document.createElement('li');
        li.classList.add('pinned');
        let navigationEntrydiv = document.createElement('div');
        navigationEntrydiv.classList.add('app-navigation-entry');
        const button = document.createElement('button');
        button.type = 'button';
        button.classList.add('icon-analytics-settings', 'analytics-navigation-icon');
        button.id = 'settingsButton';
        button.setAttribute('aria-controls', 'app-settings-content');
        button.setAttribute('aria-expanded', String(document.getElementById('app-settings-content').style.display !== 'none'));
        button.addEventListener('click', OCA.Analytics.Navigation.handleSettingsButton);
        button.innerText = t('analytics', 'Settings');

        li.appendChild(navigationEntrydiv);
        navigationEntrydiv.appendChild(button);
        return li;
    },

    buildNewGroupPlaceholder: function () {
        let li = document.createElement('li');
        li.style.visibility = 'hidden';
        li.id = 'NewGroupPlaceholder';

        const div = document.createElement('div');
        div.classList.add('app-navigation-entry');

        let a = document.createElement('a');
        a.classList.add('icon-folder', 'svg');
        a.innerText = t('analytics', 'New group');
        a.style.fontStyle = 'italic';
        a.addEventListener("drop", OCA.Analytics.Navigation.Drag.drop_newGroup_handler);
        a.addEventListener("dragover", OCA.Analytics.Navigation.Drag.dragover_handler);
        a.addEventListener("dragleave", OCA.Analytics.Navigation.Drag.dragleave_handler);

        div.appendChild(a);
        li.appendChild(div);
        return li;
    },

    // Overview remains a standalone entry. Using buildSection would add a collapsible
    // wrapper which does not fit this single-link element.
    buildOverviewButton: function () {
        const createNavEntry = (id, href, className, text, eventHandler) => {
            let div = document.createElement('div');
            div.classList.add('app-navigation-entry');

            let a = document.createElement('a');
            a.id = id;
            a.setAttribute('href', href);
            a.classList.add(className, 'analytics-navigation-icon');
            a.innerText = text;
            if (eventHandler) a.addEventListener('click', eventHandler);

            div.appendChild(a);
            return div;
        };

        let li = document.createElement('li');
        li.style.marginBottom = "20px";

        const datatype = OCA.Analytics.isPanorama ? 'pa' : '';
        const hrefPrimary = OC.generateUrl('apps/analytics/' + datatype);
        const primaryClass = 'icon-analytics-overview';
        const primaryText = t('analytics', 'Overview');

        li.appendChild(createNavEntry('overviewButton', hrefPrimary, primaryClass, primaryText, OCA.Analytics.Navigation.handleOverviewButton));

        return li;
    },

    buildSection: function (title, id, icon = 'icon-folder', open = false, closable = true) {
        let li = document.createElement('li');
        li.classList.add('collapsible');
        if (open) {
            li.classList.add('open');
        }
        li.dataset.sectionId = id;
        let div = document.createElement('div');
        div.classList.add('app-navigation-entry');
        let a = document.createElement('a');
        a.classList.add(icon, 'svg', 'analytics-navigation-icon');
        a.innerText = title;
        a.setAttribute('href', '#');
        if (closable) {
            a.addEventListener('click', OCA.Analytics.Navigation.handleGroupClicked);
        }
        div.appendChild(a);
        li.appendChild(div);
        let ul = document.createElement('ul');
        ul.id = id;
        li.appendChild(ul);
        return li;
    },

    setNavigationName: function (anchor, name) {
        const label = document.createElement('bdi');
        label.dir = 'auto';
        label.textContent = name;
        anchor.replaceChildren(label);
    },

    buildNavigationRow: function (data, rootListId = 'navigationDatasets') {
        let li = document.createElement('li');
        let navigationEntryDiv = document.createElement('div');
        navigationEntryDiv.classList.add('app-navigation-entry');
        let typeIcon;
        let typeINT = parseInt(data['type']);

        let datatype;
        if (data['item_type'] === 'dataset') {
            datatype = 'd';
        } else if (data['item_type'] === 'panorama') {
            datatype = 'pa';
        } else {
            datatype = 'r';
        }

        let a = document.createElement('a');
        a.setAttribute('href', OC.generateUrl('apps/analytics/' + datatype + '/' + data['id']));
        a.style.position = 'relative';

        // make reports except folders drag-able
        a.draggable = false;
        if (typeINT !== OCA.Analytics.TYPE_GROUP) {
            a.draggable = true;
            a.addEventListener("dragstart", OCA.Analytics.Navigation.Drag.dragstart_handler);
            a.addEventListener("drop", OCA.Analytics.Navigation.Drag.drop_onReport_handler);
            a.addEventListener("dragover", OCA.Analytics.Navigation.Drag.dragover_report_handler);
            a.addEventListener("dragleave", OCA.Analytics.Navigation.Drag.dragleave_report_handler);
        }

        if (typeINT === OCA.Analytics.TYPE_GROUP) {
            typeIcon = 'icon-folder';
            li.classList.add('collapsible');
            a.addEventListener("drop", OCA.Analytics.Navigation.Drag.drop_handler);
            a.addEventListener("dragover", OCA.Analytics.Navigation.Drag.dragover_handler);
            a.addEventListener("dragleave", OCA.Analytics.Navigation.Drag.dragleave_handler);
        } else if (rootListId === 'section-favorites') {
            // Favorites mix item types, so their icons provide useful context.
            if (data['item_type'] === 'dataset') {
                typeIcon = 'icon-analytics-dataset';
            } else if (data['item_type'] === 'panorama') {
                typeIcon = 'icon-analytics-panorama';
            } else {
                typeIcon = 'icon-analytics-report';
            }
        }

        if (data['isShare'] === 1 && typeINT !== OCA.Analytics.TYPE_GROUP) {
            typeIcon = 'icon-shared';
        }

        if (typeIcon) {
            a.classList.add(typeIcon, 'svg', 'analytics-navigation-icon');
        } else {
            a.classList.add('analytics-navigation-label');
        }

        // also add items to the navigation menu
        OCA.Analytics.Navigation.setNavigationName(a, data['name']);
        a.dataset.id = data['id'];
        a.dataset.type = data['type'];
        a.dataset.name = data['name'];
        a.dataset.parent = data['parent'];
        a.dataset.item_type = data['item_type'];
        if (data['permissions']) {
            a.dataset.permissons = data['permissions'];
        }
        li.appendChild(navigationEntryDiv);
        navigationEntryDiv.appendChild(a);

        let ulSublist = document.createElement('ul');
        ulSublist.id = 'dataset-' + data['item_type'] + '-' + data['id'];

        if (parseInt(data['favorite']) === 1 && rootListId !== 'section-favorites') {
            let divFav = OCA.Analytics.Navigation.buildFavoriteIcon(data['id'], data['name'])
            a.appendChild(divFav);
        }

        if (data['item_type'] === 'dataset') {
            let divUtilsDataset = OCA.Analytics.Navigation.buildNavigationUtilsDataset(data);
            navigationEntryDiv.appendChild(divUtilsDataset);
        }

        let divUtils = OCA.Analytics.Navigation.buildNavigationUtils(data);
        let divMenu = OCA.Analytics.Navigation.buildNavigationMenu(data);
        if (divMenu.firstElementChild.firstElementChild.childElementCount !== 0) {
            // do not add an empty menu. can occur for e.g. shared group folders
            navigationEntryDiv.appendChild(divUtils);
            navigationEntryDiv.appendChild(divMenu);
        }

        if (typeINT === OCA.Analytics.TYPE_GROUP) {
            li.appendChild(ulSublist);
            li.dataset.id = data['id'];
            li.dataset.item_type = data['item_type'];
            a.addEventListener('click', OCA.Analytics.Navigation.handleGroupClicked);
        } else {
            a.addEventListener('click', OCA.Analytics.Navigation.handleNavigationClicked);
        }

        // add navigation row to navigation list or to an existing parent node
        let categoryList;

        if (
            rootListId !== 'section-favorites' &&
            parseInt(data['parent']) !== 0 &&
            document.getElementById('dataset-' + data['item_type'] + '-' + data['parent'])
        ) {
            categoryList = document.getElementById('dataset-' + data['item_type'] + '-' + data['parent']);
            categoryList.appendChild(li);
        } else {
            categoryList = document.getElementById(rootListId);
            if (parseInt(data['favorite']) === 1) {
                categoryList.prepend(li);
            } else {
                categoryList.appendChild(li);
            }
        }
    },

    buildFavoriteIcon: function (id, name) {
        let divFav = document.createElement('div');
        divFav.classList.add('favorite-mark');
        divFav.id = 'fav-' + id;
        let spanFav = document.createElement('span');
        spanFav.classList.add('icon', 'icon-starred', 'favorite-star');
        spanFav.dataset.testing = 'favI' + name;
        divFav.appendChild(spanFav)
        return divFav;
    },

    updateFavoriteUI: function (datasetId, itemType, isFavorite) {
        const anchors = document.querySelectorAll(
            '#navigationDatasets a[data-id="' + datasetId + '"][data-item_type="' + itemType + '"]'
        );
        anchors.forEach(anchor => {
            const favMark = anchor.querySelector('#fav-' + datasetId);
            if (isFavorite === 'true' && !anchor.closest('#section-favorites')) {
                if (!favMark) {
                    anchor.appendChild(OCA.Analytics.Navigation.buildFavoriteIcon(datasetId, ''));
                }
            } else if (favMark) {
                favMark.remove();
            }
        });

        const menus = document.querySelectorAll(
            '.app-navigation-entry-menu[data-id="' + datasetId + '"][data-item_type="' + itemType + '"] #navigationMenueFavorite'
        );
        menus.forEach(menuItem => {
            const icon = menuItem.firstElementChild;
            if (isFavorite === 'true') {
                icon.classList.replace('icon-star', 'icon-starred');
                menuItem.children[1].innerHTML = t('analytics', 'Remove from favorites');
            } else {
                icon.classList.replace('icon-starred', 'icon-star');
                menuItem.children[1].innerHTML = t('analytics', 'Add to favorites');
            }
        });
    },

    buildNavigationUtilsDataset: function (data) {
        let divUtils = document.createElement('div');
        divUtils.classList.add('app-navigation-entry-utils');
        let ulUtils = document.createElement('ul');

        // add indicator when a schedule is existing
        if (data.schedules && parseInt(data.schedules) !== 0) {
            let liScheduleButton = document.createElement('li');
            liScheduleButton.classList.add('app-navigation-entry-utils-menu-button', 'scheduled-indicator');
            let ScheduleButton = document.createElement('button');
            ScheduleButton.classList.add('icon-history', 'toolTip');
            ScheduleButton.setAttribute('title', t('analytics', 'Scheduled data load'));
            liScheduleButton.appendChild(ScheduleButton);
            ulUtils.appendChild(liScheduleButton);
        }
        divUtils.appendChild(ulUtils);

        return divUtils;
    },

    buildNavigationUtils: function (data) {
        let divUtils = document.createElement('div');
        divUtils.classList.add('app-navigation-entry-utils');
        let ulUtils = document.createElement('ul');

        let liMenuButton = document.createElement('li');
        liMenuButton.classList.add('app-navigation-entry-utils-menu-button');
        let button = document.createElement('button');
        button.addEventListener('click', OCA.Analytics.Navigation.handleOptionsClicked);
        button.dataset.id = data.id;
        button.dataset.name = data.name;
        button.dataset.type = data.type;
        button.ariaLabel = data.name;
        button.classList.add('menuButton');
        liMenuButton.appendChild(button);
        ulUtils.appendChild(liMenuButton);
        divUtils.appendChild(ulUtils);

        return divUtils;
    },

    buildNavigationMenu: function (data) {
        // clone the DOM template
        let navigationMenu = document.importNode(document.getElementById('templateNavigationMenu').content, true);

        let menu = navigationMenu.getElementById('navigationMenu');
        menu.dataset.id = data['id'];
        menu.dataset.type = data['type'];
        menu.dataset.name = data['name'];
        menu.dataset.item_type = data['item_type'];

        let edit = navigationMenu.getElementById('navigationMenuEdit');
        edit.addEventListener('click', OCA.Analytics.Navigation.handleBasicSettingsClicked);
        edit.dataset.testing = 'basic' + data['name'];

        let newGroup = navigationMenu.getElementById('navigationMenuNewGroup');
        newGroup.addEventListener('click', OCA.Analytics.Navigation.handleNewGroupClicked);
        newGroup.dataset.testing = 'newGroup' + data['name'];
        newGroup.dataset.id = data['id'];

        let share = navigationMenu.getElementById('navigationMenuShare');
        share.addEventListener('click', OCA.Analytics.Share.buildShareModal);
        share.dataset.testing = 'share' + data['name'];
        share.dataset.id = data['id'];

        let dataset = navigationMenu.getElementById('navigationMenuAdvanced');
        dataset.addEventListener('click', OCA.Analytics.Navigation.handleAdvancedClicked);
        dataset.dataset.testing = 'advanced' + data['name'];
        dataset.dataset.dataset = data.dataset;

        let rename = navigationMenu.getElementById('navigationMenuRename');
        rename.addEventListener('click', OCA.Analytics.Navigation.handleRenameClicked);
        rename.dataset.testing = 'rename' + data['name'];

        let favorite = navigationMenu.getElementById('navigationMenueFavorite');
        favorite.addEventListener('click', OCA.Analytics.Navigation.handleFavoriteClicked);
        favorite.dataset.testing = 'fav' + data['name'];

        if (parseInt(data.favorite) === 1) {
            favorite.firstElementChild.classList.replace('icon-star', 'icon-starred');
            favorite.children[1].innerText = t('analytics', 'Remove from favorites');
        }

        let deleteReport = navigationMenu.getElementById('navigationMenuDelete');
        deleteReport.dataset.id = data['id'];
        deleteReport.addEventListener('click', OCA.Analytics.Navigation.handleDeleteButton);

        let unshareReport = navigationMenu.getElementById('navigationMenuUnshare');
        unshareReport.dataset.shareId = data.shareId;
        unshareReport.addEventListener('click', OCA.Analytics.Navigation.handleUnshareButton);

        let separator = navigationMenu.getElementById('navigationMenueSeparator');

        // not shared
        if (data['isShare'] === undefined
            || parseInt(data['isShare']) === OCA.Analytics.SHARE_TYPE_GROUP) {
            unshareReport.parentElement.remove();
        }

        // is shared
        if (data['isShare'] !== undefined) {
            rename.remove();
            separator.remove();
            deleteReport.parentElement.remove();
            dataset.parentElement.remove();
            newGroup.parentElement.remove();
            share.parentElement.remove();
            if (parseInt(data['type']) === OCA.Analytics.TYPE_GROUP) {
                edit.parentElement.remove();
            }
        }

        if (parseInt(data['type']) !== OCA.Analytics.TYPE_INTERNAL_DB) {
            dataset.parentElement.remove();
        }

        if (parseInt(data['type']) === OCA.Analytics.TYPE_GROUP) {
            edit.parentElement.remove();
            favorite.parentElement.remove();
            newGroup.parentElement.remove();
            deleteReport.children[1].innerHTML = t('analytics', 'Delete folder');
        } else if (data['item_type'] === 'panorama') {
            edit.parentElement.remove();
        } else if (data['item_type'] === 'dataset') {
            edit.parentElement.remove();
            share.parentElement.remove();
            dataset.parentElement.remove();
        }

        return navigationMenu;
    },

    /**
     * Warn about unsaved changes before leaving the current view
     * and offer to save the report using the existing notification system.
     *
     * @param {Function} callback function to execute when the user continues
     */
    confirmNavigation: async function (callback) {
        const pending = OCA.Analytics.Filter.pendingSave;
        if (pending) {
            // A toolbar save is already writing this view. Only follow the latest click.
            pending.reload = false;
            pending.destination = callback;
            if (!await pending.result || pending.destination !== callback) return;
        }
        if (OCA.Analytics.unsavedChanges === true) {
            OCA.Analytics.Notification.confirm(
                t('analytics', 'Leaving this report?'),
                t('analytics', 'You have unsaved changes. If you leave now, your changes will be lost.'),
                async function () {
                    OCA.Analytics.Sidebar.Backend.setButtonBusy(saveBtn, true);
                    cancelBtn.disabled = true;
                    const saved = await OCA.Analytics.Filter.handleSaveButton({reload: false});
                    if (!saveBtn.isConnected) return;
                    if (!saved || OCA.Analytics.unsavedChanges) {
                        OCA.Analytics.Sidebar.Backend.setButtonBusy(saveBtn, false);
                        cancelBtn.disabled = false;
                        saveBtn.focus();
                        return;
                    }
                    OCA.Analytics.Notification.dialogClose();
                    callback();
                }
            );

            const saveBtn = document.getElementById('analyticsDialogBtnGo');
            saveBtn.innerText = t('analytics', 'Save');
            const cancelBtn = document.getElementById('analyticsDialogBtnCancel');
            cancelBtn.innerText = t('analytics', 'Discard');
            cancelBtn.addEventListener('click', () => {
                OCA.Analytics.unsavedChanges = false;
                callback();
            }, {once: true});
        } else {
            callback();
        }
    },

    leaveCurrentView: function () {
        if (OCA.Analytics.currentContentType === 'report') {
            OCA.Analytics.Report.Backend.stop();
            OCA.Analytics.Report.destroyVisualizations();
        } else if (OCA.Analytics.currentContentType === 'intro') {
            OCA.Analytics.Dashboard.clearFavorites();
        } else if (OCA.Analytics.currentContentType === 'panorama') {
            OCA.Analytics.Panorama.clearPages();
            OCA.Analytics.editMode = false;
            OCA.Analytics.Panorama.removeEditableTextBoxes();
        }
    },

    showOverview: function () {
        OCA.Analytics.Navigation.leaveCurrentView();
        OCA.Analytics.Dashboard.init();
        OCA.Analytics.Recent.load();
    },

    handleOverviewButton: function (evt) {
        const navigate = () => {
            // Only an explicit Overview click should collapse folders. Deletions reuse this view.
            if (evt) {
                history.pushState(null, '', evt.target.href);
                OCA.Analytics.Navigation.collapseAllGroups();
            }
            OCA.Analytics.Navigation.closeMobileNavigation();
            OCA.Analytics.Sidebar?.close?.();
            if (document.querySelector('#navigationDatasets .active')) {
                document.querySelector('#navigationDatasets .active').classList.remove('active');
            }
            OCA.Analytics.Navigation.showOverview();
        };

        evt?.preventDefault();
        OCA.Analytics.Navigation.confirmNavigation(navigate);
    },

    handleNavigationClicked: function (evt) {
        // ToDo: change app.js to register handler
        const navigate = () => {
            // The first-start redirect displays the demo automatically. Drop its fragment when setting the normal URL.
            const firstStart = window.location.href === evt.target.href + '#first-start';
            history.pushState(null, '', evt.target.href);
            OCA.Analytics.Navigation.closeMobileNavigation();

            if (document.querySelector('.app-navigation-entry-menu.open') !== null) {
                document.querySelector('.app-navigation-entry-menu.open').classList.remove('open');
            }
            let activeCategory = document.querySelector('#navigationDatasets .active');
            if (evt) {
                if (activeCategory) {
                    activeCategory.classList.remove('active');
                }
                evt.target.parentElement.classList.add('active');
            }

            let type = evt.target.dataset.item_type;
            let handler = OCA.Analytics.handlers['navigationClicked']?.[type];
            if (handler) {
                OCA.Analytics.Navigation.leaveCurrentView();
                handler(evt);
                if (!firstStart) OCA.Analytics.Recent.record(type, evt.target.dataset.id);
            }
        };

        evt.preventDefault();
        OCA.Analytics.Navigation.confirmNavigation(navigate);
    },

    handleOptionsClicked: function (evt) {
        OCA.Analytics.Report?.hideReportMenu?.();
        let openMenu;
        if (document.querySelector('.app-navigation-entry-menu.open') !== null) {
            openMenu = document.querySelector('.app-navigation-entry-menu.open').previousElementSibling.firstElementChild.firstElementChild.firstElementChild.dataset.id;
            document.querySelector('.app-navigation-entry-menu.open').classList.remove('open');
        }
        if (openMenu !== evt.target.dataset.id) {
            evt.target.parentElement.parentElement.parentElement.nextElementSibling.classList.add('open');
        }
    },

    handleBasicSettingsClicked: function (evt) {
        if (document.querySelector('.app-navigation-entry-menu.open') !== null) {
            document.querySelector('.app-navigation-entry-menu.open').classList.remove('open');
        }
        evt.stopPropagation();

        const menu = evt.target.closest('#navigationMenu');
        const id = menu.dataset.id;
        const type = menu.dataset.item_type;
        const anchor = document.querySelector(
            '#navigationDatasets a[data-id="' + id + '"][data-item_type="' + type + '"]'
        );
        if (anchor.parentElement.classList.contains('active') === false) {
            anchor?.click();
        }

        OCA.Analytics.Sidebar?.showSidebar?.(evt);
    },

    handleNewGroupClicked: function (evt) {
        if (document.querySelector('.app-navigation-entry-menu.open') !== null) {
            document.querySelector('.app-navigation-entry-menu.open').classList.remove('open');
        }
        evt.stopPropagation();
        OCA.Analytics.Sidebar.Report.createGroup({
            id: evt.target.parentElement.dataset.id,
            itemType: evt.target.parentElement.dataset.item_type,
        });
    },


    handleAdvancedClicked: function (evt) {
        if (document.querySelector('.app-navigation-entry-menu.open') !== null) {
            document.querySelector('.app-navigation-entry-menu.open').classList.remove('open');
        }
        evt.stopPropagation();

        const datasetId = evt.target.closest('a').dataset.dataset;
        const anchor = OCA.Analytics.Navigation.revealItem('dataset', datasetId);

        if (anchor) {
            anchor.click();
        } else if (datasetId !== undefined) {
            const datasetUrl = '/' + datasetId;
            window.location = OC.generateUrl('apps/analytics/d') + datasetUrl;
        }
    },

    saveFavorite: function (endpoint, id, favorite) {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', OC.generateUrl('apps/analytics/' + endpoint + '/' + id, true), true);
        xhr.setRequestHeader('requesttoken', OC.requestToken);
        xhr.setRequestHeader('OCS-APIREQUEST', 'true');
        xhr.setRequestHeader('Content-type', 'application/x-www-form-urlencoded');
        xhr.send('favorite=' + favorite);
    },

    handleFavoriteClicked: function (evt) {
        const menu = evt.target.closest('div');
        const datasetId = menu.dataset.id;
        const itemType = menu.dataset.item_type;
        const isAdding = evt.target.parentNode.firstElementChild.classList.contains('icon-star');

        let isFavorite = 'false';

        if (isAdding) {
            isFavorite = 'true';

            // add item to favorites section if not present
            const existing = document.querySelector('#section-favorites [data-id="' + datasetId + '"][data-item_type="' + itemType + '"]');
            if (!existing && itemType !== 'dataset') {
                const entry = OCA.Analytics.Navigation.findItem(itemType, datasetId);
                if (entry) {
                    OCA.Analytics.Navigation.buildNavigationRow(entry, 'section-favorites');
                }
            }

        } else {

            // remove item from favorites section
            const favItem = document.querySelector('#section-favorites [data-id="' + datasetId + '"][data-item_type="' + itemType + '"]');
            if (favItem) favItem.parentElement.remove();
        }

        OCA.Analytics.Navigation.updateFavoriteUI(datasetId, itemType, isAdding ? 'true' : 'false');

        const handler = OCA.Analytics.handlers['favoriteUpdate']?.[itemType];
        if (handler) {
            handler(datasetId, isFavorite);
        }
        const openMenu = document.querySelector('.app-navigation-entry-menu.open');
        if (openMenu) {
            openMenu.classList.remove('open');
        }
    },


    handleGroupClicked: function (evt) {
        const li = evt.currentTarget.closest('li.collapsible');
        /*if (li.dataset.sectionId === 'section-favorites') {
            // favorites are always open and not collapsible
            evt.preventDefault();
            return;
        }*/

        if (li.classList.contains('open')) {
            li.classList.remove('open');
        } else {
            // Only close other root sections when toggling a root section
            if (li.dataset.sectionId) {
                document.querySelectorAll('#navigationDatasets > li.collapsible[data-section-id]')
                    .forEach(node => {
                        if (node !== li) {
                            node.classList.remove('open');
                        }
                    });
            } else if (li.closest('#section-reports')) {
                document.querySelectorAll('#section-reports li.collapsible.open')
                    .forEach(node => {
                        if (!node.contains(li)) {
                            node.classList.remove('open');
                        }
                    });
            }
            li.classList.add('open');
        }
        evt.preventDefault();
    },

    handleImportButton: function () {
        const fileInput = document.getElementById('importFile');
        const importButton = document.getElementById('newMenuImport');
        fileInput.click();
        fileInput.value = '';
        fileInput.onchange = async () => {
            const file = fileInput.files[0];
            if (!file) {
                return;
            }
            OCA.Analytics.Sidebar.Backend.setButtonBusy(importButton, true);
            const reader = new FileReader();
            reader.readAsText(file);
            reader.onload = async () => {
                OCA.Analytics.Sidebar.Report.import(null, reader.result, importButton);
                fileInput.value = '';
            };
            reader.onerror = () => {
                OCA.Analytics.Notification.notification('error', t('analytics', 'Import failed'));
                OCA.Analytics.Sidebar.Backend.setButtonBusy(importButton, false);
            };
        }, {once: true};
    },

    handleSettingsButton: function () {
        const appSettingsContent = document.getElementById('app-settings-content');
        appSettingsContent.style.display = appSettingsContent.style.display === 'none' ? 'block' : 'none';
        document.getElementById('settingsButton').setAttribute('aria-expanded', String(appSettingsContent.style.display !== 'none'));
    },

    findItem: function (type, id) {
        const items = type === 'dataset' ? OCA.Analytics.datasets : OCA.Analytics.reports;
        return items.find(row => row.item_type === type && Number(row.id) === Number(id));
    },

    addNavigationItem: function (item, reveal = true) {
        if (!item.item_type) item.item_type = 'report';

        // A concurrent refresh may already have loaded the newly created item.
        if (!OCA.Analytics.Navigation.findItem(item.item_type, item.id)) {
            const items = item.item_type === 'dataset' ? OCA.Analytics.datasets : OCA.Analytics.reports;
            items.push(item);
            if (item.item_type === 'panorama') OCA.Analytics.stories.push(item);
        }
        const section = OCA.Analytics.Navigation.sections[item.item_type];
        if (!document.querySelector('#' + section + ' a[data-item_type][data-id="' + item.id + '"]')) {
            OCA.Analytics.Navigation.buildNavigationRow(item, section);
        }
        if (!reveal) return;

        const rootLi = document.querySelector('#navigationDatasets li.collapsible[data-section-id="' + section + '"]');
        if (rootLi) {
            document.querySelectorAll('#navigationDatasets > li.collapsible[data-section-id]')
                .forEach(node => {
                    if (node !== rootLi && node.dataset.sectionId !== 'section-favorites') {
                        node.classList.remove('open');
                    }
                });
        }
        OCA.Analytics.Navigation.revealItem(item.item_type, item.id);
    },

    removeNavigationItem: function (id, itemType) {
        document.querySelectorAll('#navigationDatasets a[data-id="' + id + '"][data-item_type="' + itemType + '"]').forEach(anchor => {
            const li = anchor.closest('li');
            if (li) li.remove();
        });

        if (itemType === 'dataset') {
            OCA.Analytics.datasets = OCA.Analytics.datasets.filter(d => parseInt(d.id) !== parseInt(id));
        } else if (itemType === 'panorama') {
            OCA.Analytics.stories = OCA.Analytics.stories.filter(p => parseInt(p.id) !== parseInt(id));
            OCA.Analytics.reports = OCA.Analytics.reports.filter(r => !(parseInt(r.id) === parseInt(id) && r.item_type === 'panorama'));
        } else {
            OCA.Analytics.reports = OCA.Analytics.reports.filter(r => !(parseInt(r.id) === parseInt(id) && r.item_type !== 'panorama'));
        }
    },

    handleDeleteButton: function (evt) {
        const menu = evt.target.closest('#navigationMenu');
        const type = menu?.dataset.item_type;
        const handler = OCA.Analytics.handlers['delete']?.[type];
        if (handler) {
            handler(evt);
        }
    },

    handleUnshareButton: function (evt) {
        let shareId = evt.target.parentNode.dataset.shareId;


        let xhr = new XMLHttpRequest();
        xhr.open('DELETE', OC.generateUrl('apps/analytics/share/' + shareId, true), true);
        xhr.setRequestHeader('requesttoken', OC.requestToken);
        xhr.setRequestHeader('OCS-APIREQUEST', 'true');
        xhr.setRequestHeader('Content-type', 'application/x-www-form-urlencoded');

        xhr.onreadystatechange = function () {
            if (xhr.readyState === 4) {
                OCA.Analytics.Navigation.init();
            }
        };

        xhr.send();
    },

    handleRenameClicked: function (evt) {
        evt.preventDefault();
        if (document.querySelector('.app-navigation-entry-menu.open') !== null) {
            document.querySelector('.app-navigation-entry-menu.open').classList.remove('open');
        }
        const anchor = evt.target.closest('.app-navigation-entry').querySelector('a[data-item_type]');
        if (!anchor) return;
        OCA.Analytics.Navigation.makeNameEditable(anchor);
    },

    makeNameEditable: function (anchor) {
        if (anchor.dataset.editing === 'true') return;
        anchor.dataset.editing = 'true';
        anchor.style.overflow = 'visible';
        anchor.style.display = 'inline-flex';
        anchor.style.alignItems = 'center';
        anchor.dataset.oldHtml = anchor.innerHTML;
        const menuBtn = anchor.parentElement.querySelector('.menuButton');
        if (menuBtn) {
            anchor.dataset.menuDisplay = menuBtn.style.display;
            menuBtn.style.display = 'none';
        }

        const input = document.createElement('input');
        input.type = 'text';
        input.dir = 'auto';
        input.value = anchor.dataset.name || anchor.textContent.trim();
        input.classList.add('navigationRenameInput');
        input.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                OCA.Analytics.Navigation.confirmRename(anchor);
            } else if (e.key === 'Escape') {
                e.preventDefault();
                OCA.Analytics.Navigation.finishRename(anchor);
            }
        });

        const ok = document.createElement('span');
        ok.classList.add('icon', 'icon-checkmark');
        ok.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            OCA.Analytics.Navigation.confirmRename(anchor);
        });

        const cancel = document.createElement('span');
        cancel.classList.add('icon', 'icon-close');
        cancel.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            OCA.Analytics.Navigation.finishRename(anchor);
        });

        anchor.innerHTML = '';
        anchor.appendChild(input);
        anchor.appendChild(ok);
        anchor.appendChild(cancel);
        input.focus();
    },

    confirmRename: async function (anchor) {
        const input = anchor.querySelector('input');
        const newName = input.value.trim();
        if (newName === '') {
            OCA.Analytics.Navigation.finishRename(anchor);
            return;
        }
        const id = anchor.dataset.id;
        const oldName = anchor.dataset.name;
        const itemType = anchor.dataset.item_type;
        const renameSuccessful = await OCA.Analytics.Navigation.renameBackend(itemType, id, newName);
        if (!renameSuccessful) {
            input.focus();
            input.select();
            return;
        }

        OCA.Analytics.Navigation.finishRename(anchor);
        OCA.Analytics.Navigation.updateItemName(itemType, id, newName);
        if (OCA.Analytics.currentContentType !== itemType ||
            !document.querySelector('#navigationDatasets .active > a[data-id="' + id + '"][data-item_type="' + itemType + '"]')) return;
        const header = document.getElementById(itemType === 'dataset' ? 'datasetTitle' : itemType + 'Header');
        header.textContent = newName;
        if (itemType !== 'dataset') document.title = newName + ' - ' + OCA.Analytics.initialDocumentTitle;
        if (itemType === 'panorama') OCA.Analytics.currentPanorama.name = newName;
        if (itemType === 'report' && OCA.Analytics.currentReportData.options) OCA.Analytics.currentReportData.options.name = newName;
        const field = document.getElementById(itemType === 'dataset' ? 'sidebarDatasetName' : 'sidebarReportName');
        if (field && field.value === oldName) field.value = newName;
        if (itemType === 'report') document.getElementById('sidebarTitle').textContent = newName;
    },

    finishRename: function (anchor) {
        anchor.innerHTML = anchor.dataset.oldHtml;
        const menuBtn = anchor.parentElement.querySelector('.menuButton');
        if (menuBtn) {
            menuBtn.style.display = anchor.dataset.menuDisplay || '';
        }
        anchor.style.overflow = '';
        anchor.style.display = '';
        anchor.style.alignItems = '';
        anchor.dataset.editing = 'false';
        delete anchor.dataset.oldHtml;
        anchor.dataset.menuDisplay = '';
    },

    updateItemName: function (type, id, name) {
        const item = OCA.Analytics.Navigation.findItem(type, id);
        if (item) item.name = name;

        // Favorites and the original sidebar row represent the same item.
        const selector = 'a[data-id="' + id + '"][data-item_type="' + type + '"]';
        for (const link of document.querySelectorAll('#navigationDatasets ' + selector)) {
            link.dataset.name = name;
            const label = link.querySelector('bdi');
            if (label) label.textContent = name;
            const entry = link.parentElement;
            const menu = entry.querySelector('#navigationMenu');
            if (menu) menu.dataset.name = name;
            const button = entry.querySelector('.menuButton');
            if (button) {
                button.ariaLabel = name;
                button.dataset.name = name;
            }
        }
        for (const link of document.querySelectorAll('#analytics-content-intro ' + selector)) {
            link.title = name;
            link.querySelector('.analytics-overview-name').textContent = name;
        }
        const card = document.querySelector('#analyticsWidgetItem-' + type + '-' + id + ' .analyticsWidgetReport');
        if (card) card.textContent = name;
    },

    renameBackend: async function (itemType, id, newName) {
        try {
            const url = OC.generateUrl('apps/analytics/' + itemType + '/' + id + '/rename');
            const response = await fetch(url, {
                method: 'PUT',
                headers: OCA.Analytics.headers(),
                body: JSON.stringify({name: newName})
            });
            const responseText = await response.text();
            let responseData = responseText;
            if (responseText !== '') {
                try {
                    responseData = JSON.parse(responseText);
                } catch (parseError) {
                }
            }

            if (!response.ok || (responseData !== true && responseData !== 'true' && responseData !== '1' && responseData !== 1)) {
                throw new Error(
                    typeof responseData === 'string' && responseData !== ''
                        ? responseData
                        : t('analytics', 'Request could not be processed')
                );
            }

            return true;
        } catch (e) {
            console.error('Failed to rename navigation item', e);
            OCA.Analytics.Notification.notification('error', e.message || t('analytics', 'Request could not be processed'));
            return false;
        }
    },

    collapseAllGroups: function () {
        document.querySelectorAll('#navigationDatasets li.collapsible.open').forEach(li => {
            li.classList.remove('open');
        });
    },


};
/**
 * @namespace OCA.Analytics.Navigation.Drag
 */
OCA.Analytics.Navigation.Drag = {
    dragObject: null,

    dragstart_handler: function (ev) {
        ev.dataTransfer.setData("id", ev.target.dataset.id);
        if (ev.target.dataset.item_type) {
            ev.dataTransfer.setData("item_type", ev.target.dataset.item_type);
        }
        ev.effectAllowed = "copyMove";
        OCA.Analytics.Navigation.Drag.dragObject = ev.target;
        document.getElementById('NewGroupPlaceholder').style.visibility = 'initial';
    },

    dragend_handler: function (ev) {
        ev.dataTransfer.clearData();
    },

    drop_handler: function (ev) {
        ev.preventDefault();
        OCA.Analytics.Navigation.Drag.addItemToGroup(
            this.dataset.id,
            ev.dataTransfer.getData("item_type"),
            ev.dataTransfer.getData("id")
        );
        ev.currentTarget.style.background = "";
    },

    drop_onReport_handler: function (ev) {
        ev.preventDefault();
        OCA.Analytics.Navigation.Drag.addItemToGroup(
            this.dataset.parent,
            ev.dataTransfer.getData("item_type"),
            ev.dataTransfer.getData("id")
        );
        ev.currentTarget.style.background = "";
    },

    drop_newGroup_handler: function (ev) {
        ev.preventDefault();
        const item = {
            id: ev.dataTransfer.getData("id"),
            itemType: ev.dataTransfer.getData("item_type"),
        };
        OCA.Analytics.Sidebar.Report.createGroup(item);
        ev.currentTarget.style.background = "";
    },

    dragover_handler: function (ev) {
        ev.currentTarget.style.background = "#FCEFA1";
        ev.dataTransfer.dropEffect = "move";
        ev.preventDefault();
    },

    dragleave_handler: function (ev) {
        ev.currentTarget.style.background = "";
        ev.preventDefault();
    },

    dragover_report_handler: function (ev) {
        ev.dataTransfer.dropEffect = "move";
        ev.preventDefault();
    },

    dragleave_report_handler: function (ev) {
        ev.preventDefault();
    },

    addReportToGroup: function (groupId, reportId) {
        OCA.Analytics.Navigation.Drag.addItemToGroup(groupId, 'report', reportId);
    },

    addItemToGroup: function (groupId, itemType, itemId) {
        let baseUrl = 'apps/analytics/';
        if (itemType === 'panorama') {
            baseUrl += 'panorama/';
        } else if (itemType === 'dataset') {
            baseUrl += 'dataset/';
        } else {
            baseUrl += 'report/';
        }

        let requestUrl = OC.generateUrl(baseUrl) + itemId + '/group';
        fetch(requestUrl, {
            method: 'POST',
            headers: OCA.Analytics.headers(),
            body: JSON.stringify({
                groupId: groupId,
            })
        })
            .then(response => response.json())
            .then(() => {
                OCA.Analytics.Navigation.init(OCA.Analytics.Navigation.getNavigationTuple(itemType, groupId));
            });
    },
}

OCA.Analytics.Recent = {
    pending: Promise.resolve(),
    requestId: 0,

    record: function (itemType, id) {
        if (window.self !== window.top) return;

        // Keep opens in navigation order without delaying the view being opened.
        this.pending = this.pending.then(async () => {
            const response = await fetch(OC.generateUrl('apps/analytics/recent'), {
                method: 'POST',
                headers: OCA.Analytics.headers(),
                body: JSON.stringify({itemType, id: Number(id)}),
                keepalive: true
            });
            if (!response.ok || await response.json() !== true) throw new Error('HTTP ' + response.status);
        }).catch(error => console.warn('Could not save recently opened item', error));
    },

    load: async function () {
        const requestId = ++this.requestId;
        const section = document.getElementById('analytics-recent');
        const list = document.getElementById('analytics-recent-list');
        section.hidden = true;
        list.replaceChildren();
        await this.pending;
        try {
            const response = await fetch(OC.generateUrl('apps/analytics/recent'), {headers: OCA.Analytics.headers()});
            if (!response.ok) return;
            const items = await response.json();
            if (requestId !== this.requestId) return;
            for (const item of items) {
                list.appendChild(OCA.Analytics.Overview.buildItem(item));
            }
            section.hidden = list.childElementCount === 0;
        } catch (error) {
            console.warn('Could not load recently opened items', error);
        }
    }
};

document.addEventListener('DOMContentLoaded', function () {
    OCA.Analytics.WhatsNew.whatsnew();
    const wizardState = OCA.Analytics.Core.getInitialState('wizard');
    if (wizardState !== '1' && wizardState !== 1) {
        OCA.Analytics.Wizard.showFirstStart();
        OCA.Analytics.Wizard.demo({firstStart: true});
    }
});
