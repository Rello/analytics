/**
 * SPDX-FileCopyrightText: 2027 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

'use strict';

// Admin settings load the inventory directly, without the Analytics application.
OCA.Analytics = OCA.Analytics || {};
OCA.Analytics.Datasource = OCA.Analytics.Datasource || {};
Object.assign(OCA.Analytics.Datasource, {
    /** Accept a catalogue ID or a source row from the admin inventory. */
    getIcon: function (source) {
        const path = typeof source === 'object' ? source?.icon : OCA.Analytics.datasources?.icons?.[source];
        return path || OC.imagePath('analytics', 'dataset.svg');
    },

    /** Decorative icon for use alongside a visible data source name. */
    createIcon: function (source) {
        const icon = document.createElement('span');
        icon.className = 'analyticsDatasourceIcon';
        icon.setAttribute('aria-hidden', 'true');
        icon.style.setProperty('--analytics-datasource-icon', `url(${JSON.stringify(this.getIcon(source))})`);
        return icon;
    },
});
