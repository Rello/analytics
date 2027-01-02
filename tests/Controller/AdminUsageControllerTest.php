<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

declare(strict_types=1);

namespace OCA\Analytics\Tests\Controller;

use OCA\Analytics\Controller\AdminUsageController;
use OCA\Analytics\Controller\DatasourceController;
use OCA\Analytics\Db\UsageMapper;
use OCP\IRequest;
use OCP\IUserManager;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

class AdminUsageControllerTest extends TestCase {
	public function testOnlyReferencedSourcesAreShownIncludingMissingProviders(): void {
		$usage = $this->createMock(UsageMapper::class);
		$usage->method('reportsBySource')->willReturn([2 => 5, 9966 => 3]);
		$usage->method('importsBySource')->willReturn([1 => ['imports' => 2, 'scheduled' => 1]]);
		$usage->expects($this->never())->method('datasets');
		$sources = $this->createMock(DatasourceController::class);
		$sources->method('inventory')->willReturn([
			1 => ['name' => 'CSV', 'class' => 'Provider', 'icon' => '/icons/csv.svg'],
			3 => ['name' => 'Unused', 'class' => 'UnusedProvider'],
		]);

		$data = $this->controller($usage, $sources)->index()->getData();
		$this->assertSame(8, $data['reports']);
		$this->assertSame(5, $data['storedReports']);
		$this->assertSame([
			['id' => 9966, 'name' => null, 'icon' => null, 'live' => 3, 'imports' => 0, 'scheduled' => 0],
			['id' => 1, 'name' => 'CSV', 'icon' => '/icons/csv.svg', 'live' => 0, 'imports' => 2, 'scheduled' => 1],
		], $data['sources']);
	}

	public function testDiscoveryFailureKeepsCountsWithoutExposingException(): void {
		$usage = $this->createMock(UsageMapper::class);
		$usage->method('reportsBySource')->willReturn([1 => 2]);
		$sources = $this->createMock(DatasourceController::class);
		$sources->method('inventory')->willThrowException(new \RuntimeException('private details'));

		$data = $this->controller($usage, $sources)->index()->getData();
		$this->assertSame([['id' => 1, 'name' => null, 'icon' => null, 'live' => 2, 'imports' => 0, 'scheduled' => 0]], $data['sources']);
		$this->assertStringNotContainsString('private details', json_encode($data, JSON_THROW_ON_ERROR));
	}

	public function testCheckEachOwnerOnceAndDistinguishBackendFailureFromMissingUser(): void {
		$usage = $this->createMock(UsageMapper::class);
		$usage->method('datasets')->with(2)->willReturn([
			'datasets' => [['owner' => 'present'], ['owner' => 'gone'], ['owner' => 'gone'], ['owner' => 'offline']],
			'unmatchedRecords' => 3,
		]);
		$users = $this->createMock(IUserManager::class);
		$users->expects($this->exactly(3))->method('userExists')->willReturnCallback(static fn ($uid) => match ($uid) {
			'present' => true,
			'gone' => false,
			'offline' => throw new \RuntimeException('Backend unavailable'),
		});
		$data = $this->controller($usage, $this->createMock(DatasourceController::class), $users)->datasets()->getData();
		$this->assertSame(['found', 'missing', 'missing', 'unknown'], array_column($data['datasets'], 'ownerStatus'));
		$this->assertSame(3, $data['unmatchedRecords']);
	}

	private function controller(UsageMapper $usage, DatasourceController $sources, ?IUserManager $users = null): AdminUsageController {
		return new AdminUsageController('analytics', $this->createMock(IRequest::class), $usage, $sources,
			$users ?? $this->createMock(IUserManager::class), new NullLogger());
	}
}
