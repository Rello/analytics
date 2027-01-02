/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

// Script, execution group and command aliases (canonical ID first).
const scenarios = [
  ['10_navigation', 'connected', '10 smoke navigation'],
  ['11_report', 'connected', '11 report create report-create'],
  ['12_group', 'connected', '12 group-create groupcreate'],
  ['13_bundle_import', 'connected', '13 bundle-import bundle_import'],
  ['14_add_del_data', 'connected', '14 sidebar-data data'],
  ['15_classic_writes', 'connected', '15 classic-writes classic_writes'],
  ['16_report_options', 'connected', '16 sidebar-options report-options'],
  ['17_ocs_configuration', 'connected', '17 ocs-configuration ocs_configuration'],
  ['18_report_wizard', 'connected', '18 report-wizard report_wizard'],
  ['21_filter', 'connected', '21 21-filter filter'],
  ['22_drilldown', 'connected', '22 drilldown'],
  ['23_sort', 'connected', '23 sort'],
  ['24_time_aggregation', 'local', '24 time-aggregation time_aggregation'],
  ['25_options_table', 'connected', '25 table-options'],
  ['26_options_chart', 'connected', '26 chart-options'],
  ['27_options_refresh', 'connected', '27 refresh auto-refresh'],
  ['28_options_translate', 'connected', '28 translate'],
  ['29_group_top_n', 'connected', '29 top-n group-top-n'],
  ['30_chart_options_modal', 'connected', '30 chart modal'],
  ['31_options_thresholds', 'connected', '31 thresholds options-thresholds'],
  ['32_panorama_filters', 'connected', '32 panorama-filters'],
  ['33_chart_export', 'connected', '33 chart-export chart_export'],
  ['34_chart_touch_tooltip', 'local', '34 chart-touch-tooltip chart_touch_tooltip'],
  ['35_dashboard_number_format', 'local', '35 dashboard-number-format dashboard_number_format'],
  ['36_dataload_selection', 'local', '36 dataload-selection'],
  ['37_datasource_cache', 'connected', '37 datasource-cache datasource_cache'],
  ['38_datasource_preview', 'remote', '38 datasource-preview datasource_preview'],
  ['39_json_picker', 'connected', '39 json-picker json_picker'],
  ['40_table_picker', 'connected', '40 table-picker table_picker'],
  ['41_datasource_git', 'remote', '41 datasource-git git'],
  ['42_datasource_json', 'remote', '42 datasource-json json'],
  ['43_datasource_csv', 'remote', '43 datasource-csv csv'],
  ['44_automation_dataload_csv_column_picker', 'connected', '44 automation-dataload column-picker local-csv'],
  ['45_automation_deletion', 'connected', '45 automation-deletion deletion-automation'],
  ['46_flexible_datasets', 'connected', '46 flexible-datasets flexible-storage'],
  ['47_chart_mapping', 'connected', '47 chart-mapping'],
  ['48_chart_mapping_compatibility', 'connected', '48 chart-mapping-compatibility'],
  ['49_table_preview', 'connected', '49 table-preview'],
  ['50_navigation_share', 'connected', '50 share navigation-share'],
  ['51_navigation_favorites', 'connected', '51 favorites navigation-favorites'],
  ['52_reference_asset_split', 'local', '52 reference-assets'],
  ['53_panorama_pdf_upload', 'local', '53 panorama-pdf-upload'],
  ['54_report_transformations', 'connected', '54 report-transformations'],
  ['55_dialog_keyboard_mobile', 'connected', '55 dialog-keyboard-mobile'],
  ['56_demo_sales_ranking', 'connected', '56 demo-sales-ranking'],
  ['57_admin_datasources', 'isolated', '57 admin-datasources'],
  ['58_admin_usage', 'isolated', '58 admin-usage'],
  ['59_recently_opened', 'isolated', '59 recently-opened'],
  ['60_overview', 'isolated', '60 overview'],
  ['91_report_delete', 'connected', '91 91-delete report-delete delete'],
  ['92_group_delete', 'connected', '92 92-delete group-delete groupdelete'],
  ['93_navigation_delete', 'connected', '93 navigation-delete navigation_delete'],
  ['panorama_legacy_layout', 'manual', 'panorama_legacy_layout'],
  ['setup_business_demo', 'manual', 'setup_business_demo'],
  ['accessibility', 'connected', 'accessibility axe'],
].map(([name, group, commands]) => {
  const [id, ...aliases] = commands.split(' ');
  return {id, group, aliases, script: name + '.js'};
});

module.exports = {scenarios};
