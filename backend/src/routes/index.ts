import { Router } from 'express';
import { prisma } from '../app';
import { AuthRequest } from '../middleware/auth';
import { requireAuth, requireAdmin } from '../middleware/auth';
import { register, login, me, updateMe } from '../controllers/authController';
import { listModules, listUsers, createUser, updateUser, deleteUser } from '../controllers/userController';
import { webhook, getMyBinding, generateMyBindingCode, unbindMe } from '../controllers/lineController';
import {
  listListings, getListing, createListing, uploadListingPhoto, updateListing, deleteListing, regenerateShare, keyOut, keyReturn, listingMatches,
} from '../controllers/listingController';
import {
  listOwners, createOwner, updateOwner, deleteOwner,
  listClients, getClient, createClient, updateClient, deleteClient, addFollowUp, updateFollowUp, deleteFollowUp, clientMatches,
  listRegions, listingNotes, addListingNote, showingNotes, addShowingNote, updateNote, deleteNote,
} from '../controllers/peopleController';
import {
  listShowings, createShowing, updateShowing, deleteShowing,
  listOffers, createOffer, updateOffer, deleteOffer,
  listDeals, createDeal, updateDeal, deleteDeal,
} from '../controllers/pipelineController';
import { realPriceStatus, realPriceImport, realPriceDistricts, realPriceSearch, listingRealPrice } from '../controllers/realPriceController';
import {
  listProspects, getProspect, createProspect, updateProspect, deleteProspect,
  addProspectLog, updateProspectLog, deleteProspectLog, convertProspect,
} from '../controllers/prospectController';
import { listDocuments, uploadDocument, updateDocument, downloadDocument, deleteDocument, photosZip } from '../controllers/documentController';
import { listAudit } from '../controllers/auditController';
import { import591 } from '../controllers/importController';
import { listLeases, leaseSummary, createLease, updateLease, renewLease, deleteLease, setPayment, listLeaseSites, updateLeaseSite } from '../controllers/leaseController';
import { updateShowingSop, updateDealSop, listOnboarding, updateOnboarding } from '../controllers/sopController';
import { exportListings, exportClients, exportDeals, exportPerformance, exportRepairs } from '../controllers/exportController';
import {
  listRepairs, getRepair, createRepair, updateRepair, deleteRepair, repairStats, repairOptions,
  listSites, createSite, updateSite, deleteSite, listSpares, createSpare, updateSpare, deleteSpare,
  getReportLink, resetReportLink, publicRepairForm, submitPublicRepair,
} from '../controllers/repairController';
import {
  listMandateSigns, createMandateSign, cancelMandateSign, getMandateByToken, signMandateByToken, mandatePdfByToken,
  mandateSignConfig, sendMandateOtp, verifyMandateOtp,
} from '../controllers/mandateController';
import {
  dashboard, calendar, performance, performanceTrend, notifications, getStore, updateStore, publicListing, sendSmsManual, listSmsLogs,
} from '../controllers/overviewController';

const router = Router();

// ── 帳號 ──
router.post('/auth/register', register);
router.post('/auth/login', login);
router.get('/auth/me', requireAuth, me);
router.put('/auth/me', requireAuth, updateMe);
router.get('/users', requireAuth, requireAdmin, listUsers);
router.get('/users/modules', requireAuth, requireAdmin, listModules);
router.post('/users', requireAuth, requireAdmin, createUser);
router.put('/users/:id', requireAuth, requireAdmin, updateUser);
router.delete('/users/:id', requireAuth, requireAdmin, deleteUser);
// 店內成員名單（指派業務用，所有人可讀）
router.get('/me/team', requireAuth, async (req: AuthRequest, res) => {
  res.json(await prisma.user.findMany({
    where: { OR: [{ id: req.userId }, { ownerId: req.userId }], active: true },
    select: { id: true, name: true, role: true }, orderBy: { createdAt: 'asc' },
  }));
});

// ── LINE（每人各自綁定）──
router.post('/line/webhook', webhook);
router.get('/line/binding', requireAuth, getMyBinding);
router.post('/line/binding/generate', requireAuth, generateMyBindingCode);
router.delete('/line/binding', requireAuth, unbindMe);

