<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCP\BackgroundJob;

use OCP\AppFramework\Utility\ITimeFactory;

abstract class TimedJob {
	private int $lastRun = 0;

	public function __construct(protected ITimeFactory $time) {
	}

	public function setInterval(int $seconds): void {
	}

	final public function setLastRun(int $lastRun): void {
		$this->lastRun = $lastRun;
	}

	final public function getLastRun(): int {
		return $this->lastRun;
	}

	abstract protected function run($argument);
}
