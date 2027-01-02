<?php
/**
 * SPDX-FileCopyrightText: 2027 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

declare(strict_types=1);

namespace OCA\Analytics\Tests\Controller;

use OCA\Analytics\Controller\RecentController;
use OCA\Analytics\Db\DatasetMapper;
use OCA\Analytics\Db\PanoramaMapper;
use OCA\Analytics\Db\ReportMapper;
use OCA\Analytics\Service\ShareService;
use OCA\Analytics\Service\VariableService;
use OCP\IConfig;
use OCP\IRequest;
use PHPUnit\Framework\TestCase;

class RecentControllerTest extends TestCase {
	private RecentController $controller;
	private string $stored = '[]';

	protected function setUp(): void {
		$config = $this->createMock(IConfig::class);
		$config->method('getUserValue')->with('alice', 'analytics', 'recentlyOpened', '[]')
			->willReturnCallback(fn () => $this->stored);
		$config->method('setUserValue')->with('alice', 'analytics', 'recentlyOpened', $this->anything())
			->willReturnCallback(function ($user, $app, $key, $value) {
				$this->stored = $value;
			});
		$reports = $this->createMock(ReportMapper::class);
		$reports->method('readOwn')->willReturnCallback(static fn ($id) => match ($id) {
			1 => ['type' => 2, 'name' => 'Current name', 'link' => 'private'],
			2 => ['type' => '0', 'name' => 'Folder'],
			default => false,
		});
		$shares = $this->createMock(ShareService::class);
		$shares->method('getSharedItems')->with('report')->willReturn([['id' => 3, 'type' => 2, 'name' => 'Shared']]);
		$panoramas = $this->createMock(PanoramaMapper::class);
		$panoramas->method('readOwn')->willReturn(['type' => 1, 'name' => 'Board', 'pages' => 'private']);
		$datasets = $this->createMock(DatasetMapper::class);
		$datasets->method('readOwn')->willReturn(['type' => 2, 'name' => 'Data']);
		$variables = $this->createMock(VariableService::class);
		$variables->method('replaceTextVariables')->willReturnArgument(0);
		$this->controller = new RecentController('analytics', $this->createMock(IRequest::class), 'alice',
			$config, $reports, $panoramas, $datasets, $shares, $variables);
	}

	public function testOnlyFiveDistinctTypedKeysArePersistedInOpenOrder(): void {
		$this->stored = 'invalid JSON';
		foreach ([['dataset', 9], ['dataset', 8], ['report', 1], ['panorama', 1], ['dataset', 1], ['report', 3], ['report', 1]] as [$type, $id]) {
			$this->assertTrue($this->controller->record($type, $id)->getData());
		}
		$this->assertSame(['report:1', 'report:3', 'dataset:1', 'panorama:1', 'dataset:8'], json_decode($this->stored));
	}

	public function testUnavailableItemsAndFoldersAreSkippedAndCannotDisplaceHistory(): void {
		$this->stored = $before = '["report:4","report:2","report:1","report:1",null,"other:1"]';
		foreach ([['report', 4], ['report', 2], ['report', 0], ['other', 1]] as [$type, $id]) {
			$this->assertSame(404, $this->controller->record($type, $id)->getStatus());
		}
		$this->assertSame([['item_type' => 'report', 'id' => 1, 'name' => 'Current name']], $this->controller->index()->getData());
		$this->assertSame($before, $this->stored);
	}
}
