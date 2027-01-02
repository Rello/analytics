<?php
/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2019-2022 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

$searchLabel = $l->t('Search reports, panoramas and datasets');
?>

<div id="analytics-content-intro" hidden>
    <div class="overview-content">
        <div class="overview-header">
            <h1 id="overviewGreeting"></h1>
        </div>
        <div class="overview-search" role="search">
            <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/></svg>
            <input id="overviewSearch" type="search" class="optionsInputValue" autocomplete="off"
                   aria-controls="overviewResults" aria-label="<?php p($searchLabel); ?>" placeholder="<?php p($searchLabel); ?>">
            <kbd aria-hidden="true">/</kbd>
            <ul id="overviewResults" class="dropDownList" aria-live="polite" hidden></ul>
        </div>
        <div class="overview-layout">
            <div class="overview-main">
                <div id="ulQuickstart" role="group" aria-label="<?php p($l->t('Quickstart')); ?>">
                    <details id="overviewCreate">
                        <summary id="newReportButton" class="overview-action">
                            <span class="overview-icon icon-add" aria-hidden="true"></span>
                            <span class="overview-create-label"><?php p($l->t('Create new')); ?></span>
                            <span class="overview-new-label"><?php // TRANSLATORS: Button opening the menu to create or import an item.
                                p($l->t('New')); ?></span>
                        </summary>
                        <div id="overviewNewMenu" class="popovermenu open">
                            <ul>
                                <li><a href="#" id="newMenuReport" data-type="report"><span
                                                class="icon-analytics-report analytics-navigation-menu-icon"></span><span><?php p($l->t('Report')); ?></span></a></li>
                                <li><a href="#" id="newMenuPanorama" data-type="panorama"><span
                                                class="icon-analytics-panorama analytics-navigation-menu-icon"></span><span><?php p($l->t('Panorama')); ?></span></a></li>
                                <li><a href="#" id="newMenuDataset" data-type="dataset"><span
                                                class="icon-analytics-dataset analytics-navigation-menu-icon"></span><span><?php p($l->t('Dataset')); ?></span></a></li>
                                <li><a href="#" id="newMenuImport"><span
                                                class="icon-analytics-import analytics-navigation-menu-icon"></span><span><?php p($l->t('Import report')); ?></span></a></li>
                            </ul>
                        </div>
                    </details>
                    <button id="infoBoxIntro" type="button" class="overview-action">
                        <span class="overview-icon" aria-hidden="true">
                            <svg viewBox="0 0 24 24"><path d="M2 3h20M4 3v13h16V3M12 16v5m-4 0 4-5 4 5"/><path d="m10 7 4 2.5-4 2.5z" fill="currentColor"/></svg>
                        </span>
                        <?php p($l->t('Take a tour')); ?>
                    </button>
                    <a id="infoBoxWiki" class="overview-action" href="https://github.com/rello/analytics/wiki" target="_blank" rel="noopener noreferrer">
                        <span class="overview-icon" aria-hidden="true">
                            <svg viewBox="0 0 24 24"><path d="M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14"/></svg>
                        </span>
                        <?php // TRANSLATORS: Link to the Analytics documentation.
                            p($l->t('Wiki')); ?>
                        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 18 18 6M7 6h11v11"/></svg>
                    </a>
                    <button type="button" class="analyticsDialogClose" id="hideQuickstart"
                            aria-controls="ulQuickstart" aria-label="<?php p($l->t('Hide Quickstart')); ?>"></button>
                </div>
                <div class="overview-heading">
                    <h2 id="overviewFavorites"><span class="icon-starred" aria-hidden="true"></span><?php p($l->t('Favorites')); ?></h2>
                    <button type="button" id="showQuickstart" class="analyticsSecondary" aria-controls="ulQuickstart" hidden>
                        <?php p($l->t('Show Quickstart')); ?>
                    </button>
                </div>
                <ul id="ulAnalytics" aria-labelledby="overviewFavorites"></ul>
            </div>
            <section id="analytics-recent" aria-labelledby="analytics-recent-heading" hidden>
                <h2 id="analytics-recent-heading">
                    <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
                    <?php p($l->t('Recently opened')); ?>
                </h2>
                <ul id="analytics-recent-list"></ul>
            </section>
        </div>
    </div>
    <template id="templateOverviewEmpty">
        <li class="overview-empty">
            <span class="icon-analytics-star" aria-hidden="true"></span>
            <strong><?php p($l->t('Keep your reports here')); ?></strong>
            <?php p($l->t('In the sidebar, open the menu for a report or panorama and choose “Add to favorites”.')); ?>
        </li>
    </template>
    <template id="templateOverviewItem">
        <li>
            <a class="analytics-overview-item">
                <span class="overview-icon" aria-hidden="true"><span class="analytics-navigation-menu-icon"></span></span>
                <bdi dir="auto" class="analytics-overview-name"></bdi>
                <small class="analytics-overview-type"></small>
            </a>
        </li>
    </template>
</div>
