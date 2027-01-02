<?php
/**
 * SPDX-FileCopyrightText: 2027 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
?>
<template id="templateAnalyticsDialog">
    <div class="analyticsDialogDim">
        <div class="analyticsDialog analyticsFields">
            <button type="button" class="analyticsDialogClose" aria-label="<?php p($l->t('Close')); ?>"></button>
            <div class="analyticsDialogHeaderWrap">
                <div class="analyticsDialogHeader">
                    <span class="analyticsDialogHeaderIcon" aria-hidden="true"></span>
                    <span class="analyticsDialogTitle"></span>
                </div>
                <span class="userGuidance analyticsDialogGuidance" hidden></span>
            </div>
            <div class="analyticsDialogContent"></div>
            <div class="analyticsDialogButtonrow"></div>
        </div>
    </div>
</template>

<template id="templateAnalyticsDialogAction">
    <button type="button" class="button"></button>
</template>
