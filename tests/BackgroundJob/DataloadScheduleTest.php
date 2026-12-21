<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Tests\BackgroundJob;

use OCA\Analytics\BackgroundJob\Daily;
use OCA\Analytics\BackgroundJob\EndOfDay;
use OCA\Analytics\BackgroundJob\Hourly;
use OCA\Analytics\BackgroundJob\StartOfDay;
use OCA\Analytics\Service\DataloadService;
use OCP\AppFramework\Utility\ITimeFactory;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

class DataloadScheduleTest extends TestCase {
	/** @dataProvider scheduleCases */
	public function testDispatchesStoredScheduleInItsWindow(string $jobClass, string $now, ?string $schedule, ?string $lastRun = null): void {
		$clock = $this->createMock(ITimeFactory::class);
		$clock->method('now')->willReturn(new \DateTimeImmutable('2026-03-11 ' . $now));
		$loads = $this->createMock(DataloadService::class);
		if ($schedule === null) {
			$loads->expects($this->never())->method('executeBySchedule');
		} else {
			$loads->expects($this->once())->method('executeBySchedule')->with($schedule);
		}

		$job = new $jobClass($clock, new NullLogger(), $loads);
		if ($lastRun !== null) {
			$job->setLastRun(strtotime($lastRun));
		}
		$job->run(null);
	}

	public static function scheduleCases(): array {
		return [
			'hourly' => [Hourly::class, '12:00:00', 'h'],
			'daily' => [Daily::class, '12:00:00', 'd'],
			'before midnight' => [StartOfDay::class, '23:59:59', null],
			'midnight after previous day' => [StartOfDay::class, '00:00:00', 'b', '2026-03-10 23:48:00'],
			'first poll late in window' => [StartOfDay::class, '00:14:59.999999', 'b'],
			'second poll in same window' => [StartOfDay::class, '00:12:00', null, '2026-03-11 00:01:00'],
			'after start window' => [StartOfDay::class, '00:15:00', null],
			'before end window' => [EndOfDay::class, '23:44:59.999999', null],
			'first poll at end window' => [EndOfDay::class, '23:45:00', 'e', '2026-03-11 23:34:00'],
			'second poll in end window' => [EndOfDay::class, '23:56:00', null, '2026-03-11 23:45:00'],
			'end of day' => [EndOfDay::class, '23:59:59.999999', 'e'],
			'after end window' => [EndOfDay::class, '00:00:00', null],
		];
	}
}
