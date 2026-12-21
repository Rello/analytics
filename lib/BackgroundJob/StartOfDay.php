<?php
/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2024 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\BackgroundJob;

use OCA\Analytics\Service\DataloadService;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\TimedJob;
use Psr\Log\LoggerInterface;

class StartOfDay extends TimedJob
{

    private $logger;
    private $DataloadService;

    public function __construct(ITimeFactory $time,
                                LoggerInterface $logger,
                                DataloadService $DataloadService
    )
    {
        parent::__construct($time);
        $this->setInterval(60 * 10);
        $this->logger = $logger;
        $this->DataloadService = $DataloadService;
    }

    public function run($arguments)
    {
        $now = $this->time->now()->getTimestamp();
        $windowStart = strtotime('today', $now);

        // A second poll in the same 15-minute window must not load the data twice.
        if ($now < $windowStart + 15 * 60 && $this->getLastRun() < $windowStart) {
            $this->logger->debug('Analytics Dataload - Start of day');
            $this->DataloadService->executeBySchedule('b');
        }
    }

}
