<?php
/**
 * SPDX-FileCopyrightText: 2027 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

declare(strict_types=1);

namespace OCA\Analytics\Tests\Service;

use OCA\Analytics\Datasource\Github;
use OCA\Analytics\Datasource\IDatasource;
use OCA\Analytics\Datasource\IDatasourceIconProvider;
use OCA\Analytics\Service\DatasourceIconResolver;
use OCP\App\IAppManager;
use OCP\IURLGenerator;
use PHPUnit\Framework\TestCase;

// Keep the base test stub usable as a pre-34 app manager.
interface AppManagerWithNamespace extends IAppManager {
	public function getAppFromNamespace(string $className): ?string;
	public function getAppIcon(string $appId, bool $dark = false): ?string;
}

class DatasourceIconResolverTest extends TestCase {
	private IURLGenerator $urls;

	protected function setUp(): void {
		$this->urls = $this->createMock(IURLGenerator::class);
		$this->urls->method('imagePath')->with('analytics')->willReturnCallback(
			static fn ($app, $file) => '/nextcloud/apps/' . $app . '/img/' . $file
		);
	}

	public function testBuiltInUsesClassNameAndLegacyProviderGetsFallbackWithoutNamespaceApi(): void {
		$resolver = new DatasourceIconResolver($this->urls, $this->createMock(IAppManager::class));
		$github = (new \ReflectionClass(Github::class))->newInstanceWithoutConstructor();
		$this->assertSame('/nextcloud/apps/analytics/img/datasources/github.svg', $resolver->resolve($github));
		$this->assertSame('/nextcloud/apps/analytics/img/dataset.svg', $resolver->resolve($this->createMock(IDatasource::class)));
	}

	public function testProviderOverrideTakesPrecedenceAndInvalidOverridesUseAppIcon(): void {
		$source = $this->createMock(IDatasourceIconProvider::class);
		$source->method('getIcon')->willReturnOnConsecutiveCalls(
			'/nextcloud/apps/source/img/custom.svg', '//example.org/image.svg', 'https://example.org/icon.svg',
			$this->throwException(new \RuntimeException('Missing icon'))
		);
		$apps = $this->createMock(AppManagerWithNamespace::class);
		$apps->expects($this->exactly(3))->method('getAppFromNamespace')->with($source::class)->willReturn('source');
		$apps->expects($this->exactly(3))->method('getAppIcon')->with('source')->willReturn('/nextcloud/apps/source/img/app.svg');
		$resolver = new DatasourceIconResolver($this->urls, $apps);
		$this->assertSame('/nextcloud/apps/source/img/custom.svg', $resolver->resolve($source));
		for ($i = 0; $i < 3; $i++) {
			$this->assertSame('/nextcloud/apps/source/img/app.svg', $resolver->resolve($source));
		}
	}

	public function testMissingAppIconFallsBackWithoutReadingProviderOptions(): void {
		$source = $this->createMock(IDatasource::class);
		$source->expects($this->never())->method('getTemplate');
		$source->expects($this->never())->method('readData');
		$apps = $this->createMock(AppManagerWithNamespace::class);
		$apps->method('getAppFromNamespace')->willReturn('source');
		$apps->expects($this->once())->method('getAppIcon')->willReturn(null);
		$this->assertSame('/nextcloud/apps/analytics/img/dataset.svg', (new DatasourceIconResolver($this->urls, $apps))->resolve($source));
	}
}
