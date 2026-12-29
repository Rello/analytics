<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Tests\Service;

use OCA\Analytics\Datasource\LocalCsv;
use OCA\Analytics\Service\DatasourcePolicy;
use OCP\IAppConfig;
use PHPUnit\Framework\TestCase;

class DatasourcePolicyTest extends TestCase {
	public function testDefaultLegacyAndExplicitSaves(): void {
		$settings = ['unrelated' => 'retain me'];
		$config = $this->createMock(IAppConfig::class);
		$config->method('hasKey')->with('analytics', 'datasourcePolicy')->willReturnCallback(
			static function () use (&$settings) { return isset($settings['datasourcePolicy']); }
		);
		$config->method('getValueString')->with('analytics', 'disabledDataSources')->willReturnCallback(
			static function () use (&$settings) { return $settings['disabledDataSources'] ?? ''; }
		);
		$config->method('getValueArray')->with('analytics', 'datasourcePolicy')->willReturnCallback(
			static function () use (&$settings) { return $settings['datasourcePolicy']; }
		);
		$config->expects($this->exactly(3))->method('setValueArray')->with('analytics', 'datasourcePolicy')
			->willReturnCallback(static function ($app, $key, $value) use (&$settings) {
				$settings[$key] = json_decode(json_encode($value), true);
				return true;
			});
		$policy = new DatasourcePolicy($config);
		$this->assertTrue(DatasourcePolicy::allows($policy->current(), 1, LocalCsv::class));
		$settings['disabledDataSources'] = '1, 9955';
		$legacy = $policy->current();
		$this->assertFalse(DatasourcePolicy::allows($legacy, 1, LocalCsv::class));
		$this->assertFalse(DatasourcePolicy::allows($legacy, 9955, 'Provider'));
		$this->assertTrue(DatasourcePolicy::allows($legacy, 8, 'Other'));
		$this->assertArrayNotHasKey('datasourcePolicy', $settings);

		$policy->save('all', []);
		$this->assertTrue(DatasourcePolicy::allows((new DatasourcePolicy($config))->current(), 1, LocalCsv::class));
		$policy->save('review', []);
		$this->assertFalse(DatasourcePolicy::allows($policy->current(), 8, 'Other'));
		$policy->save('review', [1 => LocalCsv::class]);
		$saved = (new DatasourcePolicy($config))->current();
		$this->assertTrue(DatasourcePolicy::allows($saved, 1, LocalCsv::class));
		$this->assertFalse(DatasourcePolicy::allows($saved, 1, strtolower(LocalCsv::class)));
		$this->assertFalse(DatasourcePolicy::allows($saved, 8, LocalCsv::class));
		$this->assertFalse(DatasourcePolicy::allows($saved, 9955, 'NewProvider'));
		$this->assertSame(['unrelated' => 'retain me', 'disabledDataSources' => '1, 9955',
			'datasourcePolicy' => ['mode' => 'review', 'allowed' => [1 => LocalCsv::class]]], $settings);
	}

	public function testUnchangedAndUnsuccessfulWritesAreDistinguished(): void {
		$config = $this->createMock(IAppConfig::class);
		$config->method('setValueArray')->willReturn(false);
		$config->method('getValueArray')->willReturn(['mode' => 'review', 'allowed' => []]);
		$policy = new DatasourcePolicy($config);
		$policy->save('review', []);
		$this->expectException(\RuntimeException::class);
		$policy->save('all', []);
	}

	public function testInvalidOrUnreadablePolicyNeverFallsBack(): void {
		foreach ([[], ['mode' => 'all'], ['mode' => 'other', 'allowed' => []],
			['mode' => 'all', 'allowed' => [1 => 'Provider']],
			['mode' => 'review', 'allowed' => [1 => 'Provider', 3 => false]],
			['mode' => 'review', 'allowed' => ['foo' => 'Provider']], null] as $value) {
			$config = $this->createMock(IAppConfig::class);
			$config->method('hasKey')->willReturn(true);
			$config->expects($this->never())->method('getValueString');
			$config->expects($this->never())->method('setValueArray');
			$config->method('getValueArray')->willReturnCallback(static fn () => $value ?? throw new \RuntimeException());
			$current = (new DatasourcePolicy($config))->current();
			$this->assertSame('invalid', $current['mode']);
			$this->assertFalse(DatasourcePolicy::allows($current, 1, 'Provider'));
		}
	}
}
