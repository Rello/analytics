# Analytics for Nextcloud

**Business intelligence and reporting within Nextcloud.**

Turn operational data into a shared basis for decisions. Analytics helps business teams connect data sources, monitor key performance indicators, and publish interactive reports and management dashboards in their existing Nextcloud environment.

From recurring departmental reports to executive overviews, Analytics brings data preparation, visualization, and collaboration into one workflow. Your Analytics datasets and reports are hosted in your Nextcloud instance, under your organization's control.

<p align="center">
  <img src="https://raw.githubusercontent.com/rello/data/master/screenshots/logo.png" alt="Analytics overview" width="300" title="Analytics">
  <img src="https://raw.githubusercontent.com/rello/data/master/screenshots/charts.png" alt="Charts and reports in Analytics" width="300" title="Analytics">
</p>

## Business value

- **Give teams a shared view of performance.** Bring reports together in panoramas: multi-page dashboards combining charts, tables, text, and images.
- **Reduce recurring reporting work.** Reuse datasets across reports and schedule data loads instead of repeating manual imports.
- **Explore the drivers behind the numbers.** Filter, drill down, aggregate, and calculate measures using visual configuration and live previews.
- **Keep reporting close to collaboration.** Share reports and panoramas with Nextcloud users and groups, or reach external audiences through share links.
- **Retain control of your reporting environment.** Run Analytics within Nextcloud and choose which data sources to connect and which reports to share.

## Typical business applications

| Team | Example use |
| --- | --- |
| Management | Combine departmental KPIs and commentary into a shared performance overview. |
| Finance and controlling | Compare revenue, costs, and budget figures from connected files or imported datasets. |
| Operations | Track volumes, service metrics, and trends; highlight values that cross defined thresholds. |
| Project and service teams | Turn survey responses and structured operational data into progress and quality reports. |

## Capabilities

### Connect and prepare data

- Bring together spreadsheets, business systems, and data from Nextcloud Files, Forms, and Tables.
- Configure data sources visually with intuitive field selection and live data previews.
- Combine current figures and historical data for recurring reporting and long-term comparisons.
- Reuse your data across reports to give teams a consistent basis for analysis.

### Analyze and present

- Build interactive charts and tables with visual configuration and live previews.
- Explore performance with filters, drilldowns, calculated measures, and trends.
- Assemble multi-page panoramas with reports, explanatory text, and images.
- Export dashboards and charts for meetings, presentations, and stakeholder updates.

### Automate and collaborate

- Keep reports current with scheduled updates and automated workflows.
- Highlight exceptions with color coding and notifications.
- Share with teams and external stakeholders while controlling access to your reports.
- Bring live charts and tables into everyday work across Nextcloud.
- **Explore deeper insights with Nextcloud Assistant.** Ask questions about your data in natural language.

## Documentation
- [Wiki overview](https://github.com/Rello/analytics/wiki)
- [Register own datasource](https://github.com/Rello/analytics/wiki/Register-own-datasource)
- [API reference](https://github.com/Rello/analytics/wiki/API)

## Audit log

Sharing actions are recorded in the admin audit log (`admin_audit` app). On Nextcloud 36 and later each entry carries its operation id; older servers log the same message without it. Share passwords and link tokens are never logged.

| Operation | Logged when |
|---|---|
| `analytics.share.created` | A report, panorama or dataset is shared |
| `analytics.share.revoked` | A share is removed |
| `analytics.share.permissions_changed` | The permissions of a share are changed |
| `analytics.share.password_changed` | The password of a share link is changed |
| `analytics.share.domain_changed` | The embedding domain of a share link is changed |

## Languages
Support translations on [Transifex](https://app.transifex.com/nextcloud/nextcloud/nextcloud-analytics/).

## Maintainers
- [Marcel Scherello](https://github.com/rello) (author, project leader)

---

[![Version](https://img.shields.io/github/release/rello/analytics.svg)](https://github.com/rello/analytics/blob/master/CHANGELOG.md)
[![License: AGPLv3](https://img.shields.io/badge/license-AGPLv3-blue.svg)](http://www.gnu.org/licenses/agpl-3.0)
[![REUSE status](https://api.reuse.software/badge/github.com/rello/analytics)](https://api.reuse.software/info/github.com/rello/analytics)
[![Sponsor](https://img.shields.io/static/v1?label=Sponsor&message=%E2%9D%A4&logo=GitHub&color=%23fe8e86)](https://github.com/sponsors/Rello)
[![Bitcoin](https://img.shields.io/badge/donate-Bitcoin-blue.svg)](https://github.com/rello/audioplayer/wiki/donate)
[![PayPal](https://img.shields.io/badge/donate-PayPal-blue.svg)](https://github.com/rello/audioplayer/wiki/donate)