// ── 總覽／行事曆／報表／設定 ──
router.get('/dashboard', requireAuth, dashboard);
router.get('/calendar', requireAuth, calendar);
router.get('/reports/performance', requireAuth, performance);
router.get('/reports/trend', requireAuth, performanceTrend);
// 個人業績趨勢（不需「業績報表」權限，只看自己）
router.get('/me/trend', requireAuth, (req, res, next) => { (req as AuthRequest & { selfOnly?: boolean }).selfOnly = true; return performanceTrend(req as AuthRequest, res).catch(next); });
router.get('/notifications', requireAuth, notifications);
router.get('/reports/performance.xlsx', requireAuth, exportPerformance);
router.get('/settings/store', requireAuth, getStore);
router.put('/settings/store', requireAuth, updateStore);

// ── 簡訊 ──
router.post('/sms', requireAuth, sendSmsManual);
router.get('/sms/logs', requireAuth, listSmsLogs);

// ── 物件 ──
router.get('/listings', requireAuth, listListings);
router.get('/listings/export.xlsx', requireAuth, exportListings);
router.post('/listings', requireAuth, createListing);
router.post('/listings/photos', requireAuth, uploadListingPhoto);
router.get('/listings/:id', requireAuth, getListing);
router.put('/listings/:id', requireAuth, updateListing);
router.delete('/listings/:id', requireAuth, deleteListing);
router.post('/listings/:id/share', requireAuth, regenerateShare);
router.post('/listings/:id/key/out', requireAuth, keyOut);
router.post('/listings/:id/key/return', requireAuth, keyReturn);
router.get('/listings/:id/matches', requireAuth, listingMatches);
router.get('/listings/:id/notes', requireAuth, listingNotes);
router.post('/listings/:id/notes', requireAuth, addListingNote);
router.get('/listings/:id/realprice', requireAuth, listingRealPrice);
router.get('/listings/:id/photos.zip', requireAuth, photosZip);
router.get('/listings/:id/documents', requireAuth, listDocuments);
router.post('/listings/:id/documents', requireAuth, uploadDocument);
router.put('/listings/:id/documents/:docId', requireAuth, updateDocument);
router.get('/listings/:id/documents/:docId/file', requireAuth, downloadDocument);
router.delete('/listings/:id/documents/:docId', requireAuth, deleteDocument);
router.get('/mandate-signs/config', requireAuth, mandateSignConfig);
router.get('/listings/:id/mandate-signs', requireAuth, listMandateSigns);
router.post('/listings/:id/mandate-signs', requireAuth, createMandateSign);
router.delete('/listings/:id/mandate-signs/:sid', requireAuth, cancelMandateSign);

// ── 修改紀錄（店長）──
router.get('/audit', requireAuth, requireAdmin, listAudit);

// ── 實價登錄 ──
router.get('/realprice/status', requireAuth, realPriceStatus);
router.post('/realprice/import', requireAuth, realPriceImport);
router.get('/realprice/districts', requireAuth, realPriceDistricts);
router.get('/realprice/search', requireAuth, realPriceSearch);

// ── 從 591 網址帶入（開發、物件表單用）──
router.post('/import/591', requireAuth, import591);

// ── 開發紀錄 ──
router.get('/prospects', requireAuth, listProspects);
router.post('/prospects', requireAuth, createProspect);
router.get('/prospects/:id', requireAuth, getProspect);
router.put('/prospects/:id', requireAuth, updateProspect);
router.delete('/prospects/:id', requireAuth, deleteProspect);
router.post('/prospects/:id/logs', requireAuth, addProspectLog);
router.put('/prospects/:id/logs/:lid', requireAuth, updateProspectLog);
router.delete('/prospects/:id/logs/:lid', requireAuth, deleteProspectLog);
router.post('/prospects/:id/convert', requireAuth, convertProspect);

// ── 屋主 ──
router.get('/owners', requireAuth, listOwners);
router.post('/owners', requireAuth, createOwner);
router.put('/owners/:id', requireAuth, updateOwner);
router.delete('/owners/:id', requireAuth, deleteOwner);
router.get('/regions', requireAuth, listRegions);

