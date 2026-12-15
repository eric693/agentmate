"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const app_1 = require("../app");
const auth_1 = require("../middleware/auth");
const authController_1 = require("../controllers/authController");
const userController_1 = require("../controllers/userController");
const lineController_1 = require("../controllers/lineController");
const listingController_1 = require("../controllers/listingController");
const peopleController_1 = require("../controllers/peopleController");
const pipelineController_1 = require("../controllers/pipelineController");
const realPriceController_1 = require("../controllers/realPriceController");
const prospectController_1 = require("../controllers/prospectController");
const documentController_1 = require("../controllers/documentController");
const auditController_1 = require("../controllers/auditController");
const importController_1 = require("../controllers/importController");
const leaseController_1 = require("../controllers/leaseController");
const sopController_1 = require("../controllers/sopController");
const exportController_1 = require("../controllers/exportController");
const repairController_1 = require("../controllers/repairController");
const mandateController_1 = require("../controllers/mandateController");
const overviewController_1 = require("../controllers/overviewController");
const router = (0, express_1.Router)();
// ── 帳號 ──
router.post('/auth/register', authController_1.register);
router.post('/auth/login', authController_1.login);
router.get('/auth/me', auth_1.requireAuth, authController_1.me);
router.put('/auth/me', auth_1.requireAuth, authController_1.updateMe);
router.get('/users', auth_1.requireAuth, auth_1.requireAdmin, userController_1.listUsers);
router.get('/users/modules', auth_1.requireAuth, auth_1.requireAdmin, userController_1.listModules);
router.post('/users', auth_1.requireAuth, auth_1.requireAdmin, userController_1.createUser);
router.put('/users/:id', auth_1.requireAuth, auth_1.requireAdmin, userController_1.updateUser);
router.delete('/users/:id', auth_1.requireAuth, auth_1.requireAdmin, userController_1.deleteUser);
// 店內成員名單（指派業務用，所有人可讀）
router.get('/me/team', auth_1.requireAuth, async (req, res) => {
    res.json(await app_1.prisma.user.findMany({
        where: { OR: [{ id: req.userId }, { ownerId: req.userId }], active: true },
        select: { id: true, name: true, role: true }, orderBy: { createdAt: 'asc' },
    }));
});
// ── LINE（每人各自綁定）──
router.post('/line/webhook', lineController_1.webhook);
router.get('/line/binding', auth_1.requireAuth, lineController_1.getMyBinding);
router.post('/line/binding/generate', auth_1.requireAuth, lineController_1.generateMyBindingCode);
router.delete('/line/binding', auth_1.requireAuth, lineController_1.unbindMe);
// ── 總覽／行事曆／報表／設定 ──
router.get('/dashboard', auth_1.requireAuth, overviewController_1.dashboard);
router.get('/calendar', auth_1.requireAuth, overviewController_1.calendar);
router.get('/reports/performance', auth_1.requireAuth, overviewController_1.performance);
router.get('/reports/trend', auth_1.requireAuth, overviewController_1.performanceTrend);
// 個人業績趨勢（不需「業績報表」權限，只看自己）
router.get('/me/trend', auth_1.requireAuth, (req, res, next) => { req.selfOnly = true; return (0, overviewController_1.performanceTrend)(req, res).catch(next); });
router.get('/notifications', auth_1.requireAuth, overviewController_1.notifications);
router.get('/reports/performance.xlsx', auth_1.requireAuth, exportController_1.exportPerformance);
router.get('/settings/store', auth_1.requireAuth, overviewController_1.getStore);
router.put('/settings/store', auth_1.requireAuth, overviewController_1.updateStore);
// ── 簡訊 ──
router.post('/sms', auth_1.requireAuth, overviewController_1.sendSmsManual);
router.get('/sms/logs', auth_1.requireAuth, overviewController_1.listSmsLogs);
// ── 物件 ──
router.get('/listings', auth_1.requireAuth, listingController_1.listListings);
router.get('/listings/export.xlsx', auth_1.requireAuth, exportController_1.exportListings);
router.post('/listings', auth_1.requireAuth, listingController_1.createListing);
router.post('/listings/photos', auth_1.requireAuth, listingController_1.uploadListingPhoto);
router.get('/listings/:id', auth_1.requireAuth, listingController_1.getListing);
router.put('/listings/:id', auth_1.requireAuth, listingController_1.updateListing);
router.delete('/listings/:id', auth_1.requireAuth, listingController_1.deleteListing);
router.post('/listings/:id/share', auth_1.requireAuth, listingController_1.regenerateShare);
router.post('/listings/:id/key/out', auth_1.requireAuth, listingController_1.keyOut);
router.post('/listings/:id/key/return', auth_1.requireAuth, listingController_1.keyReturn);
router.get('/listings/:id/matches', auth_1.requireAuth, listingController_1.listingMatches);
router.get('/listings/:id/notes', auth_1.requireAuth, peopleController_1.listingNotes);
router.post('/listings/:id/notes', auth_1.requireAuth, peopleController_1.addListingNote);
router.get('/listings/:id/realprice', auth_1.requireAuth, realPriceController_1.listingRealPrice);
router.get('/listings/:id/photos.zip', auth_1.requireAuth, documentController_1.photosZip);
router.get('/listings/:id/documents', auth_1.requireAuth, documentController_1.listDocuments);
router.post('/listings/:id/documents', auth_1.requireAuth, documentController_1.uploadDocument);
router.put('/listings/:id/documents/:docId', auth_1.requireAuth, documentController_1.updateDocument);
router.get('/listings/:id/documents/:docId/file', auth_1.requireAuth, documentController_1.downloadDocument);
router.delete('/listings/:id/documents/:docId', auth_1.requireAuth, documentController_1.deleteDocument);
router.get('/mandate-signs/config', auth_1.requireAuth, mandateController_1.mandateSignConfig);
router.get('/listings/:id/mandate-signs', auth_1.requireAuth, mandateController_1.listMandateSigns);
router.post('/listings/:id/mandate-signs', auth_1.requireAuth, mandateController_1.createMandateSign);
router.delete('/listings/:id/mandate-signs/:sid', auth_1.requireAuth, mandateController_1.cancelMandateSign);
// ── 修改紀錄（店長）──
router.get('/audit', auth_1.requireAuth, auth_1.requireAdmin, auditController_1.listAudit);
// ── 實價登錄 ──
router.get('/realprice/status', auth_1.requireAuth, realPriceController_1.realPriceStatus);
router.post('/realprice/import', auth_1.requireAuth, realPriceController_1.realPriceImport);
router.get('/realprice/districts', auth_1.requireAuth, realPriceController_1.realPriceDistricts);
router.get('/realprice/search', auth_1.requireAuth, realPriceController_1.realPriceSearch);
// ── 從 591 網址帶入（開發、物件表單用）──
router.post('/import/591', auth_1.requireAuth, importController_1.import591);
// ── 開發紀錄 ──
router.get('/prospects', auth_1.requireAuth, prospectController_1.listProspects);
router.post('/prospects', auth_1.requireAuth, prospectController_1.createProspect);
router.get('/prospects/:id', auth_1.requireAuth, prospectController_1.getProspect);
router.put('/prospects/:id', auth_1.requireAuth, prospectController_1.updateProspect);
router.delete('/prospects/:id', auth_1.requireAuth, prospectController_1.deleteProspect);
router.post('/prospects/:id/logs', auth_1.requireAuth, prospectController_1.addProspectLog);
router.put('/prospects/:id/logs/:lid', auth_1.requireAuth, prospectController_1.updateProspectLog);
router.delete('/prospects/:id/logs/:lid', auth_1.requireAuth, prospectController_1.deleteProspectLog);
router.post('/prospects/:id/convert', auth_1.requireAuth, prospectController_1.convertProspect);
// ── 屋主 ──
router.get('/owners', auth_1.requireAuth, peopleController_1.listOwners);
router.post('/owners', auth_1.requireAuth, peopleController_1.createOwner);
router.put('/owners/:id', auth_1.requireAuth, peopleController_1.updateOwner);
router.delete('/owners/:id', auth_1.requireAuth, peopleController_1.deleteOwner);
router.get('/regions', auth_1.requireAuth, peopleController_1.listRegions);
// ── 客戶 ──
router.get('/clients', auth_1.requireAuth, peopleController_1.listClients);
router.get('/clients/export.xlsx', auth_1.requireAuth, exportController_1.exportClients);
router.post('/clients', auth_1.requireAuth, peopleController_1.createClient);
router.get('/clients/:id', auth_1.requireAuth, peopleController_1.getClient);
router.put('/clients/:id', auth_1.requireAuth, peopleController_1.updateClient);
router.delete('/clients/:id', auth_1.requireAuth, peopleController_1.deleteClient);
router.post('/clients/:id/follow-ups', auth_1.requireAuth, peopleController_1.addFollowUp);
router.put('/clients/:id/follow-ups/:fid', auth_1.requireAuth, peopleController_1.updateFollowUp);
router.delete('/clients/:id/follow-ups/:fid', auth_1.requireAuth, peopleController_1.deleteFollowUp);
router.get('/clients/:id/matches', auth_1.requireAuth, peopleController_1.clientMatches);
// ── 帶看／出價／成交 ──
router.get('/showings', auth_1.requireAuth, pipelineController_1.listShowings);
router.post('/showings', auth_1.requireAuth, pipelineController_1.createShowing);
router.put('/showings/:id', auth_1.requireAuth, pipelineController_1.updateShowing);
router.delete('/showings/:id', auth_1.requireAuth, pipelineController_1.deleteShowing);
router.get('/showings/:id/notes', auth_1.requireAuth, peopleController_1.showingNotes);
router.post('/showings/:id/notes', auth_1.requireAuth, peopleController_1.addShowingNote);
router.put('/showings/:id/sop', auth_1.requireAuth, sopController_1.updateShowingSop);
// ── 洽談紀錄（修改／刪除，三邊共用）──
router.put('/notes/:nid', auth_1.requireAuth, peopleController_1.updateNote);
router.delete('/notes/:nid', auth_1.requireAuth, peopleController_1.deleteNote);
router.get('/offers', auth_1.requireAuth, pipelineController_1.listOffers);
router.post('/offers', auth_1.requireAuth, pipelineController_1.createOffer);
router.put('/offers/:id', auth_1.requireAuth, pipelineController_1.updateOffer);
router.delete('/offers/:id', auth_1.requireAuth, pipelineController_1.deleteOffer);
router.get('/deals', auth_1.requireAuth, pipelineController_1.listDeals);
router.get('/deals/export.xlsx', auth_1.requireAuth, exportController_1.exportDeals);
router.post('/deals', auth_1.requireAuth, pipelineController_1.createDeal);
router.put('/deals/:id', auth_1.requireAuth, pipelineController_1.updateDeal);
router.put('/deals/:id/sop', auth_1.requireAuth, sopController_1.updateDealSop);
// 租約管理
router.get('/leases', auth_1.requireAuth, leaseController_1.listLeases);
router.get('/leases/summary', auth_1.requireAuth, leaseController_1.leaseSummary);
router.get('/leases/sites', auth_1.requireAuth, leaseController_1.listLeaseSites);
router.put('/leases/sites/:id', auth_1.requireAuth, leaseController_1.updateLeaseSite);
router.post('/leases', auth_1.requireAuth, leaseController_1.createLease);
router.put('/leases/:id', auth_1.requireAuth, leaseController_1.updateLease);
router.post('/leases/:id/renew', auth_1.requireAuth, leaseController_1.renewLease);
router.delete('/leases/:id', auth_1.requireAuth, leaseController_1.deleteLease);
router.put('/leases/:id/payments/:month', auth_1.requireAuth, leaseController_1.setPayment);
// SOP（登入即可，不受模組權限限制）
router.get('/sop/onboarding', auth_1.requireAuth, sopController_1.listOnboarding);
router.put('/sop/onboarding/:userId', auth_1.requireAuth, sopController_1.updateOnboarding);
router.delete('/deals/:id', auth_1.requireAuth, pipelineController_1.deleteDeal);
// ── 維修管理 ──
router.get('/repairs', auth_1.requireAuth, repairController_1.listRepairs);
router.get('/repairs/stats', auth_1.requireAuth, repairController_1.repairStats);
router.get('/repairs/options', auth_1.requireAuth, repairController_1.repairOptions);
router.get('/repairs/export.xlsx', auth_1.requireAuth, exportController_1.exportRepairs);
router.get('/repairs/report-link', auth_1.requireAuth, repairController_1.getReportLink);
router.post('/repairs/report-link', auth_1.requireAuth, repairController_1.resetReportLink);
router.get('/repairs/sites', auth_1.requireAuth, repairController_1.listSites);
router.post('/repairs/sites', auth_1.requireAuth, repairController_1.createSite);
router.put('/repairs/sites/:id', auth_1.requireAuth, repairController_1.updateSite);
router.delete('/repairs/sites/:id', auth_1.requireAuth, repairController_1.deleteSite);
router.get('/repairs/spares', auth_1.requireAuth, repairController_1.listSpares);
router.post('/repairs/spares', auth_1.requireAuth, repairController_1.createSpare);
router.put('/repairs/spares/:id', auth_1.requireAuth, repairController_1.updateSpare);
router.delete('/repairs/spares/:id', auth_1.requireAuth, repairController_1.deleteSpare);
router.post('/repairs', auth_1.requireAuth, repairController_1.createRepair);
router.get('/repairs/:id', auth_1.requireAuth, repairController_1.getRepair);
router.put('/repairs/:id', auth_1.requireAuth, repairController_1.updateRepair);
router.delete('/repairs/:id', auth_1.requireAuth, repairController_1.deleteRepair);
// ── 公開：房客報修表單 ──
router.get('/public/repair/:token', repairController_1.publicRepairForm);
router.post('/public/repair/:token', repairController_1.submitPublicRepair);
// ── 公開：物件分享頁 ──
router.get('/public/listings/:token', overviewController_1.publicListing);
// ── 公開：屋主線上簽委託書 ──
router.get('/public/mandate/:token', mandateController_1.getMandateByToken);
router.post('/public/mandate/:token', mandateController_1.signMandateByToken);
router.get('/public/mandate/:token/pdf', mandateController_1.mandatePdfByToken);
router.post('/public/mandate/:token/otp', mandateController_1.sendMandateOtp);
router.post('/public/mandate/:token/otp/verify', mandateController_1.verifyMandateOtp);
exports.default = router;
