<?php
/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2019-2022 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

?>
<template id="wizardIntroduction">
    <div class="wizardIntroduction">
        <div id="pageBody"></div>
        <div id="wizardFooter" aria-hidden="true"></div>
    </div>
</template>

<template id="wizard-start">
    <div class="page">
        <div class="content content-values">
            <h3><?php p($l->t('Give your numbers a meaning.')); ?></h3>
            <p><?php p($l->t('Nextcloud Analytics makes your data visible and helps you to evaluate them - from financial data to IoT logs.')); ?></p>
            <ul id="wizard-values">
                <li>
                    <span class="overview-icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24"><rect x="4" y="10" width="16" height="11" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3m-5 5v2"/></svg>
                    </span>
                    <?php p($l->t('Data is processed inside Nextcloud.')); ?>
                </li>
                <li>
                    <span class="overview-icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24"><circle cx="6" cy="12" r="3"/><circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/><path d="m9 10.5 6-4m-6 7 6 4"/></svg>
                    </span>
                    <?php p($l->t('Share your reports and insights')); ?>
                </li>
                <li>
                    <span class="overview-icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5"/><circle cx="4" cy="12" r="2.5"/><circle cx="20" cy="12" r="2.5"/></svg>
                    </span>
                    <?php p($l->t('Fully integrated into Nextcloud')); ?>
                </li>
                <li>
                    <span class="overview-icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24"><path d="m7 7-5 5 5 5m10-10 5 5-5 5m-4-13-3 16"/></svg>
                    </span>
                    100% <?php p($l->t('Open Source')); ?>
                </li>
            </ul>
        </div>
    </div>
</template>
<template id="wizard-charts">
    <div class="page">
        <div class="image"><img
                src="<?php echo image_path('analytics', 'wizard_charts.png') ?>">
        </div>
        <div class="description">
            <h3 id="wizardNewHeader1"><?php p($l->t('Visualize any data with ease')); ?></h3>
            <ul>
                <li><?php p($l->t('Showcase key insights with Panoramas')); ?></li>
                <li><?php p($l->t('Various chart types, including lines, columns, and doughnuts')); ?></li>
                <li><?php p($l->t('Gain a comprehensive view of your data with Nextcloud Dashboard')); ?></li>
                <li><?php p($l->t('Interactive tables for deeper analysis')); ?></li>
                <li><?php p($l->t('Set thresholds to highlight exceptions and receive Nextcloud notifications')); ?></li>
            </ul>
        </div>
    </div>
</template>
<template id="wizard-filter">
    <div class="page">
        <div class="image"><img
                src="<?php echo image_path('analytics', 'wizard_filter.gif') ?>">
        </div>
        <div class="description">
            <h3 id="wizardNewHeader2"><?php p($l->t('Slice and dice your data with precision')); ?></h3>
            <ul>
                <li><?php p($l->t('Apply flexible filters, including dynamic date variables')); ?></li>
                <li><?php p($l->t('Top N, sorting and time aggregation')); ?></li>
                <li><?php p($l->t('Customize charts with primary and secondary axes')); ?></li>
                <li><?php p($l->t('Mix and match chart types for each data series')); ?></li>
                <li><?php p($l->t('Save default filters for quick access to your preferred views')); ?></li>
            </ul>
        </div>
    </div>
</template>
<template id="wizard-datasource">
    <div class="page">
        <div class="image"><img
                src="<?php echo image_path('analytics', 'wizard_datasources.gif') ?>">
        </div>
        <div class="description">
            <h3 id="wizardNewHeader3"><?php p($l->t('Utilize data from multiple sources with ease')); ?></h3>
            <ul>
                <li><?php p($l->t('Data is persisted in the database for maximum flexibility and performance')); ?></li>
                <li><?php p($l->t('Monitor real-time download statistics with GitHub integration')); ?></li>
                <li><?php p($l->t('Leverage the JSON data source to pull data from external services')); ?></li>
                <li><?php p($l->t('Extract data from virtually any website using the HTML-Grabber')); ?></li>
                <li><?php p($l->t('Visualize data from internal Nextcloud applications instantly')); ?></li>
            </ul>
        </div>
    </div>
