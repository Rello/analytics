<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Service;

use OCP\IAppConfig;

class DatasourcePolicy {
	private const KEY = 'datasourcePolicy';

	public function __construct(private IAppConfig $config) {
	}

	/** @return array{mode: string, allowed: array<int,string>, legacy: list<int>} */
	public function current(): array {
		try {
			if (!$this->config->hasKey('analytics', self::KEY, null)) {
				$csv = $this->config->getValueString('analytics', 'disabledDataSources');
				$ids = array_filter(array_map('trim', explode(',', $csv)), 'ctype_digit');
				return ['mode' => $ids ? 'review' : 'all', 'allowed' => [], 'legacy' => array_values(array_map('intval', $ids))];
			}

			$value = $this->config->getValueArray('analytics', self::KEY);
			if ($this->valid($value)) {
				return $value + ['legacy' => []];
			}
		} catch (\Throwable) {
			// A failed read must never reactivate the default or legacy policy.
		}
		return ['mode' => 'invalid', 'allowed' => [], 'legacy' => []];
	}

	public static function allows(array $policy, int $id, string $class): bool {
		if ($policy['mode'] === 'invalid') {
			return false;
		}
		if ($policy['legacy']) {
			return !in_array($id, $policy['legacy'], true);
		}
		return $policy['mode'] === 'all' || ($policy['allowed'][$id] ?? null) === $class;
	}

	/** @param array<int,string> $allowed */
	public function save(string $mode, array $allowed): void {
		$value = ['mode' => $mode, 'allowed' => $allowed];
		if (!$this->valid($value)) {
			throw new \InvalidArgumentException('Invalid datasource policy');
		}
		// An unchanged save also returns false. Confirm the value before reporting success.
		if (!$this->config->setValueArray('analytics', self::KEY, $value)
			&& $this->config->getValueArray('analytics', self::KEY) !== $value) {
			throw new \RuntimeException('Datasource policy was not persisted');
		}
	}

	private function valid(array $value): bool {
		if (count($value) !== 2 || !is_array($value['allowed'] ?? null)
			|| !in_array($value['mode'] ?? null, ['all', 'review'], true)
			|| ($value['mode'] === 'all' && $value['allowed'] !== [])) {
			return false;
		}
		foreach ($value['allowed'] as $id => $class) {
			if (!is_int($id) || $id <= 0 || !is_string($class) || !preg_match('/^[a-zA-Z_\x80-\xff][\w\x80-\xff]*(?:\\\\[a-zA-Z_\x80-\xff][\w\x80-\xff]*)*$/D', $class)) {
				return false;
			}
		}
		return true;
	}
}
