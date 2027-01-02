<?php
/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2019-2022 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Controller;

use OCA\Analytics\Service\ReportService;
use OCA\Analytics\Service\BundleImportService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\DataResponse;
use OCP\DB\Exception;
use OCP\IRequest;
use Psr\Log\LoggerInterface;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;

class ReportController extends Controller
{
    private $logger;
    private $ReportService;

    public function __construct(
        $appName,
        IRequest $request,
        LoggerInterface $logger,
        ReportService $ReportService,
        private BundleImportService $bundleImportService
    )
    {
        parent::__construct($appName, $request);
        $this->logger = $logger;
        $this->ReportService = $ReportService;
    }

    /**
     * get all reports
     *
     * @return DataResponse
     */
    #[NoAdminRequired]
    public function index()
    {
        return new DataResponse($this->ReportService->index());
    }

    /**
     * create new blank report
     *
     * @param $name
     * @param $subheader
     * @param int $parent
     * @param int $type
     * @param int $dataset
     * @param $link
     * @param $visualization
     * @param $chart
     * @param $dimension1
     * @param $dimension2
     * @param $value
     * @return DataResponse
     */
    #[NoAdminRequired]
    public function create($name, $subheader, int $parent, int $type, int $dataset, $link, $visualization, $chart, $dimension1, $dimension2, $value, $addReport = null, array $options = [])
    {
        try {
            return new DataResponse($this->ReportService->create($name, $subheader, $parent, $type, $dataset, $link, $visualization, $chart, $dimension1, $dimension2, $value, $addReport, $options));
        } catch (\InvalidArgumentException $e) {
            return new DataResponse(['error' => $e->getMessage()], 400);
        }
    }

    /**
     * copy an existing report with the current navigation status
     *
     * @param int $reportId
     * @param $chartoptions
     * @param $dataoptions
     * @param $filteroptions
     * @param $tableoptions
     * @return DataResponse
     * @throws Exception
     */
    #[NoAdminRequired]
    public function createCopy(int $reportId, $chartoptions, $dataoptions, $filteroptions, $tableoptions, ?string $chart = null)
    {
        try {
            return new DataResponse($this->ReportService->createCopy($reportId, $chartoptions, $dataoptions, $filteroptions, $tableoptions, $chart));
        } catch (\InvalidArgumentException $e) {
            return new DataResponse(['error' => $e->getMessage()], 400);
        }
    }

    /**
     * create new report from file
     *
     * @param string $file
     * @return DataResponse
     */
    #[NoAdminRequired]
    public function createFromDataFile($file = '')
    {
        try {
            return new DataResponse($this->ReportService->createFromDataFile($file));
        } catch (\InvalidArgumentException $e) {
            return new DataResponse(['error' => $e->getMessage()], 400);
        }
    }

    /**
     * get own report details
     *
     * @param int $reportId
     * @return DataResponse
     */
	#[NoAdminRequired]
	public function read(int $reportId)
	{
		return new DataResponse($this->ReportService->read($reportId, false));
	}
    /**
     * Delete report and all depending objects
     *
     * @param int $reportId
     * @return DataResponse
     */
    #[NoAdminRequired]
    public function delete(int $reportId)
    {
        if ($this->ReportService->isOwn($reportId)) {
            return new DataResponse($this->ReportService->delete($reportId));
        } else {
            return new DataResponse(false,400);
        }
    }

    /**
     * get report details
     *
     * @param int $reportId
     * @param $name
     * @param $subheader
     * @param int $parent
     * @param $link
     * @param $visualization
     * @param $chart
     * @param $chartoptions
     * @param $dataoptions
     * @param $dimension1
     * @param $dimension2
     * @param $value
     * @return DataResponse
     * @throws \OCP\DB\Exception
     */
    #[NoAdminRequired]
    public function update(int $reportId, $name, $subheader, int $parent, $link, $visualization, $chart, $chartoptions, $dataoptions, $dimension1 = null, $dimension2 = null, $value = null)
    {
        try {
            return new DataResponse($this->ReportService->update($reportId, $name, $subheader, $parent, $link, $visualization, $chart, $chartoptions, $dataoptions, $dimension1, $dimension2, $value));
        } catch (\InvalidArgumentException $e) {
            return new DataResponse(['error' => $e->getMessage()], 400);
        }
    }

    /**
     * update report options
     *
     * @param int $reportId
     * @param $chartoptions
     * @param $dataoptions
     * @param $filteroptions
     * @param $tableoptions
     * @return DataResponse
     * @throws Exception
     */
    #[NoAdminRequired]
    public function updateOptions(int $reportId, $chartoptions, $dataoptions, $filteroptions, $tableoptions, ?string $chart = null, ?string $visualization = null)
    {
        return new DataResponse($this->ReportService->updateOptions($reportId, $chartoptions, $dataoptions, $filteroptions, $tableoptions, $chart, $visualization));
    }

    /**
     * update report refresh details
     *
     * @param int $reportId
     * @param $refresh
     * @return DataResponse
     */
    #[NoAdminRequired]
    public function updateRefresh(int $reportId, $refresh)
    {
        return new DataResponse($this->ReportService->updateRefresh($reportId, $refresh));
    }

    /**
     * update report group assignment (from drag & drop)
     *
     * @param int $reportId
     * @param $groupId
     * @return DataResponse
     */
    #[NoAdminRequired]
    public function updateGroup(int $reportId, $groupId)
    {
        return new DataResponse($this->ReportService->updateGroup($reportId, $groupId));
    }

    /**
     * rename report
     *
     * @param int $reportId
     * @param string $name
     * @return DataResponse
     */
    #[NoAdminRequired]
    public function rename(int $reportId, string $name)
    {
        return new DataResponse($this->ReportService->rename($reportId, $name));
    }

    /**
     * get own reports which are marked as favorites
     *
     * @return DataResponse
     */
    #[NoAdminRequired]
    public function getOwnFavoriteReports()
    {
        return new DataResponse($this->ReportService->getOwnFavoriteReports());
    }

    /**
     * set/remove the favorite flag for a report
     *
     * @param int $reportId
     * @param string $favorite
     * @return DataResponse
     */
    #[NoAdminRequired]
    public function setFavorite(int $reportId, string $favorite)
    {
        return new DataResponse($this->ReportService->setFavorite($reportId, $favorite));
    }

    /**
     * Export report
     *
     * @param int $reportId
     */
    #[NoCSRFRequired]
    #[NoAdminRequired]
    public function export(int $reportId)
    {
        return $this->ReportService->export($reportId);
    }

    #[NoAdminRequired]
    public function installDemo(): DataResponse
    {
        return new DataResponse($this->bundleImportService->installDemo());
    }

    /**
     * Import report
     *
     * @param string|null $path
     * @param string|null $raw
     * @return DataResponse
     * @throws \OCP\Files\NotFoundException
     * @throws \OCP\Files\NotPermittedException
     */
    #[NoAdminRequired]
    public function import(?string $path = null, ?string $raw = null)
    {
        try {
            return new DataResponse($this->bundleImportService->import($path, $raw));
        } catch (\InvalidArgumentException $e) {
            return new DataResponse(['error' => $e->getMessage()], 400);
        }
    }
}
