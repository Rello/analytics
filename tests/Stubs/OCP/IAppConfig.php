<?php
namespace OCP;

interface IAppConfig {
	public function hasKey(string $app, string $key, ?bool $lazy = false): bool;
	public function getValueArray(string $app, string $key, array $default = [], bool $lazy = false): array;
	public function setValueArray(string $app, string $key, array $value, bool $lazy = false, bool $sensitive = false): bool;
	public function getValueString(string $app, string $key, string $default = ''): string;
}
