<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

\OCP\Util::addStyle('analytics', 'admin');
\OCP\Util::addStyle('analytics', 'datasourceIcons');
\OCP\Util::addScript('analytics', 'datasourceIcons');
\OCP\Util::addScript('analytics', 'admin-datasources');
?>
<div class="section analyticsAdminSection" id="analytics-admin-datasources">
	<div class="analyticsAdminHeading">
		<span class="analyticsAdminIcon" aria-hidden="true"></span>
		<div>
			<h2 id="analytics-policy-title"><?php p($l->t('Data sources')); ?></h2>
			<p class="settings-hint"><?php p($l->t('Choose which sources everyone can use for live reports and imports.')); ?></p>
		</div>
	</div>
	<p id="analytics-policy-error" role="alert"></p>
	<form hidden>
		<fieldset aria-labelledby="analytics-policy-title">
			<div class="analyticsModelSelector">
				<div class="analyticsModelOption">
					<input type="radio" name="mode" id="analytics-all" value="all">
					<label class="analyticsModelCard" for="analytics-all">
						<span class="analyticsModelCardTitle"><?php p($l->t('Enable all')); ?></span>
						<span class="analyticsModelCardText"><?php p($l->t('Allow all current and future data sources.')); ?></span>
					</label>
				</div>
				<div class="analyticsModelOption">
					<input type="radio" name="mode" id="analytics-review" value="review">
					<label class="analyticsModelCard" for="analytics-review">
						<span class="analyticsModelCardTitle"><?php
							// TRANSLATORS: Review is a verb. The administrator chooses which data sources to approve.
							p($l->t('Review')); ?></span>
						<span class="analyticsModelCardText"><?php p($l->t('Only allowed sources. New ones will be disabled by default')); ?></span>
					</label>
				</div>
			</div>
			<div id="analytics-review-options" role="group" aria-labelledby="analytics-source-title">
				<div class="analyticsSourceHeading">
					<h3 id="analytics-source-title"><?php p($l->t('Allowed sources')); ?></h3>
					<span id="analytics-count" role="status"></span>
				</div>
				<div id="analytics-sources"></div>
				<template>
					<div class="analyticsSource"><input type="checkbox" class="checkbox"><label></label></div>
				</template>
				<p class="settings-hint"><?php p($l->t('Imported data stays available. Scheduled imports resume after approval.')); ?></p>
			</div>
			<div class="analyticsPolicyNotice" role="status" hidden>
				<p id="analytics-legacy"></p>
				<p id="analytics-lifted"></p>
			</div>
			<div class="analyticsDialogButtonrow">
				<span id="analytics-policy-status" role="status"></span>
				<button type="button" class="button analyticsSecondary"><?php p($l->t('Cancel')); ?></button>
				<button type="submit" class="button primary analyticsPrimary"><?php p($l->t('Save')); ?></button>
			</div>
		</fieldset>
	</form>
</div>
