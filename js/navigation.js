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

    revealItem: function (itemType, id) {
        const sectionMap = {report: 'section-reports', panorama: 'section-panoramas', dataset: 'section-datasets'};
        const anchor = document.querySelector(
            '#' + sectionMap[itemType] + ' a[data-id="' + id + '"][data-item_type="' + itemType + '"]'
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

    buildNavigation: function (data) {
        OCA.Analytics.Sidebar?.close?.();
        const nav = document.getElementById('navigationDatasets');
        nav.innerHTML = '';

        nav.appendChild(OCA.Analytics.Navigation.buildOverviewButton());
        if (data === undefined || data.length === 0) {
            nav.appendChild(OCA.Analytics.Navigation.buildIntroRow());
        } else {
            nav.appendChild(OCA.Analytics.Navigation.buildSection(t('analytics', 'Favorites'), 'section-favorites', 'icon-analytics-star'));
            nav.appendChild(OCA.Analytics.Navigation.buildSection(t('analytics', 'Panoramas'), 'section-panoramas', 'icon-analytics-panorama'));
            nav.appendChild(OCA.Analytics.Navigation.buildSection(t('analytics', 'Reports'), 'section-reports', 'icon-analytics-report'));
            nav.appendChild(OCA.Analytics.Navigation.buildSection(t('analytics', 'Datasets'), 'section-datasets', 'icon-analytics-dataset'));

            for (let navigation of data) {
                let rootId = 'section-reports';
                if (navigation.item_type === 'panorama') {
                    rootId = 'section-panoramas';
                } else if (navigation.item_type === 'dataset') {
                    rootId = 'section-datasets';
                }

                // always render the item in its original section
                OCA.Analytics.Navigation.buildNavigationRow(navigation, rootId);

                // additionally show favorites in the favorites section
                if (parseInt(navigation.favorite) === 1 &&
                    parseInt(navigation.type) !== OCA.Analytics.TYPE_GROUP) {
                    OCA.Analytics.Navigation.buildNavigationRow(navigation, 'section-favorites');
                }
            }
        }

        nav.appendChild(OCA.Analytics.Navigation.buildNewGroupPlaceholder());
        nav.appendChild(OCA.Analytics.Navigation.buildNewButton()); // first pinned
        nav.appendChild(OCA.Analytics.Navigation.buildSettingsButton()); // second pinned
        // no secondary pinned buttons
    },

    buildNewButton: function () {
        let li = document.createElement('li');
        li.classList.add('pinned', 'first-pinned');
        let navigationEntrydiv = document.createElement('div');
        navigationEntrydiv.classList.add('app-navigation-entry');
        let a = document.createElement('a');
        a.classList.add('icon-add', 'svg', 'analytics-navigation-icon');
        a.id = 'newReportButton';
        a.href = '#';
        a.addEventListener('click', OCA.Analytics.Navigation.handleNewButton);
        a.innerText = t('analytics', 'New');

        li.appendChild(navigationEntrydiv);
        navigationEntrydiv.appendChild(a);
        navigationEntrydiv.appendChild(OCA.Analytics.Navigation.buildNewMenu());
        return li;
    },

    buildSettingsButton: function () {
        let li = document.createElement('li');
        li.classList.add('pinned', 'second-pinned');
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


    buildNewMenu: function () {
        let menu = document.importNode(document.getElementById('templateNewMenu').content, true);
        menu = menu.firstElementChild;

        menu.querySelector('#newMenuReport').addEventListener('click', function (evt) {
            evt.stopPropagation();
            OCA.Analytics.Navigation.handleNewMenu('report');
        });
        menu.querySelector('#newMenuPanorama').addEventListener('click', function (evt) {
            evt.stopPropagation();
            OCA.Analytics.Navigation.handleNewMenu('panorama');
        });
        menu.querySelector('#newMenuDataset').addEventListener('click', function (evt) {
            evt.stopPropagation();
            OCA.Analytics.Navigation.handleNewMenu('dataset');
        });
        menu.querySelector('#newMenuImport').addEventListener('click', function (evt) {
            evt.stopPropagation();
            OCA.Analytics.Navigation.handleImportButton();
        });

        return menu;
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

    buildIntroRow: function () {
        let text;
        if (OCA.Analytics.isPanorama) {
            // TRANSLATORS "Panorama" will be a product name. Do not translate, just capitalize if required
            text = t('analytics', 'No panorama yet');
        } else {
            text = t('analytics', 'No report yet');
        }

        let li = document.createElement('li');
        li.classList.add('newMenuToggle');
        li.innerHTML = '<div class="infoBox" style="margin-top: 50px;">' +
            '<img src="' + OC.imagePath('analytics', 'infoReport') + '" alt="info">\n' +
            '<div class="infoBoxHeader">' + text + '</div>\n';
        li.addEventListener('click', OCA.Analytics.Navigation.handleNewButton);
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

    handleNewButton: function (evt) {
        evt?.preventDefault();
        const openMenu = document.querySelector('.app-navigation-entry-menu.open');
        if (openMenu && openMenu.id !== 'newMenu') {
            openMenu.classList.remove('open');
        }

        const menu = document.getElementById('newMenu');
        menu.classList.toggle('open');
    },

    handleNewMenu: function (type) {
        const menu = document.getElementById('newMenu');
        menu.classList.remove('open');

        const handler = OCA.Analytics.handlers['create']?.[type];
        if (handler) {
            handler();
        }
    },

    /**
     * Warn about unsaved changes before leaving the current view
     * and offer to save the report using the existing notification system.
     *
     * @param {Function} callback function to execute when the user continues
     */
    confirmNavigation: function (callback) {
        if (OCA.Analytics.unsavedChanges === true) {
            OCA.Analytics.Notification.confirm(
                t('analytics', 'Leaving this report?'),
                t('analytics', 'You have unsaved changes. If you leave now, your changes will be lost.'),
                function () {
                    OCA.Analytics.Filter.handleSaveButton();
                    OCA.Analytics.Notification.dialogClose();
                    callback();
                }
            );

            document.getElementById('analyticsDialogBtnGo').innerText = t('analytics', 'Save');
            const cancelBtn = document.getElementById('analyticsDialogBtnCancel');
            cancelBtn.innerText = t('analytics', 'Discard');
            cancelBtn.addEventListener('click', callback, {once: true});
        } else {
            callback();
        }
    },

    showOverview: function () {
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
        const anchor = document.querySelector(
            '#navigationDatasets a[data-id="' + datasetId + '"][data-item_type="dataset"]'
        );

        if (anchor) {
            let parent = anchor.parentElement;
            while (parent && parent.id !== 'navigationDatasets') {
                if (parent.classList && parent.classList.contains('collapsible')) {
                    parent.classList.add('open');
                }
                parent = parent.parentElement;
            }
            anchor.click();
        } else if (datasetId !== undefined) {
            const datasetUrl = '/' + datasetId;
            window.location = OC.generateUrl('apps/analytics/d') + datasetUrl;
        }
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
            if (!existing) {
                const entry = OCA.Analytics.reports.find(x =>
                    parseInt(x.id) === parseInt(datasetId) && x.item_type === itemType
                );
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
        const menu = document.getElementById('newMenu');
        const fileInput = document.getElementById('importFile');
        const importButton = document.getElementById('newMenuImport');
        menu?.classList.remove('open');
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

    addNavigationItem: function (item) {
        if (!item.item_type) item.item_type = 'report';

        if (item.item_type === 'dataset') {
            OCA.Analytics.datasets.push(item);
        } else if (item.item_type === 'panorama') {
            OCA.Analytics.stories.push(item);
            OCA.Analytics.reports.push(item);
        } else {
            OCA.Analytics.reports.push(item);
        }

        let section = 'section-reports';
        if (item.item_type === 'panorama') {
            section = 'section-panoramas';
        } else if (item.item_type === 'dataset') {
            section = 'section-datasets';
        }
        OCA.Analytics.Navigation.buildNavigationRow(item, section);

        const rootLi = document.querySelector('#navigationDatasets li.collapsible[data-section-id="' + section + '"]');
        if (rootLi) {
            document.querySelectorAll('#navigationDatasets > li.collapsible[data-section-id]')
                .forEach(node => {
                    if (node !== rootLi && node.dataset.sectionId !== 'section-favorites') {
                        node.classList.remove('open');
                    }
                });
            rootLi.classList.add('open');
        }

        let parent = item.parent;
        while (parent && parseInt(parent) !== 0) {
            const groupLi = document.querySelector('#navigationDatasets li.collapsible[data-id="' + parent + '"]');
            if (groupLi) {
                groupLi.classList.add('open');
                const anchor = groupLi.querySelector('a');
                parent = anchor ? anchor.dataset.parent : 0;
            } else {
                break;
            }
        }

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
        const menu = evt.target.closest('#navigationMenu');
        const id = menu.dataset.id;
        const itemType = menu.dataset.item_type;
        const anchor = document.querySelector('#navigationDatasets a[data-id="' + id + '"][data-item_type="' + itemType + '"]');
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
        const fav = anchor.querySelector('.favorite-mark');
        if (fav) {
            anchor.dataset.favHtml = fav.outerHTML;
            fav.remove();
        }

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
                OCA.Analytics.Navigation.cancelRename(anchor);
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
            OCA.Analytics.Navigation.cancelRename(anchor);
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
            OCA.Analytics.Navigation.cancelRename(anchor);
            return;
        }
        const id = anchor.dataset.id;
        const itemType = anchor.dataset.item_type;
        const renameSuccessful = await OCA.Analytics.Navigation.renameBackend(itemType, id, newName);
        if (!renameSuccessful) {
            input.focus();
            input.select();
            return;
        }

        anchor.dataset.name = newName;
        OCA.Analytics.Navigation.setNavigationName(anchor, newName);
        if (anchor.dataset.favHtml) {
            anchor.insertAdjacentHTML('beforeend', anchor.dataset.favHtml);
        }
        const menuBtn = anchor.parentElement.querySelector('.menuButton');
        if (menuBtn) {
            menuBtn.style.display = anchor.dataset.menuDisplay || '';
        }
        anchor.dataset.editing = 'false';
        anchor.dataset.favHtml = '';
        anchor.dataset.menuDisplay = '';
        anchor.style.overflow = '';
        anchor.style.display = '';
        anchor.style.alignItems = '';
    },

    cancelRename: function (anchor) {
        anchor.innerHTML = anchor.dataset.oldHtml;
        const menuBtn = anchor.parentElement.querySelector('.menuButton');
        if (menuBtn) {
            menuBtn.style.display = anchor.dataset.menuDisplay || '';
        }
        anchor.style.overflow = '';
        anchor.style.display = '';
        anchor.style.alignItems = '';
        anchor.dataset.editing = 'false';
        anchor.dataset.favHtml = '';
        anchor.dataset.menuDisplay = '';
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

            if (itemType === 'dataset') {
                const ds = OCA.Analytics.datasets.find(d => parseInt(d.id) === parseInt(id));
                if (ds) ds.name = newName;
            } else if (itemType === 'panorama') {
                const st = OCA.Analytics.stories.find(p => parseInt(p.id) === parseInt(id));
                if (st) st.name = newName;
                const rep = OCA.Analytics.reports.find(r => parseInt(r.id) === parseInt(id) && r.item_type === 'panorama');
                if (rep) rep.name = newName;
            } else {
                const rep = OCA.Analytics.reports.find(r => parseInt(r.id) === parseInt(id) && r.item_type !== 'panorama');
                if (rep) rep.name = newName;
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
                list.appendChild(this.buildItem(item));
            }
            section.hidden = list.childElementCount === 0;
        } catch (error) {
            console.warn('Could not load recently opened items', error);
        }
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
        link.dataset.item_type = type;
        link.dataset.id = id;
        row.querySelector('.analytics-overview-name').textContent = name;
        row.querySelector('.analytics-overview-type').textContent = labels[type];
        link.addEventListener('click', event => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            const anchor = OCA.Analytics.Navigation.revealItem(type, id);
            if (anchor) {
                event.preventDefault();
                anchor.click();
            }
        });
        return row;
    }
};

document.addEventListener('DOMContentLoaded', function () {
    OCA.Analytics.WhatsNew.whatsnew();
    const wizardState = OCA.Analytics.Core.getInitialState('wizard');
    if (wizardState !== '1' && wizardState !== 1) {
        OCA.Analytics.Wizard.showFirstStart();
        OCA.Analytics.Wizard.demo({firstStart: true});
    }

    document.getElementById('wizardStart').addEventListener('click', OCA.Analytics.Wizard.showFirstStart);
});
