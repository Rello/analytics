<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Tests\Controller;

use OCA\Analytics\Controller\AdminSettingsController;
use OCA\Analytics\Controller\DatasourceController;
use OCA\Analytics\Service\DatasourcePolicy;
use OCA\Analytics\Tests\Stubs\FakeL10N;
use OCP\IRequest;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

class AdminSettingsControllerTest extends TestCase {
	private const PAIR = ['id' => 1, 'class' => 'Provider'];
	private const INVENTORY = [
		1 => self::PAIR + ['name' => 'First'],
		9955 => ['id' => 9955, 'name' => 'New', 'class' => 'Extension'],
	];

	public function testOnlySelectedPairsAreSavedEvenIfDiscoveryAddsASource(): void {
		$sources = $this->createMock(DatasourceController::class);
		$sources->expects($this->once())->method('inventory')->willReturn(self::INVENTORY);
		$policy = $this->createMock(DatasourcePolicy::class);
		$policy->expects($this->once())->method('save')->with('review', [1 => 'Provider']);
		$policy->method('current')->willReturn(['mode' => 'review', 'allowed' => [1 => 'Provider'], 'legacy' => []]);
		$response = $this->controller($sources, $policy, ['mode' => 'review', 'allowed' => [self::PAIR]])->update();
		$this->assertSame(200, $response->getStatus());
		$this->assertSame([true, false], array_column($response->getData()['sources'], 'allowed'));
	}

	public function testFailedDiscoveryCannotReplacePolicy(): void {
		$sources = $this->createMock(DatasourceController::class);
		$sources->method('inventory')->willThrowException(new \RuntimeException('private details'));
		$policy = $this->createMock(DatasourcePolicy::class);
		$policy->expects($this->never())->method('save');
		$controller = $this->controller($sources, $policy, ['mode' => 'all', 'allowed' => []]);
		foreach ([$controller->index(), $controller->update()] as $response) {
			$this->assertSame(503, $response->getStatus());
			$this->assertStringNotContainsString('private details', $response->getData()['error']);
		}
	}

	/** @dataProvider invalidSelections */
	public function testInvalidSelectionDoesNotWrite(array $input, int $status): void {
		$sources = $this->createMock(DatasourceController::class);
		$sources->method('inventory')->willReturn(self::INVENTORY);
		$policy = $this->createMock(DatasourcePolicy::class);
		$policy->expects($this->never())->method('save');
		$this->assertSame($status, $this->controller($sources, $policy, $input)->update()->getStatus());
	}

	public static function invalidSelections(): array {
		return [
			[['mode' => 'unknown', 'allowed' => []], 400],
			[['mode' => 'review'], 400],
			[['mode' => 'all', 'allowed' => [self::PAIR]], 400],
			[['mode' => 'all', 'allowed' => [], 'extra' => true], 400],
			[['mode' => 'review', 'allowed' => [self::PAIR, self::PAIR]], 400],
			[['mode' => 'review', 'allowed' => [['id' => '1', 'class' => 'Provider']]], 400],
			[['mode' => 'review', 'allowed' => [['id' => 1, 'class' => 'provider']]], 409],
			[['mode' => 'review', 'allowed' => [['id' => 8, 'class' => 'Provider']]], 409],
		];
	}

	private function controller(DatasourceController $sources, DatasourcePolicy $policy, array $input): AdminSettingsController {
		$request = $this->getMockBuilder(IRequest::class)->addMethods(['getParams'])->getMock();
		$request->method('getParams')->willReturn($input);
		return new AdminSettingsController('analytics', $request, $sources, $policy, new FakeL10N(), new NullLogger());
	}
}