</template>
<template id="wizard-dataload">
    <div class="page">
        <div class="image"><img
                src="<?php echo image_path('analytics', 'wizard_dataload.gif') ?>">
        </div>
        <div class="description">
            <h3 id="wizardNewHeader4"><?php p($l->t('Automate your data workflows seamlessly')); ?></h3>
            <ul>
                <li><?php p($l->t('Persist data from any source directly in Nextcloud')); ?></li>
                <li><?php p($l->t('Utilize timestamps to create historical records')); ?></li>
                <li><?php p($l->t('Perform full or incremental delta loads')); ?></li>
                <li><?php p($l->t('Schedule automatic data loads in the background')); ?></li>
                <li><?php p($l->t('Trigger data loads with scripts using the occ command')); ?></li>
                <li><?php p($l->t('Push data into Analytics effortlessly via the REST API')); ?></li>
            </ul>
        </div>
    </div>
</template>
<template id="wizardFinal">
    <div class="page content-final">
        <div class="description-wide">
            <div class="description-block">
                <h3 class="analyticsDialogSectionHeading">
                    <span class="overview-icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.5"/></svg>
                    </span>
                    <?php p($l->t('Get more information')); ?>
                </h3>
                <ul>
                    <li><a href="https://github.com/Rello/analytics/wiki" target="_blank"
                           rel="noreferrer noopener"><?php p($l->t('Wiki')); ?></a>
                    </li>
                    <li><a href="https://help.nextcloud.com/c/apps/analytics/159" target="_blank"
                           rel="noreferrer noopener"><?php p($l->t('Nextcloud forum')); ?></a></li>
                </ul>
            </div>
            <div class="description-block">
                <p><?php p($l->t('To reopen this introduction, select "Take a tour" in Quickstart on the Analytics overview.')); ?></p>
            </div>
        </div>
        <div class="description-wide">
            <div class="description-block">
                <h3 class="analyticsDialogSectionHeading">
                    <span class="overview-icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4z"/></svg>
                    </span>
                    <?php p($l->t('Quickstart')); ?>
                </h3>
                <p><?php p($l->t('Activate a set of demo report to show how Analytics works.')); ?></p>
            </div>
        </div>
    </div>
</template>

