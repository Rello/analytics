<?php
/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2019-2022 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

use OCP\Util;

Util::addStyle('analytics', 'style');
Util::addStyle('analytics', 'datasourceIcons');
Util::addStyle('analytics', 'sharetabview');
Util::addStyle('analytics', '3rdParty/datatables.min');
Util::addStyle('analytics', 'fields');
Util::addStyle('files_sharing', 'icons');
Util::addStyle('analytics', 'dashboard');
Util::addStyle('analytics', 'overview');
Util::addStyle('analytics', 'wizard');
Util::addStyle('analytics', 'print');
Util::addStyle('analytics', 'splash');
Util::addScript('analytics', 'app');
Util::addScript('analytics', 'datasourceIcons');
Util::addScript('analytics', 'jsonPicker');
Util::addScript('analytics', 'flexible');
Util::addScript('analytics', 'chartOptions');
Util::addScript('analytics', '3rdParty/moment.min');
Util::addScript('analytics', 'visualization');
Util::addScript('analytics', 'sidebar');
Util::addScript('analytics', 'navigation');
Util::addScript('analytics', 'overview');
Util::addScript('analytics', 'filter');
Util::addScript('analytics', 'tableOptions');
Util::addScript('analytics', 'report');
Util::addScript('analytics', 'reportWizard');
Util::addScript('analytics', '3rdParty/jspdf.umd.min');
Util::addScript('analytics', '3rdParty/html2canvas.min');
Util::addScript('analytics', 'panorama');
Util::addScript('analytics', 'panoramaFilters');
Util::addScript('analytics', 'dataset');
Util::addScript('analytics', '3rdParty/datatables.min');
Util::addScript('analytics', '3rdParty/chart.umd');
Util::addScript('analytics', '3rdParty/chartjs-plugin-funnel.min');
Util::addScript('analytics', '3rdParty/chartjs-adapter-moment');
Util::addScript('analytics', '3rdParty/chartjs-plugin-datalabels.min');
Util::addScript('analytics', '3rdParty/chartjs-plugin-annotation.min');
Util::addScript('analytics', '3rdParty/chartjs-plugin-zoom.min');
Util::addScript('analytics', '3rdParty/cloner');
Util::addScript('analytics', 'dashboard');
Util::addScript('analytics', 'userGuidance');
Util::addScript('analytics', 'splash');
?>

<div id="app-navigation" class="analyticsFields">
    <?php print_unescaped($this->inc('part.navigation')); ?>
    <?php print_unescaped($this->inc('part.settings')); ?>
</div>

<div id="app-content" class="analyticsFields">
    <div id="analytics-content-loading" style="width:100%; padding: 100px 5%;" hidden>
        <div style="text-align:center; padding-top:100px" class="get-metadata icon-loading"></div>
    </div>
	<?php print_unescaped($this->inc('part.menu')); ?>

	<?php print_unescaped($this->inc('part.intro')); ?>
    <?php print_unescaped($this->inc('part.report')); ?>
	<?php print_unescaped($this->inc('part.panorama')); ?>
	<?php print_unescaped($this->inc('part.dataset')); ?>

    <div id="analytics-warning" style="width:50%; padding: 50px">
        <h2><?php p($l->t('Analytics')); ?></h2>
        <br>
        <h3><?php p($l->t('JavaScript issue')); ?></h3>
        <span><?php p($l->t('If you see this message, please disable AdBlock/uBlock for this domain (only).')); ?></span>
        <br>
        <span><?php p($l->t('The EasyPrivacy list is blocking some scripts because of a wildcard filter for *analytics*.')); ?></span>
        <br>
        <br>
        <a href="https://github.com/Rello/analytics/wiki/EasyPrivacy-Blocklist"
           target="_blank"><?php p($l->t('More Information …')); ?></a>
    </div>
</div>
<?php print_unescaped($this->inc('partials/splash')); ?>
<?php print_unescaped($this->inc('partials/dialog')); ?>
<?php print_unescaped($this->inc('part.sidebar')); ?>
<div>
    <?php print_unescaped($this->inc('part.templates')); ?>
    <?php print_unescaped($this->inc('wizard')); ?>
</div>
