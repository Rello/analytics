<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

\OCP\Util::addStyle('analytics', 'admin');
\OCP\Util::addStyle('analytics', 'datasourceIcons');
\OCP\Util::addScript('analytics', 'datasourceIcons');
\OCP\Util::addScript('analytics', 'admin-usage');
?>
<div class="section analyticsAdminSection" id="analytics-admin-usage">
	<div class="analyticsAdminHeading">
		<span class="analyticsAdminIcon" aria-hidden="true"></span>
		<div>
			<h2><?php
				// TRANSLATORS: Noun. Administration overview of how Analytics is used.
				p($l->t('Usage')); ?></h2>
			<p class="settings-hint"><?php p($l->t('Across all users, excluding folders.')); ?></p>
		</div>
	</div>
	<p role="status" id="analytics-usage-status"><?php p($l->t('Loading statistics…')); ?></p>
	<div id="analytics-usage-overview" hidden>
		<dl>
			<div>
				<dt><?php p($l->t('Reports')); ?></dt>
				<dd class="analyticsReportTotal">
					<span data-total="reports"></span>
					<span id="analytics-report-breakdown" class="settings-hint"></span>
				</dd>
			</div>
			<div><dt><?php p($l->t('Panoramas')); ?></dt><dd data-total="panoramas"></dd></div>
			<div><dt><?php p($l->t('Datasets')); ?></dt><dd data-total="datasets"></dd></div>
		</dl>
		<h3 id="analytics-usage-sources"><?php p($l->t('Data sources in use')); ?></h3>
		<div class="analyticsAdminTable" hidden>
			<table aria-labelledby="analytics-usage-sources">
				<thead><tr>
					<th scope="col"><?php p($l->t('Data source')); ?></th>
					<th scope="col"><?php p($l->t('Live reports')); ?></th>
					<th scope="col"><?php p($l->t('Data loads')); ?></th>
					<th scope="col"><?php
						// TRANSLATORS: How many of the data loads have a schedule.
						p($l->t('Scheduled')); ?></th>
				</tr></thead>
				<tbody></tbody>
			</table>
		</div>
	</div>
	<details>
		<summary id="analytics-usage-datasets"><?php p($l->t('Stored data')); ?></summary>
		<p class="settings-hint" role="status"></p>
		<div class="analyticsPolicyNotice" role="status" hidden>
			<div id="analytics-storage-warnings"></div>
			<?php p($l->t('Please contact support.')); ?>
		</div>
		<div class="analyticsAdminTable" hidden>
			<table aria-labelledby="analytics-usage-datasets">
				<thead><tr>
					<th scope="col"><?php p($l->t('Dataset')); ?></th>
					<th scope="col"><?php
						// TRANSLATORS: The user account that owns the dataset.
						p($l->t('Owner')); ?></th>
					<th scope="col"><?php
						// TRANSLATORS: Noun. Number of rows stored in the dataset.
						p($l->t('Records')); ?></th>
					<th scope="col"><?php p($l->t('Linked reports')); ?></th>
					<th scope="col"><?php p($l->t('Last data update')); ?></th>
					<th scope="col"><?php
						// TRANSLATORS: Noun. Column for maintenance actions on a dataset.
						p($l->t('Action')); ?></th>
				</tr></thead>
				<tbody></tbody>
			</table>
		</div>
		<button type="button" class="button analyticsSecondary" hidden><?php p($l->t('Show more')); ?></button>
	</details>
</div>