<template id="reportWizard">
    <div class="reportWizard wizardForm">
        <nav class="wizardSteps" aria-label="<?php p($l->t('Report setup')); ?>">
            <button type="button" aria-controls="wizardNewGeneralPage"><b>1</b><?php
                // TRANSLATORS: Noun, the first step for entering report details.
                p($l->t('Details')); ?></button>
            <span></span>
            <button type="button" aria-controls="wizardNewTypePage"><b>2</b><?php p($l->t('Data source')); ?></button>
            <span></span>
            <button type="button" aria-controls="wizardNewVisualPage"><b>3</b><?php
                // TRANSLATORS: Noun, the step for choosing a report layout.
                p($l->t('Layout')); ?></button>
        </nav>
        <div id="pageBody">
            <div class="wizardSettings">
                <section id="wizardNewGeneralPage" class="wizardStack">
                    <div class="wizardField">
                        <label for="wizardNewName"><?php p($l->t('Report title')); ?></label>
                        <input class="sidebarInput" id="wizardNewName" value="<?php p($l->t('New report')); ?>" required>
                    </div>
                    <fieldset id="wizardStartChoices" hidden>
                        <legend><?php p($l->t('Start with')); ?></legend>
                        <button type="button" id="wizardNewTemplateOwnReport" class="wizardChoice" aria-pressed="true">
                            <span class="wizardBadge" aria-hidden="true"></span>
                            <span><strong><?php p($l->t('Blank report')); ?></strong><small><?php p($l->t('Pick your data and layout')); ?></small></span>
                        </button>
                        <button type="button" id="wizardBrowse" class="wizardChoice" aria-pressed="false" disabled>
                            <span class="wizardBadge" aria-hidden="true"></span>
                            <span><strong><?php p($l->t('Use a template')); ?></strong><small><?php p($l->t('Browse by data source')); ?></small></span>
                        </button>
                    </fieldset>
                    <details id="wizardMore">
                        <summary><?php p($l->t('Subheader and group')); ?></summary>
                        <div class="wizardStack">
                            <div class="wizardField">
                                <label for="wizardNewSubheader"><?php p($l->t('Subheader')); ?></label>
                                <input class="sidebarInput" id="wizardNewSubheader">
                            </div>
                            <label class="wizardField"><?php p($l->t('Report group')); ?>
                                <select id="wizardNewGrouping" class="sidebarInput"></select>
                            </label>
                        </div>
                    </details>
                </section>
                <section id="wizardNewTypePage" class="wizardStack" hidden>
                    <fieldset id="wizardNewTypeModeRow">
                        <legend><?php p($l->t('Data access')); ?></legend>
                        <div class="wizardSegment">
                            <button type="button" id="wizardNewTypeRealtime" value="live"><?php p($l->t('Real-time')); ?></button>
                            <button type="button" id="wizardNewTypeStored" value="stored"><?php
                                // TRANSLATORS: Adjective, data saved in an Analytics dataset.
                                p($l->t('Stored')); ?></button>
                        </div>
                    </fieldset>
                    <div id="wizardLive" class="wizardStack">
                        <div id="wizardNewTypeDatasourceRow" class="wizardField">
                            <label for="wizardNewDatasource"><?php p($l->t('Data source')); ?></label>
                            <div class="wizardSource">
                                <select id="wizardNewDatasource" class="sidebarInput"></select>
                            </div>
                            <button type="button" id="wizardSourceTemplates" class="wizardLink" hidden></button>
                        </div>
                        <div class="wizardNotice" id="wizardSelectedTemplate" hidden>
                            <span><strong></strong><small></small></span>
                            <button type="button" class="wizardLink"><?php
                                // TRANSLATORS: Verb, choose a different template.
                                p($l->t('Change')); ?></button>
                        </div>
                        <div id="wizardNewDatasourceSection"></div>
                        <small id="wizardLiveHint"><?php p($l->t('Data refreshes when you open the report.')); ?></small>
                    </div>
                    <div id="wizardStored" class="wizardStack" hidden>
                        <fieldset>
                            <legend><?php p($l->t('Dataset')); ?></legend>
                            <div class="wizardSegment">
                                <button type="button" id="wizardNewTypeStoredOld" value="existing"><?php p($l->t('Existing dataset')); ?></button>
                                <button type="button" id="wizardNewTypeStoredNew" value="new"><?php p($l->t('New dataset')); ?></button>
                            </div>
                        </fieldset>
                        <div id="wizardNewTypeDatasetRow" class="wizardField">
                            <label for="wizardNewDataset"><?php p($l->t('Saved dataset')); ?></label>
                            <select id="wizardNewDataset" class="sidebarInput"></select>
                            <small id="wizardNewDatasetSummary" aria-live="polite" hidden></small>
                        </div>
                        <div id="wizardNewTypeDimensionRow" class="wizardStack">
                            <div class="wizardColumns">
                                <label class="wizardField"><?php p($l->t('Column 1')); ?>
                                    <input id="wizardNewDimension1" class="sidebarInput" value="<?php p($l->t('Object')); ?>">
                                </label>
                                <label class="wizardField"><?php p($l->t('Column 2')); ?>
                                    <input id="wizardNewDimension2" class="sidebarInput" value="<?php p($l->t('Date')); ?>">
                                </label>
                            </div>
                            <label class="wizardField"><?php p($l->t('Value column')); ?>
                                <input id="wizardNewValue" class="sidebarInput" value="<?php p($l->t('Value')); ?>">
                            </label>
                            <small><?php p($l->t('Add data manually or schedule an import after creating the report.')); ?></small>
                        </div>
                    </div>
                </section>
                <section id="wizardNewVisualPage" hidden>
                    <div class="wizardStack" id="wizardNewVisualSelectionArea">
                        <fieldset>
                            <legend><?php p($l->t('Show in report')); ?></legend>
                            <div class="wizardSegment">
                                <button type="button" id="chartTableNone" value="chart"><?php p($l->t('Chart')); ?></button>
                                <button type="button" id="chartTable" value="ct"><?php p($l->t('Chart + table')); ?></button>
                                <button type="button" id="chartNone" value="table"><?php p($l->t('Table')); ?></button>
                            </div>
                        </fieldset>
                        <fieldset id="wizardChartTypes">
                            <legend><?php p($l->t('Chart type')); ?></legend>
                            <div class="wizardCharts">
                                <?php
                                $charts = [
                                    // TRANSLATORS: Chart type, a line chart.
                                    'Line' => ['line', $l->t('Line')],
                                    // TRANSLATORS: Chart type, a bar chart.
                                    'Bar' => ['column', $l->t('Bar')],
                                    // TRANSLATORS: Chart type, a filled area chart.
                                    'Area' => ['area', $l->t('Area')],
                                    // TRANSLATORS: Chart type, a time series.
                                    'Time' => ['datetime', $l->t('Timeline')],
                                    // TRANSLATORS: Chart type, a funnel chart.
                                    'Funnel' => ['funnel', $l->t('Funnel')],
                                    // TRANSLATORS: Chart type, a ring-shaped pie chart.
                                    'Donut' => ['doughnut', $l->t('Doughnut')],
                                ];
                                foreach ($charts as $id => [$type, $label]): ?>
                                    <button type="button" id="chart<?php p($id); ?>" value="<?php p($type); ?>">
                                        <span aria-hidden="true" class="icon-analytics-chart<?php p($id); ?>"></span><?php p($label); ?>
                                    </button>
                                <?php endforeach; ?>
                            </div>
                        </fieldset>
                        <small id="wizardChartHint"></small>
                    </div>
                    <div class="wizardStack" id="wizardNewVisualTemplateHint" hidden>
                        <div class="wizardNotice"><span><strong></strong><small></small></span></div>
                        <small><?php p($l->t('You can change the layout after creating the report.')); ?></small>
                        <button type="button" class="wizardLink" id="wizardUnlock"><?php p($l->t('Remove template to edit layout')); ?></button>
                    </div>
                </section>
                <section id="wizardPicker" class="wizardStack" hidden>
                    <input id="wizardSearch" type="search" class="sidebarInput" autocomplete="off"
                           aria-label="<?php p($l->t('Search templates or sources')); ?>" placeholder="<?php p($l->t('Search templates or sources')); ?>">
                    <div id="wizardNewTemplateList"></div>
                    <div id="wizardEmpty" hidden>
                        <p role="status"><?php p($l->t('No matching templates')); ?></p>
                        <button type="button" id="wizardClearSearch" class="wizardLink"><?php p($l->t('Clear search')); ?></button>
                    </div>
                </section>
                <p id="wizardError" role="alert" hidden></p>
            </div>
            <section class="wizardPreview">
                <div class="wizardPreviewHeading">
                    <strong><?php p($l->t('Preview')); ?></strong>
                    <button type="button" class="wizardLink" aria-controls="wizardSheet" aria-expanded="false"><?php p($l->t('Preview')); ?></button>
                    <small><?php p($l->t('Sample data')); ?></small>
                </div>
                <div id="wizardSheet">
                    <header><h3></h3><small></small></header>
                    <div id="wizardReportPreviewChart"><canvas role="img"></canvas></div>
                    <table id="wizardReportPreviewTable" aria-label="<?php p($l->t('Sample data')); ?>">
                        <thead><tr><th><?php p($l->t('Month')); ?></th><th><?php p($l->t('Series A')); ?></th><th><?php p($l->t('Series B')); ?></th></tr></thead>
                        <tbody></tbody>
                    </table>
                </div>
            </section>
        </div>
    </div>
