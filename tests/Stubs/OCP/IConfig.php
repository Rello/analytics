<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCP;

interface IConfig {
	public function getAppValue($appName, $key, $default = '');
	public function getUserValue($userId, $appName, $key, $default = '');
	public function setUserValue($userId, $appName, $key, $value, $preCondition = null);
}