// ── 客戶 ──
router.get('/clients', requireAuth, listClients);
router.get('/clients/export.xlsx', requireAuth, exportClients);
router.post('/clients', requireAuth, createClient);
router.get('/clients/:id', requireAuth, getClient);
router.put('/clients/:id', requireAuth, updateClient);
router.delete('/clients/:id', requireAuth, deleteClient);
router.post('/clients/:id/follow-ups', requireAuth, addFollowUp);
router.put('/clients/:id/follow-ups/:fid', requireAuth, updateFollowUp);
router.delete('/clients/:id/follow-ups/:fid', requireAuth, deleteFollowUp);
router.get('/clients/:id/matches', requireAuth, clientMatches);

// ── 帶看／出價／成交 ──
router.get('/showings', requireAuth, listShowings);
router.post('/showings', requireAuth, createShowing);
router.put('/showings/:id', requireAuth, updateShowing);
router.delete('/showings/:id', requireAuth, deleteShowing);
router.get('/showings/:id/notes', requireAuth, showingNotes);
router.post('/showings/:id/notes', requireAuth, addShowingNote);
router.put('/showings/:id/sop', requireAuth, updateShowingSop);

// ── 洽談紀錄（修改／刪除，三邊共用）──
router.put('/notes/:nid', requireAuth, updateNote);
router.delete('/notes/:nid', requireAuth, deleteNote);
router.get('/offers', requireAuth, listOffers);
router.post('/offers', requireAuth, createOffer);
router.put('/offers/:id', requireAuth, updateOffer);
router.delete('/offers/:id', requireAuth, deleteOffer);
router.get('/deals', requireAuth, listDeals);
router.get('/deals/export.xlsx', requireAuth, exportDeals);
router.post('/deals', requireAuth, createDeal);
router.put('/deals/:id', requireAuth, updateDeal);
router.put('/deals/:id/sop', requireAuth, updateDealSop);

// 租約管理
router.get('/leases', requireAuth, listLeases);
router.get('/leases/summary', requireAuth, leaseSummary);
router.get('/leases/sites', requireAuth, listLeaseSites);
router.put('/leases/sites/:id', requireAuth, updateLeaseSite);
router.post('/leases', requireAuth, createLease);
router.put('/leases/:id', requireAuth, updateLease);
router.post('/leases/:id/renew', requireAuth, renewLease);
router.delete('/leases/:id', requireAuth, deleteLease);
router.put('/leases/:id/payments/:month', requireAuth, setPayment);

// SOP（登入即可，不受模組權限限制）
router.get('/sop/onboarding', requireAuth, listOnboarding);
router.put('/sop/onboarding/:userId', requireAuth, updateOnboarding);
router.delete('/deals/:id', requireAuth, deleteDeal);

// ── 維修管理 ──
router.get('/repairs', requireAuth, listRepairs);
router.get('/repairs/stats', requireAuth, repairStats);
router.get('/repairs/options', requireAuth, repairOptions);
router.get('/repairs/export.xlsx', requireAuth, exportRepairs);
router.get('/repairs/report-link', requireAuth, getReportLink);
router.post('/repairs/report-link', requireAuth, resetReportLink);
router.get('/repairs/sites', requireAuth, listSites);
router.post('/repairs/sites', requireAuth, createSite);
router.put('/repairs/sites/:id', requireAuth, updateSite);
router.delete('/repairs/sites/:id', requireAuth, deleteSite);
router.get('/repairs/spares', requireAuth, listSpares);
router.post('/repairs/spares', requireAuth, createSpare);
router.put('/repairs/spares/:id', requireAuth, updateSpare);
router.delete('/repairs/spares/:id', requireAuth, deleteSpare);
router.post('/repairs', requireAuth, createRepair);
router.get('/repairs/:id', requireAuth, getRepair);
router.put('/repairs/:id', requireAuth, updateRepair);
router.delete('/repairs/:id', requireAuth, deleteRepair);

// ── 公開：房客報修表單 ──
router.get('/public/repair/:token', publicRepairForm);
router.post('/public/repair/:token', submitPublicRepair);

// ── 公開：物件分享頁 ──
router.get('/public/listings/:token', publicListing);
// ── 公開：屋主線上簽委託書 ──
router.get('/public/mandate/:token', getMandateByToken);
router.post('/public/mandate/:token', signMandateByToken);
router.get('/public/mandate/:token/pdf', mandatePdfByToken);
router.post('/public/mandate/:token/otp', sendMandateOtp);
router.post('/public/mandate/:token/otp/verify', verifyMandateOtp);

export default router;