</template>

<template id="wizardDatasetGeneral">
    <div class="datasetWizard wizardForm">
        <div class="wizardStack">
            <div class="wizardField">
                <label for="wizardDatasetName"><?php p($l->t('Dataset')); ?> <?php p($l->t('Title')); ?></label>
                <input id="wizardDatasetName" class="sidebarInput">
            </div>
            <fieldset class="flexibleDatasetMode" hidden>
                <legend><?php p($l->t('Dataset structure')); ?></legend>
                <label>
                    <input type="radio" name="wizardDatasetMode" value="legacy" checked>
                    <?php p($l->t('Classic three-column dataset')); ?>
                </label>
                <label>
                    <input type="radio" name="wizardDatasetMode" value="flexible_shared">
                    <?php p($l->t('Flexible dataset')); ?>
                </label>
            </fieldset>
            <div class="wizardStack" id="wizardDatasetLegacyColumns">
                <label class="wizardField"><?php p($l->t('Column 1')); ?>
                    <input id="wizardDatasetDimension1" class="sidebarInput" value="<?php p($l->t('Object')); ?>">
                </label>
                <label class="wizardField"><?php p($l->t('Column 2')); ?>
                    <input id="wizardDatasetDimension2" class="sidebarInput" value="<?php p($l->t('Date')); ?>">
                </label>
                <label class="wizardField"><?php p($l->t('Value')); ?>
                    <input id="wizardDatasetValue" class="sidebarInput" value="<?php p($l->t('Value')); ?>">
                </label>
            </div>
            <div id="wizardDatasetFlexibleColumns" hidden>
                <p class="userGuidance"><?php p($l->t('All dimension columns together identify a record. Importing the same combination updates its measures.')); ?></p>
                <div id="wizardDatasetFlexibleColumnList"></div>
                <button id="wizardDatasetFlexibleAddColumn" type="button" class="analyticsSecondary">
                    <?php p($l->t('Add column')); ?>
                </button>
            </div>
        </div>
        <div class="wizardStack userGuidance">
            <p><?php p($l->t('Datasets can store data from scheduled data loads, the REST API or manual data entry. This can be configured via the Dataset maintenance')); ?></p>
            <p><?php p($l->t('Choose the names of the columns for the new dataset')); ?></p>
        </div>
    </div>
</template>
